// منصة مقاولون — Firebase's unblock: the block list's own write, moved word for word (W-2e). The list is mirrored to
// `users/{phone}/blocked` so it follows the account to a new device; the rules keep `allow delete` open for the owner
// precisely so a block is never a one-way door.
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { UNBLOCK_FAILED, type BlockedEngine } from "./blockedEngine";

export const firebaseBlockedEngine: BlockedEngine = {
  async unblock(owner, id) {
    try {
      await deleteDoc(doc(db, "users", owner, "blocked", id));
      return { ok: true };
    } catch {
      return { ok: false, message: UNBLOCK_FAILED };
    }
  },
};
