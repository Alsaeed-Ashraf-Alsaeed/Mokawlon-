// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The WhatsApp OTP client, ported from
 * `mobile-app/lib/data/web_services/users_firestore/otp_api.dart` (the app's Firebase build, removed in API-ONLY f4894927).
 *
 * Identity in Mokawlon does not come from Firebase phone auth. `requestOtp`
 * sends a code over WhatsApp; `verifyOtp` checks it against a peppered hash held
 * server-side and mints a Firebase custom token whose uid **is** the phone
 * number. Exchanging that token is what gives Firestore an identity its rules
 * can check — `request.auth.uid == phone` means the same thing to a browser as
 * it does to the phone app.
 *
 * Arabic copy below is copied verbatim from the Dart. A user who signs in on
 * both the app and the site must not be told two different things by the same
 * failure.
 */
import { appCheckHeader } from "@/lib/firebase/client";

/** The server's `error` strings, from `backend/functions/index.js`. */
export type OtpErrorCode =
  | "invalid_phone"
  | "cooldown"
  | "daily_limit"
  | "send_failed"
  | "expired"
  | "wrong_code"
  | "too_many_attempts"
  | "no_pending_code"
  | "not_configured"
  | "ip_daily_limit"
  | "ip_hourly_limit"
  | "method_not_allowed"
  | "invalid_request"
  | "network";

export interface OtpResult {
  success: boolean;
  errorCode: OtpErrorCode | null;
  /** Arabic, ready to show. */
  message: string;
  /** Present on a `cooldown` refusal. */
  retryAfterSeconds?: number;
  /** Present on `wrong_code`. */
  attemptsRemaining?: number;
  /** The custom token from a successful `verifyOtp`. May be null even on success. */
  token?: string | null;
}

const GENERIC = "حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى";

/**
 * `otp_api.dart:24-47` (removed, above). Note that `not_configured`, `ip_daily_limit` and
 * `ip_hourly_limit` deliberately have no dedicated copy and fall through to the
 * generic message — the user can do nothing about any of them.
 */
const MESSAGES: Partial<Record<OtpErrorCode, string>> = {
  invalid_phone: "رقم الهاتف غير صحيح",
  cooldown: "برجاء الانتظار قليلا قبل طلب كود جديد",
  daily_limit: "لقد تجاوزت الحد المسموح لطلب الكود اليوم",
  send_failed: "تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا",
  expired: "انتهت صلاحية الكود، برجاء طلب كود جديد",
  wrong_code: "الكود الذي أدخلته خاطئ",
  too_many_attempts: "لقد تجاوزت عدد المحاولات المسموح بها",
  no_pending_code: "برجاء طلب كود جديد",
  network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت",
};

const messageFor = (code: OtpErrorCode | null): string =>
  (code && MESSAGES[code]) || GENERIC;

function endpoint(name: "requestOtp" | "verifyOtp"): string {
  const url =
    name === "requestOtp"
      ? process.env.NEXT_PUBLIC_REQUEST_OTP_URL
      : process.env.NEXT_PUBLIC_VERIFY_OTP_URL;
  if (!url) {
    throw new Error(
      `NEXT_PUBLIC_${name === "requestOtp" ? "REQUEST" : "VERIFY"}_OTP_URL is not set. ` +
        "Find the deployed URL with `firebase functions:list` and add it to .env.local.",
    );
  }
  return url;
}

async function post(url: string, body: unknown): Promise<OtpResult> {
  let res: Response;
  // `appCheckOk` in `backend/functions/index.js` reads `x-firebase-appcheck` off these
  // requests, and the SDK does not attach it to a hand-written `fetch` the way
  // it does to Firestore and callables. Without this the endpoints have never
  // received a token from the site, so `APPCHECK_ENFORCE=true` — the console
  // switch SECURITY.md stages — would refuse every sign-in here on the day it
  // was flipped. Resolves to `{}` and never throws when App Check is not
  // configured, so a deploy without a site key behaves exactly as before.
  const appCheck = await appCheckHeader();
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...appCheck },
      body: JSON.stringify(body),
    });
  } catch {
    // A CORS refusal is indistinguishable from an offline browser here — both
    // reject before any response exists. If this fires against a reachable
    // network, check that the function's `cors` option lists this origin.
    return { success: false, errorCode: "network", message: messageFor("network") };
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // A non-JSON body (an HTML error page from the platform, say) is a server
    // problem, not a wrong code.
    return { success: false, errorCode: null, message: GENERIC };
  }

  if (data.success === true) {
    return {
      success: true,
      errorCode: null,
      message: "",
      token: (data.token as string | null) ?? null,
    };
  }

  const code = (data.error as OtpErrorCode) ?? null;
  return {
    success: false,
    errorCode: code,
    message: messageFor(code),
    retryAfterSeconds: data.retryAfterSeconds as number | undefined,
    attemptsRemaining: data.attemptsRemaining as number | undefined,
  };
}

/** Sends a code. The server normalises the phone, so send it as held. */
export const requestOtp = (phone: string): Promise<OtpResult> =>
  post(endpoint("requestOtp"), { phone });

/**
 * Checks a code and, on success, returns the custom token to exchange.
 *
 * `token` can be null even when `success` is true: a mint failure is logged
 * server-side and the verification still reports success. Callers must treat a
 * null token as a failed login rather than a successful one — see
 * `signIn` in `./session`.
 */
export const verifyOtp = (phone: string, code: string): Promise<OtpResult> =>
  post(endpoint("verifyOtp"), { phone, code: code.trim() });
