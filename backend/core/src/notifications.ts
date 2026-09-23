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
  /**
   * Who caused it — an account id, never a phone — or null for the system's.
   *
   * FOR A MODERATOR'S DECISION THIS IS THE MODERATOR (c8, batch 41, built end to end): the
   * four review doors write `actor_id = me` with an impersonal body. Not a new disclosure —
   * the same person reads the same id off `reviewed_by` on their own row, by column grant —
   * and the id becomes a name only for a moderator who is also a visible contractor. So
   * moderator identity reaches the moderated party by TWO paths, and if it is ever to be
   * withheld BOTH close, plus the directory route from id to name; closing one is not a
   * fix. The discriminator would be "the actor is a moderator", not `by_system`, which
   * 0264's announcement sets true with the customer as actor.
   */
  actorId: string | null;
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
    actorId: r.actor_id === null || r.actor_id === undefined ? null : String(r.actor_id),
  };
};

/**
 * K1. The caller's inbox, newest first. Keyset on `id` (uuidv7 is time-ordered): the cursor
 * is the last id of the page, served by `notifications_inbox (account_id, id DESC)` under
 * the policy's equality on `account_id`.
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
    `SELECT id, type, title, body, read, created_at, target_type, target_id, actor_id
       FROM notifications
      WHERE $1::uuid IS NULL OR id < $1::uuid
      ORDER BY id DESC LIMIT $2`, [opts.cursor ?? null, limit + 1]);
  return { items: rows.slice(0, limit).map(row), nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

/** K2. The badge: counts to twenty-one and says twenty-plus (0160). */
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


/** K3. One of the caller's notifications by id (the policy's), or null: what the stream writes. */
export async function notificationById(tx: Queryer, id: string): Promise<Notification | null> {
  const { rows: [r] } = await tx.query(
    'SELECT id, type, title, body, read, created_at, target_type, target_id, actor_id FROM notifications WHERE id = $1', [id]);
  return r ? row(r) : null;
}
