// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The complaints register's client.
 *
 * Modelled on `lib/auth/otp.ts`, for the reason it exists there: these are
 * Cloud Functions `onRequest` handlers rather than Firestore writes, so the
 * browser talks to them over `fetch` and the error strings are the server's.
 *
 * Why not Firestore writes like every other form on this site: intake has to
 * work for a **signed-out** visitor, and it has to return a case number the
 * client did not choose. `firestore.rules` can express neither — see the
 * header of `backend/functions/complaints.js`. The endpoints are the only door, and
 * `allow create: if false` on `complaints` is the wall around it.
 *
 * Every case action below authenticates the same way: the case number **and**
 * the phone the case was filed under. Case numbers are sequential and the
 * document id is the case number, so the pairing is what stops the register
 * being walkable.
 */

import type { ComplaintCategory, TrackedComplaint } from "@/lib/models/complaint";
import {
  EVIDENCE_MAX_FILES,
  asComplaintAction,
  asComplaintCategory,
  asComplaintStatus,
} from "@/lib/models/complaint";

/** The server's `error` strings, from `backend/functions/complaints.js`. */
export type ComplaintErrorCode =
  | "invalid_name"
  | "invalid_phone"
  | "invalid_email"
  | "invalid_national_id"
  | "invalid_category"
  | "invalid_subject"
  | "invalid_details"
  | "invalid_message"
  | "invalid_reason"
  | "invalid_request"
  | "not_found"
  | "case_closed"
  | "appeal_closed"
  | "no_files"
  | "too_many_files"
  | "bad_file_type"
  | "file_too_large"
  | "upload_failed"
  | "register_failed"
  | "lookup_failed"
  | "update_failed"
  | "ip_daily_limit"
  | "ip_hourly_limit"
  | "method_not_allowed"
  | "network"
  // The new backend's own (Q1–Q6, `backend/api/src/complaint-routes.ts`; `@/lib/api/complaints`).
  | "rate_limited"
  | "not_configured"
  | "store_unavailable"
  | "unsupported_type"
  | "conflict"
  | "bad_request"
  | "internal";

export const GENERIC = "تعذر إتمام الطلب، برجاء المحاولة مرة أخرى";

/**
 * Arabic for every refusal the user can act on.
 *
 * `register_failed`, `lookup_failed`, `update_failed` and `upload_failed` fall
 * through to the generic message on purpose: they mean the server broke, and
 * telling a complainant "خطأ في قاعدة البيانات" invites them to try to fix
 * something that is ours.
 */
export const MESSAGES: Partial<Record<ComplaintErrorCode, string>> = {
  invalid_name: "برجاء إدخال الاسم كاملاً",
  invalid_phone: "رقم الجوال غير صحيح",
  invalid_email: "البريد الإلكتروني غير صحيح",
  invalid_national_id: "رقم الهوية غير صحيح — عشرة أرقام تبدأ بـ 1 أو 2",
  invalid_category: "برجاء اختيار نوع الشكوى",
  invalid_subject: "برجاء كتابة موضوع الشكوى",
  invalid_details: "برجاء شرح الشكوى بتفصيل أوضح",
  invalid_message: "برجاء كتابة ردك",
  invalid_reason: "برجاء توضيح سبب التظلم في جملة على الأقل",
  invalid_request: "برجاء إدخال رقم القيد ورقم الجوال",
  not_found:
    "لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال. تأكد من رقم القيد ومن أنك تستخدم نفس الجوال الذي قدمت به الشكوى.",
  case_closed: "هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.",
  appeal_closed:
    "انتهت مهلة التظلم على هذه الشكوى، أو أنها ليست في حالة تقبل التظلم. يمكنك تقديم شكوى جديدة.",
  no_files: "برجاء اختيار مستند واحد على الأقل",
  too_many_files: "تجاوزت الحد المسموح من المرفقات",
  bad_file_type: "نوع الملف غير مدعوم — استخدم صورة أو ملف PDF",
  file_too_large: "حجم الملف كبير — الحد الأقصى ٤ ميجابايت للملف",
  ip_daily_limit: "تجاوزت الحد المسموح اليوم. برجاء المحاولة غداً أو الاتصال بنا هاتفياً.",
  ip_hourly_limit: "تجاوزت الحد المسموح خلال الساعة. برجاء المحاولة بعد قليل.",
  network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت",
};

const messageFor = (code: ComplaintErrorCode | null): string =>
  (code && MESSAGES[code]) || GENERIC;

type Endpoint =
  | "submitComplaint"
  | "trackComplaint"
  | "respondToComplaint"
  | "appealComplaint"
  | "withdrawComplaint"
  | "attachComplaintEvidence";

/**
 * Where the register lives.
 *
 * The two long-standing endpoints keep their own env vars — they were
 * deployed before the rest and a working `.env` must not break. The case
 * actions derive from a single base, because six variables for six handlers in
 * one deployment is six chances to get one wrong.
 */
function endpoint(name: Endpoint): string {
  if (name === "submitComplaint" && process.env.NEXT_PUBLIC_SUBMIT_COMPLAINT_URL) {
    return process.env.NEXT_PUBLIC_SUBMIT_COMPLAINT_URL;
  }
  if (name === "trackComplaint" && process.env.NEXT_PUBLIC_TRACK_COMPLAINT_URL) {
    return process.env.NEXT_PUBLIC_TRACK_COMPLAINT_URL;
  }

  const base = process.env.NEXT_PUBLIC_FUNCTIONS_BASE_URL;
  if (base) return `${base.replace(/\/$/, "")}/${name}`;

  // Last resort: derive from whichever complaint URL is configured, so a
  // deployment that set only the original two still reaches the new handlers.
  const known =
    process.env.NEXT_PUBLIC_SUBMIT_COMPLAINT_URL ||
    process.env.NEXT_PUBLIC_TRACK_COMPLAINT_URL;
  if (known) return known.replace(/\/[^/]+$/, `/${name}`);

  throw new Error(
    "NEXT_PUBLIC_FUNCTIONS_BASE_URL is not set. Find the deployed base with " +
      "`firebase functions:list` and add it to .env.local.",
  );
}

type PostResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; code: ComplaintErrorCode | null };

async function post(name: Endpoint, body: unknown): Promise<PostResult> {
  let url: string;
  try {
    url = endpoint(name);
  } catch {
    // An unconfigured endpoint is a deployment fault, not the user's. Reported
    // as a network failure so the caller shows the phone line instead.
    return { ok: false, code: "network" };
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // Offline and a CORS refusal are indistinguishable from here — both reject
    // before a response exists. If this fires on a reachable network, check the
    // function's `cors` allowlist includes this origin.
    return { ok: false, code: "network" };
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, code: null };
  }

  if (data.success === true) return { ok: true, data };
  return { ok: false, code: (data.error as ComplaintErrorCode) ?? null };
}

/** Reads a complaint out of any endpoint that returns one: the Cloud Functions' here, the API's in `@/lib/api/complaints`,
 *  which names its registration date `registeredAt` and hands it in as `createdAt`. */
export function parseComplaint(raw: Record<string, unknown>): TrackedComplaint {
  const timeline = Array.isArray(raw.timeline) ? raw.timeline : [];
  const evidence = Array.isArray(raw.evidence) ? raw.evidence : [];
  const slots = raw.slotsLeft;
  return {
    slotsLeft: typeof slots === "number" && Number.isInteger(slots) && slots >= 0 && slots <= EVIDENCE_MAX_FILES ? slots : null,
    caseNumber: (raw.caseNumber as string) ?? "",
    createdAt: (raw.createdAt as string) ?? "",
    dueAt: (raw.dueAt as string) ?? "",
    closedAt: (raw.closedAt as string) ?? "",
    status: asComplaintStatus((raw.status as string) ?? ""),
    category: asComplaintCategory((raw.category as string) ?? ""),
    subject: (raw.subject as string) ?? "",
    details: (raw.details as string) ?? "",
    reference: (raw.reference as string) ?? "",
    lastAction: asComplaintAction((raw.lastAction as string) ?? ""),
    resolutionNote: (raw.resolutionNote as string) ?? "",
    resolvedAt: (raw.resolvedAt as string) ?? "",
    processingLabel: (raw.processingLabel as string) ?? "",
    processingMinutes: Number(raw.processingMinutes) || 0,
    overdue: raw.overdue === true,
    paused: raw.paused === true,
    metSla: typeof raw.metSla === "boolean" ? raw.metSla : null,
    appealCount: Number(raw.appealCount) || 0,
    canAppeal: raw.canAppeal === true,
    canWithdraw: raw.canWithdraw === true,
    canRespond: raw.canRespond === true,
    evidence: evidence.map((e) => {
      const v = (e ?? {}) as Record<string, unknown>;
      return { name: (v.name as string) ?? "", at: (v.at as string) ?? "" };
    }),
    timeline: timeline.map((t) => {
      const v = (t ?? {}) as Record<string, unknown>;
      return {
        status: (v.status as string) ?? "",
        statusLabel: (v.statusLabel as string) ?? "",
        action: (v.action as string) ?? "none",
        actionLabel: (v.actionLabel as string) ?? "",
        actor: (v.actor as string) ?? "platform",
        at: (v.at as string) ?? "",
        note: (v.note as string) ?? "",
      };
    }),
  };
}

export interface ComplaintDraft {
  name: string;
  phone: string;
  email: string;
  nationalId: string;
  category: ComplaintCategory;
  subject: string;
  details: string;
  againstPhone: string;
  reference: string;
}

export interface SubmitResult {
  success: boolean;
  /** The register's own number, e.g. `MK-2026-000123-K4QM` — year, sequence,
   *  and four random characters. Empty on failure. */
  caseNumber: string;
  /** The registration date, server-stamped in Riyadh time. */
  createdAt: string;
  /** The committed closing date, five business days out. */
  dueAt: string;
  errorCode: ComplaintErrorCode | null;
  message: string;
}

/**
 * Files a complaint and returns its case number.
 *
 * The phone is sent as held; the server normalises it — and composes the Saudi
 * dial code, which this form has no country picker for — so that one function
 * decides what a valid number is.
 */
export async function submitComplaint(
  draft: ComplaintDraft,
  source: "web" | "app" = "web",
): Promise<SubmitResult> {
  const result = await post("submitComplaint", { ...draft, source });
  if (!result.ok) {
    return {
      success: false,
      caseNumber: "",
      createdAt: "",
      dueAt: "",
      errorCode: result.code,
      message: messageFor(result.code),
    };
  }
  return {
    success: true,
    caseNumber: (result.data.caseNumber as string) ?? "",
    createdAt: (result.data.createdAt as string) ?? "",
    dueAt: (result.data.dueAt as string) ?? "",
    errorCode: null,
    message: "",
  };
}

export interface CaseResult {
  success: boolean;
  complaint: TrackedComplaint | null;
  errorCode: ComplaintErrorCode | null;
  message: string;
}

async function caseAction(
  name: Endpoint,
  body: Record<string, unknown>,
): Promise<CaseResult> {
  const result = await post(name, body);
  if (!result.ok) {
    return {
      success: false,
      complaint: null,
      errorCode: result.code,
      message: messageFor(result.code),
    };
  }
  const raw = (result.data.complaint ?? {}) as Record<string, unknown>;
  return {
    success: true,
    complaint: parseComplaint(raw),
    errorCode: null,
    message: "",
  };
}

/** Reads a case back. Both halves required — see the header. */
export const trackComplaint = (caseNumber: string, phone: string) =>
  caseAction("trackComplaint", {
    caseNumber: caseNumber.trim(),
    phone: phone.trim(),
  });

/** Answers a request for clarification, and restarts the processing clock. */
export const respondToComplaint = (
  caseNumber: string,
  phone: string,
  message: string,
) =>
  caseAction("respondToComplaint", {
    caseNumber: caseNumber.trim(),
    phone: phone.trim(),
    message: message.trim(),
  });

/** Files a تظلم on the same case number. */
export const appealComplaint = (
  caseNumber: string,
  phone: string,
  reason: string,
) =>
  caseAction("appealComplaint", {
    caseNumber: caseNumber.trim(),
    phone: phone.trim(),
    reason: reason.trim(),
  });

/** Closes the case at the complainant's own request. Recorded, not deleted. */
export const withdrawComplaint = (
  caseNumber: string,
  phone: string,
  reason: string,
) =>
  caseAction("withdrawComplaint", {
    caseNumber: caseNumber.trim(),
    phone: phone.trim(),
    reason: reason.trim(),
  });

export interface EvidenceFile {
  name: string;
  contentType: string;
  /** Base64, without the `data:` prefix — though the server strips one. */
  data: string;
}

export interface AttachResult {
  success: boolean;
  attached: number;
  /** The case as it now stands, when the register answers one: the new backend's Q6b does, the Cloud Function never. */
  complaint: TrackedComplaint | null;
  errorCode: ComplaintErrorCode | null;
  message: string;
}

/**
 * Attaches documents to a registered case.
 *
 * Two-phase rather than part of the form, because the file is stored under the
 * case number and that does not exist until the complaint is registered — which
 * also means a complaint is never lost because an upload failed.
 */
export async function attachComplaintEvidence(
  caseNumber: string,
  phone: string,
  files: EvidenceFile[],
): Promise<AttachResult> {
  const result = await post("attachComplaintEvidence", {
    caseNumber: caseNumber.trim(),
    phone: phone.trim(),
    files,
  });
  if (!result.ok) {
    return {
      success: false,
      attached: 0,
      complaint: null,
      errorCode: result.code,
      message: messageFor(result.code),
    };
  }
  return {
    success: true,
    attached: Number(result.data.attached) || 0,
    complaint: null,
    errorCode: null,
    message: "",
  };
}

/** Reads a `File` as base64, for {@link attachComplaintEvidence}. */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read_failed"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      // `readAsDataURL` gives `data:<type>;base64,<payload>`; the server
      // tolerates the prefix, but sending it wastes a fifth of the request.
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * The register's doors, as the complaint form, the tracker and the evidence uploader call them: the Cloud Functions
 * above in a Firebase build, the API's (`@/lib/api/complaints`) in a build for the new backend, chosen by
 * `loadComplaintEngine` (`@/components/complaints/complaintsChoice`).
 */
export interface ComplaintEngine {
  submitComplaint(draft: ComplaintDraft): Promise<SubmitResult>;
  trackComplaint(caseNumber: string, phone: string): Promise<CaseResult>;
  respondToComplaint(caseNumber: string, phone: string, message: string): Promise<CaseResult>;
  appealComplaint(caseNumber: string, phone: string, reason: string): Promise<CaseResult>;
  withdrawComplaint(caseNumber: string, phone: string, reason: string): Promise<CaseResult>;
  /** One document, as the person chose it. A file that cannot be read rejects, as `fileToBase64` does. */
  attachOne(caseNumber: string, phone: string, file: File): Promise<AttachResult>;
}

/** The Cloud Functions' engine: one document a call, read as base64, as the uploader always sent them. */
export const firebaseComplaintEngine: ComplaintEngine = {
  submitComplaint: (draft) => submitComplaint(draft),
  trackComplaint,
  respondToComplaint,
  appealComplaint,
  withdrawComplaint,
  attachOne: async (caseNumber, phone, file) =>
    attachComplaintEvidence(caseNumber, phone, [
      { name: file.name, contentType: file.type, data: await fileToBase64(file) },
    ]),
};

/**
 * The uploader's loop: one document a call, in the order chosen, stopping at the first refusal. Each document the
 * register takes is counted at once (`on.attached`), and the case it answers, when it answers one, handed on at once
 * (`on.case`), so a document that landed stays drawn when a later one is refused. Answers the refusal's sentence, or
 * null, and whether any case came back: when none did, the caller asks for the case again.
 */
export async function attachInOrder(
  engine: Pick<ComplaintEngine, "attachOne" | "trackComplaint">,
  caseNumber: string,
  phone: string,
  files: readonly File[],
  on: { attached(count: number): void; case(complaint: TrackedComplaint): void },
): Promise<{ refused: string | null; answered: boolean }> {
  let answered = false;
  for (const file of files) {
    const res = await engine.attachOne(caseNumber, phone, file);
    if (!res.success) {
      // A refusal answers no case, and may leave a place held: a PUT that died keeps its row until its signature's
      // life is out (0353). The register is asked once more, so what is left is its own count again (rev11's SI-a).
      const now = await engine.trackComplaint(caseNumber, phone).catch(() => null);
      if (now?.success && now.complaint) {
        answered = true;
        on.case(now.complaint);
      }
      return { refused: res.message, answered };
    }
    on.attached(res.attached);
    if (res.complaint) {
      answered = true;
      on.case(res.complaint);
    }
  }
  return { refused: null, answered };
}
