// منصة مقاولون — Firebase's writes to an owner's ad: the controls' own, moved word for word (W-2f). Exactly the writes
// firestore.rules lets an owner make without re-entering review (isActive, dealStatus), and the delete.
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { REMOVE_FAILED, UPDATE_FAILED, type MyPropertyEngine } from "./myPropertyEngine";

export const firebaseMyPropertyEngine: MyPropertyEngine = {
  async setFlags(id, flags) {
    try {
      await updateDoc(doc(db, "properties", id), { ...flags });
      return { ok: true };
    } catch {
      return { ok: false, message: UPDATE_FAILED };
    }
  },
  async remove(id) {
    try {
      await deleteDoc(doc(db, "properties", id));
      return { ok: true };
    } catch {
      return { ok: false, message: REMOVE_FAILED };
    }
  },
};
