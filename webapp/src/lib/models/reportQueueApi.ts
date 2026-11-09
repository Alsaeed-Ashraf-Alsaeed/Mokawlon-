// منصة مقاولون — the reports queue on the new backend (W-12b): what a row shows, what a decision sends to O3, and what
// its answer means. ReportQueueApi draws these and decides nothing.
//
// The model is the APP's queue on its API build (ReportQueueApiPage, mobile-app/lib/ui/pages/report_queue_api_page.dart),
// which says what the app's Firebase page says (PARITY-REPORTS): three tabs, each one status of O2's, newest filed first;
// a pending report closed as acted on («تمت المعالجة», resolved), which asks «ما الذي تم عمله؟», or as needing nothing
// («صرف النظر», dismissed) in one tap with no note. The queue is core's O2 read in-process as the moderator; the decision
// is the API's O3, POST /admin/reports/:id/resolve, from the browser — the moderator's own sign-in signs it.
import type { ApiResult } from "../api/client";
import { NOTE_MAX, decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";
import { agoLabel } from "./time";

export { NOTE_MAX, type Decided };

/** O2's three statuses, one tab each. O2 serves one at a time, so there is no «الكل». */
export type ReportTab = "pending" | "resolved" | "dismissed";

/** The tabs in the app's order and its words (ReportStatus.label, content_report_model.dart). */
export const REPORT_TABS: readonly { key: ReportTab; label: string }[] = [
  { key: "pending", label: "بانتظار المراجعة" },
  { key: "resolved", label: "تمت المعالجة" },
  { key: "dismissed", label: "لا يستدعي إجراء" },
];

/** A tab's address, and a page of it after `cursor`: the pending tab is the page itself. */
export function reportsHref(tab: ReportTab, cursor: string | null = null): string {
  const q = new URLSearchParams();
  if (tab !== "pending") q.set("status", tab);
  if (cursor) q.set("cursor", cursor);
  const query = q.toString();
  return query === "" ? "/admin/reports" : `/admin/reports?${query}`;
}

/** The tab an address names: `?status=resolved` or `?status=dismissed`, and pending for anything else. */
export function reportTab(status: unknown): ReportTab {
  return status === "resolved" || status === "dismissed" ? status : "pending";
}

/**
 * One row as the page draws it: only what is shown, so nothing else reaches the browser — and the reported account's id,
 * which «عرض الحساب» opens and which the open count is lowered by. The reporter's number, as the app's card draws it
 * («المُبلِّغ:»): the moderators who open this queue see who reported (owner, 9 November 2026, answer A: "the admin can
 * see it", on both). Never the reporter's id.
 */
export interface ReportRowApi {
  id: string;
  status: ReportTab;
  kindLabel: string;
  reasonLabel: string;
  details: string;
  contentSummary: string;
  /** When it was filed, as every card on the site says it (`agoLabel`). */
  filedLabel: string;
  /** The verdict's note, on a closed report; empty on a pending one. */
  resolutionNote: string;
  /** The reported account; empty for a report against no account. */
  reportedId: string;
  reportedName: string;
  reportedPhone: string;
  /** Who reported, by number; empty for a guest's report, or a reporter with none. */
  reporterPhone: string;
  /** The OTHER reports still open against the same account — this one not counted. */
  othersOpenAgainst: number;
  /** The pictures the contractor dropped from the reported project while this report was open, kept until it closes
   *  (REPORT-HOLD, 0370/0371), newest first; empty for any other report and on a closed one. */
  heldPhotos: string[];
}

/** What core's O2 answers per report, narrowed to the row (`ReportRowApi`). */
export function reportRow(r: {
  id: string; status: string; kindLabel: string; reasonLabel: string; details: string; contentSummary: string; filedAt: string;
  resolutionNote: string; reportedId: string | null; reportedName: string | null; reportedPhone: string | null;
  reporterPhone: string | null; openAgainstReported: number; heldPhotos: readonly string[];
}, now = new Date()): ReportRowApi {
  const status = reportTab(r.status);
  return {
    id: r.id, status, kindLabel: r.kindLabel, reasonLabel: r.reasonLabel, details: r.details, contentSummary: r.contentSummary,
    filedLabel: agoLabel(new Date(r.filedAt), now) ?? "",
    resolutionNote: status === "pending" ? "" : r.resolutionNote,
    reportedId: r.reportedId ?? "", reportedName: r.reportedName ?? "", reportedPhone: r.reportedPhone ?? "",
    reporterPhone: (r.reporterPhone ?? "").trim(),
    // O2's count is report_queue's open_against_reported (0120): EVERY pending report against the account, this one
    // included while it is pending (0120's test: two reports, each row reads 2). So a pending row is one fewer and a
    // closed row is the count itself, as the app's QueuedReport.fromJson reads it; a report against no account counts
    // none, itself not among them (W-12 F2).
    othersOpenAgainst: Math.max(0, status === "pending" ? r.openAgainstReported - 1 : r.openAgainstReported),
    // Closing a report lets its pictures go (0370), so a closed row draws none, whatever a stale read carried.
    heldPhotos: status === "pending" ? [...r.heldPhotos] : [],
  };
}

/**
 * The rows once `decided` has left the pending tab — decided, or found gone — and each other row against the same
 * account counts one fewer open besides itself, as O2 would now count it (the app's `_decided` and
 * QueuedReport.oneFewerOpen, phone's R-3). Never below none. A report against no account lowers nothing. Only for a row
 * still drawn: a list read again since counts without it already.
 */
export function withoutDecided(rows: readonly ReportRowApi[], decided: ReportRowApi): ReportRowApi[] {
  if (!rows.some((r) => r.id === decided.id)) return [...rows];
  const account = decided.reportedId;
  return rows
    .filter((r) => r.id !== decided.id)
    .map((r) => (account !== "" && r.reportedId === account ? { ...r, othersOpenAgainst: Math.max(0, r.othersOpenAgainst - 1) } : r));
}

/**
 * The parties line: «المُبلَّغ عنه:» and the account's name and number, or nothing for a report against no account (the
 * app's R-5). The number is drawn left to right by the half (`dir="ltr"`), as the app isolates it (R-4).
 */
export function reportedParty(r: Pick<ReportRowApi, "reportedName" | "reportedPhone">): { name: string; phone: string } | null {
  const name = r.reportedName.trim();
  const phone = r.reportedPhone.trim();
  return name === "" && phone === "" ? null : { name, phone };
}

/** The queue's sentences: the app's, word for word (report_queue_api_page.dart), and the site's own where it has none. */
export const REPORT_QUEUE_COPY = {
  emptyPending: "لا توجد بلاغات بانتظار المراجعة",
  emptyClosed: "لا توجد بلاغات هنا",
  resolve: "تمت المعالجة",
  dismiss: "صرف النظر",
  noteTitle: "ما الذي تم عمله؟",
  noteHint: "مثال: تم حذف المحتوى المخالف",
  noteCancel: "إلغاء",
  noteConfirm: "إغلاق البلاغ",
  resolved: "تم إغلاق البلاغ",
  dismissed: "تم صرف البلاغ",
  failed: "تعذر حفظ القرار، حاول مرة أخرى",
  reported: "المُبلَّغ عنه:",
  reporter: "المُبلِّغ:",
  decision: "القرار:",
  viewAccount: "عرض الحساب",
  noPage: "لا توجد صفحة عامة لهذا الحساب",
  // The API's own sentences, which the app took from this half: a report no longer there for O3 to decide (its 404) —
  // one another moderator decided meanwhile is not refused, the door decides it again (adminDecision, W-12 F1) — and
  // one this moderator may not decide (409 `routed`); and the count of others open.
  gone: "لم يعد هذا البلاغ في الانتظار",
  routed: "لا يمكنك البت في هذا البلاغ لصلتك بأحد طرفيه — يبت فيه مشرف آخر",
  openOthers: "بلاغات أخرى مفتوحة ضده:",
  // REPORT-HOLD (0370/0371): the heading over the pictures a contractor dropped from the reported project after the
  // report, kept for the moderator until it closes: the app's kReportQueueHeldPhotos (phone's c7993aef), word for word.
  heldPhotos: "صور حذفها المقاول من المشروع بعد البلاغ",
  // The site's paging, as on its other queues.
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

/** O3's body: the verdict, and the note (`decisionNote`) on a resolution only — a dismissal sends none, as the app's. */
export function decisionBody(status: "resolved" | "dismissed", note: string): { status: "resolved" | "dismissed"; note: string | null } {
  return { status, note: status === "resolved" ? decisionNote(note) : null };
}

/** What O3's answer means: the shared rules, and the conflict only routing makes. */
export type ReportDecided = Decided | { kind: "routed"; message: string };

/**
 * O3's answer (`adminDecision`): on 404 the report is no longer there and the row leaves with this half's sentence. On
 * 409 `routed` (0165's rule) this moderator is related to a party: the report still waits, for another moderator, so
 * the row STAYS, with the sentence that says why — as verification's P5 and the register's Q9 read the same refusal
 * (W-12 F3). O3's other 409 reasons are its takedown's and restore's, which this half does not send. Any other failure
 * is the app's line, and the row stays.
 */
export function decisionAnswered(r: ApiResult<unknown>): ReportDecided {
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "routed") return { kind: "routed", message: REPORT_QUEUE_COPY.routed };
  return answered(r, { gone: REPORT_QUEUE_COPY.gone, failed: REPORT_QUEUE_COPY.failed });
}

/** What C2 answers «عرض الحساب»: the account's public page, or none. */
export type AccountPage = { kind: "open"; href: string } | { kind: "none"; message: string };

/**
 * C2's answer for the reported account, by its id. A contractor who is listed has a page, at its canonical address
 * (`contractorDetail`'s). C2 says the same 404 for a customer, a suspended contractor and a deleted account, so the
 * sentence says what is true of all three (the app's kReportQueueNoPage). Anything else, a lost connection included, is
 * the site's sentence for its code (`apiMessage`).
 */
export function accountPageAnswered(
  r: ApiResult<{ id: string; slug: string | null }>, message: (e: { code: string }) => string,
): AccountPage {
  if (r.ok) return { kind: "open", href: `/contractor/${encodeURIComponent(r.data.slug ?? r.data.id)}` };
  if (r.error.code === "not_found") return { kind: "none", message: REPORT_QUEUE_COPY.noPage };
  return { kind: "none", message: message(r.error) };
}
