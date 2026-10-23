// منصة مقاولون — Firebase's writes to a seller's listing: the controls' own, moved word for word (W-2g). Each maps to
// one of the rules' disjoint update clauses (isActive, dealStatus), which do not re-enter review, and the delete.
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { RUN_FAILED, type MyListingEngine } from "./myListingEngine";

export const firebaseMyListingEngine: MyListingEngine = {
  async setAvailability(id, flags) {
    try {
      await updateDoc(doc(db, "listings", id), { ...flags });
      return { ok: true };
    } catch {
      return { ok: false, message: RUN_FAILED };
    }
  },
  async remove(id) {
    try {
      await deleteDoc(doc(db, "listings", id));
      return { ok: true };
    } catch {
      return { ok: false, message: RUN_FAILED };
    }
  },
};
