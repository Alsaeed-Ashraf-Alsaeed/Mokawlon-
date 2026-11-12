// منصة مقاولون — the property deal (S-A, migrations 0395/0396; owner, 10 Nov 2026). The owner of a LIVE, non-wanted property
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

export interface Deal {
  id: string;
  propertyId: string;
  /** The ad's title when it was proposed: a closed ad is no longer in the live view. */
  propertyTitle: string;
  state: DealState;
  /** Which side the CALLER is: the ad's owner who proposed, or the person named. */
  mine: 'owner' | 'taker';
  proposedAt: string;
  answeredAt: string | null;
  /** The live rating of this deal, as either party reads it; null when none (a taken-down one reads as none). */
  review: DealReview | null;
  /** Whether the CALLER may rate this deal now: only the person named, on a confirmed deal, nothing rated for the deal or the PAIR. */
  canRate: boolean;
}

/** An ad of the caller's that this thread's other party contacted and that can be proposed now. */
export interface DealCandidate { propertyId: string; title: string }

export interface ThreadDeal {
  /** The pair's open proposal if there is one, else its newest deal; null when they have none. */
  deal: Deal | null;
  /**
   * The caller's ads the other party contacted, live, not wanted, with no open proposal and none THIS person declined in the last day
   * (the door's declined_recently: the strip does not offer what the door will refuse): at most five, newest contact first.
   */
  candidates: DealCandidate[];
}

const iso = (v: unknown): string => new Date(v as string).toISOString();

// `review` is read through row security AND an explicit `deleted_at IS NULL` (a taken-down rating is not shown to anybody on a deal: row
// security alone lets a LISTED moderator who owns the deal read it once the code gate is open, 0403); `can_rate` through the button's
// question (property_review_can_write, 0402/0406), which also sees a taken-down rating: it is the door's own rule.
const DEAL_COLUMNS = `d.id, d.property_id, d.property_title, d.proposed_at, d.answered_at,
        (d.owner_id = app_account_id()) AS is_owner,
        CASE WHEN d.state = 'proposed' AND NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = d.property_id)
             THEN 'voided' ELSE d.state::text END AS state,
        (SELECT jsonb_build_object('id', r.id, 'rate', r.rate, 'body', r.body, 'writtenAt', r.written_at,
                                   'reply', r.reply, 'repliedAt', r.replied_at)
           FROM property_reviews r WHERE r.deal_id = d.id AND r.deleted_at IS NULL) AS review,
        property_review_can_write(d.id) AS can_rate`;

const dealReview = (v: unknown): DealReview | null => {
  if (v === null || v === undefined) return null;
  const r = v as Record<string, unknown>;
  return {
    id: String(r.id), rate: Number(r.rate), body: String(r.body ?? ''), writtenAt: iso(r.writtenAt),
    reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
    repliedAt: r.repliedAt === null || r.repliedAt === undefined ? null : iso(r.repliedAt),
  };
};

const deal = (r: Record<string, unknown>): Deal => ({
  id: String(r.id),
  propertyId: String(r.property_id),
  propertyTitle: String(r.property_title),
  state: String(r.state) as DealState,
  mine: r.is_owner === true ? 'owner' : 'taker',
  proposedAt: iso(r.proposed_at),
  answeredAt: r.answered_at === null || r.answered_at === undefined ? null : iso(r.answered_at),
  review: dealReview(r.review),
  canRate: r.can_rate === true,
});

/** One deal as its parties read it (row security: anybody else gets null, one answer for not-yours and not-there). */
export async function dealById(tx: Queryer, id: string): Promise<Deal | null> {
  const { rows: [r] } = await tx.query(`SELECT ${DEAL_COLUMNS} FROM property_deals d WHERE d.id = $1`, [id]);
  return r ? deal(r) : null;
}

/**
 * What the chat strip needs about this thread, or null when the caller is not a party to an OPEN thread (a blocked pair's thread is
 * closed on every surface, as chat.ts has it). Two bounded index reads: the pair's newest deals either way round
 * (`property_deals_pair`, two probes of at most two rows) and, for the caller as owner, the contacts of their own ads by this person
 * (`advert_contacts_pair`, five rows).
 */
export async function threadDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  const { rows: [t] } = await tx.query(
    'SELECT t.party_low, t.party_high, app_account_id() AS me FROM chat_threads_open t WHERE t.id = $1', [threadId]);
  if (!t) return blockedTakerDeal(tx, threadId);
  const me = String(t.me);
  const other = String(t.party_low) === me ? String(t.party_high) : String(t.party_low);
  const { rows: [d] } = await tx.query(
    `SELECT ${DEAL_COLUMNS}
       FROM (
         (SELECT * FROM property_deals WHERE owner_id = $1 AND taker_id = $2 ORDER BY proposed_at DESC, id DESC LIMIT 2)
         UNION ALL
         (SELECT * FROM property_deals WHERE owner_id = $2 AND taker_id = $1 ORDER BY proposed_at DESC, id DESC LIMIT 2)
       ) d
      ORDER BY (d.state = 'proposed') DESC, d.proposed_at DESC, d.id DESC
      LIMIT 1`, [me, other]);
  const { rows: cands } = await tx.query(
    `SELECT l.id AS property_id, l.title
       FROM advert_contacts c JOIN properties_live l ON l.id = c.advert_id
      WHERE c.kind = 'property' AND c.owner_id = $1 AND c.other_id = $2 AND l.offer_group <> 'wanted'
        AND NOT EXISTS (SELECT 1 FROM property_deals o WHERE o.property_id = l.id AND o.state = 'proposed')
        AND NOT EXISTS (SELECT 1 FROM property_deals x
                         WHERE x.property_id = l.id AND x.taker_id = $2 AND x.state = 'declined'
                           AND x.answered_at > now() - interval '24 hours')
      ORDER BY c.first_at DESC, c.advert_id DESC
      LIMIT 5`, [me, other]);
  return {
    deal: d ? deal(d) : null,
    candidates: cands.map((r) => ({ propertyId: String(r.property_id), title: String(r.title) })),
  };
}

/**
 * A BLOCKED pair's thread is taken out of `chat_threads_open`, so the strip's usual read finds nothing. The person who TOOK the property
 * must still be able to rate its publisher (the owner, 12 Nov 2026: a block buys silence, not a better rating; the door
 * property_review_write rates through a block on purpose). So when the open view has no such thread, and the caller is a party of the
 * thread itself (`chat_threads` is read under the caller's row security), the answer is the caller's own CONFIRMED deal as the taker and
 * nothing else: no proposed, declined or withdrawn deal, no candidates, and nothing at all for the publisher, whose side of a block
 * stays shut. The caller already knows everything in it: it is their own deal.
 */
async function blockedTakerDeal(tx: Queryer, threadId: string): Promise<ThreadDeal | null> {
  const { rows: [t] } = await tx.query(
    'SELECT t.party_low, t.party_high, app_account_id() AS me FROM chat_threads t WHERE t.id = $1', [threadId]);
  if (!t) return null;
  const me = String(t.me);
  const other = String(t.party_low) === me ? String(t.party_high) : String(t.party_low);
  const { rows: [d] } = await tx.query(
    `SELECT ${DEAL_COLUMNS}
       FROM property_deals d
      WHERE d.owner_id = $2 AND d.taker_id = $1 AND d.state = 'confirmed'
      ORDER BY d.proposed_at DESC, d.id DESC
      LIMIT 1`, [me, other]);
  return d ? { deal: deal(d), candidates: [] } : null;
}

/** Why a proposal is refused; each is an outcome of the door and wrote nothing. */
export type ProposeRefusal = 'unknown' | 'wanted' | 'not_live' | 'taker_gone' | 'blocked' | 'already_proposed' | 'declined_recently'
  | 'rate_limited';
export type ProposeOutcome = { outcome: 'proposed'; deal: Deal } | { outcome: ProposeRefusal };

/**
 * The owner proposes. `unknown` is ONE answer for: the ad is not the caller's or not there, the thread is not the caller's or not
 * there, and the person named never contacted THIS ad. The meters (ten an hour and thirty a day per owner, three a day per pair)
 * are the door's and are taken last, after every refusal that writes nothing.
 */
export async function proposeDeal(tx: Queryer, propertyId: string, threadId: string): Promise<ProposeOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [propertyId, threadId]);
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
  | { outcome: 'unknown' | 'blocked' };

/** The person named answers yes or no. Only they: the owner and a stranger get `unknown`, as for a deal that is not there. */
export async function answerDeal(tx: Queryer, dealId: string, accept: boolean): Promise<AnswerOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM property_deal_answer($1, $2)', [dealId, accept]);
  const o = String(r.outcome);
  if (o === 'confirmed' || o === 'declined') {
    const d = await dealById(tx, dealId);
    if (d) return { outcome: o, deal: d };
    throw new Error('an answer the door made is not readable by its taker');
  }
  return { outcome: o as 'voided' | 'not_open' | 'unknown' | 'blocked' };
}

export type WithdrawOutcome = { outcome: 'withdrawn'; deal: Deal } | { outcome: 'not_open' | 'unknown' };

/** The owner takes back an open proposal; the person named is told with a system notice. */
export async function withdrawDeal(tx: Queryer, dealId: string): Promise<WithdrawOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM property_deal_withdraw($1)', [dealId]);
  const o = String(r.outcome);
  if (o === 'withdrawn') {
    const d = await dealById(tx, dealId);
    if (d) return { outcome: 'withdrawn', deal: d };
    throw new Error('a withdrawal the door made is not readable by its owner');
  }
  return { outcome: o as 'not_open' | 'unknown' };
}
