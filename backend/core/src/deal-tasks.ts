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
//             blockedTakerDeal). It is left out while the publisher is not live (deleted, or suspended until they return): there is no
//             profile to rate. `at` is when it was confirmed.
// Both lists are ALWAYS present (empty is []), newest deal first, at most ten each: one probe apiece of the state's own partial index
// (`property_deals_taker_proposed`, `_confirmed`, 0410), which holds only the deals that ask something. The thread is the pair's one conversation (conversations are unique per
// pair), for the app to open; the rating needs only `dealId` (POST /api/v1/deals/:id/review). Nothing about the publisher is sent
// beyond the ad's title the caller already saw: no account id, no name, no phone.
import type { Queryer } from './properties.ts';

/** What a task is about. `good` arrives with S-G; until then every task is a property's. */
export const DEAL_TASK_KINDS = ['property', 'good'] as const;
export type DealTaskKind = typeof DEAL_TASK_KINDS[number];

export interface DealTask {
  dealId: string;
  kind: DealTaskKind;
  /** The ad's title when it was proposed; never empty. */
  title: string;
  /** The pair's chat thread. */
  threadId: string;
  /** toAnswer: when it was proposed; toRate: when it was confirmed. */
  at: string;
}

export interface DealTasks {
  toAnswer: DealTask[];
  toRate: DealTask[];
}

export const DEAL_TASKS_EACH = 10;
/** What a task is titled when its deal's title is blank. */
export const NO_TITLE = 'عقار';

const task = (r: Record<string, unknown>): DealTask => ({
  dealId: String(r.id),
  kind: 'property',
  title: typeof r.title === 'string' && r.title !== '' ? r.title : NO_TITLE,
  threadId: String(r.thread_id),
  at: new Date(r.at as string).toISOString(),
});

/** The caller's two lists. Signed-in callers only (the route's guard); a caller named in no deal gets two empty lists. */
export async function myDealTasks(tx: Queryer): Promise<DealTasks> {
  const { rows: answer } = await tx.query(
    `SELECT d.id, nullif(app_trim(d.property_title), '') AS title, t.id AS thread_id, d.proposed_at AS at
       FROM property_deals d
       JOIN chat_threads_open t ON t.party_low = LEAST(d.owner_id, d.taker_id) AND t.party_high = GREATEST(d.owner_id, d.taker_id)
      WHERE d.taker_id = app_account_id() AND d.state = 'proposed'
        AND EXISTS (SELECT 1 FROM properties_live l WHERE l.id = d.property_id)
      ORDER BY d.proposed_at DESC, d.id DESC
      LIMIT $1`, [DEAL_TASKS_EACH]);
  const { rows: rate } = await tx.query(
    `SELECT d.id, nullif(app_trim(d.property_title), '') AS title, t.id AS thread_id, d.answered_at AS at
       FROM property_deals d
       JOIN chat_threads t ON t.party_low = LEAST(d.owner_id, d.taker_id) AND t.party_high = GREATEST(d.owner_id, d.taker_id)
      WHERE d.taker_id = app_account_id() AND d.state = 'confirmed'
        AND account_is_live(d.owner_id) AND property_review_can_write(d.id)
      ORDER BY d.proposed_at DESC, d.id DESC
      LIMIT $1`, [DEAL_TASKS_EACH]);
  return { toAnswer: answer.map(task), toRate: rate.map(task) };
}
