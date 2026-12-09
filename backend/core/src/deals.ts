// منصة مقاولون — the property deal (S-A, migrations 0395/0396; owner, 10 Nov 2026), and the goods deal beside it (S-G, 0413; owner, 12 Nov
// 2026: «goods too … like property»): one Deal shape with a `kind`, one strip read, one set of /deals/:id doors for both. The owner of a LIVE property
// proposes «تم الاتفاق مع فلان» to a person who contacted THAT ad through the app; only the person named, by «نعم، أخذت العقار»,
// closes the ad and opens one rating of the owner (S-B). contract-deal-rating-profile.md v2.2 is the design. A WANTED property (0570,
// the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods»): its customer asks the person who met it, whose yes closes the
// post for good, and the customer rates that person (property_deals.rater_id), as a wanted good's (0568).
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
  /** A property's deal (0570): whether it was a WANTED post's when it was proposed (property_deals.offer_group, the deal's own copy,
   *  so a later change of the post does not change it): its owner is the customer who asks, its taker the person who met the need,
   *  and the customer rates that person (property_deals.rater_id). Absent for a good. */
  propertyWanted?: boolean;
  /** A good's deal: the listing, and its title when it was proposed (a sold listing is no longer in the live view). Absent for a property. */
  goodId?: string;
  goodTitle?: string;
  /** A good's deal (goods PT1c-c): how much of it the deal takes, in the unit it was proposed in (0556 copies the good's unit onto
   *  the deal); null for a deal that takes the whole good (every deal before 0556, and a good taken whole). Absent for a property. */
  goodQuantity?: number | null;
  goodUnitKey?: string | null;
  goodUnitRaw?: string | null;
  /** A good's CONFIRMED deal: what the good had left after it (0555's left_after; 0 when it took the rest). Null otherwise. */
  goodLeft?: number | null;
  /** A good's deal: whether its «نعم» closes (or closed) the good. Confirmed: it left nothing. Open: it takes the whole good, or
   *  exactly what the live good has. Any other state: it took no amount. Absent for a property. */
  goodCloses?: boolean;
  /** A good's deal (goods B10, the rent half, RT2): whether it was a RENTAL when it was proposed (0561's listing_deals.offer_group, the
   *  deal's own copy, so a later edit of the good does not change it), for the strip to say «استئجار» where a sale says «أخذ». Absent
   *  for a property. */
  goodRent?: boolean;
  /** A good's deal (goods B10, the wanted half, 0568): whether it was a WANTED post's when it was proposed (the deal's own copy of its
   *  mode, as goodRent): its owner is the customer who asks, its taker the supplier who met the need, and the customer rates the
   *  supplier (listing_deals.rater_id). Absent for a property. */
  goodWanted?: boolean;
  state: DealState;
  /** Which side the CALLER is: the advert's owner who proposed, or the person named. */
  mine: 'owner' | 'taker';
  proposedAt: string;
  answeredAt: string | null;
  /** The live rating of this deal, as either party reads it; null when none (a taken-down one reads as none). */
  review: DealReview | null;
  /** Whether the CALLER may rate this deal now: only its rater (the person named; on a wanted post its customer), on a confirmed deal,
   *  nothing rated for the property or the good. */
  canRate: boolean;
}

/** An advert of the caller's that this thread's other party contacted and that can be proposed now. A good also says what the
 *  seller's dialog needs to ask how much was taken (goods PT1c-c; the dialog is PT2):
 *    wholeOnly    the good closes whole at a deal (listing_takes_in_part false: not for sale, no amount, or no unit), as before 0556;
 *    free         a good taken in parts: how much of it no open proposal holds (listing_free, the propose door's own number); null
 *                 for a good taken whole;
 *    quantity     a good taken in parts: how much of it the ad has now (listings.quantity), so the dialog can say whether the amount
 *                 is all of it (its yes closes the ad) and what is left; null for a good taken whole (goods PT2a);
 *    unitKey, unitRaw, decimals   the good's unit, its written word, and the places an amount of it may have (listing_units: 0
 *                 for a counted unit, 3 for a measured one; null for a unit not in the list);
 *    priceClears  a part take of it clears its price to «السعر عند الطلب» (0555's rule: a total, unstated or unit-less price, or one
 *                 in words); false for a good taken whole;
 *    priceIsText  its price is written in words;
 *    rent         it is on offer for RENT (goods B10, RT2): the seller's dialog asks «تأكيد استئجار السلعة».
 *    wanted       it is a WANTED post (goods B10, the wanted half, 0568), the caller its customer: the dialog asks whether this person
 *                 met the need, and their yes closes the post for good. Taken whole (wholeOnly).
 *  A property says only the last: `wanted` (0570), the same question for a wanted property. */
export type DealCandidate = { kind: 'property'; propertyId: string; title: string; wanted: boolean } | {
  kind: 'good'; goodId: string; title: string; wholeOnly: boolean; free: number | null; quantity: number | null; unitKey: string | null;
  unitRaw: string | null; decimals: number | null; priceClears: boolean; priceIsText: boolean; rent: boolean; wanted: boolean;
};

export interface ThreadDeal {
  /** The open proposal shown in THIS thread if there is one (either kind), else its newest deal; null when it shows none. A deal is
   *  shown in the thread `dealThreadSql` names for it (0436): the pair's thread about its advert, so a property's chat shows that
   *  property's deal alone. */
  deal: Deal | null;
  /**
   * The caller's adverts (properties and goods) the other party contacted, whose deal THIS thread would show (`dealThreadSql`; an
   * advert's own thread offers that advert alone), live (a wanted post too, since 0568 for a good and 0570 for a property: its
   * customer asks the person who met it), with no open proposal: at most five across both kinds, newest
   * contact first. A good taken in parts (0556) is offered while some of it is free and THIS pair has no open proposal on it, as its
   * door proposes it then; one taken whole, as a property, while nobody's proposal is open on it.
   * One THIS person declined is offered again at once, as the door proposes it again at once (0445, owner 13 Nov 2026:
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
 * What the strip's candidates read beyond the advert, per kind (goods PT1c-c), over the live advert `l`: the columns (the same names
 * and types for both kinds, so the two branches UNION), a join, and when the advert can be proposed now.
 *   property: nothing more; proposed while nobody's proposal is open on it.
 *   good: whether it is taken in parts (listing_takes_in_part, 0556, the propose door's own rule), what is free of it (listing_free,
 *         the door's own number: the caller is its seller, the only one it answers), its unit and the places an amount of it may
 *         have, and the price rules a part take reads (0555). Taken in parts: proposed while some of it is free and THIS pair has no
 *         open proposal on it (the door refuses the pair's second, and an amount over what is free). Taken whole: as a property.
 */
const OFFER_EXTRA: Record<DealKind, { columns: string; join: string; open: string; offered: string }> = {
  property: {
    columns: `NULL::boolean AS part, NULL::numeric AS free, NULL::numeric AS stock, NULL::text AS unit_key, NULL::text AS unit_raw,
           NULL::smallint AS decimals,
           NULL::boolean AS price_clears, NULL::boolean AS price_is_text, NULL::boolean AS rent, l.offer_group = 'wanted' AS wanted`,
    join: '',
    open: `NOT EXISTS (SELECT 1 FROM property_deals o WHERE o.property_id = l.id AND o.state = 'proposed')`,
    // 0570 (wanted properties): every live property, a wanted post too: its customer asks the person who met it (one open request
    // per post, as `open` says).
    offered: 'true',
  },
  good: {
    columns: `p.part, CASE WHEN p.part THEN listing_free(l.id) END AS free, CASE WHEN p.part THEN l.quantity END AS stock,
           l.unit_key, nullif(l.unit_raw, '') AS unit_raw,
           (SELECT u.decimals FROM listing_units u WHERE u.key = l.unit_key) AS decimals,
           coalesce(p.part AND (coalesce(l.price > 0 AND (l.price_unit IS NULL OR l.price_unit IN ('total', 'unstated')), false)
                                OR l.price_text <> ''), false) AS price_clears,
           coalesce(l.price_text <> '', false) AS price_is_text,
           l.offer_group = 'rent' AS rent, l.offer_group = 'wanted' AS wanted`,
    join: `CROSS JOIN LATERAL (SELECT listing_takes_in_part(l.offer_group, l.quantity, l.unit_key, l.unit_raw) AS part) p`,
    open: `CASE WHEN p.part
                THEN listing_free(l.id) > 0
                     AND NOT EXISTS (SELECT 1 FROM listing_deals o WHERE o.listing_id = l.id AND o.taker_id = $2 AND o.state = 'proposed')
                ELSE NOT EXISTS (SELECT 1 FROM listing_deals o WHERE o.listing_id = l.id AND o.state = 'proposed') END`,
    // 0568 (goods B10, the wanted half): every live good, a wanted post too: its customer asks the supplier who met it (taken whole,
    // so one open request per post, as `open` says for any good taken whole).
    offered: 'true',
  },
};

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

/**
 * Whether a good's deal (row aliased `a`) closes the good at its «نعم», as SQL (goods PT1c-c). CONFIRMED: it left nothing (0555's
 * left_after; a deal confirmed before 0555 has none and closed the good). OPEN: it takes the whole good (no amount), or exactly what
 * the live good has: the answer door closes at exactly that and refuses more (`stock_gone`, 0555), and the propose door's notice
 * says «يُغلق الإعلان» at exactly that (0556). A proposal whose good left the live set, and a deal in any other state: it closes
 * when it took no amount (a whole take).
 */
const goodClosesSql = (a: string): string =>
  `CASE ${a}.state
     WHEN 'confirmed' THEN coalesce(${a}.left_after = 0, true)
     WHEN 'proposed' THEN coalesce(${a}.quantity = (SELECT g.quantity FROM listings_live g WHERE g.id = ${a}.listing_id), ${a}.quantity IS NULL)
     ELSE ${a}.quantity IS NULL END`;

// What both parties read about a deal, from one kind's table aliased `d`. `state` as the reader sees it (dealStateSql). `review` the
// deal's one live rating (a taken-down one reads as none: row security alone lets a LISTED moderator who owns the deal read it once the
// code gate is open, 0403); `can_rate` through the button's question (property_review_can_write 0402/0406, listing_review_can_write
// 0413), which also sees a taken-down rating: it is the door's own rule. A good's amount (goods PT1c-c): the deal's quantity and
// unit (0556), what it left (0555), and whether its «نعم» closes the good (goodClosesSql); NULLs for a property, so the two kinds'
// rows still UNION.
const dealColumns = (k: DealKind): string => {
  const t = SIDES[k];
  const amount = k === 'good'
    ? `d.quantity AS good_quantity, d.unit_key AS good_unit_key, d.unit_raw AS good_unit_raw, d.left_after AS good_left,
        ${goodClosesSql('d')} AS good_closes, d.offer_group = 'rent' AS good_rent, d.offer_group = 'wanted' AS good_wanted,
        NULL::boolean AS property_wanted`
    : `NULL::numeric AS good_quantity, NULL::text AS good_unit_key, NULL::text AS good_unit_raw, NULL::numeric AS good_left,
        NULL::boolean AS good_closes, NULL::boolean AS good_rent, NULL::boolean AS good_wanted,
        d.offer_group = 'wanted' AS property_wanted`;
  return `'${k}' AS kind, d.id, d.${t.advert} AS advert_id, d.${t.title} AS advert_title, d.proposed_at, d.answered_at,
        (d.owner_id = app_account_id()) AS is_owner,
        ${amount},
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

/** A numeric column as a number (the driver answers numeric as text), or null. */
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const textOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const deal = (r: Record<string, unknown>): Deal => {
  const kind: DealKind = r.kind === 'good' ? 'good' : 'property';
  return {
    id: String(r.id),
    kind,
    ...(kind === 'good'
      ? {
        goodId: String(r.advert_id), goodTitle: String(r.advert_title),
        goodQuantity: numOrNull(r.good_quantity), goodUnitKey: textOrNull(r.good_unit_key), goodUnitRaw: textOrNull(r.good_unit_raw),
        goodLeft: numOrNull(r.good_left), goodCloses: r.good_closes === true, goodRent: r.good_rent === true,
        goodWanted: r.good_wanted === true,
      }
      : { propertyId: String(r.advert_id), propertyTitle: String(r.advert_title), propertyWanted: r.property_wanted === true }),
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
 * A good taken in parts adds, per contacted good, listing_free and the pair's own open proposal (both over the open proposals'
 * partial index, `listing_deals_one_open_per_taker`) and one key read of `listing_units`; a deal's goodCloses, one key read of the
 * live good (goods PT1c-c).
 */
export async function threadDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  // `other_live` is the propose doors' own question about the person they would name (account_is_live: not deleted, not suspended).
  const { rows: [t] } = await tx.query(
    `SELECT t.party_low, t.party_high, app_account_id() AS me,
            account_is_live(CASE WHEN t.party_low = app_account_id() THEN t.party_high ELSE t.party_low END) AS other_live
       FROM chat_threads_open t WHERE t.id = $1`, [threadId]);
  if (!t) return blockedRaterDeal(tx, threadId);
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
  const offer = (k: DealKind) => `(SELECT '${k}' AS kind, l.id AS advert_id, l.title, c.first_at, ${OFFER_EXTRA[k].columns}
       FROM advert_contacts c JOIN ${SIDES[k].live} l ON l.id = c.advert_id ${OFFER_EXTRA[k].join}
      WHERE c.kind = '${SIDES[k].contact}' AND c.owner_id = $1 AND c.other_id = $2 AND ${OFFER_EXTRA[k].offered}
        AND ${OFFER_EXTRA[k].open}
        AND ${dealThreadSql('LEAST($1::uuid, $2::uuid)', 'GREATEST($1::uuid, $2::uuid)', SIDES[k].contact, 'l.id')} = $3
      ORDER BY c.first_at DESC, c.advert_id DESC
      LIMIT 5)`;
  const { rows: cands } = await tx.query(
    `SELECT * FROM (${KINDS.map(offer).join(' UNION ALL ')}) y ORDER BY y.first_at DESC, y.advert_id DESC LIMIT 5`,
    [me, other, threadId]);
  return {
    deal: d ? deal(d) : null,
    candidates: cands.map((r): DealCandidate => (r.kind === 'good'
      ? {
        kind: 'good', goodId: String(r.advert_id), title: String(r.title), wholeOnly: r.part !== true, free: numOrNull(r.free),
        quantity: numOrNull(r.stock), unitKey: textOrNull(r.unit_key), unitRaw: textOrNull(r.unit_raw), decimals: numOrNull(r.decimals),
        priceClears: r.price_clears === true, priceIsText: r.price_is_text === true, rent: r.rent === true, wanted: r.wanted === true,
      }
      : { kind: 'property', propertyId: String(r.advert_id), title: String(r.title), wanted: r.wanted === true })),
  };
}

/**
 * A BLOCKED pair's thread is taken out of `chat_threads_open`, so the strip's usual read finds nothing. A deal's RATER must still be
 * able to rate (the owner, 12 Nov 2026: a block buys silence, not a better rating; the doors property_review_write and
 * listing_review_write rate through a block on purpose): the person who TOOK the property or the good, who rates its publisher, and
 * on a wanted post its customer, who rates the person who met it (0568 for a good, 0570 for a property: the deal's rater_id). So
 * when the open view has no such thread, and the caller is a party of the thread itself (`chat_threads` is read under the caller's
 * row security), the answer is the caller's own newest CONFIRMED deal as its rater, of either kind, and nothing else: no proposed,
 * declined or withdrawn deal, no candidates, and nothing at all for the RATED (a publisher, or the supplier who met a wanted post),
 * whose side of a block stays shut. The caller already knows everything in it: it is their own deal. Only a deal shown in THIS
 * thread (`dealThreadSql`, which reads a closed thread too): a pair's other adverts answer in their own.
 */
const RATER_OF: Record<DealKind, string> = {
  // a property's by its rater (0570): a sale's, a rental's or a partnership's taker, a wanted post's customer; over
  // property_deals_rater_confirmed
  property: 'd.rater_id = $1 AND d.rated_id = $2',
  // a good's by its rater (0568): a sale's or a rental's taker, a wanted post's customer; over listing_deals_rater_confirmed
  good: 'd.rater_id = $1 AND d.rated_id = $2',
};
async function blockedRaterDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  const { rows: [t] } = await tx.query(
    'SELECT t.party_low, t.party_high, app_account_id() AS me FROM chat_threads t WHERE t.id = $1', [threadId]);
  if (!t) return null;
  const me = String(t.me);
  const other = String(t.party_low) === me ? String(t.party_high) : String(t.party_low);
  const mineToRate = (k: DealKind) => `(SELECT ${dealColumns(k)}
       FROM ${SIDES[k].deals} d
      WHERE ${RATER_OF[k]} AND d.state = 'confirmed' AND ${dealThreadOf(k, 'd')} = $3
      ORDER BY d.proposed_at DESC, d.id DESC
      LIMIT 1)`;
  const { rows: [d] } = await tx.query(
    `SELECT * FROM (${KINDS.map(mineToRate).join(' UNION ALL ')}) x ORDER BY x.proposed_at DESC, x.id DESC LIMIT 1`,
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
