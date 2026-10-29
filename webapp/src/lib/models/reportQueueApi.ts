// منصة مقاولون — the reports queue on the new backend (W-12b): what a row shows, what a decision sends to O3, and what
// its answer means. ReportQueueApi draws these and decides nothing.
//
// The Firebase half (ReportQueue) is the model: the pending reports, newest first, each closed as acted on («تم اتخاذ
// إجراء», resolved) or turned down («رفض البلاغ», dismissed) with an optional note of up to 300 characters, in its
// words. The queue is core's O2 read in-process as the moderator; the decision is the API's O3, POST
// /admin/reports/:id/resolve, from the browser — the moderator's own sign-in signs it, as the Firebase half's rule
// checks `resolvedBy == request.auth.uid`.
import type { ApiResult } from "../api/client";
import { DECISION_FAILED, NOTE_MAX, decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

export { NOTE_MAX, type Decided };

/** One row as the page draws it: only what is shown, so nothing else reaches the browser. */
export interface ReportRowApi {
  id: string;
  kindLabel: string;
  reasonLabel: string;
  details: string;
  contentSummary: string;
  reportedName: string;
  reportedPhone: string;
  /** The OTHER reports still open against the same account — this one not counted. */
  othersOpenAgainst: number;
}

/** What core's O2 answers per report, narrowed to the row (`ReportRowApi`). */
export function reportRow(r: {
  id: string; kindLabel: string; reasonLabel: string; details: string; contentSummary: string;
  reportedName: string | null; reportedPhone: string | null; openAgainstReported: number;
}): ReportRowApi {
  return {
    id: r.id, kindLabel: r.kindLabel, reasonLabel: r.reasonLabel, details: r.details, contentSummary: r.contentSummary,
    reportedName: r.reportedName ?? "", reportedPhone: r.reportedPhone ?? "",
    // O2's count is report_queue's open_against_reported (0120): EVERY pending report against the account, this one
    // included (0120's test: two reports, each row reads 2). The queue lists pending reports only, so the others are
    // one fewer; a report against no account counts none, itself not among them (W-12 F2).
    othersOpenAgainst: Math.max(0, r.openAgainstReported - 1),
  };
}

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const REPORT_QUEUE_COPY = {
  empty: "لا توجد بلاغات معلّقة",
  resolve: "تم اتخاذ إجراء",
  dismiss: "رفض البلاغ",
  notePlaceholder: "ملاحظة (اختياري)",
  against: "ضد",
  failed: DECISION_FAILED,
  // This half's own: a report no longer there for O3 to decide (its 404) — one another moderator decided meanwhile is not
  // refused, the door decides it again (adminDecision, W-12 F1) — and one this moderator may not decide (409 `routed`).
  gone: "لم يعد هذا البلاغ في الانتظار",
  routed: "لا يمكنك البت في هذا البلاغ لصلتك بأحد طرفيه — يبت فيه مشرف آخر",
  openOthers: "بلاغات أخرى مفتوحة ضده:",
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

/** O3's body: the verdict, and the note (`decisionNote`). */
export function decisionBody(status: "resolved" | "dismissed", note: string): { status: "resolved" | "dismissed"; note: string | null } {
  return { status, note: decisionNote(note) };
}

/** What O3's answer means: the shared rules, and the conflict only routing makes. */
export type ReportDecided = Decided | { kind: "routed"; message: string };

/**
 * O3's answer (`adminDecision`): on 404 the report is no longer there and the row leaves with this half's sentence. On
 * 409 `routed` (0165's rule) this moderator is related to a party: the report still waits, for another moderator, so
 * the row STAYS, with the sentence that says why — as verification's P5 and the register's Q9 read the same refusal
 * (W-12 F3). O3's other 409 reasons are its takedown's and restore's, which this half does not send.
 */
export function decisionAnswered(r: ApiResult<unknown>): ReportDecided {
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "routed") return { kind: "routed", message: REPORT_QUEUE_COPY.routed };
  return answered(r, { gone: REPORT_QUEUE_COPY.gone });
}
