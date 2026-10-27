// منصة مقاولون — the reports queue on the new backend (W-12b): what a row shows, what a decision sends to O3, and what
// its answer means. ReportQueueApi draws these and decides nothing.
//
// The Firebase half (ReportQueue) is the model: the pending reports, newest first, each closed as acted on («تم اتخاذ
// إجراء», resolved) or turned down («رفض البلاغ», dismissed) with an optional note of up to 300 characters, in its
// words. The queue is core's O2 read in-process as the moderator; the decision is the API's O3, POST
// /admin/reports/:id/resolve, from the browser — the moderator's own sign-in signs it, as the Firebase half's rule
// checks `resolvedBy == request.auth.uid`.
import type { ApiResult } from "../api/client";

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
  failed: "تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف",
  // This half's own: a report another moderator decided meanwhile, or one routed elsewhere (O3's 404 and 409).
  gone: "لم يعد هذا البلاغ في الانتظار",
  openOthers: "بلاغات أخرى مفتوحة ضده:",
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

/** O3's note: as the Firebase half caps it, 300 characters, counted as the API's schema counts them. */
export const NOTE_MAX = 300;

/** O3's body: the verdict, and the note trimmed and cut between characters — none when it is empty. */
export function decisionBody(status: "resolved" | "dismissed", note: string): { status: "resolved" | "dismissed"; note: string | null } {
  const cut = Array.from(note.trim()).slice(0, NOTE_MAX).join("");
  return { status, note: cut === "" ? null : cut };
}

export type Decided =
  | { kind: "decided" }
  | { kind: "gone"; message: string }
  | { kind: "stepUp" }
  | { kind: "failed"; message: string };

/**
 * O3's answer. Decided on 200. Not in this queue any more — 404, another moderator decided it or it is gone, or 409,
 * routed elsewhere — the row leaves with this half's sentence. 403 is the step-up lapsed (`not_elevated`): the page is
 * read again, and the gate asks for the code. Anything else, a lost connection included, is the Firebase half's line,
 * and the row stays. By code, never by status alone.
 */
export function decisionAnswered(r: ApiResult<unknown>): Decided {
  if (r.ok) return { kind: "decided" };
  const { code } = r.error;
  if (code === "not_found" || code === "conflict") return { kind: "gone", message: REPORT_QUEUE_COPY.gone };
  if (code === "forbidden") return { kind: "stepUp" };
  return { kind: "failed", message: REPORT_QUEUE_COPY.failed };
}
