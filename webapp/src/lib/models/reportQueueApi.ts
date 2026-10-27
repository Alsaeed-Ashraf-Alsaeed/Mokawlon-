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
  /** Other reports still open against the same account. */
  openAgainstReported: number;
}

/** What core's O2 answers per report, narrowed to the row (`ReportRowApi`). */
export function reportRow(r: {
  id: string; kindLabel: string; reasonLabel: string; details: string; contentSummary: string;
  reportedName: string | null; reportedPhone: string | null; openAgainstReported: number;
}): ReportRowApi {
  return {
    id: r.id, kindLabel: r.kindLabel, reasonLabel: r.reasonLabel, details: r.details, contentSummary: r.contentSummary,
    reportedName: r.reportedName ?? "", reportedPhone: r.reportedPhone ?? "", openAgainstReported: r.openAgainstReported,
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
  // This half's own: a report another moderator decided meanwhile, or one routed elsewhere (O3's 404 and 409).
  gone: "لم يعد هذا البلاغ في الانتظار",
  openOthers: "بلاغات أخرى مفتوحة ضده:",
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

/** O3's body: the verdict, and the note (`decisionNote`). */
export function decisionBody(status: "resolved" | "dismissed", note: string): { status: "resolved" | "dismissed"; note: string | null } {
  return { status, note: decisionNote(note) };
}

/**
 * O3's answer (`adminDecision`): not in this queue any more on 404 — another moderator decided it, or it is gone — and
 * on 409, routed elsewhere; the row leaves with this half's sentence.
 */
export function decisionAnswered(r: ApiResult<unknown>): Decided {
  return answered(r, { gone: REPORT_QUEUE_COPY.gone, goneCodes: ["not_found", "conflict"] });
}
