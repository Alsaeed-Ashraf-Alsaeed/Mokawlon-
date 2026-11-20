// منصة مقاولون — G5: the history half of a moderator's four queues (listings, properties, sponsored adverts,
// requests): «المنشورة», «المرفوضة» and «الكل», newest changed first, keyset on (updated_at, id). The pending half keeps
// each queue's own order (oldest first, unpaged, 0327), which is no history.
//
// PAGINATE, THEN DECORATE (batch 45): the page's ids come from the table alone, and only those rows are decorated by
// the queue's own read. EACH TAB HAS ITS OWN INDEX (0379), and that is not a choice: under row security an enum's `=`
// is not leakproof, so a status reaches an index only by proving a partial index's predicate — which a literal does
// and a parameter cannot (0327; api/test/admin-lists.db.test.ts plans every tab as the app). So «المنشورة» and
// «المرفوضة» write their status into the SQL as a literal, from this file's own table, never a caller's text, and
// «الكل» reads the whole-table history index, which names no status.
//
// «المكتملة» (0425; owner, 12 Nov 2026: «the admin gets the closed or sold properties as published … add completed section»): on the
// two queues whose adverts have a deal, an approved advert whose deal is done (a property 'closed', a good 'sold') is filed there and
// no longer under «المنشورة». Its own partial index proves it, as above, from the literals TABLES holds. The sponsored adverts and the
// projects have no such tab; asked of them it is a programming error, thrown, and their routes' schemas never offer it.
//
// «المنشورة» NAMES THE DEALS STILL OPEN, never «not the done one» (0492). Under row security an enum's `<>` is estimated from
// the distinct count alone, and while every deal is open (one distinct value) `deal_status <> 'closed'` is estimated at no
// rows: the published index then looked free to every board reading the table, and G1 and H1 walked it whenever a filter
// narrowed them. The open states as an equality list (as the boards' views write them, 0207) are the same rows, because
// the enum has exactly the open ones and the done one; api/test/admin-completed-tab.db.test.ts holds both enums to that.
import type { Queryer } from './properties.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';

export const QUEUE_TABS = ['pending', 'published', 'completed', 'rejected', 'all'] as const;
export type QueueTab = typeof QUEUE_TABS[number];
export type HistoryTab = Exclude<QueueTab, 'pending'>;
/** The tabs of a queue whose adverts have no deal (sponsored adverts, projects). */
export const QUEUE_TABS_WITHOUT_DEAL = ['pending', 'published', 'rejected', 'all'] as const;

/** Each queue's table, the enum its status is, the status «المنشورة» means there, and where its adverts have a deal, the deal's
 *  enum, the values that mean it is still open (0492) and the value that means it is done (0425). */
const TABLES = {
  listings: { type: 'moderation_status', published: 'approved',
    deal: { type: 'listing_deal_status', open: ['available', 'reserved'], done: 'sold' } },
  properties: { type: 'moderation_status', published: 'approved',
    deal: { type: 'property_deal_status', open: ['available', 'reserved'], done: 'closed' } },
  sponsored_ads: { type: 'moderation_status', published: 'approved', deal: null },
  requests: { type: 'request_status', published: 'open', deal: null },
} as const;
export type QueueTable = keyof typeof TABLES;

/** The tab's condition, from TABLES' literals only: what `<table>_history_<tab>`'s predicate says (0379, 0425, 0492). */
function tabCondition(table: QueueTable, tab: HistoryTab): string {
  const t = TABLES[table];
  if (tab === 'all') return '';
  if (tab === 'rejected') return `AND x.status = 'rejected'::${t.type}`;
  const published = `AND x.status = '${t.published}'::${t.type}`;
  if (tab === 'completed') {
    if (t.deal === null) throw new Error(`the ${table} queue has no «المكتملة» tab`);
    return `${published} AND x.deal_status = '${t.deal.done}'::${t.deal.type}`;
  }
  if (t.deal === null) return published;
  const deal = t.deal;
  return `${published} AND x.deal_status IN (${deal.open.map((v) => `'${v}'::${deal.type}`).join(', ')})`;
}

export interface HistoryPage { ids: string[]; nextCursor: string | null }

/** A queue's page size, as the history reads it: 20 unless asked, 1 to 50. */
export const historyLimit = (limit?: number): number => Math.min(Math.max(limit ?? 20, 1), 50);

/**
 * One page of `table`'s history under `tab`, as ids in the order, and the cursor to the next page (null at the end).
 * A cursor is minted under its tab's name, so one carried from «المرفوضة» to «الكل» is refused, not misread.
 */
export async function historyPage(
  tx: Queryer, table: QueueTable, tab: HistoryTab, opts: { cursor?: string | null; limit?: number } = {},
): Promise<HistoryPage> {
  const limit = historyLimit(opts.limit);
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) {
    const c = decodeCursor(opts.cursor, `history:${tab}`, 'instant');
    if (!c) throw new BadCursorError();
    afterAt = c.key; afterId = c.id;
  }
  // Literals from TABLES, never a caller's: the planner proves `<table>_history_<tab>`'s predicate from them.
  const only = tabCondition(table, tab);
  const { rows } = await tx.query(
    `SELECT x.id, x.updated_at::text AS sort_key FROM ${table} x
      WHERE x.deleted_at IS NULL ${only}
        AND ($1::uuid IS NULL OR (x.updated_at, x.id) < ($2::timestamptz, $1::uuid))
      ORDER BY x.updated_at DESC, x.id DESC LIMIT $3`,
    [afterId, afterAt, limit + 1]);
  const ids = rows.slice(0, limit).map((r) => String(r.id));
  const last = rows[limit - 1];
  return { ids, nextCursor: rows.length > limit && last ? cursorFor(last, `history:${tab}`) : null };
}

/** `rows` put in the order of `ids`, any id with no row dropped (a row that left between the two reads). */
export function inOrder<R extends Record<string, unknown>>(ids: readonly string[], rows: readonly R[]): R[] {
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  return ids.map((id) => byId.get(id)).filter((r): r is R => r !== undefined);
}
