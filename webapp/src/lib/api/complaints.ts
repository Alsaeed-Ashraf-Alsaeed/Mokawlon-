// منصة مقاولون — the complaints register on the new backend, the complainant's side (SITE-INTAKE): Q1 file, Q2 track,
// Q3 respond, Q4 appeal, Q5 withdraw, and Q6 a document (backend/api/src/complaint-routes.ts), as the app's API build
// sends them (the phone lane's COMPLAINTS-INTAKE). All of them unsigned: a guest files, and the case number with the
// phone it was filed under is the whole credential, never echoed back.
//
// The sentences are the register's own (`MESSAGES` in `@/lib/complaints`) for the codes both doors send, and the app's,
// word for word, for the API's own. The codes only the Cloud Functions sent (invalid_request, no_files, bad_file_type,
// file_too_large, ip_daily_limit, ip_hourly_limit) are none of the API's, and read as any other unknown code does.
import { apiPost } from "./client";
import { putTo, type SignedPut } from "./uploads";
import type { ApiError } from "./wire";
import {
  GENERIC,
  MESSAGES,
  parseComplaint,
  type AttachResult,
  type CaseResult,
  type ComplaintDraft,
  type ComplaintEngine,
  type ComplaintErrorCode,
  type SubmitResult,
} from "@/lib/complaints";
import { riyadhStamp } from "@/lib/models/askedService";
import type { TrackedComplaint } from "@/lib/models/complaint";

/** 429 `rate_limited`: one code, where the Cloud Function said which of its two ceilings. */
export const RATE_LIMITED = "تجاوزت الحد المسموح من الطلبات. برجاء المحاولة لاحقاً أو الاتصال بنا.";
/** Q1's 503 `not_configured` for the national id: the register cannot seal one now, and takes the complaint without. */
export const NATIONAL_ID_UNAVAILABLE = "تعذر تسجيل رقم الهوية حالياً. يمكنك تقديم الشكوى بدونه، أو المحاولة لاحقاً.";
/** Q6's 503, `not_configured` or `store_unavailable`: the case stands, and takes the document later. */
export const STORE_UNAVAILABLE = "تعذر رفع المرفقات حالياً. شكواك مقيدة، ويمكنك إرفاق المستند لاحقاً من متابعة الشكوى.";
/** A PUT the store refused, or never answered, and Q6b's 409 `conflict` (`nothing_uploaded`, `not_what_was_signed`). */
export const UPLOAD_FAILED = "تعذر رفع المستند. برجاء المحاولة مرة أخرى.";
/**
 * Q6's 409 `case_closed`: its own sentence, where the register's offers an appeal (rev11, SITE-INTAKE-c, F-c). The
 * evidence door refuses a closed case only when it is withdrawn or past its appeal window (0130's door, against
 * complaints_public's can_appeal: among closed cases, the exact complement), and takes the document on a case whose
 * appeal is open, so on this door «يمكنك التظلم» was false every time it was shown. The tracker's standing line says
 * why in both states (models noActionLeft).
 */
export const EVIDENCE_CLOSED = "هذه الشكوى مغلقة ولم تعد تقبل مستندات.";

/** The codes the API sends that the register already had a sentence for. Every other code is GENERIC. */
const KEPT: ReadonlySet<string> = new Set<ComplaintErrorCode>([
  "invalid_name",
  "invalid_phone",
  "invalid_email",
  "invalid_national_id",
  "invalid_category",
  "invalid_subject",
  "invalid_details",
  "invalid_message",
  "invalid_reason",
  "not_found",
  "case_closed",
  "appeal_closed",
  "too_many_files",
  "network",
]);

/** Which door refused: filing (Q1), a case action (Q2–Q5), or a document (Q6a, the PUT, Q6b). */
type Door = "file" | "case" | "evidence";

/** The sentence for a refusal. A 400 `bad_request` and any other 503 stay generic. */
export function sentenceFor(error: ApiError, door: Door): string {
  switch (error.code) {
    case "rate_limited":
      return RATE_LIMITED;
    case "unsupported_type":
      return MESSAGES.bad_file_type ?? GENERIC;
    case "not_configured":
      if (door === "file" && error.reason === "national_id") return NATIONAL_ID_UNAVAILABLE;
      return door === "evidence" ? STORE_UNAVAILABLE : GENERIC;
    case "store_unavailable":
      return door === "evidence" ? STORE_UNAVAILABLE : GENERIC;
    case "conflict":
      return door === "evidence" ? UPLOAD_FAILED : GENERIC;
    case "case_closed":
      if (door === "evidence") return EVIDENCE_CLOSED;
      break;
  }
  return (KEPT.has(error.code) && MESSAGES[error.code as ComplaintErrorCode]) || GENERIC;
}

/** The code a result carries: the API's own, as it sent it. Nothing reads it but a test; the sentence is what is drawn. */
const codeOf = (error: ApiError) => error.code as ComplaintErrorCode;

/** An optional field the visitor left empty, as the API takes it: null, never an empty string. */
const optional = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/** An instant as the API sends it (ISO, in UTC) as the Cloud Function wrote the register's: Riyadh wall-clock,
 *  `YYYY-MM-DD HH:MM:SS.ffffff`, which the receipt and the tracker cut to the minute and the day. Cut as sent, the receipt
 *  read `2026-11-03T13:02` in UTC, three hours behind, and a closing date between midnight and three in Riyadh read the
 *  day before. */
const wall = (v: unknown): string => {
  if (typeof v !== "string" || v === "") return "";
  const at = new Date(v);
  return Number.isNaN(at.getTime()) ? "" : riyadhStamp(at);
};

/** Each entry of a list the API sends, its `at` on the wall clock. */
const walled = (v: unknown): unknown =>
  Array.isArray(v) ? v.map((e) => (e && typeof e === "object" ? { ...e, at: wall((e as Record<string, unknown>).at) } : e)) : v;

/** A case as the API answers it: its registration date is `registeredAt` (the Cloud Function's `createdAt`), and every
 *  stamp in it, the stages' and the documents' included, an instant to put on the wall clock. */
function caseOf(raw: unknown): TrackedComplaint | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return parseComplaint({
    ...r,
    createdAt: wall(r.registeredAt),
    dueAt: wall(r.dueAt),
    closedAt: wall(r.closedAt),
    resolvedAt: wall(r.resolvedAt),
    timeline: walled(r.timeline),
    evidence: walled(r.evidence),
  });
}

/** Q1. The phone goes as held; the API normalises it, as the Cloud Function did. */
async function submitComplaint(draft: ComplaintDraft): Promise<SubmitResult> {
  const res = await apiPost<{ caseNumber?: unknown; registeredAt?: unknown; dueAt?: unknown }>("/complaints", {
    name: draft.name.trim(),
    phone: draft.phone.trim(),
    email: optional(draft.email),
    nationalId: optional(draft.nationalId),
    category: draft.category,
    subject: draft.subject.trim(),
    details: draft.details.trim(),
    againstPhone: optional(draft.againstPhone),
    reference: optional(draft.reference),
    source: "web",
  });
  if (!res.ok) {
    return { success: false, caseNumber: "", createdAt: "", dueAt: "", errorCode: codeOf(res.error), message: sentenceFor(res.error, "file") };
  }
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    success: true,
    caseNumber: text(res.data.caseNumber),
    createdAt: wall(res.data.registeredAt),
    dueAt: wall(res.data.dueAt),
    errorCode: null,
    message: "",
  };
}

/** Q2–Q5: the pair, the one text the action takes, and the case as it now stands. */
async function caseAction(path: string, body: Record<string, unknown>): Promise<CaseResult> {
  const res = await apiPost<{ complaint?: unknown }>(path, body);
  if (!res.ok) return { success: false, complaint: null, errorCode: codeOf(res.error), message: sentenceFor(res.error, "case") };
  const complaint = caseOf(res.data.complaint);
  if (!complaint) return { success: false, complaint: null, errorCode: null, message: GENERIC };
  return { success: true, complaint, errorCode: null, message: "" };
}

const pair = (caseNumber: string, phone: string) => ({ caseNumber: caseNumber.trim(), phone: phone.trim() });

/** A file's name as Q6a takes it: at most 200 characters, and null for none. */
const nameOf = (file: File): string | null => {
  const name = Array.from(file.name.trim()).slice(0, 200).join("");
  return name === "" ? null : name;
};

const refusedAttach = (message: string, errorCode: ComplaintErrorCode | null = null): AttachResult => ({
  success: false,
  attached: 0,
  complaint: null,
  errorCode,
  message,
});

/**
 * Q6, one document: Q6a signs a PUT for this size and type, the browser sends the bytes straight to the store with the
 * headers the signature fixed, and Q6b, asked only after the store took them, answers the case with the document in
 * its list. An ordinal that is not a whole number is refused before any PUT. The type is the browser's own for the
 * file, which the uploader has already held to the register's four.
 */
async function attachOne(caseNumber: string, phone: string, file: File): Promise<AttachResult> {
  const signed = await apiPost<{ ordinal?: unknown; upload?: SignedPut }>("/complaints/evidence", {
    ...pair(caseNumber, phone),
    name: nameOf(file),
    contentType: file.type,
    bytes: file.size,
  });
  if (!signed.ok) return refusedAttach(sentenceFor(signed.error, "evidence"), codeOf(signed.error));
  const ordinal = signed.data.ordinal;
  if (typeof ordinal !== "number" || !Number.isInteger(ordinal)) return refusedAttach(GENERIC);
  if (await putTo(signed.data.upload, file.type, file, fetch)) return refusedAttach(UPLOAD_FAILED, "upload_failed");
  const done = await apiPost<{ complaint?: unknown }>("/complaints/evidence/complete", { ...pair(caseNumber, phone), ordinal });
  if (!done.ok) return refusedAttach(sentenceFor(done.error, "evidence"), codeOf(done.error));
  // The document is in: a case that did not come back is asked for again by the caller, as the Cloud Function's was.
  return { success: true, attached: 1, complaint: caseOf(done.data.complaint), errorCode: null, message: "" };
}

/** The register's doors on the new backend. */
export const apiComplaintEngine: ComplaintEngine = {
  submitComplaint,
  trackComplaint: (caseNumber, phone) => caseAction("/complaints/track", pair(caseNumber, phone)),
  respondToComplaint: (caseNumber, phone, message) =>
    caseAction("/complaints/respond", { ...pair(caseNumber, phone), message: message.trim() }),
  appealComplaint: (caseNumber, phone, reason) =>
    caseAction("/complaints/appeal", { ...pair(caseNumber, phone), reason: reason.trim() }),
  withdrawComplaint: (caseNumber, phone, reason) =>
    caseAction("/complaints/withdraw", { ...pair(caseNumber, phone), reason: optional(reason) }),
  attachOne,
};
