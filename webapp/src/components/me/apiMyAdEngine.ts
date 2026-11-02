// منصة مقاولون — the new backend's writes to a publisher's sponsored ad (W-5a): the active route, the renewal (I12,
// R22-W13-2) and the withdrawal, as the app's API build sends them. A refusal reads as the app's sentence for its code
// (apiMessage); the client answers every failure as one, so nothing here throws.
import { deleteAd, patchAdActive, renewAd } from "@/lib/api/ads";
import { apiMessage } from "@/lib/api/messages";
import { RENEW_FAILED, RENEW_GONE, type MyAdEngine } from "./myAdEngine";

/**
 * The renewal's refusals that are said in the API's words; every other failure — no connection, `internal`, a 400 — is
 * the renewal's own line. As the phone lane's half words them (agreed 30 Oct): the sign-in's four, the 503, and the
 * conflict whose reason the shared table names.
 */
const SAID_AS_THE_API_SAYS = new Set(["unauthenticated", "token_expired", "token_invalid", "session_revoked", "unavailable"]);

export const apiMyAdEngine: MyAdEngine = {
  async setActive(id, isActive) {
    const done = await patchAdActive(id, isActive);
    if (done.ok) return { ok: true };
    // Its run ended while the page was open: the card is redrawn from a fresh read, with «إعادة النشر» in the switch's place.
    if (done.error.code === "ad_run_ended") return { ok: false, message: apiMessage(done.error), reload: true };
    return { ok: false, message: apiMessage(done.error) };
  },
  async remove(id) {
    const done = await deleteAd(id);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
  async renew(id) {
    const done = await renewAd(id);
    if (done.ok) return { ok: true };
    const e = done.error;
    // Withdrawn from another device, or never this account's: said so, and the list read again.
    if (e.code === "not_found") return { ok: false, message: RENEW_GONE, reload: true };
    // Renewed already, or its run not over: the shared table's sentence, and the list read again.
    if (e.code === "conflict" && e.reason === "not_renewable") return { ok: false, message: apiMessage(e), reload: true };
    return { ok: false, message: SAID_AS_THE_API_SAYS.has(e.code) ? apiMessage(e) : RENEW_FAILED };
  },
};
