// منصة مقاولون — the new backend's writes to a publisher's sponsored ad (W-5a): the active route and the withdrawal, as
// the app's API build sends them. A refusal reads as the app's sentence for its code (apiMessage); the client answers
// every failure as one, so nothing here throws.
import { deleteAd, patchAdActive } from "@/lib/api/ads";
import { apiMessage } from "@/lib/api/messages";
import type { MyAdEngine } from "./myAdEngine";

export const apiMyAdEngine: MyAdEngine = {
  async setActive(id, isActive) {
    const done = await patchAdActive(id, isActive);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
  async remove(id) {
    const done = await deleteAd(id);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
};
