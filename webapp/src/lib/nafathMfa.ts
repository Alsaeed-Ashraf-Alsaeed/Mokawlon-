// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// النفاذ الوطني الموحد on the site as in the app (owner, 18 Nov 2026: Nafath entirely in the app; ff096127), from
// mobile-app/lib/data/nafath/nafath_mfa.dart and the sheet as 21980554 leaves it (nafath_verify_sheet.dart): the person
// types their national id, the server asks Elm, and the site shows the two-digit number to pick in تطبيق نفاذ, asking
// the server every few seconds until it is picked, refused, or out of time. The server decides everything
// (backend/api/src/nafath-mfa-routes.ts); the site only shows the number and the word that comes back. The id typed is
// sent once and never kept.
import { apiGet, apiPost } from "@/lib/api/client";
import { GATE_OFF, gateFrom, type NafathGate } from "@/lib/nafath";

/** waiting · binding (approved; the badge follows in a moment) · verified · rejected · expired · error · identity_taken · identity_mismatch. */
export const NAFATH_ATTEMPT_STATUSES = [
  "waiting", "binding", "verified", "rejected", "expired", "error", "identity_taken", "identity_mismatch",
] as const;
export type NafathAttemptStatus = (typeof NAFATH_ATTEMPT_STATUSES)[number];

/** One attempt, as the server answers it; `random` is the number to pick in تطبيق نفاذ. */
export interface NafathAttempt { id: string; random: string; expiresAt: number; status: NafathAttemptStatus }

/** Still waiting for the person (or for the binding a moment after they approved). */
export const attemptOpen = (a: NafathAttempt) => a.status === "waiting" || a.status === "binding";

/** NafathAttempt.fromJson: any other status word reads as `error`; a missing field is no attempt. */
export function attemptFrom(json: unknown): NafathAttempt | null {
  if (!json || typeof json !== "object") return null;
  const { id, random, expiresAt, status } = json as Record<string, unknown>;
  if (typeof id !== "string" || id === "" || typeof random !== "string" || typeof expiresAt !== "string" || typeof status !== "string") {
    return null;
  }
  const at = Date.parse(expiresAt);
  if (Number.isNaN(at)) return null;
  const known = (NAFATH_ATTEMPT_STATUSES as readonly string[]).includes(status);
  return { id, random, expiresAt: at, status: known ? (status as NafathAttemptStatus) : "error" };
}

/** An answer, or the code it was refused with (`unavailable` when the server could not be reached). */
export type NafathAnswer<T> = { ok: true; value: T } | { ok: false; code: string };

/** ApiNafathMfa._call: no connection is `unavailable`; a 503 that is not Elm's own is Nafath in the app switched off. */
function refused(status: number, code: string): { ok: false; code: string } {
  if (status === 0) return { ok: false, code: "unavailable" };
  return { ok: false, code: status === 503 && code !== "provider_unavailable" ? "not_configured" : code };
}

/** GET /nafath/mfa/current: the live attempt, or none; refused `not_configured` when Nafath in the app is off. */
export async function currentAttempt(fetcher?: typeof fetch): Promise<NafathAnswer<NafathAttempt | null>> {
  try {
    const got = await apiGet<{ attempt?: unknown }>("/nafath/mfa/current", fetcher);
    if (!got.ok) return refused(got.status, got.error.code);
    if (got.data?.attempt === null || got.data?.attempt === undefined) return { ok: true, value: null };
    const a = attemptFrom(got.data.attempt);
    return a ? { ok: true, value: a } : { ok: false, code: "error" };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

async function attemptOf(sent: Promise<Awaited<ReturnType<typeof apiGet<unknown>>>>): Promise<NafathAnswer<NafathAttempt>> {
  try {
    const got = await sent;
    if (!got.ok) return refused(got.status, got.error.code);
    const a = attemptFrom(got.data);
    return a ? { ok: true, value: a } : { ok: false, code: "error" };
  } catch {
    return { ok: false, code: "unavailable" };
  }
}

/** POST /nafath/mfa/start {nationalId}. */
export const startAttempt = (nationalId: string, fetcher?: typeof fetch) =>
  attemptOf(apiPost<unknown>("/nafath/mfa/start", { nationalId }, fetcher));

/** GET /nafath/mfa/:id. */
export const pollAttempt = (id: string, fetcher?: typeof fetch) =>
  attemptOf(apiGet<unknown>(`/nafath/mfa/${encodeURIComponent(id)}`, fetcher));

/**
 * Elm's pattern, and for a national id (1…) or an iqama (2…) the check digit both carry: the server's
 * `nationalIdLooksValid` (backend/core/src/nafath-mfa.ts), so a mistyped digit is said at once.
 */
export function nafathIdLooksValid(id: string): boolean {
  if (!/^[1234569]\d{9}$/.test(id)) return false;
  if (id[0] !== "1" && id[0] !== "2") return true;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    let d = id.charCodeAt(i) - 48;
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** kNafathMfaMessages, word for word: every word the number flow can end on, or be refused with. */
export const NAFATH_MFA_MESSAGES: Readonly<Record<string, string>> = {
  verified: "تم توثيق هويتك عبر النفاذ الوطني بنجاح.",
  rejected: "رفضت طلب التوثيق في تطبيق نفاذ. يمكنك المحاولة مرة أخرى متى شئت.",
  expired: "انتهت مهلة الطلب قبل اختيار الرقم في تطبيق نفاذ. حاول مرة أخرى.",
  error: "تعذر إكمال التوثيق. حاول مرة أخرى.",
  identity_taken: "هذه الهوية موثقة على حساب آخر. لا يمكن توثيق أكثر من حساب بهوية واحدة.",
  identity_mismatch: "رقم الهوية لا يطابق الهوية المسجلة لهذا الحساب.",
  invalid_national_id: "رقم الهوية أو الإقامة غير صحيح. تأكد منه وأعد المحاولة.",
  already_verified: "حسابك موثّق عبر النفاذ الوطني.",
  request_pending: "لديك طلب قائم في تطبيق نفاذ. اختر الرقم فيه، أو انتظر حتى تنتهي مهلته ثم أعد المحاولة.",
  nafath_refused: "تعذر إرسال الطلب إلى تطبيق نفاذ. تأكد من رقم الهوية وأنك مسجل في نفاذ.",
  provider_unavailable: "خدمة النفاذ الوطني لا تستجيب الآن. حاول مرة أخرى بعد قليل.",
  too_many_attempts: "حاولت كثيراً. انتظر قليلاً ثم أعد المحاولة.",
  not_configured: "خدمة التوثيق عبر النفاذ الوطني غير متاحة حالياً.",
  unavailable: "تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.",
};

export const nafathMfaMessage = (code: string): string => NAFATH_MFA_MESSAGES[code] ?? NAFATH_MFA_MESSAGES.error;

/** The sheet asks the server this often while it is shown (`pollEvery`). */
export const NAFATH_POLL_MS = 3000;
/** How long past its time a WAITING attempt is still waited for before it is said as expired (the sheet's 90 s). */
export const NAFATH_GRACE_MS = 90_000;

/** `_left()`: m:ss until the attempt runs out, 0:00 past it. */
export function timeLeft(expiresAt: number, now: number): string {
  const ms = expiresAt - now;
  if (ms < 0) return "0:00";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * `_land`, as 21980554 leaves it: verified is done; an open attempt is shown again, except a WAITING one well past its
 * time, which is said as expired; once Nafath approved (`binding`) the person is done and the server finishes on its own
 * clock, so an approval is never told it expired (the owner, 19 Nov 2026: «the sheet does not go»). Anything else ends
 * on its own word.
 */
export function landing(next: NafathAttempt, now: number):
  | { phase: "done" } | { phase: "number"; attempt: NafathAttempt } | { phase: "failed"; failure: string } {
  if (next.status === "verified") return { phase: "done" };
  if (attemptOpen(next)) {
    if (next.status === "waiting" && now > next.expiresAt + NAFATH_GRACE_MS) return { phase: "failed", failure: "expired" };
    return { phase: "number", attempt: next };
  }
  return { phase: "failed", failure: next.status };
}

/**
 * kNafathAskAgainAfter: the introduction is asked for again when the browser comes back after at least this long with the
 * tab hidden (the owner, 18 Nov 2026: «every time the user opens the app»), as the app asks again after half an hour in
 * the background.
 */
export const NAFATH_ASK_AGAIN_MS = 30 * 60_000;

/** nafathAsksAgain: hidden since `hiddenSince` (null while shown), shown again at `now`. */
export const nafathAsksAgain = (hiddenSince: number | null, now: number): boolean =>
  hiddenSince !== null && now - hiddenSince >= NAFATH_ASK_AGAIN_MS;

/** What the home's ask answers: the account is verified; nothing is owed; or the introduction, with its gate and a live number. */
export type NafathPromptAnswer =
  | { kind: "verified" }
  | { kind: "nothing" }
  | { kind: "owed"; gate: NafathGate; resume: NafathAttempt | null };

/**
 * NafathPromptWhenShown.askNafathPrompt (nafath_notice.dart): the introduction is owed to a signed-in account that is not
 * verified (GET /me, B1), when the server offers Nafath in the app — GET /nafath/mfa/current answers 503 when it does not,
 * and any failure to ask is read the same way: nothing is owed. The same read hands back a live number, so a browser
 * closed while its number was up reopens on it. The gate words the introduction (GET /config/nafath; unreadable reads as
 * off, as NafathConfig.fetch reads it). Three GETs at most, in that order, each only when the one before allows it.
 */
export async function askNafathPrompt(fetcher?: typeof fetch): Promise<NafathPromptAnswer> {
  try {
    const me = await apiGet<{ nafathVerified?: unknown }>("/me", fetcher);
    if (!me.ok) return { kind: "nothing" };
    if (me.data?.nafathVerified === true) return { kind: "verified" };
  } catch {
    return { kind: "nothing" };
  }
  const live = await currentAttempt(fetcher);
  if (!live.ok) return { kind: "nothing" };
  let gate = GATE_OFF;
  try {
    const got = await apiGet<unknown>("/config/nafath", fetcher);
    if (got.ok) gate = gateFrom(got.data);
  } catch {
    // Off, as a gate that cannot be read is.
  }
  return { kind: "owed", gate, resume: live.value };
}

/** Whether «حاول مرة أخرى» is offered after a failure: never for an identity held by another account, or not this one's. */
export const retryOffered = (failure: string) => failure !== "identity_taken" && failure !== "identity_mismatch";

/**
 * Where the sheet opens (`initState`): on a live attempt handed in (`resume`, the browser was closed while its number was
 * up), its number; else on the introduction when asked for (`intro`, the home's); else on the national id. An attempt
 * handed in that is no longer open is no attempt.
 */
export function openingPhase(intro: boolean, resume: NafathAttempt | null | undefined): "intro" | "id" | "number" {
  if (resume && attemptOpen(resume)) return "number";
  return intro ? "intro" : "id";
}

/** The sheet's words (nafath_verify_sheet.dart at 21980554; its done line at c4013f8db) and the form's Nafath card (property_form_page.dart's `_nafathCard`). */
export const NAFATH_SHEET_WORDS = {
  introCta: "توثيق الآن",
  later: "لاحقًا",
  idTitle: "التوثيق عبر النفاذ الوطني",
  idBody: "اكتب رقم الهوية الوطنية أو الإقامة، وسيصلك طلب في تطبيق نفاذ لتختار فيه الرقم الذي يظهر هنا.",
  idLabel: "رقم الهوية أو الإقامة",
  sending: "جارٍ الإرسال…",
  send: "إرسال الطلب إلى نفاذ",
  cancel: "إلغاء",
  numberTitle: "افتح تطبيق نفاذ واختر الرقم",
  binding: "تمت الموافقة، جارٍ إكمال التوثيق…",
  endsIn: (left: string) => `ينتهي الطلب خلال ${left}`,
  openApp: "فتح تطبيق نفاذ",
  openAppHint: "افتح تطبيق نفاذ على جوالك واختر الرقم الظاهر هنا.",
  close: "إغلاق",
  doneTitle: "تم توثيق هويتك عبر نفاذ",
  // Every publish and every contact since c4013f8db (0498), no longer property adverts alone.
  doneBody: "تظهر علامة «موثّق عبر نفاذ» على حسابك، ويمكنك الآن النشر والتواصل على المنصة.",
  finish: "تم",
  retry: "حاول مرة أخرى",
  cardTitle: "التوثيق عبر النفاذ الوطني مطلوب للنشر",
  cardBody: "وثّق هويتك مرة واحدة عبر تطبيق نفاذ لتتمكن من إرسال إعلانك للمراجعة. يبقى إعلانك كما كتبته.",
  cardCta: "توثيق عبر نفاذ",
  verifiedLine: "موثّق عبر نفاذ",
  sendRefused: "وثّق هويتك عبر النفاذ الوطني لإرسال إعلانك للمراجعة.",
} as const;
