// منصة مقاولون — the moderator step-up's words and answers (W-12a), shared by ElevateForm (Firebase's
// `elevateModerator` callable) and ElevateFormApi (the API's A7, POST /auth/elevate), so a moderator reads one form on
// either build. The views draw these and decide nothing.
import type { ApiResult } from "../api/client";
import { REFRESH_FIRST, SESSION_OVER } from "../api/auth";

/** The form's sentences: the Firebase half's, moved here word for word. */
export const ELEVATE_COPY = {
  wrongCode: "الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى",
  // The tool that enrols: Firebase's, and the new backend's (backend/api/README.md, "Moderators enrol").
  notEnrolledFirebase: "لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/tools/enrol-moderator.mjs.",
  notEnrolledApi: "لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/api/src/enrol-moderator.ts.",
  sessionOver: "انتهت الجلسة، سجّل الدخول مرة أخرى",
  // Five guesses per fifteen minutes, per moderator: the window refills on its own, so the moderator has to know to
  // wait rather than keep trying (totp.budgetFor; the API's 0020 meters the same).
  tooMany: "محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى",
  failed: "تعذر التحقق، حاول مرة أخرى",
} as const;

/** Six digits, as A7's schema and the callable take them. */
export const isStepCode = (s: string): boolean => /^[0-9]{6}$/.test(s);

export type Stepped = { ok: true } | { ok: false; message: string };

/**
 * A7's answer. Stepped up: 200, or 409 `already_elevated` (another tab did it first) — either way the page is read
 * again. A wrong code is refused as 403 `wrong_code`; a moderator with no enrolled secret 412 `not_enrolled`; past the
 * window 429; a sign-in refused by any code the door renews or ends one on (it has tried already) reads as over; and
 * a server that cannot check (`not_configured`, `elevation_unavailable`), a lost connection or anything else is the
 * form's own failure line. Each by its CODE, never the status alone.
 */
export function elevateAnswered(r: ApiResult<{ modUntil: string }>): Stepped {
  if (r.ok) return { ok: true };
  const { code, reason } = r.error;
  if (code === "conflict" && reason === "already_elevated") return { ok: true };
  if (code === "wrong_code") return { ok: false, message: ELEVATE_COPY.wrongCode };
  if (code === "not_enrolled") return { ok: false, message: ELEVATE_COPY.notEnrolledApi };
  if (code === "too_many_attempts") return { ok: false, message: ELEVATE_COPY.tooMany };
  if ((REFRESH_FIRST as readonly string[]).includes(code) || (SESSION_OVER as readonly string[]).includes(code)) {
    return { ok: false, message: ELEVATE_COPY.sessionOver };
  }
  return { ok: false, message: ELEVATE_COPY.failed };
}
