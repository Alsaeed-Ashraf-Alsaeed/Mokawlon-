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
import type { Queryer } from './properties.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';

export const QUEUE_TABS = ['pending', 'published', 'rejected', 'all'] as const;
export type QueueTab = typeof QUEUE_TABS[number];
export type HistoryTab = Exclude<QueueTab, 'pending'>;

/** Each queue's table, the enum its status is, and the status «المنشورة» means there. */
const TABLES = {
  listings: { type: 'moderation_status', published: 'approved' },
  properties: { type: 'moderation_status', published: 'approved' },
  sponsored_ads: { type: 'moderation_status', published: 'approved' },
  requests: { type: 'request_status', published: 'open' },
} as const;
export type QueueTable = keyof typeof TABLES;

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
  const t = TABLES[table];
  const limit = historyLimit(opts.limit);
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) {
    const c = decodeCursor(opts.cursor, `history:${tab}`, 'instant');
    if (!c) throw new BadCursorError();
    afterAt = c.key; afterId = c.id;
  }
  // A literal from TABLES, never a caller's: the planner proves `<table>_history_<tab>`'s predicate from it.
  const only = tab === 'all' ? '' : `AND x.status = '${tab === 'published' ? t.published : 'rejected'}'::${t.type}`;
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
