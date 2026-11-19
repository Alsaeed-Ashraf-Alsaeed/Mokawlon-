// منصة مقاولون — the inbox on Firebase (W-2y): its write, moved here word for word from NotificationList.tsx. Marking
// read is a client write because the rules say `allow update, delete: if isOwner(phone)` — the database checks
// ownership, so the inbox never has to. The phone is the session's, as the server page handed it in before.
import { onAuthStateChanged, type User } from "firebase/auth";
import { deleteDoc, doc, updateDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { noticeErrorText } from "@/lib/models/noticeActions";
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
    if (!phone) return { ok: false, message: noticeErrorText("unauthenticated") };
    try {
      await updateDoc(doc(db, "users", phone, "notifications", id), { read: true });
      return { ok: true };
    } catch {
      return { ok: false, message: noticeErrorText("") };
    }
  },
  // The rules' `allow update, delete: if isOwner(phone)`: the unread the page holds, in one batch (at most the page's
  // fifty, so one write each and no read).
  async markAllRead(unread) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone) return { ok: false, message: noticeErrorText("unauthenticated") };
    try {
      const batch = writeBatch(db);
      for (const id of unread) batch.update(doc(db, "users", phone, "notifications", id), { read: true });
      await batch.commit();
      return { ok: true };
    } catch {
      return { ok: false, message: noticeErrorText("") };
    }
  },
  async remove(id) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone) return { ok: false, message: noticeErrorText("unauthenticated") };
    try {
      await deleteDoc(doc(db, "users", phone, "notifications", id));
      return { ok: true };
    } catch {
      return { ok: false, message: noticeErrorText("") };
    }
  },
};
