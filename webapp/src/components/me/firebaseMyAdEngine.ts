// منصة مقاولون — Firebase's writes to a publisher's sponsored ad: the controls' own, moved word for word (W-5a). Pause
// and resume are the rules' hasOnly(['isActive']) branch, which does not return the ad to review; the delete is
// isOwner(resource.data.publisherPhone) || isModerator().
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { DELETE_FAILED, UPDATE_FAILED, type MyAdEngine } from "./myAdEngine";

export const firebaseMyAdEngine: MyAdEngine = {
  async setActive(id, isActive) {
    try {
      await updateDoc(doc(db, "sponsoredAds", id), { isActive });
      return { ok: true };
    } catch {
      return { ok: false, message: UPDATE_FAILED };
    }
  },
  async remove(id) {
    try {
      await deleteDoc(doc(db, "sponsoredAds", id));
      return { ok: true };
    } catch {
      return { ok: false, message: DELETE_FAILED };
    }
  },
};
