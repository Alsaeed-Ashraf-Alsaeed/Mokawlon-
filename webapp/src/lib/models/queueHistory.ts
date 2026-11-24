// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G5 (owner, 6 Nov: "do all of them"): the four moderator queues' tabs — «الكل» «قيد المراجعة» «المنشورة» «المرفوضة»,
// opening on «قيد المراجعة» — and a history row as the site draws it. (Two of the queues have a fifth, below.) The words are agreed with phone (7 Nov); the
// requests' badges are the app's AskedServiceStatus.label (askedService.ts's STATUS_LABEL). G4: a published row
// carries G3's «إخفاء المحتوى»; a rejected row its reason; no decision outside «قيد المراجعة».
//
// The properties' and the goods' queues have a fifth tab, «المكتملة» (0425; the owner, 12 Nov 2026: «the admin gets the closed or
// sold properties as published … add completed section»), between «المنشورة» and «المرفوضة», as the app's `QueueTab` has it: an
// approved advert whose deal is done is filed there and not under «المنشورة». The sponsored adverts and the projects have no deal,
// and so no such tab.
//
// A history row is the queue's own TILE with the footer under it, and the whole tile and «عرض» open the advert's view from the row
// (round 18, batch T; `queueTile.ts`): the app opens the advert from the queue's own row, so every state of advert opens, which the site's
// public page, read through the live views, never did.
import { STATUS_LABEL } from "./askedService";
import { DEAL_STATUS_LABEL as LISTING_DEAL_LABEL } from "./listing";
import { DEAL_STATUS_LABEL as PROPERTY_DEAL_LABEL } from "./property";
import type { TakedownKind } from "./moderatorTakedown";
import { bodyOf, personOf, tileOf, type AdvertSheet, type HistoryPerson, type HistoryTile, type QueuedRow, type RowNames } from "./queueTile";

export type QueueTab = "all" | "pending" | "published" | "completed" | "rejected";
export type HistoryTab = Exclude<QueueTab, "pending">;
export type QueueKind = TakedownKind;
/** The queues whose adverts have a deal, and so a «المكتملة» tab. */
export type DealQueueKind = "property" | "listing";
/**
 * The history tabs a queue has: «المكتملة» only on a queue with a deal. Core throws for it on the sponsored adverts and the projects
 * (`queue-history.ts`, a programming error there), so the type refuses it, and a read of those queues cannot be asked it.
 */
export type HistoryTabOf<K extends QueueKind> = K extends DealQueueKind ? HistoryTab : Exclude<HistoryTab, "completed">;

/** The tabs in the order both front ends draw them (the app's `QueueTab`, queue_tabs.dart). */
export const QUEUE_TABS: readonly { key: QueueTab; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "pending", label: "قيد المراجعة" },
  { key: "published", label: "المنشورة" },
  { key: "completed", label: "المكتملة" },
  { key: "rejected", label: "المرفوضة" },
];

/** The queues whose adverts have a deal, and so a «المكتملة» tab (the app's `QueueTab.withDeal`; `withoutDeal` for the others). */
const WITH_DEAL: readonly QueueKind[] = ["property", "listing"] satisfies readonly DealQueueKind[];

/** The tabs a queue draws: «المكتملة» only where adverts have a deal. */
export const queueTabsOf = (kind: QueueKind): readonly { key: QueueTab; label: string }[] =>
  WITH_DEAL.includes(kind) ? QUEUE_TABS : QUEUE_TABS.filter((t) => t.key !== "completed");

export const HISTORY_COPY = {
  empty: "لا يوجد شيء في هذا التبويب",
  next: "الصفحة التالية",
  first: "أول القائمة",
  reason: "سبب الرفض:",
  view: "عرض",
  // This site's own (the app holds the row it opens in memory and so has none): the way back from an advert's view.
  back: "العودة إلى القائمة",
} as const;

/**
 * What a view says when its row is no longer on the page the address names (the advert changed since the list was read, so it moved to the
 * top): this site's own sentence, in each queue's OWN noun, the one its page says everywhere else (`kPropertyQueueGone`, `kListingQueueGone`,
 * `kAdQueueGone`, `kRequestQueueGone`: «هذا الإعلان», «هذا العرض», «هذا الإعلان», «هذا المشروع»).
 */
export const HISTORY_VIEW_GONE: Record<QueueKind, string> = {
  property: "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة",
  listing: "تعذر فتح العرض — ربما تغيّر مكانه في القائمة",
  ad: "تعذر فتح الإعلان — ربما تغيّر مكانه في القائمة",
  request: "تعذر فتح المشروع — ربما تغيّر مكانه في القائمة",
};

/**
 * The tab a query names, «قيد المراجعة» for anything else (the queue the page always opened on). «المكتملة» is a tab of the queues
 * that have it only: core refuses it for the others (a programming error there), so an address that asks it of them opens the queue.
 */
export function queueTab<K extends QueueKind>(raw: string | string[] | undefined, kind: K): "pending" | HistoryTabOf<K> {
  return typeof raw === "string" && raw !== "pending" && queueTabsOf(kind).some((t) => t.key === raw) ? (raw as HistoryTabOf<K>) : "pending";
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
 * name that is the address's own (`tab`, `cursor`, `view`) is never taken from it.
 *
 * `view` is the advert the page is to open (round 18, batch T): the page is read as it was (the same tab, the same cursor, the same
 * one bounded read) and draws that row's advert in its place, as the app opens the advert from the queue's own row. It is written
 * last, after the cursor the row was read under.
 */
export function queueHref(
  kind: QueueKind, tab: QueueTab, cursor: string | null = null, question: Readonly<Record<string, string>> = {}, view: string | null = null,
): string {
  const q = new URLSearchParams();
  if (tab !== "pending") q.set("tab", tab);
  for (const [name, value] of Object.entries(question)) if (name !== "tab" && name !== "cursor" && name !== "view") q.set(name, value);
  if (cursor) q.set("cursor", cursor);
  if (view) q.set("view", view);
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
  /** G3's hide, and «عرض», on a published row only (the app's `isPublished`: `propertyIsLive`, `listingIsLive`, `adIsLive`, `requestIsLive`). */
  hide: boolean;
  /** The queue's own card (the app's list tile), which a tap opens the advert from. */
  tile: HistoryTile;
  /** The publisher's name line, under the tile. */
  person: HistoryPerson;
}

/** A project has no title: its first line, cut at seventy, as the site's request cards title one. */
function projectTitle(details: string): string {
  const first = details.split("\n")[0]?.trim() ?? "";
  return first.length > 70 ? `${first.slice(0, 70)}…` : first;
}

/** The row's own title, as the list names it. */
function titleOf(kind: QueueKind, r: QueuedRow): string {
  return kind === "request" ? projectTitle((r as { details: string }).details) : ((r as { title: string }).title ?? "");
}

/** One row of core's history (listingHistory, propertyHistory, adHistory, requestHistory) as the list draws it. */
export function historyRow(kind: QueueKind, r: QueuedRow, names: RowNames): HistoryRow {
  const dealStatus = (r as { dealStatus?: string }).dealStatus;
  return {
    id: r.id,
    title: titleOf(kind, r),
    status: r.status,
    badge: statusBadge(kind, r.status, dealStatus),
    reason: r.status === "rejected" ? r.reviewNote.trim() : "",
    hide: isPublished(kind, r.status),
    tile: tileOf(kind, r, names),
    person: personOf(kind, r, names),
  };
}

/** The advert a tap on the row opens (`PropertyPage(property: p)` and its three kin): the row's own sheet, with its footer's facts. */
export function advertSheet(kind: QueueKind, r: QueuedRow, names: RowNames): AdvertSheet {
  const row = historyRow(kind, r, names);
  return { id: r.id, badge: row.badge, reason: row.reason, hide: row.hide, person: row.person, body: bodyOf(kind, r, names) };
}
