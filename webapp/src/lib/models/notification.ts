// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where an inbox notification points.
//
// A MODULE OF ITS OWN because it has to be testable. It was inline in
// `NotificationList.tsx`, which imported `@/lib/firebase/client` and therefore
// initialised Firebase on import — so no unit test could reach it, and that is
// how the `request` arm below came to be wrong and stay wrong. The parameter is
// structural rather than `NotificationRow`, because that type lives in a
// `server-only` module.

/**
 * The two halves of a composed `{ownerPhone}/{date}` target id.
 *
 * `notification_model.dart:128-136` is the authority: `good` AND `request` both
 * carry this shape, because both documents live under their owner's account and
 * cannot be found without knowing whose subtree to look in. The other four
 * target types are top-level ids and carry no owner half.
 */
function splitComposed(targetId: string): { owner: string; date: string } | null {
  const cut = targetId.lastIndexOf("/");
  if (cut <= 0 || cut === targetId.length - 1) return null;
  return { owner: targetId.slice(0, cut), date: targetId.slice(cut + 1) };
}

/**
 * Where a notification row points, or null when it points nowhere.
 *
 * Hoisted out of the component and exported so it can be tested. It was inline
 * and untested, which is how the `request` arm below went wrong.
 *
 * ## `request` WAS PASSING A COMPOSED ID WHERE A DATE WAS EXPECTED
 *
 * It returned `/requests/${encodeURIComponent(n.targetId)}` with the whole
 * `{customerPhone}/{askedServiceDate}`, and `requestSlugFor` is
 * `encodeURIComponent(date)` — THE DATE ALONE. Every other caller passes one
 * (`o.serviceDate`, `request.id`, `r.date`). A composite is no request's date,
 * so `parseRequestSlug` handed `load()` something that matched nothing and every
 * `request` notification in this inbox linked to a not-found page. Live today,
 * since this page reads Firestore now. (`mokawlon-3a` found it while checking a
 * claim of mine about a different endpoint.)
 *
 * AND THE HREF CARRIED THE CUSTOMER'S PHONE. `/requests/%2B9665…%2F2024-…` was
 * rendered into the DOM. `firestore.rules` records the opposite as a design
 * property — `requestSlugFor` is the date, never the phone, "so no public URL
 * carries one". This page is behind `/me/`, so it was not public, but the
 * sentence was false as written and it is the sentence a reader would rely on.
 *
 * The fix is the split `good` already had twenty lines below it: the same shape,
 * handled correctly once and not the other time, which is the argument for one
 * `splitComposed` rather than two copies.
 *
 * ## THREE OF THESE HREFS CARRY A PHONE, AND THE RULE IS ABOUT THE ADDRESS
 *
 * The first version of this comment framed the hazard as belonging to COMPOSED
 * ids, which put `worker` outside it — and a `worker` target is a bare `+9665…`,
 * so that href carries a phone too (`mokawlon-2f`). Composedness is not the
 * property that matters; what matters is whether the phone is part of the
 * canonical ADDRESS. Settled, one line each:
 *
 *   worker   KEEPS IT, and must. `/contractor/{phone}` IS the canonical URL —
 *            `page.tsx:77` sets it as the canonical, `:110` publishes it as
 *            `telephone` in the structured data, and `sitemap.ts:64` submits it.
 *            A contractor's number is their business contact and the page exists
 *            to publish it. Stripping it here would break every legacy worker
 *            link and contradict the sitemap.
 *   good     KEEPS IT, unavoidably. The legacy slug the ETL stored IS
 *            `{ownerPhone}__{date}`, so a link to a pre-rebuild good cannot be
 *            built without one.
 *   request  DOES NOT, and did. Its canonical slug is the date alone, so the
 *            phone was pure surplus — which is what made it a defect rather than
 *            a trade-off.
 *
 * Both directions are pinned in the tests, because the danger here is symmetric:
 * a reader who takes "no URL carries a phone" as general, sees
 * `/contractor/+9665…` and helpfully strips it has destroyed the address. Same
 * shape as tightening the `length <= 40` bound below — a well-meant fix at the
 * symptom that takes out what the symptom was attached to.
 *
 * A near-rescue worth naming so nobody fixes the wrong thing:
 * `parseRequestSlug` guards `length <= 40`, and a composite of a 13-character
 * Saudi number, a slash and a 26-character `DateTime.now().toString()` is
 * exactly 40 — one character from being rejected. The lookup failed regardless,
 * so tightening that bound would have hidden the symptom and left the phone in
 * the URL.
 */
import type { TargetStanding } from "../../../../backend/core/src/notifications.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";
export function notificationHref(
  n: { targetType: string | null; targetId: string | null },
): string | null {
  if (!n.targetId) return null;
  switch (n.targetType) {
    case "worker":
      return `/contractor/${encodeURIComponent(n.targetId)}`;
    // COMPOSED, like `good`. The slug is the date alone.
    case "request": {
      const parts = splitComposed(n.targetId);
      if (parts === null) return null;
      return `/requests/${encodeURIComponent(parts.date)}`;
    }
    // A property IS addressable on its own — top-level collection, the id
    // is the whole path.
    case "property":
      return `/properties/${encodeURIComponent(n.targetId)}`;
    // So is a marketplace listing, since the rebuild moved them to a
    // top-level `listings` collection. Rows of this type were unlinked
    // because the switch predated it.
    case "listing":
      return `/marketplace/${encodeURIComponent(n.targetId)}`;
    // `good` is the pre-rebuild target, whose id is the composed
    // `{ownerPhone}/{date}` of a document under the seller's account. It
    // becomes the legacy slug the migration kept on every listing, and
    // `proxy.ts` 308s that to the canonical URL — so no lookup is needed
    // here, and the id that was not addressable now is.
    //
    // THE PHONE IS IN THIS ONE ON PURPOSE and there is no way round it: the
    // legacy slug the ETL stored IS `{ownerPhone}__{date}`, so a link to a
    // pre-rebuild good cannot be built without it. `request` had no such
    // excuse — its canonical slug never contained one.
    case "good": {
      const parts = splitComposed(n.targetId);
      if (parts === null) return null;
      return `/marketplace/${encodeURIComponent(`${parts.owner}__${parts.date}`)}`;
    }
    // A `sponsoredAd` id IS addressable, and since 9-i the site has a page
    // for one (/ads/[id]); a Firestore row of this type is still left
    // unlinked here, as it was. The new backend's rows link it
    // (`apiNotificationHref`, W-2y).
    default:
      return null;
  }
}

/** Each of the reader's own lists a place opens (0377): where a notice about their content taken down goes, the
 *  content's own page answering 404 while it is hidden. */
export const PLACE_MINE: Readonly<Record<string, string>> = {
  myProperties: "/me/properties", myListings: "/me/goods", myAds: "/me/ads", myRequests: "/me/requests",
  myPortfolio: "/me/portfolio", myChats: "/me/chats",
  // 0446: a chat closed with its listing (0447): the chats page on «مغلقة», as the app opens it (notifications_page.dart,
  // ChatsPage(initialState: ChatTabState.closed)); the page's own address for that tab (chatTabs.ts's chatsHref). Since the
  // three tabs (14 Nov), «مغلقة» is the read-only chats alone, the only ones a closing notice is sent about.
  myClosedChats: "/me/chats?state=readOnly",
  // 0451 (the app's c8b331c7): «عروضي», every quote the contractor filed, where a notice opens when the project of a quote
  // went out of their reach (0452), as «حسابي» opens it.
  myOffers: "/me/offers",
};

/** The API's id (core's UUID_PATTERN): what the app's `isApiId` asks of a chat's, a rating's and a reply's id before a tap
 *  opens them. */
const API_ID = new RegExp(UUID_PATTERN);
const isApiId = (id: string | null): id is string => id !== null && API_ID.test(id);

/** Whether a row is a notice of ONE rating the reader was given (0458; the app's `NotificationTarget.namesARating`, f423c1d9):
 *  the ratings place with the rating's id. Its row offers «رد», which opens what its tap opens: the rating, its answer box open. */
export function namesARating(n: { targetType: string | null; targetId: string | null }): boolean {
  return n.targetType === "ratings" && isApiId(n.targetId);
}

/** The places that need no id: the page is the place itself (the app's `NotificationTarget.withoutId`). */
const WITHOUT_ID = new Set(["account", "ratings"]);

/** Whether a row names something a tap can open (the app's `NotificationTarget.opens`): a place, or a target with an id. A row
 *  that does and finds nothing says «لم يعد هذا العنصر متاحا», as the app's tap does when its target resolves to nothing. */
export function namesATarget(n: { targetType: string | null; targetId: string | null }): boolean {
  if (!n.targetType) return false;
  const place = Object.hasOwn(PLACE_QUEUES, n.targetType) || Object.hasOwn(PLACE_MINE, n.targetType) || WITHOUT_ID.has(n.targetType);
  return place || (n.targetId !== null && n.targetId !== "");
}

/** What a tapped notice says when what it names is gone or will not open (notifications_page.dart `notificationGoneMessage`). */
export const NOTICE_GONE = "لم يعد هذا العنصر متاحا";

/** The «رد» a notice of one rating carries (notification_tile.dart `kNoticeReply`), and the hint on any other row that opens
 *  something (its «اضغط للعرض»). */
export const NOTICE_REPLY = "رد";
export const NOTICE_OPENS = "اضغط للعرض";

/** What a screen reader hears of each row before its words (notification_tile.dart's Semantics `label`): its read state. */
export const NOTICE_UNREAD = "إشعار غير مقروء";
export const NOTICE_READ = "إشعار مقروء";

/**
 * Where a notice about a project opens, once what it is about has been read (the app's request branch of
 * `resolveNotificationTarget`: the reader's own project first, D10, then the board, D2, for whoever is shown it):
 *
 * * the reader's own: «العروض على هذا المشروع» for a notice about one of its offers (`opensProjectOffers`, the owner, 17 Nov:
 *   `applicationUpdate`, or `serviceRequested` while the project is open), the project otherwise;
 * * a board project: «عرضي على هذا المشروع» for a notice about the contractor's quote (`opensMyQuote`, 0e6c9866, 4c7d7457:
 *   `applicationUpdate` always; `serviceRequested`, or a finished project's `requestUpdate`/`system`, when they have a quote
 *   there), the project's page otherwise;
 * * neither (someone else's project a customer is not shown the board for, or one gone since the inbox was drawn): nothing,
 *   and the inbox says «لم يعد هذا العنصر متاحا», as the app's tap does.
 */
export type ProjectFound =
  | { mine: { status: string; takenDown?: boolean; id?: string } }
  | { board: { status: string }; hasQuote: boolean }
  | { none: true };

const FINISHED = new Set(["completed", "closed"]);

/** Whether a notice of `type` on a board project in `status` asks whether the contractor has a quote there (one read, on tap). */
export function asksForQuote(type: string | null, status: string): boolean {
  return type === "serviceRequested" || ((type === "requestUpdate" || type === "system") && FINISHED.has(status));
}

export function projectNoticeHref(id: string, type: string | null, found: ProjectFound): string | null {
  // A project its customer REPLACED opens as its replacement (`mine.id`, D10's `replacedBy` followed once, as the app's `mineDetailById` does).
  const at = encodeURIComponent("mine" in found && found.mine.id ? found.mine.id : id);
  if ("mine" in found) {
    // A project a report's takedown hid is read to its owner (D10, 0511) and is READ-ONLY: its page, never its offers (the app's
    // `mine != null && !mine.takenDown && opensProjectOffers(type, mine)`).
    const offers = !found.mine.takenDown && (type === "applicationUpdate" || (type === "serviceRequested" && found.mine.status === "open"));
    return offers ? `/me/requests/${at}/offers` : `/me/requests/${at}`;
  }
  if ("board" in found) {
    const quote = type === "applicationUpdate" || (asksForQuote(type, found.board.status) && found.hasQuote);
    return quote ? `/me/offers/${at}` : `/requests/${at}`;
  }
  return null;
}

/** The inbox's door to a project's notice: read on tap, as the app reads it (`/me/notifications/project/[id]`), with the
 *  notice's kind and its own id, which the inbox marks «لم يعد هذا العنصر متاحا» when the door finds nothing to open. */
export function projectNoticeDoor(id: string, type: string | null, notice?: string | null): string {
  const query = new URLSearchParams();
  if (type) query.set("type", type);
  if (notice) query.set("n", notice);
  const asked = query.toString();
  return `/me/notifications/project/${encodeURIComponent(id)}${asked ? `?${asked}` : ""}`;
}

/** Each moderator queue a place opens (0374), and the site's page for it. */
export const PLACE_QUEUES: Readonly<Record<string, string>> = {
  propertyQueue: "/admin/properties", listingQueue: "/admin/listings", adQueue: "/admin/ads", reportQueue: "/admin/reports",
  projectQueue: "/admin/projects", verificationQueue: "/admin/verification", complaintQueue: "/admin/complaints",
};

/**
 * Where a notification from the new backend points (W-2y): its target in the
 * API's vocabulary (`notification_target`) and the row's id, a uuid for every
 * type — the ETL resolved Firestore's composed `{phone}/{date}` targets to the
 * rows they named (`backend/etl/src/load/notifications.mjs`), a pre-rebuild
 * `good` to its listing among them. Each page takes the id as an address and
 * answers the canonical one: a slug where there is one, by a permanent redirect
 * (requestPagePostgres.ts, propertyPagePostgres.ts, listingPagePostgres.ts, the
 * advert's and the contractor's pages likewise). So no href here carries a
 * phone: the rows hold none (core's K1 withholds `legacy_target`). A place (0374) — a queue, the profile, a case —
 * comes with no id, or a case's, and is answered first, below.
 */
export function apiNotificationHref(
  n: { targetType: string | null; targetId: string | null; type?: string | null; id?: string | null },
  at: { standing?: TargetStanding; moderator?: boolean } = {},
): string | null {
  // TAP GAP (owner, 7 Nov, first-hand, app and site: "pressing any notification … should redirect the user to the
  // linked page"): a notice about no one row names a place (core's NOTIFICATION_PLACES, 0374) and no id. A queue opens
  // for a listed moderator, and for anyone else nothing, as phone's toast. `account` (the welcome, a decision on the reader's
  // account, Nafath, a publisher's licences) opens «حسابي», the site's /me, as the app's tap opens ProfilePage under «حسابي»:
  // who you are, the banners that ask for something, then the activity — «ملفي» (/me/profile) is a row inside it, as the app's.
  // `complaint` is one case, by its id: its page answers a party to it and nobody else (TAP GAP part 2).
  if (n.targetType !== null && Object.hasOwn(PLACE_QUEUES, n.targetType)) return at.moderator ? PLACE_QUEUES[n.targetType] : null;
  if (n.targetType !== null && Object.hasOwn(PLACE_MINE, n.targetType)) return PLACE_MINE[n.targetType];
  if (n.targetType === "account") return "/me";
  // `ratings` (0409/0410): the reader's own ratings page; on the rating a notice of one names (0458, the app's f423c1d9), its
  // answer box open when it is unanswered. One written before 0458 has no id and opens the page alone.
  if (n.targetType === "ratings") return namesARating(n) ? `/me/ratings?rating=${encodeURIComponent(n.targetId as string)}` : "/me/ratings";
  // `ratingGiven` (0460, the app's 7ddf337e): a reply to a rating the reader GAVE opens the rated person's ratings page, read
  // only, on that rating with the reply under it. An item target: nothing without its id.
  if (n.targetType === "ratingGiven") {
    if (!isApiId(n.targetId)) return null;
    const rating = encodeURIComponent(n.targetId);
    return `/people/by-rated/${rating}/ratings?rating=${rating}`;
  }
  if (n.targetType === "complaint") return n.targetId ? `/me/complaints/${encodeURIComponent(n.targetId)}` : null;
  if (!n.targetId) return null;
  const id = encodeURIComponent(n.targetId);
  // A notice about a conversation opens it (the app's ba00e0ec, the owner, 14 Nov: «… you should opne the chat»): a deal
  // proposed, confirmed or declined, a chat closed or opened again with its advert, a project's milestone (0481: each step is a
  // card in the chat, where the app's tap opens it). Only by the API's id, as the app's.
  if (n.targetType === "chat") return isApiId(n.targetId) ? `/me/chats/${id}` : null;
  // A project: the reader's own and not shown opens their page for it at once (on «العروض على هذا المشروع» for a notice about
  // its offers); a shown one may be theirs or the board's, and a contractor's quote may be on it, which the app reads on tap, so
  // the row opens the door that reads it then (projectNoticeHref). One not shown to anyone keeps the queue-or-nothing below.
  if (n.targetType === "request" && at.standing !== "unseen") {
    if (at.standing === "own") {
      const own = projectNoticeHref(n.targetId, n.type ?? null, { mine: { status: "" } });
      // A project a report's takedown hid is "own and not shown" too (its row is deleted), and its offers notice opens its read-only page,
      // never its offers: which only a read can tell, so the way to the offers reads on tap, as every other project notice does.
      return own?.endsWith("/offers") ? projectNoticeDoor(n.targetId, n.type ?? null, n.id ?? null) : own;
    }
    return projectNoticeDoor(n.targetId, n.type ?? null, n.id ?? null);
  }
  // NOTIFICATION TAPS (owner, 6 Nov; phone's resolveNotificationTarget): a target not shown to everyone opens the
  // caller's own page for it, a listed moderator's queue for it, or nothing — never a public page that 404s. The caller's own
  // property, listing or advert opens its own page, as the app's `mineDetail(id) ?? loadById(id)` opens PropertyPage,
  // ListingPage and SponsoredAdPage (`loadNotified`): off the board its id is its owner's page, which answers them alone with
  // the item and why the board does not show it (PILL-SIBLINGS, as «عقاراتي» and «بضائعي» link it; an advert's through
  // adSurfaces.ts `ownAdPage`, core's myAd_, the API's GET /me/ads/:id).
  if (at.standing === "own" || at.standing === "unseen") {
    const kind = n.targetType === "good" ? "listing" : n.targetType;
    const own: Record<string, string> = {
      request: `/me/requests/${id}`, property: `/properties/${id}`, listing: `/marketplace/${id}`, sponsoredAd: `/ads/${id}`,
    };
    const queue: Record<string, string> = {
      request: "/admin/projects", property: "/admin/properties", listing: "/admin/listings", sponsoredAd: "/admin/ads",
    };
    // Only the four kinds a standing is read for; any other keeps its page below.
    if (kind && kind in own) {
      if (at.standing === "own") return own[kind];
      return at.moderator ? queue[kind] : null;
    }
  }
  switch (n.targetType) {
    case "worker":
      return `/contractor/${id}`;
    case "request":
      return `/requests/${id}`;
    case "property":
      return `/properties/${id}`;
    case "listing":
    case "good":
      return `/marketplace/${id}`;
    case "sponsoredAd":
      return `/ads/${id}`;
    default:
      return null;
  }
}

/** One row of the inbox as the list draws it, from either database: where it points already decided. */
export interface NotificationView {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  createdAtMs: number | null;
  href: string | null;
  /** G9: the notice was about an item that no longer exists — a tap says «لم يعد هذا العنصر متاحا», as the app's does. */
  gone: boolean;
  /** It names something a tap can open (`namesATarget`): with no `href`, its tap says «لم يعد هذا العنصر متاحا»; with one, the
   *  row says «اضغط للعرض», as the app's tile. */
  opens: boolean;
  /** A notice of one rating (`namesARating`): its row offers «رد», which opens the rating with its answer box. */
  reply: boolean;
}

/** The content kinds a notice can be about (`notification_target`) — as against a place (0374), which has no row. */
const CONTENT_KINDS = new Set(["worker", "good", "request", "sponsoredAd", "property", "listing"]);

/** G9: a Firebase-era notice whose item never loaded — K1 sends its kind with no id (core's notifications.ts). */
export function noticeGone(n: { targetType: string | null; targetId: string | null }): boolean {
  return n.targetType !== null && CONTENT_KINDS.has(n.targetType) && !n.targetId;
}

/** A Firestore row (`myNotifications`), pointed by `notificationHref`. */
export function viewFromFirestoreRow(
  n: { id: string; title: string; body: string; type: string; read: boolean; createdAtMs: number | null; targetType: string | null; targetId: string | null },
): NotificationView {
  return { id: n.id, title: n.title, body: n.body, type: n.type, read: n.read, createdAtMs: n.createdAtMs, href: notificationHref(n), gone: false,
    opens: n.targetType !== null && n.targetId !== null && n.targetId !== "", reply: false };
}

/** A row of the new backend's inbox (core's K1), pointed by `apiNotificationHref` — with where its target stands for the
 *  caller (core's targetStandings) and whether the caller is a listed moderator, when the inbox read them. */
export function viewFromCore(
  n: { id: string; title: string; body: string; type: string; read: boolean; createdAt: string; targetType: string | null; targetId: string | null },
  at: { standing?: TargetStanding; moderator?: boolean } = {},
): NotificationView {
  const when = Date.parse(n.createdAt);
  return { id: n.id, title: n.title, body: n.body, type: n.type, read: n.read, createdAtMs: Number.isNaN(when) ? null : when, href: apiNotificationHref(n, at),
    gone: noticeGone(n), opens: namesATarget(n), reply: namesARating(n) };
}

/**
 * Each notice type's accent (notification_tile.dart `notificationTypeColor`), the colour of its row's rail and its unread glow,
 * so the inbox reads as the same product. `MyStyles.c2`, the brand green, is the site's accent token. An unknown type wears
 * the generic notice's grey (`system`).
 */
const C2 = "var(--color-accent)";
export const NOTICE_TONE: Readonly<Record<string, string>> = {
  newRating: "#E0A612", newComment: "#2E6FA8", serviceRequested: C2, matchingProject: C2, goodInterest: "#C1612B",
  applicationUpdate: "#2F8F5B", requestUpdate: "#7A5AA8", contactRequest: "#1F7A8C", newMessage: "#2E6FA8",
  sponsoredAdUpdate: "#B8860B", propertyUpdate: C2, listingUpdate: C2, system: "#5B6B60", dealProposed: C2,
  dealConfirmed: "#2F8F5B", dealDeclined: "#B3402B", propertyRated: "#E0A612", moderation: "#8E3B5A", projectMilestone: "#2E7D5B",
};
export const noticeTone = (type: string): string => (Object.hasOwn(NOTICE_TONE, type) ? NOTICE_TONE[type] : NOTICE_TONE.system);

/** The glyphs the inbox draws, named by the Material icon the app's tile draws for a type (`Icons.<name>`). */
export type NoticeGlyph =
  | "star_rounded" | "mode_comment_outlined" | "assignment_outlined" | "work_outline" | "shopping_bag_outlined"
  | "how_to_reg_outlined" | "update_outlined" | "phone_in_talk_outlined" | "forum_outlined" | "campaign_outlined"
  | "home_work_outlined" | "inventory_2_outlined" | "info_outline" | "handshake_outlined" | "task_alt_outlined"
  | "highlight_off_outlined" | "star_outline_rounded" | "admin_panel_settings_outlined" | "flag_outlined";

/**
 * Each notice type's glyph (notification_tile.dart `notificationTypeIcon`), keyed by the wire type and named by the app's
 * Material icon, so the pin reads the Dart's `case NotificationType.x: return Icons.y` pairs as they stand. A project on offer
 * wears the briefcase beside the clipboard of one under way, the administration its own shield, a milestone its flag. An
 * unknown type wears the generic notice's (`system`), as the app's `notificationTypeFromWire` reads it.
 */
export const NOTICE_ICON: Readonly<Record<string, NoticeGlyph>> = {
  newRating: "star_rounded", newComment: "mode_comment_outlined", serviceRequested: "assignment_outlined",
  matchingProject: "work_outline", goodInterest: "shopping_bag_outlined", applicationUpdate: "how_to_reg_outlined",
  requestUpdate: "update_outlined", contactRequest: "phone_in_talk_outlined", newMessage: "forum_outlined",
  sponsoredAdUpdate: "campaign_outlined", propertyUpdate: "home_work_outlined", listingUpdate: "inventory_2_outlined",
  system: "info_outline", dealProposed: "handshake_outlined", dealConfirmed: "task_alt_outlined",
  dealDeclined: "highlight_off_outlined", propertyRated: "star_outline_rounded", moderation: "admin_panel_settings_outlined",
  projectMilestone: "flag_outlined",
};
export const noticeIcon = (type: string): NoticeGlyph => (Object.hasOwn(NOTICE_ICON, type) ? NOTICE_ICON[type] : NOTICE_ICON.system);
