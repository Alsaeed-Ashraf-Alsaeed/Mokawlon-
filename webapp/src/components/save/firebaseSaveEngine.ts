// منصة مقاولون — the save toggle on Firebase (W-2u): its reads and writes, moved here word for word from
// SaveToggleLive.tsx. The shortlist is `users/{phone}/{kind}/{itemId}`, one document per saved thing.
import { onAuthStateChanged, type User } from "firebase/auth";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { riyadhStamp } from "@/lib/models/askedService";
import type { SaveEngine } from "./saveEngine";

/** The signed-in account once Firebase has restored it, as the toggle's session hook read it. */
const signedIn = (): Promise<User | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user);
    });
  });

export const firebaseSaveEngine: SaveEngine = {
  // One document read, and only for a signed-in visitor.
  async open(kind, itemId) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone || !itemId) return null;
    // Saving yourself is not a shortlist entry.
    if (kind === "saved" && itemId === phone) return null;
    try {
      return (await getDoc(doc(db, "users", phone, kind, itemId))).exists();
    } catch {
      return false;
    }
  },

  async set(kind, itemId, on) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone) return !on;
    const ref = doc(db, "users", phone, kind, itemId);
    try {
      if (on) await setDoc(ref, { savedAt: riyadhStamp() });
      else await deleteDoc(ref);
      return on;
    } catch {
      // A failed save is not worth an error surface on somebody's listing.
      return !on;
    }
  },
};
