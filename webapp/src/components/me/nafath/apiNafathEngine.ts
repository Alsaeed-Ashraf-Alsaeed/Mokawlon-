// منصة مقاولون — starting a verification on the new backend (W-3d): T1 (POST /nafath/start), signed by the session's
// cookies through the door, so a press after the token lapsed is asked once more after one refresh (W-2z). T1 opens a
// transaction of the caller's own and answers the provider's address; T2, the provider's way back, sends the browser to
// /me/nafath with one word, which the page reads as it reads Firebase's callback's.
import { apiRequest } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import type { NafathEngine } from "./nafathEngine";

export const apiNafathEngine: NafathEngine = {
  async start() {
    // Signed only: T1 takes nothing but a sign-in, so an ended one is refused once, in the sentence of its own end, and
    // never asked again as a guest's, which T1 could only refuse again (the door's `signedOnly`; the W-3d review's F2).
    const r = await apiRequest<{ authorizeUrl: string }>("POST", "/nafath/start", {}, fetch, { signedOnly: true });
    if (r.ok && r.data.authorizeUrl) return { ok: true, authorizeUrl: r.data.authorizeUrl };
    // A sign-in that is over — ended here or elsewhere, lapsed past its refresh, or never held: the sign-in's own words
    // (SIGN_IN_MESSAGES, as the account's deletion says them), where «try again shortly» would be repeated on every press.
    if (!r.ok && r.status === 401) return { ok: false, code: r.error.code, message: apiMessage(r.error) };
    // T1's refusals by NAFATH_MESSAGE's names, as nafathStart's are: 503 not_configured (no provider, as there is none
    // today), 429 too_many_attempts. Anything else — no answer, a failure, an answer with no address — is a start that
    // did not happen, which trying again may mend.
    const code = r.ok ? "" : r.error.code;
    return { ok: false, code: code === "not_configured" || code === "too_many_attempts" ? code : "start_failed" };
  },
};
