// منصة مقاولون — the inbox (K1, K2, K4, K5, K6). Batch 41; no migration: the four doors are
// 0160's, the list is a plain read under `notifications_own` (RLS) with the app role's
// column grant, which withholds `legacy_target` (a Firestore id that IS a phone).
//
// A row is written by whatever caused it and never by a client (0160), so this file has no
// writer beyond "read", "read all" and "delete", and each of those is the caller's own by
// the door's WHERE: somebody else's id is a no-op, not a refusal, so a notification id
// cannot be walked to learn whether it exists.
import type { Queryer } from './properties.ts';

export interface Notification {
  id: string;
  /** One of `notification_type` (0004): newRating, applicationUpdate, system, … */
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  /**
   * What a tap opens, in this API's vocabulary (`notification_target`), and the row it
   * opens. BOTH null when the target did not resolve during the ETL: the row is still one
   * the person received, and a tap on it goes nowhere rather than to H12 with a string
   * the app role cannot read.
   */
  targetType: string | null;
  targetId: string | null;
  // WHO CAUSED IT IS NOT PUBLISHED (a stand-in reviewer's F1, batch J). The row keeps `actor_id`
  // for the database's own rules, but no reader of the inbox or the stream is given it: it carried
  // the CUSTOMER's account id to a contractor on every pre-hire notice (a counter, a proposed visit)
  // and, through 0264's announcement, to contractors who had never dealt with that customer —
  // pairing a customer with a project, which D1 withholds. No client of the API read the field; the
  // store it replaces had one that did — the app's inbox hides every row whose actor the reader has
  // blocked (NotificationsCubit._visible) and counts its badge after that — so that use, which is no
  // display, is the server's now: K1, K2 and K3 leave those rows out (0337), and the field is still not
  // published. A reader that needs an actor names that need, and the disclosure is decided then. It also
  // closes one of the two paths by which a moderator's id reached the party they decided on; the
  // other is `reviewed_by` on the person's own row, by column grant.
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class BadCursorError extends Error { constructor() { super('bad cursor'); this.name = 'BadCursorError'; } }

const row = (r: Record<string, unknown>): Notification => {
  const resolved = r.target_id !== null && r.target_id !== undefined;
  return {
    id: String(r.id),
    type: String(r.type),
    title: String(r.title ?? ''),
    body: String(r.body ?? ''),
    read: r.read === true,
    createdAt: new Date(r.created_at as string).toISOString(),
    targetType: resolved ? String(r.target_type) : null,
    targetId: resolved ? String(r.target_id) : null,
  };
};

/**
 * K1. The caller's inbox, newest first. Keyset on `id` (uuidv7 is time-ordered): the cursor
 * is the last id of the page, served by `notifications_inbox (account_id, id DESC)` under
 * the policy's equality on `account_id`.
 *
 * A row whose actor the caller has blocked is left out, inside the query, so a page of fifty is
 * still fifty, and kept, so an unblock brings it back — the app's inbox, which hid it on the phone
 * (NotificationsCubit._visible; webapp/spec/notifications.md, the block table). The question is
 * about the caller's own block, which is exactly the row `blocks_own` shows the caller, by an index
 * probe into blocks. A row with no actor (the welcome, a verification, an ad's decision, anything the
 * system wrote) is never hidden. The badge (K2) and the live inbox (K3, notificationById) leave out the
 * same rows.
 *
 * MEASURED (batch 42, `EXPLAIN (ANALYZE, BUFFERS)` as `mokawlon_app` with the actor set):
 * 300 accounts × 300 rows interleaved, the measured account ordinary. Both the first page
 * and a mid-cursor page are `Index Scan using notifications_inbox` with the policy's
 * expression as an INDEX CONDITION (`account_id = CASE … current_setting …`) and the cursor
 * beside it, 24 buffers, 21 rows examined for 21 returned. The badge's `NOT read` scan is a
 * bitmap on `notifications_unread`. Two degenerate fixtures came first and would have read
 * as a defect: with two accounts, or with the measured account holding a third of the
 * table, the planner rightly walks the primary key backward and filters — cheaper at that
 * selectivity, wrong to conclude from.
 */
export async function myNotifications(tx: Queryer, opts: { cursor?: string | null; limit?: number } = {}): Promise<Page<Notification>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  if (opts.cursor && !UUID.test(opts.cursor)) throw new BadCursorError();
  const { rows } = await tx.query(
    `SELECT n.id, n.type, n.title, n.body, n.read, n.created_at, n.target_type, n.target_id
       FROM notifications n
      WHERE ($1::uuid IS NULL OR n.id < $1::uuid)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)
      ORDER BY n.id DESC LIMIT $2`, [opts.cursor ?? null, limit + 1]);
  return { items: rows.slice(0, limit).map(row), nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

/** K2. The badge: counts to twenty-one and says twenty-plus (0160), leaving out what K1 leaves out (0337). */
export async function unreadBadge(tx: Queryer): Promise<{ count: number; capped: boolean }> {
  const { rows: [r] } = await tx.query('SELECT count, capped FROM notifications_unread_count()');
  return { count: Number(r.count), capped: r.capped === true };
}

/** K4. Mark one of mine read. Somebody else's, or nobody's: nothing happens. */
export async function markNotificationRead(tx: Queryer, id: string): Promise<void> {
  await tx.query('SELECT notification_mark_read($1)', [id]);
}

/** K5. Mark all of mine read; how many were. */
export async function markAllNotificationsRead(tx: Queryer): Promise<number> {
  const { rows: [r] } = await tx.query('SELECT notifications_mark_all_read() AS n');
  return Number(r.n);
}

/** K6. Delete one of mine. Somebody else's, or nobody's: nothing happens. */
export async function deleteNotification(tx: Queryer, id: string): Promise<void> {
  await tx.query('SELECT notification_delete($1)', [id]);
}


/** K3. One of the caller's notifications by id (the policy's), or null: what the stream writes. Null too for a row
 * whose actor the caller has blocked, as K1 leaves it out (0337): the stream then writes only the badge. */
export async function notificationById(tx: Queryer, id: string): Promise<Notification | null> {
  const { rows: [r] } = await tx.query(
    `SELECT n.id, n.type, n.title, n.body, n.read, n.created_at, n.target_type, n.target_id FROM notifications n
      WHERE n.id = $1
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)`, [id]);
  return r ? row(r) : null;
}
