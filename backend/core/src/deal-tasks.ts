// منصة مقاولون — S-H: what a deal still asks of the caller, for the banner the app keeps on top until it is done (owner, 12 Nov 2026).
//
// «when two parties are working on a property a button on the chat appears: did you sell this property; when one party presses, the
// other gets a notification AND a banner on the top that should be always there for the other party to tell them to accept or refuse
// and to rate, because the other party may lose the action, as this action is important».
//
// The one who is ASKED is always the person named in a deal (the taker; the buyer, when goods deals come in S-G): the publisher
// proposes and is then waiting, and is never asked to rate. So this is the caller's deals AS THE PERSON NAMED, in two lists:
//   toAnswer  a proposal still open (`proposed`) on an ad still live, in a thread no block has closed — exactly the proposals the answer
//             door (property_deal_answer) would take, so a tap never lands on `voided` or `blocked`. A proposal whose ad left the
//             live set by time is voided by the reads (deals.ts) and is not asked of anybody. `at` is when it was proposed.
//   toRate    a confirmed deal the caller may still rate — the button's own question, property_review_can_write (0402/0406: the person
//             named, confirmed, nothing rated for the PROPERTY, a taken-down rating included), so the banner and the rate card never
//             disagree. A BLOCK DOES NOT REMOVE IT (the owner: a blocked taker still rates; the strip reads its deal through
//             blockedRaterDeal). Each kind's is asked of its RATER (0568 for a good, 0570 for a property): its taker, or a wanted post's customer. A PUBLISHER WHO LEFT IS STILL ASKED FOR (the owner, 16 Nov 2026, «a»: an account that has left can still
//             be rated, and is told nothing): the door takes it, so the banner asks it; this read once left out a publisher who was
//             not live, and the strip and the door disagreed with it (the rating walk, 16 Nov). `at` is when it was confirmed.
// Both lists are ALWAYS present (empty is []), newest deal first, at most ten each: one probe apiece of the state's own partial index
// (`property_deals_taker_proposed`, 0410, and `property_deals_rater_confirmed`, 0570; for a good, `listing_deals_taker_proposed`, 0426,
// and `listing_deals_rater_confirmed`, 0568), which
// holds only the deals that ask something. S-G2: a good's deal (listing_deals, 0413) asks the same two questions, with its own door
// and question (listing_review_can_write; the banner's own since 0558, listing_review_asks: once per good of each buyer, on the newest of
// their deals on it that may still be rated); each list is the newest ten across both kinds. The thread is the one the deal is shown in (chat.ts's
// dealThreadSql, 0436: the pair's thread about that advert), for the app to open; the rating needs only `dealId` (POST /api/v1/deals/:id/review). Nothing about the publisher is sent
// beyond the ad's title the caller already saw: no account id, no name, no phone.
import type { Queryer } from './properties.ts';
import { dealThreadSql } from './chat.ts';

/** What a task is about: a property's deal or a good's (S-G2). */
export const DEAL_TASK_KINDS = ['property', 'good'] as const;
export type DealTaskKind = typeof DEAL_TASK_KINDS[number];

export interface DealTask {
  dealId: string;
  kind: DealTaskKind;
  /** The ad's title when it was proposed; never empty. */
  title: string;
  /** The chat thread the deal is shown in: the pair's thread about its advert (chat.ts's dealThreadSql, 0436). */
  threadId: string;
  /** toAnswer: when it was proposed; toRate: when it was confirmed. */
  at: string;
  /** A good's task (goods PT1c-c): how much the deal takes, in the unit it was proposed in (0556); null for the whole good. Absent
   *  for a property. */
  goodQuantity?: number | null;
  goodUnitKey?: string | null;
  goodUnitRaw?: string | null;
  /** A good's task (goods B10, the rent half, RT2): whether the deal was a RENTAL (0561's listing_deals.offer_group), for the banner
   *  to ask «هل استأجرت السلعة؟». Absent for a property. */
  goodRent?: boolean;
  /** A good's task (goods B10, the wanted half, 0568): whether the deal was a WANTED post's (the deal's own copy of its mode): the
   *  supplier is asked «هل لبّيت هذا الطلب؟», and the customer asked to rate the supplier who met it. Absent for a property. */
  goodWanted?: boolean;
  /** A property's task (0570): whether the deal was a WANTED post's (property_deals.offer_group, the deal's own copy): the person who
   *  met it is asked «هل لبّيت هذا الطلب؟», and the customer asked to rate that person. Absent for a good. */
  propertyWanted?: boolean;
}

export interface DealTasks {
  toAnswer: DealTask[];
  toRate: DealTask[];
}

export const DEAL_TASKS_EACH = 10;
/** What a task is titled when its deal's title is blank: a property's, and a good's (S-G2). */
export const NO_TITLE = 'عقار';
export const NO_GOOD_TITLE = 'سلعة';

const task = (r: Record<string, unknown>): DealTask => {
  const kind: DealTaskKind = r.kind === 'good' ? 'good' : 'property';
  return {
    dealId: String(r.id),
    kind,
    title: typeof r.title === 'string' && r.title !== '' ? r.title : kind === 'good' ? NO_GOOD_TITLE : NO_TITLE,
    threadId: String(r.thread_id),
    at: new Date(r.at as string).toISOString(),
    ...(kind === 'good'
      ? {
        goodQuantity: r.quantity === null || r.quantity === undefined ? null : Number(r.quantity),
        goodUnitKey: r.unit_key === null || r.unit_key === undefined ? null : String(r.unit_key),
        goodUnitRaw: r.unit_raw === null || r.unit_raw === undefined ? null : String(r.unit_raw),
        goodRent: r.rent === true,
        goodWanted: r.wanted === true,
      }
      : { propertyWanted: r.wanted === true }),
  };
};

/** One kind's branch: its deal table, the advert it names, the live view that advert must be in, and its rating question. */
const KINDS = [
  { kind: 'property', deals: 'property_deals', advert: 'property_id', title: 'property_title', live: 'properties_live', canRate: 'property_review_can_write(d.id)', thread: 'property',
    // 0570 (wanted properties): rated by its RATER (rater_id: its taker, or a wanted post's customer), on property_deals_rater_confirmed;
    // whether it was a wanted post's (the deal's own copy of its mode), for the banner's words.
    rater: 'rater_id', amount: `NULL::numeric AS quantity, NULL::text AS unit_key, NULL::text AS unit_raw, NULL::boolean AS rent, d.offer_group = 'wanted' AS wanted` },
  // A good's amount (goods PT1c-c): the deal's own quantity and unit (0556), for the banner to say how much it asks about.
  // 0558 (goods PT1d): a good asks once of each buyer, on the newest of their deals on it that may still be rated (listing_review_asks:
  // the button's question, listing_review_can_write, and that); a rental asks on each deal. The strip keeps the button's question.
  // goods RT2: whether the deal was a rental (0561, the deal's own copy of its good's mode), for the banner's words.
  // 0568 (goods B10, the wanted half): a good's deal is rated by its RATER (rater_id: its taker, or a wanted post's customer), so the
  // «to rate» list asks by rater, on listing_deals_rater_confirmed; a property's too, since 0570.
  { kind: 'good', deals: 'listing_deals', advert: 'listing_id', title: 'listing_title', live: 'listings_live', canRate: 'listing_review_asks(d.id)', thread: 'listing',
    rater: 'rater_id', amount: `d.quantity, d.unit_key, d.unit_raw, d.offer_group = 'rent' AS rent, d.offer_group = 'wanted' AS wanted` },
] as const;

/** The thread deal `d` of one kind is shown in (chat.ts's one rule, which the strip and «عقاراتي» read too). */
const threadOf = (k: typeof KINDS[number]): string =>
  dealThreadSql('LEAST(d.owner_id, d.taker_id)', 'GREATEST(d.owner_id, d.taker_id)', k.thread, `d.${k.advert}`);

/**
 * The caller's two lists, each the newest ten across both kinds (S-G2: a good's deal asks the same two questions). Each kind is
 * its own branch, bounded and ordered by its own partial index (0410 for a property, 0426 for a good), and the union is cut to
 * ten again. Signed-in callers only (the route's guard); a caller named in no deal gets two empty lists.
 */
export async function myDealTasks(tx: Queryer): Promise<DealTasks> {
  const answer = KINDS.map((k) => `(SELECT d.id, '${k.kind}' AS kind, nullif(app_trim(d.${k.title}), '') AS title, t.id AS thread_id,
           d.proposed_at AS at, d.proposed_at AS sort_at, ${k.amount}
      FROM ${k.deals} d
      JOIN chat_threads_open t ON t.id = ${threadOf(k)}
     WHERE d.taker_id = app_account_id() AND d.state = 'proposed'
       AND EXISTS (SELECT 1 FROM ${k.live} l WHERE l.id = d.${k.advert})
     ORDER BY d.proposed_at DESC, d.id DESC
     LIMIT $1)`);
  const rate = KINDS.map((k) => `(SELECT d.id, '${k.kind}' AS kind, nullif(app_trim(d.${k.title}), '') AS title, t.id AS thread_id,
           d.answered_at AS at, d.proposed_at AS sort_at, ${k.amount}
      FROM ${k.deals} d
      JOIN chat_threads t ON t.id = ${threadOf(k)}
     WHERE d.${k.rater} = app_account_id() AND d.state = 'confirmed'
       AND ${k.canRate}
     ORDER BY d.proposed_at DESC, d.id DESC
     LIMIT $1)`);
  const { rows: a } = await tx.query(`SELECT x.id, x.kind, x.title, x.thread_id, x.at, x.quantity, x.unit_key, x.unit_raw, x.rent, x.wanted FROM (${answer.join(' UNION ALL ')}) x
    ORDER BY x.sort_at DESC, x.id DESC LIMIT $1`, [DEAL_TASKS_EACH]);
  const { rows: r } = await tx.query(`SELECT x.id, x.kind, x.title, x.thread_id, x.at, x.quantity, x.unit_key, x.unit_raw, x.rent, x.wanted FROM (${rate.join(' UNION ALL ')}) x
    ORDER BY x.sort_at DESC, x.id DESC LIMIT $1`, [DEAL_TASKS_EACH]);
  return { toAnswer: a.map(task), toRate: r.map(task) };
}
