// منصة مقاولون — the phone-and-code form on Firebase: the Cloud Functions send and check the WhatsApp code,
// and the custom token they mint becomes the Firebase session (`@/lib/auth/otp`, `@/lib/auth/session`). Moved
// here unchanged from PhoneOtpFlow when the form learned to run either sign-in (W-1d); the copy is the OTP
// *screen's* wording from `otp_page.dart:288-326`, which is deliberately different from
// `OtpApiResult.message`: the screen says more than the toast does.
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import type { SignInEngine } from "./signInEngine";

/**
 * The OTP *screen's* wording (`otp_page.dart:288-326`), which is deliberately
 * longer than the toast copy in `OtpApiResult.message` for the same codes.
 *
 * Anything not listed falls through to the generic message — never to
 * "wrong code", which would burn the attempt cap on a correct code, and never
 * to a network error, which points at the one thing demonstrably working.
 */
export const OTP_SCREEN_COPY: Record<string, string> = {
  wrong_code: "الكود الذي أدخلته خاطئ",
  expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
  too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
  no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
  network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى",
};

export const OTP_SCREEN_FALLBACK = "تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل";

export const firebaseEngine: SignInEngine = {
  async send(phone) {
    try {
      const result = await requestOtp(phone);
      return result.success ? { ok: true } : { ok: false, message: result.message };
    } catch {
      // `endpoint()` throws when NEXT_PUBLIC_REQUEST_OTP_URL is unset. Without
      // this catch that became an unhandled rejection: the spinner stopped, no
      // message appeared, and the sign-in button was simply dead — the worst
      // possible presentation of a deployment fault, because it looks like a
      // bug in the user's own phone number. `QuoteRequestForm.sendCode` has had
      // this catch all along; the two paths must not disagree about a failure
      // they share.
      return { ok: false, message: "تعذر إرسال الكود، برجاء المحاولة لاحقاً" };
    }
  },

  async verify(phone, code) {
    try {
      const result = await verifyOtp(phone, code);
      if (!result.success) {
        // An unrecognised server error maps to the generic message, never to
        // "wrong code" — telling someone their correct code is wrong burns the
        // attempt cap — and never to a network error, which points at the one
        // thing demonstrably working.
        return { ok: false, message: OTP_SCREEN_COPY[result.errorCode ?? ""] ?? OTP_SCREEN_FALLBACK };
      }
      // A verification with no credential is not a login: the server reports
      // success even when the token mint failed.
      if (!(await signIn(result.token, phone))) {
        return { ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى" };
      }
      return { ok: true };
    } catch {
      // Same reasoning as `send`: a missing NEXT_PUBLIC_VERIFY_OTP_URL must
      // surface as a message rather than as a button that does nothing.
      return { ok: false, message: OTP_SCREEN_FALLBACK };
    }
  },
};
