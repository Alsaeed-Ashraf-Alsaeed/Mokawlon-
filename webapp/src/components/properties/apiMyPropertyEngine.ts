// منصة مقاولون — the new backend's writes to an owner's ad (W-2f): the flags route and the withdrawal, as the app's API
// build sends them. A refusal reads as the app's sentence for its code (apiMessage): an ad switched back on without a
// current licence is told which part is missing or past; the client answers every failure as one, so nothing throws.
import { deleteProperty, patchPropertyFlags } from "@/lib/api/properties";
import { apiMessage } from "@/lib/api/messages";
import type { MyPropertyEngine } from "./myPropertyEngine";

/** The two refusals that mean the page's reading of the ad is stale: its `runOver` would have drawn no switch. */
const STALE = new Set(["run_ended", "licence_expired"]);

export const apiMyPropertyEngine: MyPropertyEngine = {
  async setFlags(id, flags) {
    const done = await patchPropertyFlags(id, flags);
    if (done.ok) return { ok: true };
    if (STALE.has(done.error.code)) return { ok: false, message: apiMessage(done.error), reload: true };
    return { ok: false, message: apiMessage(done.error) };
  },
  async remove(id) {
    const done = await deleteProperty(id);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
};
