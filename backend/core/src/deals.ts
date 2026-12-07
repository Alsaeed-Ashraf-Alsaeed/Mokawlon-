// منصة مقاولون — the property deal (S-A, migrations 0395/0396; owner, 10 Nov 2026), and the goods deal beside it (S-G, 0413; owner, 12 Nov
// 2026: «goods too … like property»): one Deal shape with a `kind`, one strip read, one set of /deals/:id doors for both. The owner of a LIVE, non-wanted property
// proposes «تم الاتفاق مع فلان» to a person who contacted THAT ad through the app; only the person named, by «نعم، أخذت العقار»,
// closes the ad and opens one rating of the owner (S-B). contract-deal-rating-profile.md v2.2 is the design.
//
// Every write is a database door (property_deal_propose / _answer / _withdraw): each takes the ad's row lock first and answers an
// OUTCOME, never an exception, for a refusal, and writes nothing on one. This file maps outcomes to the shapes the routes send.
// The reads (`threadDeal`, `dealById`) are plain selects under row security: only the two parties read their deal.
//
// THE STATE A READER SEES IS NOT ALWAYS THE ROW'S. A proposal still 'proposed' whose ad has left the live set BY TIME (its run
// ended, its licence lapsed) changed no row, so no trigger voided it; it is reported 'voided' here, read from `properties_live`
// itself, and the answer door writes the same finding when the person named tries it.
import type { Queryer } from './properties.ts';
import { dealThreadSql } from './chat.ts';

/** The five states of a deal, in the database's enum order (`property_deal_state`, held equal by 0396's test). */
export const DEAL_STATES = ['proposed', 'confirmed', 'declined', 'withdrawn', 'voided'] as const;
export type DealState = typeof DEAL_STATES[number];

/** The one rating a confirmed deal carries (S-B, 0402): the person named's stars and words about the owner, and the owner's reply. */
export interface DealReview {
  id: string;
  rate: number;
  body: string;
  writtenAt: string;
  reply: string | null;
  repliedAt: string | null;
}

/** What a deal is about: a property ad's (S-A) or a goods listing's (S-G, 0413). */
export const DEAL_KINDS = ['property', 'good'] as const;
export type DealKind = typeof DEAL_KINDS[number];

export interface Deal {
  id: string;
  kind: DealKind;
  /** A property's deal: the ad, and its title when it was proposed (a closed ad is no longer in the live view). Absent for a good. */
  propertyId?: string;
  propertyTitle?: string;
  /** A good's deal: the listing, and its title when it was proposed (a sold listing is no longer in the live view). Absent for a property. */
  goodId?: string;
  goodTitle?: string;
  state: DealState;
  /** Which side the CALLER is: the advert's owner who proposed, or the person named. */
  mine: 'owner' | 'taker';
  proposedAt: string;
  answeredAt: string | null;
  /** The live rating of this deal, as either party reads it; null when none (a taken-down one reads as none). */
  review: DealReview | null;
  /** Whether the CALLER may rate this deal now: only the person named, on a confirmed deal, nothing rated for the property or the good. */
  canRate: boolean;
}

/** An advert of the caller's that this thread's other party contacted and that can be proposed now. */
export type DealCandidate = { kind: 'property'; propertyId: string; title: string } | { kind: 'good'; goodId: string; title: string };

export interface ThreadDeal {
  /** The open proposal shown in THIS thread if there is one (either kind), else its newest deal; null when it shows none. A deal is
   *  shown in the thread `dealThreadSql` names for it (0436): the pair's thread about its advert, so a property's chat shows that
   *  property's deal alone. */
  deal: Deal | null;
  /**
   * The caller's adverts (properties and goods) the other party contacted, whose deal THIS thread would show (`dealThreadSql`; an
   * advert's own thread offers that advert alone), live, not wanted, with no open proposal: at most five across both kinds, newest
   * contact first. One THIS person declined is offered again at once, as the door proposes it again at once (0445, owner 13 Nov 2026:
   * a «لا» may be a mistake; the doors' meters bound asking again). None while the other party has left or is suspended: the doors
   * refuse them by name (`taker_gone`, account_is_live).
   */
  candidates: DealCandidate[];
}

const iso = (v: unknown): string => new Date(v as string).toISOString();

/** Each kind's tables and doors: the deal table, the advert it names and that advert's live view, its rating table and question. */
const SIDES = {
  property: { deals: 'property_deals', advert: 'property_id', title: 'property_title', live: 'properties_live', reviews: 'property_reviews', canRate: 'property_review_can_write(d.id)', contact: 'property' },
  good: { deals: 'listing_deals', advert: 'listing_id', title: 'listing_title', live: 'listings_live', reviews: 'listing_reviews', canRate: 'listing_review_can_write(d.id)', contact: 'listing' },
} as const;
const KINDS = ['property', 'good'] as const;

/** The thread a deal row (alias `a`) of kind `k` is shown in (chat.ts's one rule). */
const dealThreadOf = (k: DealKind, a: string): string => dealThreadSql(
  `LEAST(${a}.owner_id, ${a}.taker_id)`, `GREATEST(${a}.owner_id, ${a}.taker_id)`, SIDES[k].contact, `${a}.${SIDES[k].advert}`);

/**
 * A deal's state AS ITS READER SEES IT, as SQL over one kind's deal row aliased `a`: a proposal whose advert left the live set BY TIME
 * (its run ended, its licence lapsed) changed no row, so no trigger voided it; it reads 'voided' here, from the live view itself, and
 * the answer door writes the same finding when the person named tries it. ONE definition: the deal reads below (dealColumns: the
 * strip, the deal by id, the banner) and the chat card's `deal` (chat.ts, J1 and J3) read it from here, so a card never calls a deal
 * open that the strip calls voided.
 */
export const dealStateSql = (k: DealKind, a = 'd'): string =>
  `CASE WHEN ${a}.state = 'proposed' AND NOT EXISTS (SELECT 1 FROM ${SIDES[k].live} l WHERE l.id = ${a}.${SIDES[k].advert})
             THEN 'voided' ELSE ${a}.state::text END`;

// What both parties read about a deal, from one kind's table aliased `d`. `state` as the reader sees it (dealStateSql). `review` the
// deal's one live rating (a taken-down one reads as none: row security alone lets a LISTED moderator who owns the deal read it once the
// code gate is open, 0403); `can_rate` through the button's question (property_review_can_write 0402/0406, listing_review_can_write
// 0413), which also sees a taken-down rating: it is the door's own rule.
const dealColumns = (k: DealKind): string => {
  const t = SIDES[k];
  return `'${k}' AS kind, d.id, d.${t.advert} AS advert_id, d.${t.title} AS advert_title, d.proposed_at, d.answered_at,
        (d.owner_id = app_account_id()) AS is_owner,
        ${dealStateSql(k)} AS state,
        (SELECT jsonb_build_object('id', r.id, 'rate', r.rate, 'body', r.body, 'writtenAt', r.written_at,
                                   'reply', r.reply, 'repliedAt', r.replied_at)
           FROM ${t.reviews} r WHERE r.deal_id = d.id AND r.deleted_at IS NULL) AS review,
        ${t.canRate} AS can_rate`;
};

const dealReview = (v: unknown): DealReview | null => {
  if (v === null || v === undefined) return null;
  const r = v as Record<string, unknown>;
  return {
    id: String(r.id), rate: Number(r.rate), body: String(r.body ?? ''), writtenAt: iso(r.writtenAt),
    reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
    repliedAt: r.repliedAt === null || r.repliedAt === undefined ? null : iso(r.repliedAt),
  };
};

const deal = (r: Record<string, unknown>): Deal => {
  const kind: DealKind = r.kind === 'good' ? 'good' : 'property';
  return {
    id: String(r.id),
    kind,
    ...(kind === 'good'
      ? { goodId: String(r.advert_id), goodTitle: String(r.advert_title) }
      : { propertyId: String(r.advert_id), propertyTitle: String(r.advert_title) }),
    state: String(r.state) as DealState,
    mine: r.is_owner === true ? 'owner' : 'taker',
    proposedAt: iso(r.proposed_at),
    answeredAt: r.answered_at === null || r.answered_at === undefined ? null : iso(r.answered_at),
    review: dealReview(r.review),
    canRate: r.can_rate === true,
  };
};

/** One deal, of either kind, as its parties read it (row security: anybody else gets null, one answer for not-yours and not-there). */
export async function dealById(tx: Queryer, id: string): Promise<Deal | null> {
  const { rows: [r] } = await tx.query(
    KINDS.map((k) => `SELECT ${dealColumns(k)} FROM ${SIDES[k].deals} d WHERE d.id = $1`).join(' UNION ALL '), [id]);
  return r ? deal(r) : null;
}

/**
 * What the chat strip needs about this thread, or null when the caller is not a party to an OPEN thread (a blocked pair's thread is
 * closed on every surface, as chat.ts has it). Bounded index reads: per kind, the pair's newest deals either way round
 * (`property_deals_pair` / `listing_deals_pair`, two probes of at most two rows each) and, for the caller as owner, the contacts of their
 * own adverts by this person (`advert_contacts_pair`, five rows a kind), each kept only when its thread is THIS one (`dealThreadSql`,
 * one probe of `conversations_pair_advert` per row: a pair has few threads). The thread's open proposal comes first whatever its kind.
 */
export async function threadDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  // `other_live` is the propose doors' own question about the person they would name (account_is_live: not deleted, not suspended).
  const { rows: [t] } = await tx.query(
    `SELECT t.party_low, t.party_high, app_account_id() AS me,
            account_is_live(CASE WHEN t.party_low = app_account_id() THEN t.party_high ELSE t.party_low END) AS other_live
       FROM chat_threads_open t WHERE t.id = $1`, [threadId]);
  if (!t) return blockedTakerDeal(tx, threadId);
  const me = String(t.me);
  const other = String(t.party_low) === me ? String(t.party_high) : String(t.party_low);
  // Open NOW is a proposal whose advert is still live: one whose advert left the live set by time reads 'voided' and must not hide
  // an older proposal that can still be answered (the banner, deal-tasks.ts, asks only for the live ones; the strip agrees with it).
  const pair = (k: DealKind) => `(SELECT ${dealColumns(k)},
            (d.state = 'proposed' AND EXISTS (SELECT 1 FROM ${SIDES[k].live} l WHERE l.id = d.${SIDES[k].advert})) AS open_now
       FROM (
         (SELECT * FROM ${SIDES[k].deals} p WHERE p.owner_id = $1 AND p.taker_id = $2 AND ${dealThreadOf(k, 'p')} = $3
           ORDER BY p.proposed_at DESC, p.id DESC LIMIT 2)
         UNION ALL
         (SELECT * FROM ${SIDES[k].deals} p WHERE p.owner_id = $2 AND p.taker_id = $1 AND ${dealThreadOf(k, 'p')} = $3
           ORDER BY p.proposed_at DESC, p.id DESC LIMIT 2)
       ) d)`;
  const { rows: [d] } = await tx.query(
    `SELECT * FROM (${KINDS.map(pair).join(' UNION ALL ')}) x ORDER BY x.open_now DESC, x.proposed_at DESC, x.id DESC LIMIT 1`,
    [me, other, threadId]);
  // A person who has left or is suspended cannot be named: both doors answer `taker_gone` (0440), so the strip offers nothing then,
  // as it offers nothing the door will refuse. The thread's deal is still shown: a deletion voids an open one, the leaver's as the
  // person named (account_delete) and as the publisher (0434 takes the ads down, and the void triggers end their proposals).
  if (t.other_live !== true) return { deal: d ? deal(d) : null, candidates: [] };
  const offer = (k: DealKind) => `(SELECT '${k}' AS kind, l.id AS advert_id, l.title, c.first_at
       FROM advert_contacts c JOIN ${SIDES[k].live} l ON l.id = c.advert_id
      WHERE c.kind = '${SIDES[k].contact}' AND c.owner_id = $1 AND c.other_id = $2 AND l.offer_group <> 'wanted'
        AND NOT EXISTS (SELECT 1 FROM ${SIDES[k].deals} o WHERE o.${SIDES[k].advert} = l.id AND o.state = 'proposed')
        AND ${dealThreadSql('LEAST($1::uuid, $2::uuid)', 'GREATEST($1::uuid, $2::uuid)', SIDES[k].contact, 'l.id')} = $3
      ORDER BY c.first_at DESC, c.advert_id DESC
      LIMIT 5)`;
  const { rows: cands } = await tx.query(
    `SELECT * FROM (${KINDS.map(offer).join(' UNION ALL ')}) y ORDER BY y.first_at DESC, y.advert_id DESC LIMIT 5`,
    [me, other, threadId]);
  return {
    deal: d ? deal(d) : null,
    candidates: cands.map((r): DealCandidate => (r.kind === 'good'
      ? { kind: 'good', goodId: String(r.advert_id), title: String(r.title) }
      : { kind: 'property', propertyId: String(r.advert_id), title: String(r.title) })),
  };
}

/**
 * A BLOCKED pair's thread is taken out of `chat_threads_open`, so the strip's usual read finds nothing. The person who TOOK the property
 * or the good must still be able to rate its publisher (the owner, 12 Nov 2026: a block buys silence, not a better rating; the doors
 * property_review_write and listing_review_write rate through a block on purpose). So when the open view has no such thread, and the
 * caller is a party of the thread itself (`chat_threads` is read under the caller's row security), the answer is the caller's own
 * newest CONFIRMED deal as the taker, of either kind, and nothing else: no proposed, declined or withdrawn deal, no candidates, and
 * nothing at all for the publisher, whose side of a block stays shut. The caller already knows everything in it: it is their own deal.
 * Only a deal shown in THIS thread (`dealThreadSql`, which reads a closed thread too): a pair's other adverts answer in their own.
 */
async function blockedTakerDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  const { rows: [t] } = await tx.query(
    'SELECT t.party_low, t.party_high, app_account_id() AS me FROM chat_threads t WHERE t.id = $1', [threadId]);
  if (!t) return null;
  const me = String(t.me);
  const other = String(t.party_low) === me ? String(t.party_high) : String(t.party_low);
  const mineTaken = (k: DealKind) => `(SELECT ${dealColumns(k)}
       FROM ${SIDES[k].deals} d
      WHERE d.owner_id = $2 AND d.taker_id = $1 AND d.state = 'confirmed' AND ${dealThreadOf(k, 'd')} = $3
      ORDER BY d.proposed_at DESC, d.id DESC
      LIMIT 1)`;
  const { rows: [d] } = await tx.query(
    `SELECT * FROM (${KINDS.map(mineTaken).join(' UNION ALL ')}) x ORDER BY x.proposed_at DESC, x.id DESC LIMIT 1`,
    [me, other, threadId]);
  return d ? { deal: deal(d), candidates: [] } : null;
}

/** Why a proposal is refused; each is an outcome of the door and wrote nothing. `declined_recently` is kept for a database before
 *  0445, whose doors refused the same person for a day after a «لا»; since 0445 no door answers it. The last three are a good's
 *  amount (0556, goods PT1c-b): more than is free of it, an amount for a good taken whole, an amount the unit cannot have. */
export type ProposeRefusal = 'unknown' | 'wanted' | 'not_live' | 'taker_gone' | 'blocked' | 'already_proposed' | 'declined_recently'
  | 'rate_limited' | 'stock_short' | 'whole_only' | 'bad_quantity';
export type ProposeOutcome = { outcome: 'proposed'; deal: Deal } | { outcome: ProposeRefusal };

/**
 * The owner proposes. `unknown` is ONE answer for: the ad is not the caller's or not there, the thread is not the caller's or not
 * there, and the person named never contacted THIS ad. The meters (ten an hour and thirty a day per owner, three a day per pair)
 * are the door's and are taken last, after every refusal that writes nothing.
 */
export async function proposeDeal(tx: Queryer, propertyId: string, threadId: string): Promise<ProposeOutcome> {
  return proposed(tx, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [propertyId, threadId]);
}

/** The publisher of a goods listing proposes (S-G, 0413): the same refusals, the same meters (shared with a property's). `quantity`
 *  is how much of the good the buyer took, in its unit (0556, goods PT1c-b); none is a whole take, as before it existed. */
export async function proposeGoodDeal(tx: Queryer, listingId: string, threadId: string, quantity?: number | null): Promise<ProposeOutcome> {
  return proposed(tx, 'SELECT outcome, deal_id FROM listing_deal_propose($1, $2, $3)', [listingId, threadId, quantity ?? null]);
}

async function proposed(tx: Queryer, door: string, args: unknown[]): Promise<ProposeOutcome> {
  const { rows: [r] } = await tx.query(door, args);
  if (r.outcome === 'proposed') {
    const d = await dealById(tx, String(r.deal_id));
    if (d) return { outcome: 'proposed', deal: d };
    throw new Error('a proposal the door made is not readable by its owner');
  }
  return { outcome: String(r.outcome) as ProposeRefusal };
}

export type AnswerOutcome =
  | { outcome: 'confirmed' | 'declined'; deal: Deal }
  /** The ad left the live set by time: the proposal is voided now (written) and the answer refused. */
  | { outcome: 'voided' }
  /** Already settled: confirmed, declined, withdrawn or voided. */
  | { outcome: 'not_open' }
  /**
   * A good's deal asked for more than the good has left (goods PT1c-a, 0555): another buyer took part of it while this proposal
   * was not counted (its buyer blocked or suspended). The proposal is voided now (written), the seller told, the answer refused.
   */
  | { outcome: 'stock_gone' }
  | { outcome: 'unknown' | 'blocked' };

/** The person named answers yes or no. Only they: the owner and a stranger get `unknown`, as for a deal that is not there. */
export async function answerDeal(tx: Queryer, dealId: string, accept: boolean): Promise<AnswerOutcome> {
  const o = await eitherDoor(tx, 'SELECT outcome FROM property_deal_answer($1, $2)', 'SELECT outcome FROM listing_deal_answer($1, $2)', [dealId, accept]);
  if (o === 'confirmed' || o === 'declined') {
    const d = await dealById(tx, dealId);
    if (d) return { outcome: o, deal: d };
    throw new Error('an answer the door made is not readable by its taker');
  }
  return { outcome: o as 'voided' | 'not_open' | 'stock_gone' | 'unknown' | 'blocked' };
}

export type WithdrawOutcome = { outcome: 'withdrawn'; deal: Deal } | { outcome: 'not_open' | 'unknown' };

/** The owner takes back an open proposal; the person named is told with a system notice. */
export async function withdrawDeal(tx: Queryer, dealId: string): Promise<WithdrawOutcome> {
  const o = await eitherDoor(tx, 'SELECT outcome FROM property_deal_withdraw($1)', 'SELECT outcome FROM listing_deal_withdraw($1)', [dealId]);
  if (o === 'withdrawn') {
    const d = await dealById(tx, dealId);
    if (d) return { outcome: 'withdrawn', deal: d };
    throw new Error('a withdrawal the door made is not readable by its owner');
  }
  return { outcome: o as 'not_open' | 'unknown' };
}

/**
 * A deal id names a property's deal or a good's (S-G2: /deals/:id/* serve both). The property's door is asked first; its `unknown` is
 * ONE answer for "not yours" and "not there" AND writes nothing, so the good's door is then asked the same question, and its answer,
 * `unknown` included, is the answer. A refusal of either door writes nothing, so asking twice changes nothing.
 */
export async function eitherDoor(tx: Queryer, propertyDoor: string, goodDoor: string, params: unknown[]): Promise<string> {
  const { rows: [p] } = await tx.query(propertyDoor, params);
  if (String(p.outcome) !== 'unknown') return String(p.outcome);
  const { rows: [g] } = await tx.query(goodDoor, params);
  return String(g.outcome);
}
