// منصة مقاولون — the conversations (J1–J6). Batch 40, migration 0273.
//
// Reads go through `chat_threads_open` (0140: the two names and pictures joined, a blocked pair
// filtered out) under `conversations_party` (RLS), so a stranger reads nothing and "not yours"
// and "not there" are one answer everywhere: `null`. Writes go through the doors; this file
// maps their names to outcomes.
//
// A BLOCKED PAIR'S THREAD IS CLOSED ON EVERY SURFACE (Elsaid, 2026-09-23, on mokawlon-c8's
// batch-40 measurement): the list drops it, the read by id, the older page and the read-mark
// answer as for no thread at all, and the send is refused by name. The first version hid it
// from the list and opened it fully by id — an inconsistency, not a leak (the messages were
// ones the caller received and the names are directory names), but a deep link or a cached
// id then contradicted the list. Every read that names a thread goes through the OPEN view.
// SYMMETRIC BY CHOICE, not by inheritance: the blocker loses the thread too, as they already
// lost the send (decision P refuses both directions) — a block closes the pair, and nothing is
// erased, so lifting it restores the history to both (c8 measured both arms, batch 40 fix).
import type { Queryer } from './properties.ts';
// The cursor is `cursor.ts`'s — the module whose header records the defect this batch earned a
// THIRD time before finding it: minting from the display value of a timestamp (milliseconds)
// where the key has microseconds. `sort_key` is selected `::text` and minted from, never from a Date.
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
export { BadCursorError };
const AT_TEXT = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)$/;
/** The two keys of a cursor this route minted; a refusal for any other. */
function keys(cursor: string): { at: string | null; id: string } {
  const c = decodeCursor(cursor, null);
  if (!c || (c.key !== null && !AT_TEXT.test(c.key))) throw new BadCursorError();
  return { at: c.key, id: c.id };
}

export interface Thread {
  id: string;
  /** The OTHER party, from the caller's side. Their id, name and picture; '' when deleted.
   *
   *  The id is kept on purpose (rev's whole-set sweep, 29 Sep, found it the one place a
   *  customer's account id reaches a contractor): it is what blocking (M2, `PUT /me/blocked/:userId`)
   *  and reporting (O1, `reportedUserId`) take from inside a thread, and a thread's two parties
   *  already know each other — the name and picture ride beside it. Only the thread's parties read
   *  it (RLS), and a contractor cannot open a thread with a customer whose id the platform withholds:
   *  J2 takes the id, so such a thread exists only because the customer opened it or hired them. */
  otherId: string;
  otherName: string;
  otherImageUrl: string;
  projectSummary: string;
  requestId: string | null;
  lastMessageText: string;
  lastMessageAt: string | null;
  /** True when the last message is the caller's own. */
  lastMessageMine: boolean;
  /** The caller's unread count on this thread. */
  unread: number;
  createdAt: string;
}

export interface Message {
  id: string;
  senderId: string;
  mine: boolean;
  text: string;
  imageUrl: string | null;
  sentAt: string;
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const THREAD_COLUMNS = `t.id, t.party_low, t.party_high, t.project_summary, t.request_id, t.last_message_text,
        t.last_message_at, t.last_message_sender, t.unread_low, t.unread_high, t.created_at,
        t.name_low, t.name_high, t.image_low, t.image_high, app_account_id() AS me`;

const thread = (r: Record<string, unknown>): Thread => {
  const me = String(r.me);
  const low = String(r.party_low) === me;
  return {
    id: String(r.id),
    otherId: String(low ? r.party_high : r.party_low),
    otherName: String((low ? r.name_high : r.name_low) ?? ''),
    otherImageUrl: String((low ? r.image_high : r.image_low) ?? ''),
    projectSummary: String(r.project_summary ?? ''),
    requestId: r.request_id === null || r.request_id === undefined ? null : String(r.request_id),
    lastMessageText: String(r.last_message_text ?? ''),
    lastMessageAt: r.last_message_at ? new Date(r.last_message_at as string).toISOString() : null,
    lastMessageMine: r.last_message_sender !== null && r.last_message_sender !== undefined && String(r.last_message_sender) === me,
    unread: Number(low ? r.unread_low : r.unread_high),
    createdAt: new Date(r.created_at as string).toISOString(),
  };
};

const message = (r: Record<string, unknown>, me: string): Message => ({
  id: String(r.id),
  senderId: String(r.sender_id),
  mine: String(r.sender_id) === me,
  text: String(r.text ?? ''),
  imageUrl: r.image_url === null || r.image_url === undefined ? null : String(r.image_url),
  sentAt: new Date(r.sent_at as string).toISOString(),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * J1. The caller's threads, newest activity first, a blocked pair filtered out by the view.
 * Keyset on (last_message_at, id): the cursor is the last row's two keys; a thread that has
 * never had a message (last_message_at NULL) sorts last.
 */
export async function myThreads(tx: Queryer, opts: { cursor?: string | null; limit?: number } = {}): Promise<Page<Thread>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) { const c = keys(opts.cursor); afterAt = c.at; afterId = c.id; }
  const { rows } = await tx.query(
    `SELECT ${THREAD_COLUMNS}, t.last_message_at::text AS sort_key FROM chat_threads_open t
      WHERE ($1::uuid IS NULL
             OR (t.last_message_at, t.id) < ($2::timestamptz, $1::uuid)
             OR ($2::timestamptz IS NULL AND t.last_message_at IS NULL AND t.id < $1::uuid)
             OR ($2::timestamptz IS NOT NULL AND t.last_message_at IS NULL))
      ORDER BY t.last_message_at DESC NULLS LAST, t.id DESC
      LIMIT $3`, [afterId, afterAt, limit + 1]);
  const items = rows.slice(0, limit).map(thread);
  const last = rows[limit - 1];
  const nextCursor = rows.length > limit && last ? cursorFor(last, null) : null;
  return { items, nextCursor };
}

export type OpenOutcome = { outcome: 'opened'; id: string; created: boolean } | { outcome: 'self' | 'unknown' | 'blocked' };

/** J2. Open (or find) the caller's thread with `otherId`. */
export async function openThread(tx: Queryer, otherId: string, projectSummary?: string | null, requestId?: string | null): Promise<OpenOutcome> {
  const { rows: [had] } = await tx.query(
    'SELECT id FROM conversations WHERE party_low = least(app_account_id(), $1::uuid) AND party_high = greatest(app_account_id(), $1::uuid)', [otherId]);
  await tx.query('SAVEPOINT chat_open');
  try {
    const { rows: [r] } = await tx.query('SELECT conversation_open($1, $2, $3) AS id', [otherId, projectSummary ?? '', requestId ?? null]);
    await tx.query('RELEASE SAVEPOINT chat_open');
    return { outcome: 'opened', id: String(r.id), created: !had };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_open');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_pair': return { outcome: 'self' };
      case 'conversation_other': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      default: throw err;
    }
  }
}

/** True when `id` names a thread the caller is a party to and that is not closed by a block. */
export async function threadIsOpen(tx: Queryer, id: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM chat_threads_open WHERE id = $1', [id]);
  return rows.length > 0;
}

/** J3. One thread and its newest messages (25), oldest of the page first. `null` for a non-party or a closed pair. */
export async function threadWithMessages(tx: Queryer, id: string, limit = 25): Promise<{ thread: Thread; messages: Message[] } | null> {
  const { rows: [t] } = await tx.query(`SELECT ${THREAD_COLUMNS} FROM chat_threads_open t WHERE t.id = $1`, [id]);
  if (!t) return null;
  const page = await olderMessages(tx, id, { limit });
  return { thread: thread(t), messages: page.items };
}

/** J4. Messages before `before` (a message id; uuidv7 is time-ordered), newest first, `limit`. */
export async function olderMessages(tx: Queryer, conversationId: string, opts: { before?: string | null; limit?: number } = {}): Promise<Page<Message>> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 50);
  if (opts.before && !UUID.test(opts.before)) throw new BadCursorError();
  const { rows } = await tx.query(
    `SELECT m.id, m.sender_id, m.text, m.image_url, m.sent_at, app_account_id() AS me
       FROM messages m
      WHERE m.conversation_id = $1 AND m.deleted_at IS NULL AND ($2::uuid IS NULL OR m.id < $2::uuid)
      ORDER BY m.id DESC LIMIT $3`, [conversationId, opts.before ?? null, limit + 1]);
  const me = rows[0] ? String(rows[0].me) : '';
  const items = rows.slice(0, limit).map((r) => message(r, me)).reverse();
  return { items, nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

export type SendOutcome = { outcome: 'sent'; id: string; sentAt: string } | { outcome: 'unknown' | 'blocked' | 'empty' };

/**
 * J5. Send words (pictures are J-3's). The door queues the other side's push.
 *
 * `message_send`'s own party check is an ECHO of `trg_messages_insert`, which is the
 * enforcing layer: both raise `conversation_party`, so a mutant that drops the door's check
 * alone stays green (mokawlon-c8, batch 40). Do not "simplify" the trigger's check believing
 * the door covers it.
 */
export async function sendMessage(tx: Queryer, conversationId: string, text: string): Promise<SendOutcome> {
  await tx.query('SAVEPOINT chat_send');
  try {
    const { rows: [r] } = await tx.query('SELECT id, sent_at FROM message_send($1, $2, NULL)', [conversationId, text]);
    await tx.query('RELEASE SAVEPOINT chat_send');
    return { outcome: 'sent', id: String(r.id), sentAt: new Date(r.sent_at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_send');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_party': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      case 'message_required': return { outcome: 'empty' };
      default: throw err;
    }
  }
}

/** J6. The caller has read the thread: their counter goes to zero. `unknown` for a non-party or a closed pair. */
export async function markRead(tx: Queryer, conversationId: string): Promise<'read' | 'unknown'> {
  if (!(await threadIsOpen(tx, conversationId))) return 'unknown';
  await tx.query('SAVEPOINT chat_read');
  try {
    await tx.query('SELECT conversation_mark_read($1)', [conversationId]);
    await tx.query('RELEASE SAVEPOINT chat_read');
    return 'read';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_read');
    const e = err as { constraint?: string } | null;
    if (e?.constraint === 'conversation_party') return 'unknown';
    throw err;
  }
}


/** J7. One message of an OPEN thread the caller is a party to, or null: what the stream writes. */
export async function messageById(tx: Queryer, conversationId: string, id: string): Promise<Message | null> {
  const { rows: [r] } = await tx.query(
    `SELECT m.id, m.sender_id, m.text, m.image_url, m.sent_at, app_account_id() AS me
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id = $2 AND m.deleted_at IS NULL`, [conversationId, id]);
  return r ? message(r, String(r.me)) : null;
}

/** J7. The messages after `afterId` (a replay for `Last-Event-ID`), oldest first, at most `max`. */
export async function messagesAfter(tx: Queryer, conversationId: string, afterId: string, max: number): Promise<Message[]> {
  const { rows } = await tx.query(
    `SELECT m.id, m.sender_id, m.text, m.image_url, m.sent_at, app_account_id() AS me
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id > $2::uuid AND m.deleted_at IS NULL
      ORDER BY m.id ASC LIMIT $3`, [conversationId, afterId, Math.min(Math.max(max, 1), 200)]);
  const me = rows[0] ? String(rows[0].me) : '';
  return rows.map((r) => message(r, me));
}

