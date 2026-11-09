// منصة مقاولون — the verification queue on the new backend (W-12g): what a row shows, what a verdict sends to the API's
// P5, and what its answer means. VerificationQueueApi draws these and decides nothing.
//
// The Firebase half (VerificationQueue) is the model: the requests waiting, oldest first, each with the contractor, the
// document's kind and number, and the document itself to look at; verified («توثيق») or refused («رفض»), with a note
// the contractor reads or none; in its words. On the new backend the document is opened through P6, which records the
// look and redirects to a GET signed for sixty seconds, and the verdict names the submission the moderator read (P5).
import type { ApiResult } from "../api/client";
import { decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

/** The documents a contractor verifies with, as the Firebase half labels them. */
const DOC_LABEL: Record<string, string> = {
  commercialRegistration: "السجل التجاري",
  freelanceCertificate: "وثيقة العمل الحر",
};

/**
 * One row as the page draws it: only what is shown, so nothing else reaches the browser — not who decided, the
 * document's storage path, or the dates. The contractor's number is the moderator's to see (P4 serves it, and the
 * Firebase half shows it); their page is linked by account, as the site's contractor pages resolve one.
 */
export interface VerificationRowApi {
  accountId: string;
  /** The submission this row shows, which the verdict names back (P5 refuses one replaced since). */
  submissions: number;
  name: string;
  phone: string;
  profileHref: string;
  documentLabel: string;
  documentNumber: string;
  /** The number does not have its document's shape (0110's number_well_formed). */
  numberMalformed: boolean;
  /** P6's address for the document, or null where the request points at none. */
  documentHref: string | null;
  /** The view's own sentence on the automatic scan — «لم يُفحص المستند بعد» where none has read it (0286). */
  scanNote: string;
  /** The scan read the document and found it does not match. */
  scanMismatch: boolean;
}

/** Core's P4 row, narrowed to the row (`VerificationRowApi`). */
export function verificationRow(v: {
  accountId: string; contractorName: string; accountName: string; contractorPhone: string; document: string;
  documentNumber: string; numberWellFormed: boolean; submissions: number; documentOrdinal: number | null;
  documentScanned: boolean; documentMatches: boolean | null; documentScanNote: string;
}): VerificationRowApi {
  const id = encodeURIComponent(v.accountId);
  return {
    accountId: v.accountId,
    submissions: v.submissions,
    name: v.contractorName.trim() || v.accountName.trim(),
    phone: v.contractorPhone,
    profileHref: `/contractor/${id}`,
    documentLabel: DOC_LABEL[v.document] ?? v.document,
    documentNumber: v.documentNumber,
    numberMalformed: !v.numberWellFormed,
    documentHref: v.documentOrdinal === null ? null : `/api/v1/admin/verification/${id}/document/${v.documentOrdinal}`,
    scanNote: v.documentScanNote,
    scanMismatch: v.documentScanned && v.documentMatches === false,
  };
}

/**
 * The refusal's reason as the app's dialog takes it (verification_queue_api_page.dart's `_ReasonDialog`, maxLength
 * 300). P5's route and column take 500; the app's field stops at 300, and so does this one (the parity sweep of 9 Nov).
 */
export const VERIFICATION_NOTE_MAX = 300;

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const VERIFICATION_QUEUE_COPY = {
  empty: "لا توجد طلبات توثيق معلّقة",
  // The app's (verification_queue_api_page.dart): the button, the question asked before a verdict that shows the badge
  // to every customer, the refusal dialog's title and hint, and the two toasts.
  verify: "توثيق الحساب",
  reject: "رفض",
  noteLabel: "سبب الرفض",
  notePlaceholder: "يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه",
  verified: "تم توثيق الحساب وإبلاغ صاحبه",
  rejected: "تم رفض الطلب وإبلاغ صاحبه",
  openDocument: "عرض صورة الوثيقة",
  noDocument: "لا يمكن تحميل صورة الوثيقة",
  // This half's own, for what only the new backend knows or refuses.
  malformed: "⚠ رقم الوثيقة ليس بصيغة هذا النوع من الوثائق",
  gone: "لم يعد هذا الطلب بانتظار المراجعة",
  replaced: "أرسل المقاول طلباً جديداً منذ فتحت الصفحة — أُعيد تحميل القائمة، راجعه ثم قرّر",
  routed: "لا يمكنك البت في هذا الطلب لصلتك بصاحبه — يبت فيه مشرف آخر",
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

/** The app's `showConfirmDialog` before a verdict of «موثق», its message for the contractor named on the row. */
export const confirmVerify = (name: string): string => `سيظهر شعار «موثق» على حساب ${name} لكل العملاء. هل راجعت الوثيقة؟`;

/**
 * P5's body: the verdict, the submission it was made on, and on a refusal the reason the contractor reads, or none. A
 * verdict of «موثق» sends no note, as the app's sends none (the parity sweep of 9 Nov).
 */
export function verificationDecisionBody(
  status: "verified" | "rejected", submissions: number, note: string,
): { status: "verified" | "rejected"; submissions: number; note: string | null } {
  return { status, submissions, note: status === "rejected" ? decisionNote(note, VERIFICATION_NOTE_MAX) : null };
}

/** What P5's answer means: the shared rules, and the two refusals only this door makes. */
export type VerdictAnswered = Decided | { kind: "replaced"; message: string } | { kind: "routed"; message: string };

/**
 * P5's answer. A submission replaced since the page was read (409 `replaced`) is no verdict and not gone: the page is
 * read again, so the moderator sees what the contractor sent now. A moderator related to the contractor (409 `routed`,
 * 0165's rule) may not decide it, and the row stays for another. The rest by the shared rules — 404 gone, the step-up,
 * the halves' line — and by code and reason, never the status alone.
 */
export function verificationDecisionAnswered(r: ApiResult<unknown>): VerdictAnswered {
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "replaced") {
    return { kind: "replaced", message: VERIFICATION_QUEUE_COPY.replaced };
  }
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "routed") {
    return { kind: "routed", message: VERIFICATION_QUEUE_COPY.routed };
  }
  return answered(r, { gone: VERIFICATION_QUEUE_COPY.gone });
}

/** What the read before a document means: open it, or not and why. */
export type DocumentRead =
  | { kind: "open" }
  | { kind: "stepUp" }
  | { kind: "replaced"; message: string }
  | { kind: "gone"; message: string }
  | { kind: "failed"; message: string };

/**
 * P4's one row, read before the document is opened: the read goes through the door, so a sign-in whose fifteen-minute
 * token lapsed while the page sat open is renewed there, where the document's own navigation could not renew it. The
 * row as read: the same submission, opened; a newer one, not — its document is another, and the page is read again;
 * none (404), gone; the step-up lapsed, read again; anything else, the Firebase half's sentence for a document it could
 * not load.
 */
export function documentReadAnswered(r: ApiResult<{ submissions: number }>, submissions: number): DocumentRead {
  if (r.ok) return r.data.submissions === submissions ? { kind: "open" } : { kind: "replaced", message: VERIFICATION_QUEUE_COPY.replaced };
  const out = answered(r, { gone: VERIFICATION_QUEUE_COPY.gone, failed: VERIFICATION_QUEUE_COPY.noDocument });
  return out.kind === "decided" ? { kind: "open" } : out;
}
