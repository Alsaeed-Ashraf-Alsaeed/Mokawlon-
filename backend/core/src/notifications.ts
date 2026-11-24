// منصة مقاولون — the inbox (K1, K2, K4, K5, K6). Batch 41; no migration: the four doors are
// 0160's, the list is a plain read under `notifications_own` (RLS) with the app role's
// column grant, which withholds `legacy_target` (a Firestore id that IS a phone).
//
// A row is written by whatever caused it and never by a client (0160), so this file has no
// writer beyond "read", "read all" and "delete", and each of those is the caller's own by
// the door's WHERE: somebody else's id is a no-op, not a refusal, so a notification id
// cannot be walked to learn whether it exists.
import type { Queryer } from './properties.ts';
// The inbox pages by id, not by a minted key, but its refusal is `cursor.ts`'s one class. Until NIT-2 this
// file declared a second: a handler checking the shared class would answer this one 500 (cursor.ts's note on
// the class). Its route checked this copy, so it answered 400, but `validation_failed`, which the app shows as
// «أحد الحقول غير صحيح», where every other paged route answers `bad_cursor`.
import { BadCursorError } from './cursor.ts';
export { BadCursorError };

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
   * the app role cannot read. Or a place (`NOTIFICATION_PLACES`, 0374) for a notice about no
   * content row — a moderator queue, the reader's profile, one of the reader's own lists — with `targetId` null,
   * but for three: a complaint's case (0375), the rating a ratings-page notice is about (0458), which the page opens on, and
   * the rating a reply was given to (`ratingGiven`, 0460), which the rated person's ratings page opens on.
   */
  targetType: string | null;
  targetId: string | null;
  /**
   * 0512 (the offrw plan's case 1.7): the OFFER a notice about an offer is about — null for every other notice. `targetId` stays the
   * project (every client opens it as one), so a tap on «عرض مقابل جديد» opens the project's offers; this is the id of the one that
   * changed, for a page that scrolls to it. A notice written before 0512, or about anything else, carries null.
   */
  applicationId: string | null;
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

/**
 * Every `notification_type` (0004 and after), in the enum's order. The badge takes a set of them to leave
 * out (W-8i), and the routes refuse a name outside it before it reaches the cast, which would be 22P02 — a
 * 500 for a client's typo. Held equal to the enum by the database suite, read from pg_enum.
 */
export const NOTIFICATION_TYPES = [
  'newRating', 'newComment', 'serviceRequested', 'matchingProject', 'goodInterest', 'applicationUpdate',
  'requestUpdate', 'contactRequest', 'newMessage', 'sponsoredAdUpdate', 'propertyUpdate', 'listingUpdate', 'system',
  // 0395, the property deal (S-A): the four move as one set with the enum and the apps. propertyRated is written by property_review_write (S-B, 0402).
  'dealProposed', 'dealConfirmed', 'dealDeclined', 'propertyRated',
  // 0404, what a moderator's decision tells (M1): a type of its own so the app can give it a channel that cannot be muted. LAST, like every addition.
  'moderation',
  // 0481, a project's milestones agreed in its chat: every ask and every answer tells the other side, and the tap opens the chat.
  'projectMilestone',
] as const;
export type NotificationType = typeof NOTIFICATION_TYPES[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * TAP GAP (owner, 7 Nov: "pressing any notification … should redirect the user to the linked page"): the places a
 * notice opens when it is about no content row — `notifications.opens` (0374), a type of its own because
 * `notification_target` is also the content kinds' (content_view, slug_resolve). Reported as `targetType`, with
 * `targetId` null, or a case's id for `complaint`, or a rating's for `ratings` (0458) and `ratingGiven` (0460), so a
 * client reads one field. Held equal to the enum by the database suite.
 */
export const NOTIFICATION_PLACES = [
  'propertyQueue', 'listingQueue', 'adQueue', 'reportQueue', 'projectQueue', 'verificationQueue', 'complaintQueue',
  'account', 'complaint',
  // 0377: one of the reader's own lists — where a notice about their content taken down opens, its own page being gone.
  'myProperties', 'myListings', 'myAds', 'myRequests', 'myPortfolio', 'myChats',
  // 0446: the chats page on «مغلقة», where a notice that a chat closed with its listing opens (0447). After myChats, not last.
  'myClosedChats',
  // 0451: «عروضي», every quote the contractor filed (GET /api/v1/me/offers), where a notice opens when the project of a quote went
  // out of their reach (0452). The last of the reader's own lists, not last.
  'myOffers',
  // 0409: the reader's own ratings page (GET /api/v1/me/ratings), where a notice about a rating they received opens (0410).
  'ratings',
  // 0459: a rating the reader GAVE, by its id: the rated person's ratings page (GET /api/v1/profiles/by-rated/:id/ratings), on that
  // rating, where the notice of a reply to it opens (0460). Appended: the last place the server added.
  'ratingGiven',
] as const;

const applicationOf = (r: Record<string, unknown>): string | null =>
  r.application_id === null || r.application_id === undefined ? null : String(r.application_id);

const row = (r: Record<string, unknown>): Notification => {
  const resolved = r.target_id !== null && r.target_id !== undefined;
  if (r.opens !== null && r.opens !== undefined) {
    return {
      id: String(r.id), type: String(r.type), title: String(r.title ?? ''), body: String(r.body ?? ''), read: r.read === true,
      createdAt: new Date(r.created_at as string).toISOString(),
      targetType: String(r.opens), targetId: resolved ? String(r.target_id) : null,
      applicationId: applicationOf(r),
    };
  }
  return {
    id: String(r.id),
    type: String(r.type),
    title: String(r.title ?? ''),
    body: String(r.body ?? ''),
    read: r.read === true,
    createdAt: new Date(r.created_at as string).toISOString(),
    // G9 (owner, 6 Nov: the old app's lost features, all of them): a Firebase-era notice whose item never loaded keeps
    // its kind with no id — the one row the table allows in that shape, `legacy_target` without `target_id`
    // (notifications_check1, as 0374 restates it) — so a tap says «لم يعد هذا العنصر متاحا» instead of doing nothing. One that did load was resolved to its
    // row by the ETL (`notifications.mjs`), and opens it.
    targetType: r.target_type === null || r.target_type === undefined ? null : String(r.target_type),
    targetId: resolved ? String(r.target_id) : null,
    applicationId: applicationOf(r),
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
 * beside it, 24 buffers, 21 rows examined for 21 returned (the badge's scan is measured at
 * K2, below). Two degenerate fixtures came first and would have read as a defect: with two
 * accounts, or with the measured account holding a third of the table, the planner rightly
 * walks the primary key backward and filters — cheaper at that selectivity, wrong to
 * conclude from.
 */
export async function myNotifications(tx: Queryer, opts: { cursor?: string | null; limit?: number } = {}): Promise<Page<Notification>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  if (opts.cursor && !UUID.test(opts.cursor)) throw new BadCursorError();
  const { rows } = await tx.query(
    `SELECT n.id, n.type, n.title, n.body, n.read, n.created_at, n.target_type, n.target_id, n.opens, n.application_id
       FROM notifications n
      WHERE ($1::uuid IS NULL OR n.id < $1::uuid)
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)
      ORDER BY n.id DESC LIMIT $2`, [opts.cursor ?? null, limit + 1]);
  return { items: rows.slice(0, limit).map(row), nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

/**
 * K2. The badge: counts to twenty-one and says twenty-plus (0160), leaving out what K1 leaves out (0337) — and the
 * types the reader muted on their device (W-8i, 0342), so a muted channel never shows a number nothing in the list
 * accounts for, as the app's badge counts after its own switches (NotificationsCubit._applyUnread). K1 is not
 * filtered by them: the app hides those rows itself. [muted] is checked by the routes; none counts every type.
 *
 * MEASURED (W-8i1, `EXPLAIN (ANALYZE, BUFFERS)` as `mokawlon_app` through the function; rev11's fixture of 1,000
 * accounts × 300 rows interleaved, the reader holding 10,000 unread rows of a muted type): the count asks for the
 * types NOT muted over `notifications_unread (account_id, type, id) WHERE NOT read`, the type an index condition —
 * 19 buffers for an answer of 5, and 22 with nothing muted. The first form filtered the muted types on an index keyed
 * by id, and read 3,388 to 3,443 buffers past them: the LIMIT bounds what is counted, not what is read
 * (wire/w8i/badge-cost-59w.out).
 */
export async function unreadBadge(tx: Queryer, muted: readonly NotificationType[] = []): Promise<{ count: number; capped: boolean }> {
  const { rows: [r] } = await tx.query('SELECT count, capped FROM notifications_unread_count($1::notification_type[])', [[...new Set(muted)]]);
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
    `SELECT n.id, n.type, n.title, n.body, n.read, n.created_at, n.target_type, n.target_id, n.opens, n.application_id FROM notifications n
      WHERE n.id = $1
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)`, [id]);
  return r ? row(r) : null;
}

/** Where a target stands for the caller: shown to anyone, the caller's own and not shown (pending, rejected, withdrawn,
 *  paused), or neither — gone, or someone else's that is not shown, which row security does not let the caller read. */
export type TargetStanding = 'public' | 'own' | 'unseen';

/** The four kinds a tap can find not shown, each with its owner column and the view that shows it. */
const KINDS = [
  { type: 'request', table: 'requests', owner: 'customer_id', shown: 'request_shown' },
  { type: 'property', table: 'properties', owner: 'owner_id', shown: 'properties_live' },
  { type: 'listing', table: 'listings', owner: 'owner_id', shown: 'listings_live' },
  { type: 'sponsoredAd', table: 'sponsored_ads', owner: 'publisher_id', shown: 'sponsored_ads_live' },
] as const;
const kindOf = (t: string | null) => (t === 'good' ? 'listing' : t);

/**
 * NOTIFICATION TAPS (owner, 6 Nov: a tap opens what it is about; phone's resolveNotificationTarget "never does
 * nothing"): for one inbox page, where each request, property, listing and advert target stands for the caller — one
 * query for the page, run as the caller, so row security decides what can be read. The app opens the public page
 * first and the caller's own second; the site's inbox, which links each row, asks this to pick the page that will
 * answer, so a «your request was rejected» row no longer links a public page that 404s. Keyed `${type}:${id}`; other
 * types (`worker`) and ids that are not uuids are not asked about.
 */
export async function targetStandings(
  tx: Queryer, rows: readonly { targetType: string | null; targetId: string | null }[],
): Promise<Map<string, TargetStanding>> {
  const out = new Map<string, TargetStanding>();
  const params: string[][] = KINDS.map((k) => [...new Set(rows
    .filter((r) => kindOf(r.targetType) === k.type && r.targetId !== null && UUID.test(r.targetId))
    .map((r) => (r.targetId as string).toLowerCase()))]);
  if (params.every((p) => p.length === 0)) return out;
  const sql = KINDS.map((k, i) =>
    `SELECT '${k.type}' AS t, x.id::text AS id, EXISTS (SELECT 1 FROM ${k.shown} s WHERE s.id = x.id) AS shown,
            x.${k.owner} IS NOT DISTINCT FROM app_account_id() AS own
       FROM ${k.table} x WHERE x.id = ANY($${i + 1}::uuid[])`).join('\n     UNION ALL\n     ');
  const { rows: found } = await tx.query(sql, params);
  for (const r of found) out.set(`${r.t}:${r.id}`, r.shown === true ? 'public' : r.own === true ? 'own' : 'unseen');
  return out;
}

/** The standing of one row's target in a map `targetStandings` made: `public` for a target it does not ask about. */
export function standingOf(
  map: ReadonlyMap<string, TargetStanding>, r: { targetType: string | null; targetId: string | null },
): TargetStanding {
  const t = kindOf(r.targetType);
  if (!KINDS.some((k) => k.type === t) || !r.targetId || !UUID.test(r.targetId)) return 'public';
  return map.get(`${t}:${r.targetId.toLowerCase()}`) ?? 'unseen';
}
