// منصة مقاولون — the phone-and-code form on the new backend: A1 sends the code, A2 checks it and only then
// says whether the number has an account, A3 makes the account a new number asks for (the app's API build,
// 55b, step for step). The cookies are the API's; nothing here holds a token. Each refusal reads as the app's
// sentence for its code (`@/lib/api/messages`). The account is made with the acceptance of the two texts this site
// shows, by their versions: the form asks for it before `register` is called.
import { register, requestCode, verifyCode, verifyFirebase, type Failed, type Verified } from "@/lib/api/auth";
import { apiMessage, doorMessage } from "@/lib/api/messages";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";
import type { SignInEngine } from "./signInEngine";

/**
 * FIREBASE-SMS (owner, 7 Nov: "sms with firebase"): the SMS half, fetched when «أو عبر رسالة نصية» is used — never with
 * the form — so a WhatsApp sign-in downloads no Firebase (engineOnDemand.test.ts declares this function).
 */
export function loadSmsSignIn() {
  return import("./smsEngine");
}

const step = (r: { ok: true; verified: Verified } | Failed, message: (f: Failed) => string) =>
  !r.ok ? { ok: false as const, message: message(r) }
    : r.verified.kind === "new" ? { ok: "wall" as const, ticket: r.verified.signupToken } : { ok: true as const };

export const apiEngine: SignInEngine = {
  sms: true,

  async send(phone, channel = "whatsapp") {
    if (channel === "sms") return (await loadSmsSignIn()).sendSms(phone);
    const r = await requestCode(phone);
    return r.ok ? { ok: true } : { ok: false, message: apiMessage(r.error) };
  },

  async verify(phone, code, channel = "whatsapp") {
    if (channel !== "sms") return step(await verifyCode(phone, code), (f) => apiMessage(f.error));
    const sms = await loadSmsSignIn();
    const confirmed = await sms.confirmSms(code);
    if (!confirmed.ok) return confirmed;
    try {
      let r = await verifyFirebase(await confirmed.idToken());
      // A first try that reached the API and lost its answer has spent that token: one retry, with a fresh token of
      // the same sign-in (the app does the same).
      if (!r.ok && r.error.code === "token_used") r = await verifyFirebase(await confirmed.fresh());
      return step(r, (f) => doorMessage(f.error));
    } finally {
      await sms.endSms();
    }
  },

  async register(ticket, name, role) {
    const r = await register(ticket, name, role, LEGAL_VERSIONS);
    return r.ok ? { ok: true } : { ok: false, message: apiMessage(r.error) };
  },
};
