// منصة مقاولون — the SMS half of the sign-in on the new backend (owner, 7 Nov, first-hand: "sms with firebase"; "app sender
// for the whatsapp and firebase for sms"). Firebase sends and checks the text message here, in the browser
// (signInWithPhoneNumber, behind an invisible reCAPTCHA), and the ID token it then issues goes to the API's
// POST /auth/firebase, which answers as A2 does: signed in, or the wall. Firebase is signed out at once afterwards: the
// only sign-in this site keeps is the API's cookies.
//
// Loaded on demand, when the person picks «أو عبر رسالة نصية» (apiEngine's loadSmsSignIn): a WhatsApp sign-in, which is
// most of them, never downloads Firebase's auth SDK (engineOnDemand.test.ts). Its own Firebase app, named "sms", with
// auth alone: the site's other Firebase app also starts Firestore and App Check, which this has no use for.
//
// The words are the sign-in's own (`@/lib/api/messages`), the same ones the app maps Firebase's refusals to:
//   a wrong code «الكود الذي أدخلته خاطئ», an expired one the expired line, too many tries or a blocked device the
//   rate-limit line, a number Firebase cannot text «رقم الهاتف غير صحيح», SMS unavailable here (no Firebase config, a
//   quota, a disabled provider) channel_unavailable's line, anything else the generic line.
import { getApps, initializeApp } from "firebase/app";
import {
  RecaptchaVerifier, connectAuthEmulator, getAuth, signInWithPhoneNumber, signOut,
  type Auth, type ConfirmationResult,
} from "firebase/auth";
import { SIGN_IN_MESSAGES, smsMessage } from "@/lib/api/messages";
// The element the invisible reCAPTCHA renders into: each form that sends a code draws it (OtpChannelPicker's SmsAnchor).
import { RECAPTCHA_ELEMENT } from "./otpChannel";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
/** A developer's local Auth emulator (host:port); the API refuses its unsigned tokens in production. */
const EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;

let auth: Auth | null = null;
let verifier: RecaptchaVerifier | null = null;
let pending: ConfirmationResult | null = null;

function smsAuth(): Auth {
  if (auth) return auth;
  if (!config.apiKey || !config.projectId || !config.authDomain) throw Object.assign(new Error("no Firebase config"), { code: "sms/not-configured" });
  const app = getApps().find((a) => a.name === "sms") ?? initializeApp(config, "sms");
  auth = getAuth(app);
  auth.languageCode = "ar";
  if (EMULATOR) connectAuthEmulator(auth, `http://${EMULATOR}`, { disableWarnings: true });
  return auth;
}

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code as string | undefined;

/** Text a code to `phone` (+9665…). A second call (the resend) starts over with a fresh check. */
export async function sendSms(phone: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const a = smsAuth();
    verifier?.clear();
    verifier = new RecaptchaVerifier(a, RECAPTCHA_ELEMENT, { size: "invisible" });
    pending = await signInWithPhoneNumber(a, phone, verifier);
    return { ok: true };
  } catch (err) {
    verifier?.clear(); verifier = null; pending = null;
    return { ok: false, message: smsMessage(codeOf(err)) };
  }
}

/**
 * Check the code Firebase texted, and hand over the ID token it issues for the API's door. `fresh` asks Firebase for
 * a new one of the same sign-in, for the one retry a `token_used` earns (a first try that landed and lost its answer).
 */
export async function confirmSms(code: string): Promise<{ ok: true; idToken: () => Promise<string>; fresh: () => Promise<string> } | { ok: false; message: string }> {
  if (!pending) return { ok: false, message: SIGN_IN_MESSAGES.no_pending_code };
  try {
    const { user } = await pending.confirm(code.trim());
    return { ok: true, idToken: () => user.getIdToken(), fresh: () => user.getIdToken(true) };
  } catch (err) {
    return { ok: false, message: smsMessage(codeOf(err)) };
  }
}

/** Firebase's sign-in ends here, whatever the API answered: the site's only sign-in is the API's. */
export async function endSms(): Promise<void> {
  pending = null;
  verifier?.clear(); verifier = null;
  if (auth) await signOut(auth).catch(() => {});
}
