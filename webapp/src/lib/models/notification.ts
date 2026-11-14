// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
};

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
  n: { targetType: string | null; targetId: string | null },
  at: { standing?: TargetStanding; moderator?: boolean } = {},
): string | null {
  // TAP GAP (owner, 7 Nov, first-hand, app and site: "pressing any notification … should redirect the user to the
  // linked page"): a notice about no one row names a place (core's NOTIFICATION_PLACES, 0374) and no id. A queue opens
  // for a listed moderator, and for anyone else nothing, as phone's toast; the welcome opens the reader's own profile.
  // `complaint` is one case, by its id: its page answers a party to it and nobody else (TAP GAP part 2).
  if (n.targetType !== null && Object.hasOwn(PLACE_QUEUES, n.targetType)) return at.moderator ? PLACE_QUEUES[n.targetType] : null;
  if (n.targetType !== null && Object.hasOwn(PLACE_MINE, n.targetType)) return PLACE_MINE[n.targetType];
  // `ratings` (0409/0410) is the app's ratings page, which the site does not have while it is paused (owner, 10 Nov): the
  // profile, where the account's ratings are, stands in for it until the site gains the page.
  if (n.targetType === "account" || n.targetType === "ratings") return "/me/profile";
  if (n.targetType === "complaint") return n.targetId ? `/me/complaints/${encodeURIComponent(n.targetId)}` : null;
  if (!n.targetId) return null;
  const id = encodeURIComponent(n.targetId);
  // NOTIFICATION TAPS (owner, 6 Nov; phone's resolveNotificationTarget): a target not shown to everyone opens the
  // caller's own page for it, a listed moderator's queue for it, or nothing — never a public page that 404s.
  if (at.standing === "own" || at.standing === "unseen") {
    const kind = n.targetType === "good" ? "listing" : n.targetType;
    const own: Record<string, string> = {
      request: `/me/requests/${id}`, property: "/me/properties", listing: "/me/goods", sponsoredAd: "/me/ads",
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
  return { id: n.id, title: n.title, body: n.body, type: n.type, read: n.read, createdAtMs: n.createdAtMs, href: notificationHref(n), gone: false };
}

/** A row of the new backend's inbox (core's K1), pointed by `apiNotificationHref` — with where its target stands for the
 *  caller (core's targetStandings) and whether the caller is a listed moderator, when the inbox read them. */
export function viewFromCore(
  n: { id: string; title: string; body: string; type: string; read: boolean; createdAt: string; targetType: string | null; targetId: string | null },
  at: { standing?: TargetStanding; moderator?: boolean } = {},
): NotificationView {
  const when = Date.parse(n.createdAt);
  return { id: n.id, title: n.title, body: n.body, type: n.type, read: n.read, createdAtMs: Number.isNaN(when) ? null : when, href: apiNotificationHref(n, at),
    gone: noticeGone(n) };
}
