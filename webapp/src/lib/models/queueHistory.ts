// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G5 (owner, 6 Nov: "do all of them"): the four moderator queues' tabs — «الكل» «قيد المراجعة» «المنشورة» «المرفوضة»,
// opening on «قيد المراجعة» — and a history row as the site draws it. The words are agreed with phone (7 Nov); the
// requests' badges are the app's AskedServiceStatus.label (askedService.ts's STATUS_LABEL). G4: a published row
// carries G3's «إخفاء المحتوى»; a rejected row its reason; no decision outside «قيد المراجعة».
//
// The properties' and the goods' queues have a fifth tab, «المكتملة» (0425; the owner, 12 Nov 2026: «the admin gets the closed or
// sold properties as published … add completed section»), between «المنشورة» and «المرفوضة», as the app's `QueueTab` has it: an
// approved advert whose deal is done is filed there and not under «المنشورة». The sponsored adverts and the projects have no deal,
// and so no such tab.
import { STATUS_LABEL } from "./askedService";
import { DEAL_STATUS_LABEL as LISTING_DEAL_LABEL } from "./listing";
import { DEAL_STATUS_LABEL as PROPERTY_DEAL_LABEL } from "./property";
import type { TakedownKind } from "./moderatorTakedown";
import { savedPinOf, type SavedPin } from "./savedLocation";

export type QueueTab = "all" | "pending" | "published" | "completed" | "rejected";
export type HistoryTab = Exclude<QueueTab, "pending">;
export type QueueKind = TakedownKind;

/** The tabs in the order both front ends draw them (the app's `QueueTab`, queue_tabs.dart). */
export const QUEUE_TABS: readonly { key: QueueTab; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "pending", label: "قيد المراجعة" },
  { key: "published", label: "المنشورة" },
  { key: "completed", label: "المكتملة" },
  { key: "rejected", label: "المرفوضة" },
];

/** The queues whose adverts have a deal, and so a «المكتملة» tab (the app's `QueueTab.withDeal`; `withoutDeal` for the others). */
const WITH_DEAL: readonly QueueKind[] = ["property", "listing"];

/** The tabs a queue draws: «المكتملة» only where adverts have a deal. */
export const queueTabsOf = (kind: QueueKind): readonly { key: QueueTab; label: string }[] =>
  WITH_DEAL.includes(kind) ? QUEUE_TABS : QUEUE_TABS.filter((t) => t.key !== "completed");

export const HISTORY_COPY = {
  empty: "لا يوجد شيء في هذا التبويب",
  next: "الصفحة التالية",
  first: "أول القائمة",
  reason: "سبب الرفض:",
  view: "عرض",
} as const;

/**
 * The tab a query names, «قيد المراجعة» for anything else (the queue the page always opened on). «المكتملة» is a tab of the queues
 * that have it only: core refuses it for the others (a programming error there), so an address that asks it of them opens the queue.
 */
export function queueTab(raw: string | string[] | undefined, kind: QueueKind): QueueTab {
  return typeof raw === "string" && raw !== "pending" && queueTabsOf(kind).some((t) => t.key === raw) ? (raw as QueueTab) : "pending";
}

/** Each queue's own page on the site. */
export const QUEUE_PAGE: Record<QueueKind, string> = {
  listing: "/admin/listings", property: "/admin/properties", ad: "/admin/ads", request: "/admin/projects",
};

/**
 * A tab's address, and a page of it after `cursor`; «قيد المراجعة» is the page itself.
 *
 * `question` is the query of what «قيد المراجعة» is narrowed to and in what order (G13's own names, `filterQuery`), which the
 * properties queue keeps across a tab switch as the app does (`_selectTab` leaves `_filter` alone and reads it again on the way
 * back): every link carries it, the open tab's included, and a history page ignores it. Another queue has none and passes none. A
 * name that is the address's own (`tab`, `cursor`) is never taken from it.
 */
export function queueHref(
  kind: QueueKind, tab: QueueTab, cursor: string | null = null, question: Readonly<Record<string, string>> = {},
): string {
  const q = new URLSearchParams();
  if (tab !== "pending") q.set("tab", tab);
  for (const [name, value] of Object.entries(question)) if (name !== "tab" && name !== "cursor") q.set(name, value);
  if (cursor) q.set("cursor", cursor);
  const query = q.toString();
  return query === "" ? QUEUE_PAGE[kind] : `${QUEUE_PAGE[kind]}?${query}`;
}

const MODERATION_LABEL: Record<string, string> = { pending: "قيد المراجعة", approved: "منشور", rejected: "مرفوض" };

/** Where an advert's deal is done: the status that says so and the word for it, the app's own (`PropertyDealStatus.closed.label`, `ListingDealStatus.sold.label`). */
const DEAL_DONE: Partial<Record<QueueKind, { status: string; label: string }>> = {
  property: { status: "closed", label: PROPERTY_DEAL_LABEL.closed },
  listing: { status: "sold", label: LISTING_DEAL_LABEL.sold },
};

/**
 * A row's badge: the moderation words for an advert, the app's request words for a project. A sold or rented advert says so (0425),
 * not «منشور» — it is under «المكتملة» and off the board — wherever it is listed («الكل» too); a deal that is not done changes nothing.
 */
export function statusBadge(kind: QueueKind, status: string, dealStatus?: string): string {
  if (kind === "request") return (STATUS_LABEL as Record<string, string>)[status] ?? status;
  const done = DEAL_DONE[kind];
  if (done && status === "approved" && dealStatus === done.status) return done.label;
  return MODERATION_LABEL[status] ?? status;
}

/** Whether the row is live, so G3's hide applies: approved, or an open project. */
export function isPublished(kind: QueueKind, status: string): boolean {
  return kind === "request" ? status === "open" : status === "approved";
}

export interface HistoryRow {
  id: string;
  title: string;
  status: string;
  badge: string;
  /** The reason the owner was given, shown on a rejected row; empty otherwise. */
  reason: string;
  /** The public page, for a published row; null otherwise. */
  href: string | null;
  /** G3's hide, on a published row only. */
  hide: boolean;
  /** Where the advertisement is, on a property's row (the app's history row opens the advert's page, which draws its
   *  saved-location map, a rejected advert's included); null where none was placed, and on every other queue's. */
  pin: SavedPin | null;
}

const PUBLIC: Record<QueueKind, (id: string) => string> = {
  listing: (id) => `/marketplace/${encodeURIComponent(id)}`, property: (id) => `/properties/${encodeURIComponent(id)}`,
  ad: (id) => `/ads/${encodeURIComponent(id)}`, request: (id) => `/requests/${encodeURIComponent(id)}`,
};

/** A project has no title: its first line, cut at seventy, as the site's request cards title one. */
function projectTitle(details: string): string {
  const first = details.split("\n")[0]?.trim() ?? "";
  return first.length > 70 ? `${first.slice(0, 70)}…` : first;
}

/** One row of core's history (listingHistory, propertyHistory, adHistory, requestHistory) as the list draws it. */
export function historyRow(
  kind: QueueKind,
  r: { id: string; status: string; reviewNote: string; title?: string; details?: string; lat?: number | null; lng?: number | null; offerGroup?: string; dealStatus?: string },
): HistoryRow {
  const live = isPublished(kind, r.status);
  return {
    id: r.id,
    title: kind === "request" ? projectTitle(r.details ?? "") : (r.title ?? ""),
    status: r.status,
    badge: statusBadge(kind, r.status, r.dealStatus),
    reason: r.status === "rejected" ? r.reviewNote.trim() : "",
    href: live ? PUBLIC[kind](r.id) : null,
    hide: live,
    pin: kind === "property" ? savedPinOf(r.lat, r.lng, r.offerGroup) : null,
  };
}
