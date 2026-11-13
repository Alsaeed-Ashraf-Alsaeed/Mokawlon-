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
/** The two keys of a cursor this route minted; a refusal for any other. Every thread has a time
 *  to sort by (0348), so a cursor without one is not this route's: it once addressed the NULLS LAST
 *  tail of never-written threads, which no longer exists, and would now page through nothing. */
function keys(cursor: string): { at: string; id: string } {
  const c = decodeCursor(cursor, null, 'instant');
  if (!c || c.key === null) throw new BadCursorError();
  return { at: c.key, id: c.id };
}

export interface Thread {
  id: string;
  /** The OTHER party, from the caller's side. Their id, name and picture; once they deleted their account the name
   *  and picture are '' (chat_threads blanks them, 0210) and the id is kept.
   *
   *  The id is kept on purpose (rev's whole-set sweep, 29 Sep, found it the one place a
   *  customer's account id reaches a contractor): it is what blocking (M2, `PUT /me/blocked/:userId`)
   *  and reporting (O1, `reportedUserId`) take from inside a thread, and a thread's two parties
   *  already know each other — the name and picture ride beside it. Only the thread's parties read
   *  it (RLS). An account the platform withholds is reached two ways only: it opened the thread or
   *  hired the other side, or it published a live property or listing and the other side opened the
   *  thread FROM that advert (J2 by advert, owner 27 Oct 2026: the advertiser's id is then known to
   *  the people who message them, as a contractor's is, and still to no card or detail page). */
  otherId: string;
  otherName: string;
  otherImageUrl: string;
  /** The other party DELETED their account (0442; the owner, 13 Nov 2026: «just in the chat write this account does not exist»):
   *  the app then names them «حساب غير موجود» and says «هذا الحساب غير موجود» where the composer was. Their name and picture are ''
   *  then, but '' alone is not gone: a live account can have no name. A suspended account is not gone. */
  otherGone: boolean;
  projectSummary: string;
  requestId: string | null;
  /** What the thread is about (0436; owner, 12 Nov 2026: «every listing has its own chat»): a property, a listing, a sponsored
   *  ad or a project (`request`), and that advert's id; both null for the pair's GENERAL thread, opened from a profile or a
   *  contractor's page. The card and the room name it by `projectSummary`, the advert's title when the thread was opened. */
  advertKind: ThreadAdvertKind | null;
  advertId: string | null;
  lastMessageText: string;
  lastMessageAt: string | null;
  /** True when the last message is the caller's own. */
  lastMessageMine: boolean;
  /** The caller's unread count on this thread. */
  unread: number;
  createdAt: string;
}

/** What a thread can be about (0436's `conversations.advert_kind`). */
export const THREAD_ADVERT_KINDS = ['property', 'listing', 'sponsoredAd', 'request'] as const;
export type ThreadAdvertKind = typeof THREAD_ADVERT_KINDS[number];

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
        t.name_low, t.name_high, t.image_low, t.image_high, t.advert_kind, t.advert_id, t.gone_low, t.gone_high, app_account_id() AS me`;

const thread = (r: Record<string, unknown>): Thread => {
  const me = String(r.me);
  const low = String(r.party_low) === me;
  return {
    id: String(r.id),
    otherId: String(low ? r.party_high : r.party_low),
    otherName: String((low ? r.name_high : r.name_low) ?? ''),
    otherImageUrl: String((low ? r.image_high : r.image_low) ?? ''),
    otherGone: (low ? r.gone_high : r.gone_low) === true,
    projectSummary: String(r.project_summary ?? ''),
    requestId: r.request_id === null || r.request_id === undefined ? null : String(r.request_id),
    advertKind: (THREAD_ADVERT_KINDS as readonly unknown[]).includes(r.advert_kind)
      ? r.advert_kind as ThreadAdvertKind : null,
    advertId: r.advert_kind === null || r.advert_kind === undefined || r.advert_id === null || r.advert_id === undefined
      ? null : String(r.advert_id),
    lastMessageText: String(r.last_message_text ?? ''),
    lastMessageAt: r.last_message_at ? new Date(r.last_message_at as string).toISOString() : null,
    lastMessageMine: r.last_message_sender !== null && r.last_message_sender !== undefined && String(r.last_message_sender) === me,
    unread: Number(low ? r.unread_low : r.unread_high),
    createdAt: new Date(r.created_at as string).toISOString(),
  };
};

/**
 * A photograph sent through J5 (0364) is a private object: its row holds the store's KEY, which no reader is shown. It
 * is answered by the API's own address for it, which signs a short-lived GET for a party (chatPhoto). A migrated
 * picture has no upload and keeps the address the loader kept.
 */
export const chatPhotoPath = (conversationId: string, messageId: string): string =>
  `/api/v1/chats/${conversationId}/messages/${messageId}/photo`;

const message = (r: Record<string, unknown>, me: string): Message => ({
  id: String(r.id),
  senderId: String(r.sender_id),
  mine: String(r.sender_id) === me,
  text: String(r.text ?? ''),
  imageUrl: r.held === true ? chatPhotoPath(String(r.conversation_id), String(r.id))
    : r.image_url === null || r.image_url === undefined ? null : String(r.image_url),
  sentAt: new Date(r.sent_at as string).toISOString(),
});

/** The columns `message` reads. `held`: the row carries an upload, so `image_url` is a key, not an address. */
const MESSAGE_COLUMNS = `m.id, m.conversation_id, m.sender_id, m.text, m.image_url, m.upload_id IS NOT NULL AS held,
            m.sent_at, app_account_id() AS me`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * J1. The caller's threads, newest activity first, a blocked pair filtered out by the view.
 *
 * A thread's activity is its last message's time, and before anything is written in it the time it
 * was opened: Firebase's order, where both clients write `lastMessageAt` when they open a thread and
 * the inbox orders by it (webapp/spec/chat.md §4.1, §4.2), so a thread just opened from a
 * contractor's page is at the top. It sorted last here (NULLS LAST), while the app's chat port for
 * the API build (the phone lane's) places it by `createdAt`, so the list moved under the person on a
 * refresh (rev22's E5). A migrated thread's `created_at` is Firestore's `lastMessageAt`
 * (load/chats.mjs), so an old thread nobody wrote in keeps its place.
 *
 * Keyset on (that time, id): the cursor is the last row's two keys, and the time is never NULL.
 */
export async function myThreads(tx: Queryer, opts: { cursor?: string | null; limit?: number } = {}): Promise<Page<Thread>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) { const c = keys(opts.cursor); afterAt = c.at; afterId = c.id; }
  const { rows } = await tx.query(
    `SELECT ${THREAD_COLUMNS}, coalesce(t.last_message_at, t.created_at)::text AS sort_key FROM chat_threads_open t
      WHERE ($1::uuid IS NULL
             OR (coalesce(t.last_message_at, t.created_at), t.id) < ($2::timestamptz, $1::uuid))
      ORDER BY coalesce(t.last_message_at, t.created_at) DESC, t.id DESC
      LIMIT $3`, [afterId, afterAt, limit + 1]);
  const items = rows.slice(0, limit).map(thread);
  const last = rows[limit - 1];
  const nextCursor = rows.length > limit && last ? cursorFor(last, null) : null;
  return { items, nextCursor };
}

export type OpenOutcome =
  | { outcome: 'opened'; id: string; created: boolean; otherId: string | null }
  | { outcome: 'self' | 'unknown' | 'blocked' | 'unknown_request' };

/**
 * J2. Open (or find) the caller's thread with `otherId` ABOUT one thing (0436; the owner, 12 Nov 2026: «the chat is based on the
 * listing, not the user … with every listing chat you have to open a new chat»): the `advert` it is opened from, or the project
 * `requestId` names, or neither — the pair's one GENERAL thread. Two people have one thread per advert and one general thread,
 * and opening again finds the same one (`created: false`). A `requestId` that names no request, or a project that is neither
 * party's, is `unknown_request` — conversation_open's `conversation_advert`, named — rather than a failure; an advert that is
 * neither party's is `unknown` (by advert, the owner is read from the advert itself, so only a race can reach it).
 *
 * The answer's `otherId` is the other party as J3 names them on this thread at this moment, read through J3's own query
 * (`threadRow`), so the answer says nothing J3 does not already say to the same caller: by advert it is the advertiser's
 * id, known to the people who message them (owner, 27 Oct 2026); and it is `null` exactly when J3 answers 404 — a pair
 * blocked AFTER their thread exists, whose thread is found (0150: a block is checked on creation only) and closed, or,
 * when a block commits during the call itself, a thread this call created (`created: true`); J3 answers 404 on it too.
 * It saves the app the J3 it made after J2 only to learn who it had opened a thread with (the phone lane's J-2a).
 */
export async function openThread(
  tx: Queryer, otherId: string, projectSummary?: string | null, requestId?: string | null, advert?: Advert | null,
): Promise<OpenOutcome> {
  // What the thread is about, as the door files it: the advert, else the project (its request IS its advert), else nothing.
  const kind: ThreadAdvertKind | null = advert ? advert.kind : requestId ? 'request' : null;
  const about: string | null = advert ? advert.id : requestId ?? null;
  const { rows: [had] } = await tx.query(
    `SELECT id FROM conversations
      WHERE party_low = least(app_account_id(), $1::uuid) AND party_high = greatest(app_account_id(), $1::uuid)
        AND advert_kind IS NOT DISTINCT FROM $2::text AND advert_id IS NOT DISTINCT FROM $3::uuid`, [otherId, kind, about]);
  let id: string;
  await tx.query('SAVEPOINT chat_open');
  try {
    const { rows: [r] } = await tx.query('SELECT conversation_open($1, $2, $3, $4, $5) AS id',
      [otherId, projectSummary ?? '', requestId ?? null, advert?.kind ?? null, advert?.id ?? null]);
    await tx.query('RELEASE SAVEPOINT chat_open');
    id = String(r.id);
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_open');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_pair': return { outcome: 'self' };
      case 'conversation_other': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      case 'conversation_advert': return requestId ? { outcome: 'unknown_request' } : { outcome: 'unknown' };
      case 'conversations_request_id_fkey': return { outcome: 'unknown_request' };
      default: throw err;
    }
  }
  return { outcome: 'opened', id, created: !had, otherId: (await threadRow(tx, id))?.otherId ?? null };
}

/**
 * How often one account may open a thread BY ADVERT. Opening by advert answers which thread an advert's owner is in, so a
 * run of calls would group a board's adverts by advertiser — the handle the cards and the detail withhold (D1's reason).
 * The 200's `otherId` names the advertiser to whoever messages them (owner, 27 Oct 2026). `created: false` no longer groups
 * anything since 0436: it says the caller already has a thread about THIS advert, which they opened. 403 `blocked` does,
 * on a pair with no thread, for a block in EITHER direction — so a caller who blocks an account whose id they hold
 * learns which adverts are its with no thread it sees, among them adverts the caller's own properties board leaves out
 * (it drops owners the caller blocked) and the detail still shows (J-2a's review, F2). This meter is the whole bound on
 * both: every call that reaches the door and is answered is counted — 200, 403, 404 and 409 alike. Nothing the caller
 * chooses ends a call in a failure after the take, which would roll the take back with everything else: an advert's
 * thread carries no request, so the body refuses `requestId` beside one (400, before the door), and the summary is
 * bounded by the schema, a NUL refused there (text cannot hold one; J-2a's review, F3). A failure the database raises on
 * its own is not counted, and answers nothing. A buyer
 * messages a few advertisers a day; this bounds the walk to sixty adverts a day for each signed-in account, and each
 * first contact is a thread its advertiser sees in their list.
 */
export const CHAT_BY_ADVERT = { perHour: 20, perDay: 60 } as const;

/** The advert a thread is opened from: a property's id, a listing's, or a sponsored ad's. Since 0436 the thread is that advert's
 *  own: the same person opening a second advert of the same owner opens a second thread. */
export type Advert = { kind: 'property' | 'listing' | 'sponsoredAd'; id: string };

/**
 * Where each kind of advert is read, and which column of that view names its owner. A CLOSED map, never built from the
 * request: the view and the column are spliced into the SQL below, so only these three pairs can reach it. A sponsored
 * ad's owner is its `publisher_id` (0100), not an `owner_id` — the one kind whose column differs.
 */
const ADVERT_SOURCE: Record<Advert['kind'], { view: string; owner: string }> = {
  property: { view: 'properties_live', owner: 'owner_id' },
  listing: { view: 'listings_live', owner: 'owner_id' },
  sponsoredAd: { view: 'sponsored_ads_live', owner: 'publisher_id' },
};

/**
 * J2 by advert (owner, 27 Oct 2026): «مراسلة المعلن» on a property, a listing or a sponsored ad (the last since 10 Nov:
 * contact is through the app only, so the ad's call button gives way to this one). The owner is found HERE, from the live
 * view as the caller reads it — the detail's own set (D1) — so an advert pending or rejected, paused, closed or sold,
 * expired, its licence lapsed, deleted, or whose owner is suspended or deleted is `unknown`, the 404 every other miss is.
 * The rest is `openThread`'s: the caller's own advert is `self`, a pair with a block and no thread `blocked`, an owner no
 * longer an account `unknown`; a pair blocked AFTER their thread exists is answered with that thread, `created: false`,
 * as by account (0150: a block is checked on creation only), its `otherId` null, and J3 then answers 404, the thread
 * closed by the block. So is a thread this call created (`created: true`) when a block commits during the call itself:
 * its `otherId` null, and J3 answers 404 on it too. The meter is taken first and every answer counts (CHAT_BY_ADVERT).
 * The summary is the caller's when they send one, else the advert's title, as the app's Firebase build sends it; the
 * thread carries no request. THE THREAD IS THIS ADVERT'S (0436): found by the pair and the advert, so a second advert of the
 * same owner opens its own thread, and the deal strip in it is about this advert alone (`dealThreadSql`).
 */
export async function openThreadByAdvert(
  tx: Queryer, advert: Advert, projectSummary?: string | null,
): Promise<OpenOutcome | { outcome: 'rate_limited' }> {
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('chat_by_advert', app_account_id()::text, $1, interval '1 hour', $2) AS ok`,
    [CHAT_BY_ADVERT.perHour, CHAT_BY_ADVERT.perDay]);
  if (m?.ok !== true) return { outcome: 'rate_limited' };
  const src = ADVERT_SOURCE[advert.kind];
  const { rows: [ad] } = await tx.query(`SELECT ${src.owner} AS owner_id, title FROM ${src.view} WHERE id = $1`, [advert.id]);
  if (!ad) return { outcome: 'unknown' };
  const summary = projectSummary?.trim() ? projectSummary : String(ad.title ?? '');
  const out = await openThread(tx, String(ad.owner_id), summary, null, advert);
  // S-A (0396), S-G1 (0413): a property's or a listing's contact is written down once the thread is open, so the owner can later
  // name this person — and only a person who contacted THAT advert — in a deal. Only a thread the caller can read (`otherId` set:
  // not closed by a block), and only those two kinds: a sponsored ad's contact is not a deal's. The door re-reads the live set
  // itself and records nothing for a wanted advert, the owner's own, or one that is not live.
  if (out.outcome === 'opened' && out.otherId !== null && (advert.kind === 'property' || advert.kind === 'listing')) {
    await tx.query('SELECT advert_contact_note($1, $2)', [advert.kind, advert.id]);
  }
  return out;
}

/**
 * J2 BY HIRE (owner item 21a, 10 Nov 2026): «فتح المحادثة» on the project page of the contractor HIRED on it. The project's
 * page names no customer to anybody (D2 sends a first name alone), so the hired contractor cannot ask J2 by account; the
 * customer is found HERE, from the hire the caller holds: `engagements` (UNIQUE (request_id, contractor_id), readable to
 * its two parties alone) joined to the project as the caller reads it, a deleted one being nobody's page. The rest is
 * `openThread`'s, with the project as the thread's request: a pair blocked and with no thread is `blocked`; a thread that
 * exists is found (`created: false`) and, when a block has closed it since, answered with `otherId` null, as J2 answers;
 * `unknown_request` cannot be said (the hire proves the project), so the 404 field the account door names is not here.
 *
 * "HIRED" IS D2's WORD (request-detail.ts, the `cancelled_at` read): a hire in force or finished (`cancelled_at` null),
 * or one that ENDED WITH THE PROJECT'S CANCEL (the same stamp as `requests.cancelled_at`: request_cancel writes both under
 * one now()), because the customer and the contractor they hired still have a project to talk about. A contractor
 * UN-HIRED earlier (another stamp: `cancelled_at` set, the project not cancelled or cancelled at another time) is not
 * hired any longer, and is not given the customer's handle, which the 200 carries as `otherId`; a RE-HIRE clears the
 * stamp, and is hired again.
 *
 * ONE ANSWER for every miss: no such project, a deleted one, the project's customer, an applicant who was not hired, an
 * un-hired contractor and a stranger are all `unknown` — the 404 every other miss is — so the door tells nobody which of
 * the six they are. It can only ever answer the caller's OWN hires, so it walks nothing and takes no meter (J2 by advert
 * is metered because it answers which advertiser an advert belongs to).
 *
 * A CUSTOMER WHO HAS LEFT OR IS SUSPENDED hides the project (`owner_visible`, 0309: the row policy shows it to nobody
 * else) and with it the hire, so the hired contractor is the same 404 — as D2's answer for that project. That is the
 * INNER JOIN's doing and the row policy's, not a predicate written here: a LEFT JOIN would keep a hire whose project the
 * caller cannot read, and open a thread with a customer who is gone. Pinned by chat-by-hire.db.test.ts.
 */
export async function openThreadAsHired(tx: Queryer, requestId: string, projectSummary?: string | null): Promise<OpenOutcome> {
  const { rows: [hire] } = await tx.query(
    `SELECT e.customer_id
       FROM engagements e
       JOIN requests q ON q.id = e.request_id
      WHERE e.request_id = $1 AND e.contractor_id = app_account_id() AND q.deleted_at IS NULL
        AND (e.cancelled_at IS NULL OR e.cancelled_at = q.cancelled_at)`, [requestId]);
  if (!hire) return { outcome: 'unknown' };
  return openThread(tx, String(hire.customer_id), projectSummary, requestId);
}

/**
 * THE THREAD A DEAL IS SHOWN IN (0436): the one rule the chat strip (deals.ts), the deal banner (deal-tasks.ts) and «عقاراتي»'s
 * taker link (property-write.ts) share, so the three never name different threads for one deal. A deal names no thread (0396,
 * 0413): it is about an advert, between its owner and the person named. Its thread is, in this order:
 *   1. the pair's thread ABOUT THAT ADVERT — every contact since 0436 opens one, and the strip in it is about that advert alone;
 *   2. else the pair's OLDEST GENERAL OR PROJECT thread: a contact made before 0436, when the pair had one conversation for
 *      everything and it was filed under no single advert, is that conversation's, which 0436 filed as the pair's general
 *      thread or as its project's (0436's header) — never a sponsored ad's, which only a contact since 0436 opens;
 *   3. else the pair's OLDEST thread at all, so a deal is never shown nowhere while its two people share any thread (the banner
 *      exists because the person named must not lose the question; the owner, 12 Nov 2026).
 * Null only when the pair has no thread. Every deal of a pair therefore has exactly one thread, and each thread's strip shows the
 * deals whose thread it is. SQL over `conversations` under the caller's row security (a party reads the pair's threads, a block's
 * closed ones included); the caller joins the view it needs (`chat_threads_open` for what can still be answered). `lo` and `hi`
 * are SQL for the pair in order and `advert` SQL for the advert's id, all three written in code; `kind` is the thread kind, from
 * a closed pair. One probe of `conversations_pair_advert`'s leading pair: a pair has few threads.
 */
export const dealThreadSql = (lo: string, hi: string, kind: 'property' | 'listing', advert: string): string =>
  `(SELECT c.id FROM conversations c
     WHERE c.party_low = ${lo} AND c.party_high = ${hi}
     ORDER BY (c.advert_kind IS NOT DISTINCT FROM '${kind}' AND c.advert_id IS NOT DISTINCT FROM ${advert}) DESC,
              (c.advert_kind IS NULL OR c.advert_kind = 'request') DESC,
              c.created_at, c.id
     LIMIT 1)`;

/** True when `id` names a thread the caller is a party to and that is not closed by a block. */
export async function threadIsOpen(tx: Queryer, id: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM chat_threads_open WHERE id = $1', [id]);
  return rows.length > 0;
}

/** The thread `id` as J3 reads it, and J2's `otherId` with it. `null` for a non-party or a pair a block has closed. */
async function threadRow(tx: Queryer, id: string): Promise<Thread | null> {
  const { rows: [t] } = await tx.query(`SELECT ${THREAD_COLUMNS} FROM chat_threads_open t WHERE t.id = $1`, [id]);
  return t ? thread(t) : null;
}

/** J3. One thread and its newest messages (25), oldest of the page first. `null` for a non-party or a closed pair. */
export async function threadWithMessages(tx: Queryer, id: string, limit = 25): Promise<{ thread: Thread; messages: Message[] } | null> {
  const t = await threadRow(tx, id);
  if (!t) return null;
  const page = await olderMessages(tx, id, { limit });
  return { thread: t, messages: page.items };
}

/** J4. Messages before `before` (a message id; uuidv7 is time-ordered), newest first, `limit`. */
export async function olderMessages(tx: Queryer, conversationId: string, opts: { before?: string | null; limit?: number } = {}): Promise<Page<Message>> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 50);
  if (opts.before && !UUID.test(opts.before)) throw new BadCursorError();
  const { rows } = await tx.query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m
      WHERE m.conversation_id = $1 AND m.deleted_at IS NULL AND ($2::uuid IS NULL OR m.id < $2::uuid)
      ORDER BY m.id DESC LIMIT $3`, [conversationId, opts.before ?? null, limit + 1]);
  const me = rows[0] ? String(rows[0].me) : '';
  const items = rows.slice(0, limit).map((r) => message(r, me)).reverse();
  return { items, nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

export type SendOutcome =
  | { outcome: 'sent'; id: string; sentAt: string }
  | { outcome: 'unknown' | 'blocked' | 'empty' | 'unknown_photo' | 'already_used' | 'other_gone' | 'advert_closed' };

/**
 * J5. Send words, a photograph, or both. The door queues the other side's push.
 *
 * A photograph is an upload id (U1/U2, kind `chat_image`): `message_send_photo` (0364) takes it only if it is the
 * caller's own, finished and not let go (`unknown_photo`, one answer: the id came from this client's own upload), and
 * not already in a message (`already_used`: a retry after a lost answer, the first send landed).
 *
 * `other_gone` (0443): the other party has deleted their account, so nothing is stored and nobody is pushed. It is
 * answered exactly where J3 says `otherGone`: after the party check and the block (a blocked pair is `blocked`, as
 * before), and before the picture is looked at.
 *
 * `advert_closed` (0448; the owner, 13 Nov 2026: «no more messgaes when a lsiting is closed»): the chat closed with its
 * advert and is read-only for this pair (0447's `closed_as` 'readOnly'), so nothing is stored and nobody is pushed. The pair
 * who agreed ('agreed') keep writing, and a people chat never closes. Answered after `other_gone` (a chat both gone and
 * closed says gone first, as J3 draws it) and before the picture. Only the insert trigger refuses words, as for a block.
 *
 * `message_send`'s own party check is an ECHO of `trg_messages_insert`, which is the
 * enforcing layer: both raise `conversation_party`, so a mutant that drops the door's check
 * alone stays green (mokawlon-c8, batch 40). Do not "simplify" the trigger's check believing
 * the door covers it.
 */
export async function sendMessage(
  tx: Queryer, conversationId: string, text: string, uploadId: string | null = null,
): Promise<SendOutcome> {
  await tx.query('SAVEPOINT chat_send');
  try {
    const { rows: [r] } = uploadId === null
      ? await tx.query('SELECT id, sent_at FROM message_send($1, $2, NULL)', [conversationId, text])
      : await tx.query('SELECT id, sent_at FROM message_send_photo($1, $2, $3)', [conversationId, text, uploadId]);
    await tx.query('RELEASE SAVEPOINT chat_send');
    return { outcome: 'sent', id: String(r.id), sentAt: new Date(r.sent_at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_send');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_party': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      case 'message_required': return { outcome: 'empty' };
      case 'unknown_photo': return { outcome: 'unknown_photo' };
      case 'already_used': return { outcome: 'already_used' };
      case 'other_gone': return { outcome: 'other_gone' };
      case 'advert_closed': return { outcome: 'advert_closed' };
      default: throw err;
    }
  }
}

/**
 * The photograph of one message sent through J5, to a party of an OPEN thread: the store's key, or `null` for anything
 * else (no such message, not a party, a closed pair, no picture, or a MIGRATED picture). A migrated one is never at
 * this address — the reads answer its own (`message`) — and redirecting to the stored string would make the API's own
 * address an open redirect to whatever a Firestore client once wrote there (REVIEW-CP, finding 1).
 */
export async function chatPhoto(tx: Queryer, conversationId: string, messageId: string): Promise<{ key: string } | null> {
  const { rows: [r] } = await tx.query(
    `SELECT m.image_url
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id = $2 AND m.deleted_at IS NULL AND m.upload_id IS NOT NULL`,
    [conversationId, messageId]);
  return r ? { key: String(r.image_url) } : null;
}

/** Where the chats tab's total stops: the badge reads «99+», so the server counts no further. */
export const CHAT_UNREAD_CAP = 100;

/**
 * J8. How many unread messages the caller has across their open threads: the red number on the chats tab (owner,
 * 10 Nov 2026: "chats tab has to show the numner of the unread meesseages in red"). The app and the site both read it,
 * so neither sums a partial list of threads.
 *
 * A SUM of the per-thread counters the server already keeps (a message sent raises the other party's, J6 zeroes the
 * reader's), never a count over messages. It reads the same view as the list (`chat_threads_open`), so a thread a block
 * has closed is in neither. Its cost is the caller's own threads, found through conversations_of_low/_high. Capped at
 * CHAT_UNREAD_CAP: a backlog of thousands answers, and reads, the same as a hundred on the badge.
 */
export async function chatUnread(tx: Queryer): Promise<number> {
  const { rows: [r] } = await tx.query(
    `SELECT coalesce(sum(CASE WHEN t.party_low = app_account_id() THEN t.unread_low ELSE t.unread_high END), 0) AS n
       FROM chat_threads_open t`);
  return Math.min(Number(r?.n ?? 0), CHAT_UNREAD_CAP);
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
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id = $2 AND m.deleted_at IS NULL`, [conversationId, id]);
  return r ? message(r, String(r.me)) : null;
}

/** J7. The messages after `afterId` (a replay for `Last-Event-ID`), oldest first, at most `max`. */
export async function messagesAfter(tx: Queryer, conversationId: string, afterId: string, max: number): Promise<Message[]> {
  const { rows } = await tx.query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id > $2::uuid AND m.deleted_at IS NULL
      ORDER BY m.id ASC LIMIT $3`, [conversationId, afterId, Math.min(Math.max(max, 1), 200)]);
  const me = rows[0] ? String(rows[0].me) : '';
  return rows.map((r) => message(r, me));
}

