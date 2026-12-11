// منصة مقاولون — the moderator's side of projects: the review queue (D20) and the
// decision (D21). Batch 36, migration 0264.
//
// The guard is the ROUTE's (`guards().elevated`) plus the `requests_board` policy's
// `OR app_is_moderator()` arm; the decision door re-checks `app_is_moderator()` inside its
// own transaction. Neither function here adds an owner filter — the queue is the one reader
// meant to see everybody's — so a caller who is not elevated sees nothing through the
// policy and is refused by the door, in that order.
import { historyPage, inOrder, type HistoryTab } from './queue-history.ts';
import type { Queryer } from './properties.ts';
import { moderationState } from './moderation-state.ts';
import { filterRequestSpecs, loadProjectCatalogue, loadScopeGroups } from './request-detail.ts';
import type { Catalogue } from './spec-filter.ts';

export interface QueuedRequest {
  id: string;
  slug: string;
  details: string;
  status: string;
  reviewNote: string;
  cityId: number | null;
  districtId: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number;
  budgetMax: number;
  isUrgent: boolean;
  tradeIds: number[];
  sitePhotos: string[];
  inspirationPhotos: string[];
  customerId: string;
  customerName: string;
  /** S-C3b (0432): the customer's picture, null when none; the queue's avatar opens their profile by customerId (by-account). */
  customerImageUrl: string | null;
  postedAt: string;
  updatedAt: string;
  /** 0511 (M9): when this project REPLACES a refused or taken-down one, what that one's refusal said (its `review_note`, '' when
   *  it carried no reason) and when (`reviewedAt`, null for a takedown no moderator's review wrote); null for every other
   *  project. Read through the link, one key read per card: the old project is deleted and in no tab. */
  previous: { reviewNote: string; reviewedAt: string | null } | null;
  /** Goods E2 (the G7 lesson): the customer's answers, as the open board publishes them the moment the moderator approves
   *  (`filterRequestSpecs`, «أخرى: …» and the free-text answers included). Before this the card carried none, and the project
   *  page the moderator opens reads the public door, which answers nothing for a project that is not published: the answers
   *  went public unread. */
  specs: Record<string, unknown>;
}

/** The row every view of the queue reads (requestQueue, requestHistory): its columns and joins, before the WHERE. */
const REQUEST_QUEUE_SELECT = `SELECT r.id, r.slug, r.details, r.status::text AS status, r.review_note, r.city_id,
            r.district_id, r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
            r.is_urgent, r.posted_at, r.updated_at, r.replaces IS NOT NULL AS is_replacement, r.specs,
            prev.review_note AS previous_note, prev.reviewed_at AS previous_reviewed_at, a.id AS customer_id, a.name AS customer_name, nullif(app_trim(a.image_url), '') AS customer_image,
            coalesce((SELECT array_agg(t.trade_id ORDER BY t.ordinal)
                        FROM request_trades t WHERE t.request_id = r.id), '{}') AS trade_ids,
            coalesce((SELECT array_agg(p.url ORDER BY p.ordinal) FROM request_photos p
                       WHERE p.request_id = r.id AND p.kind = 'site'), '{}') AS site_photos,
            coalesce((SELECT array_agg(p.url ORDER BY p.ordinal) FROM request_photos p
                       WHERE p.request_id = r.id AND p.kind = 'inspiration'), '{}') AS inspiration_photos
       FROM requests r JOIN accounts a ON a.id = r.customer_id
       LEFT JOIN requests prev ON prev.id = r.replaces`;
/** One queue row as the routes answer it. */
const queuedRequest = (cat: Catalogue, groups: Map<string, string>) => (r: Record<string, unknown>): QueuedRequest => ({
    id: String(r.id),
    slug: String(r.slug),
    details: String(r.details ?? ''),
    status: String(r.status),
    reviewNote: String(r.review_note ?? ''),
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    districtId: r.district_id === null || r.district_id === undefined ? null : Number(r.district_id),
    projectTypeKey: r.project_type_key === null || r.project_type_key === undefined ? null : String(r.project_type_key),
    contractScope: r.contract_scope === null || r.contract_scope === undefined ? null : String(r.contract_scope),
    budgetMin: Number(r.budget_min ?? 0),
    budgetMax: Number(r.budget_max ?? 0),
    isUrgent: r.is_urgent === true,
    tradeIds: ((r.trade_ids as number[] | null) ?? []).map(Number),
    sitePhotos: (r.site_photos as string[] | null) ?? [],
    inspirationPhotos: (r.inspiration_photos as string[] | null) ?? [],
    customerId: String(r.customer_id),
    customerName: String(r.customer_name ?? ''),
    customerImageUrl: r.customer_image === null || r.customer_image === undefined ? null : String(r.customer_image),
    postedAt: new Date(r.posted_at as string).toISOString(),
    updatedAt: new Date(r.updated_at as string).toISOString(),
    previous: r.is_replacement === true
      ? { reviewNote: String(r.previous_note ?? ''),
          reviewedAt: r.previous_reviewed_at === null || r.previous_reviewed_at === undefined
            ? null : new Date(r.previous_reviewed_at as string).toISOString() }
      : null,
    specs: filterRequestSpecs(cat, groups,
      r.project_type_key === null || r.project_type_key === undefined ? null : String(r.project_type_key),
      r.contract_scope === null || r.contract_scope === undefined ? null : String(r.contract_scope), r.specs),
  });

/**
 * D20. What is waiting. OLDEST FIRST — a queue a moderator works through, not a board
 * (H10). Withdrawn projects are in no queue: the door acts only on what the queue shows
 * (0243's lesson), and the same predicate is written in both.
 *
 * PENDING ONLY (0327). This order, oldest first and at most fifty rows, could not serve a history. The app's screen
 * also lists the rejected projects, so a moderator can revisit a refusal; that, and «المنشورة» and «الكل», newest first
 * and paged, is `requestHistory` below (G5, 0379).
 *
 * What the card carries is what the two admin screens show — the project as the customer
 * wrote it, the customer's name, and the previous rejection note. NOT the customer's phone:
 * neither screen needs a number to decide whether a project may be published.
 */
export async function requestQueue(
  tx: Queryer, opts: { limit?: number } = {},
): Promise<QueuedRequest[]> {
  const { rows } = await tx.query(
    `${REQUEST_QUEUE_SELECT}
      WHERE r.deleted_at IS NULL AND r.status = 'pending'
      ORDER BY r.posted_at, r.id
      LIMIT $1`,
    [Math.min(Math.max(opts.limit ?? 25, 1), 50)]);
  return rows.map(queuedRequest(await loadProjectCatalogue(tx), await loadScopeGroups(tx)));
}

/**
 * G5: requestQueue's history — «المنشورة», «المرفوضة» or «الكل», newest changed first, keyset-paged (queue-history.ts, 0379) —
 * the same row, so a moderator reads one card in every tab.
 */
export async function requestHistory(
  tx: Queryer, tab: HistoryTab, opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: QueuedRequest[]; nextCursor: string | null }> {
  const page = await historyPage(tx, 'requests', tab, opts);
  if (page.ids.length === 0) return { items: [], nextCursor: page.nextCursor };
  const { rows } = await tx.query(`${REQUEST_QUEUE_SELECT}
      WHERE r.id = ANY($1::uuid[])`, [page.ids]);
  return { items: inOrder(page.ids, rows).map(queuedRequest(await loadProjectCatalogue(tx), await loadScopeGroups(tx))),
           nextCursor: page.nextCursor };
}

export type RequestDecision = 'open' | 'rejected';
export type DecideRequestOutcome = { outcome: 'decided'; announced: number } | { outcome: 'unknown' } | { outcome: 'note_required' };

/**
 * D21. The decision, and everything it sets off is the door's (0264): the customer is told,
 * and a first publication is announced to EVERY available, live contractor (0392): the best
 * twenty-five fits are told it suits their trade, all the others that it is new. `announced`
 * is how many were told, both tiers — the door's own return, since the app role
 * cannot read anybody else's notifications to count them — so the caller and the tests have
 * positive evidence the fan-out ran.
 *
 * `unknown` is "no project awaiting review here": not there, withdrawn, or already past
 * review (in progress, completed, closed). The route answers 404.
 *
 * `note_required` (0533, the lead 1 Dec 2026): refusing a project that was PUBLISHED cancels it (a moderator's cancel: its offers and visits end and everybody is
 * told), so the customer must be given the reason; an empty or missing note is refused before anything is written. The route answers 422, the existing code.
 */
export async function decideRequest(
  tx: Queryer, id: string, status: RequestDecision, note?: string | null, seen?: string,
): Promise<DecideRequestOutcome | { outcome: 'state_changed' }> {
  await tx.query('SAVEPOINT request_decision');
  try {
    // pwR5-Q3a: the press says what the moderator SAW. A project that moved since (a colleague decided it, it left review, a moderator cancelled it
    // (0533, MC-S2)) is refused before the door writes; his own earlier press that landed is answered as done. A project its customer withdrew is
    // «no row» to the helper and meets the door's 404. Inside the savepoint, as the door's own refusals are, and BEFORE request_review's
    // note_required, so a stale press with an empty note is 409 state_changed, never 422.
    // His own press that landed INCLUDES a refusal that cancelled a published project: the helper reads that cancel's mark beside `reviewed_by` and
    // `reviewed_at` (migration 0535), so the refusal sent again answers the door's own success below, `announced: 0` as the first answered (a refusal
    // announces nobody), and nothing is written. A colleague's refusal, a report's takedown and his own approval of what he cancelled are `changed`.
    if (seen !== undefined) {
      const held = await moderationState(tx, 'request', id, seen, { status });
      if (held === 'changed' || held === 'same') {
        await tx.query('RELEASE SAVEPOINT request_decision');
        return held === 'changed' ? { outcome: 'state_changed' } : { outcome: 'decided', announced: 0 };
      }
    }
    const { rows: [r] } = await tx.query(
      'SELECT request_review($1, $2::request_status, $3) AS announced', [id, status, note ?? null]);
    await tx.query('RELEASE SAVEPOINT request_decision');
    return { outcome: 'decided', announced: Number(r?.announced ?? 0) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_decision');
    const e = err as { constraint?: string } | null;
    if (e?.constraint === 'request_reviewable') return { outcome: 'unknown' };
    if (e?.constraint === 'note_required') return { outcome: 'note_required' };
    throw err;
  }
}
