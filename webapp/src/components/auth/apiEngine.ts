// منصة مقاولون — the phone-and-code form on the new backend: A1 sends the code, A2 checks it and only then
// says whether the number has an account, A3 makes the account a new number asks for (the app's API build,
// 55b, step for step). The cookies are the API's; nothing here holds a token. Each refusal reads as the app's
// sentence for its code (`@/lib/api/messages`). The account is made with the acceptance of the two texts this site
// shows, by their versions: the form asks for it before `register` is called.
import { register, requestCode, verifyCode } from "@/lib/api/auth";
import { apiMessage } from "@/lib/api/messages";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";
import type { SignInEngine } from "./signInEngine";

export const apiEngine: SignInEngine = {
  async send(phone) {
    const r = await requestCode(phone);
    return r.ok ? { ok: true } : { ok: false, message: apiMessage(r.error) };
  },

  async verify(phone, code) {
    const r = await verifyCode(phone, code);
    if (!r.ok) return { ok: false, message: apiMessage(r.error) };
    return r.verified.kind === "new" ? { ok: "wall", ticket: r.verified.signupToken } : { ok: true };
  },

  async register(ticket, name, role) {
    const r = await register(ticket, name, role, LEGAL_VERSIONS);
    return r.ok ? { ok: true } : { ok: false, message: apiMessage(r.error) };
  },
};
