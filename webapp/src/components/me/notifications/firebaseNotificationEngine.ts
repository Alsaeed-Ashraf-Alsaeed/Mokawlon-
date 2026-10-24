// منصة مقاولون — the inbox on Firebase (W-2y): its write, moved here word for word from NotificationList.tsx. Marking
// read is a client write because the rules say `allow update, delete: if isOwner(phone)` — the database checks
// ownership, so the inbox never has to. The phone is the session's, as the server page handed it in before.
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import type { NotificationEngine } from "./notificationEngine";

/** The signed-in account once Firebase has restored it, as the other engines read it. */
const signedIn = (): Promise<User | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user);
    });
  });

export const firebaseNotificationEngine: NotificationEngine = {
  async markRead(id) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone) return false;
    try {
      await updateDoc(doc(db, "users", phone, "notifications", id), { read: true });
      return true;
    } catch {
      return false;
    }
  },
};
