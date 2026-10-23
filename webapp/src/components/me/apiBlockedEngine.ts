// منصة مقاولون — the new backend's unblock (W-2e): the API's M3, DELETE /me/blocked/:userId, as the signed-in visitor
// (the session is the owner, so the number is not sent). A refusal, a lost connection included, reads as the app's
// sentence for its code (apiMessage); the client answers every failure as one, so nothing here throws.
import { deleteMyBlock } from "@/lib/api/me";
import { apiMessage } from "@/lib/api/messages";
import type { BlockedEngine } from "./blockedEngine";

export const apiBlockedEngine: BlockedEngine = {
  async unblock(_owner, id) {
    const done = await deleteMyBlock(id);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
};
