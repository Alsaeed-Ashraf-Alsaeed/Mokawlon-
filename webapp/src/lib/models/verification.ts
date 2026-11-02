// منصة مقاولون — a contractor's verification request as the app's API build fills it in (VERIFY-API;
// mobile-app/lib/data/models/verification.dart): the two documents, their labels and the number each takes, the four
// states and their labels, and VerificationRules — the number's shape, checked before anything is sent, with the app's
// three sentences. `verification.test.ts` holds every word and number here to the Dart.
//
// The shape only: whether the registration exists is the moderator's to check. The server runs the same check
// (0110_verification.sql) and answers a bad number with a `rejected` request and its note.
//
// Imports no React: the form, its engine and the tests read it.
import { keepDigits } from "@/lib/digits";

/** What a contractor is checked against (the Dart's VerificationDocument; P1's `document`). */
export type VerificationDocument = "commercialRegistration" | "freelanceCertificate";

/** In the order the app offers them. */
export const DOCUMENTS: readonly VerificationDocument[] = ["commercialRegistration", "freelanceCertificate"];

export const DOCUMENT_LABEL: Readonly<Record<VerificationDocument, string>> = {
  commercialRegistration: "السجل التجاري",
  freelanceCertificate: "وثيقة العمل الحر",
};

/** The number field's placeholder, per document. */
export const DOCUMENT_HINT: Readonly<Record<VerificationDocument, string>> = {
  commercialRegistration: "رقم مكوّن من 10 أرقام",
  freelanceCertificate: "رقم الوثيقة كما يظهر في منصة العمل الحر",
};

/** B1's `verificationStatus` (the Dart's VerificationStatus). */
export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected";

export const STATUS_LABEL: Readonly<Record<VerificationStatus, string>> = {
  unverified: "غير موثق",
  pending: "قيد المراجعة",
  verified: "موثق",
  rejected: "مرفوض",
};

/** Whether a request may be sent: none yet, or the last refused (the Dart's `canSubmit`). P1 itself refuses neither
 *  a pending nor a verified account, so this is the only thing that keeps a verified contractor from resubmitting. */
export function canSubmit(status: VerificationStatus): boolean {
  return status === "unverified" || status === "rejected";
}

/** Saudi commercial registrations are exactly ten digits; a freelance certificate, six to twenty. */
export const CR_LENGTH = 10;
export const MIN_FREELANCE_LENGTH = 6;
export const MAX_FREELANCE_LENGTH = 20;

/**
 * The digits of `raw`, everything else dropped, as the app's `normalise`: people paste these with spaces and dashes.
 * Arabic-Indic digits are read as the digits they are first. The app's field takes ASCII digits alone, and a browser's
 * Arabic keyboard types the others, which the app's rule would drop. (DECIDED, small: the site keeps them.)
 */
export function normaliseNumber(raw: string): string {
  return keepDigits(raw);
}

/** Why `raw` is not a usable number for `document`, in the app's words, or null when it is (`describeProblem`). */
export function numberProblem(raw: string, document: VerificationDocument): string | null {
  const digits = normaliseNumber(raw);
  if (!digits) return "أدخل رقم الوثيقة";
  if (document === "commercialRegistration") {
    return digits.length === CR_LENGTH ? null : `رقم السجل التجاري يتكون من ${CR_LENGTH} أرقام`;
  }
  return digits.length < MIN_FREELANCE_LENGTH || digits.length > MAX_FREELANCE_LENGTH ? "رقم الوثيقة غير صحيح" : null;
}
