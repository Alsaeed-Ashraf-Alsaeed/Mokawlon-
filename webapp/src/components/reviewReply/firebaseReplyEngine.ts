// منصة مقاولون — the reply under a review on Firebase (W-6b): its session check, write and notice, moved here word for
// word from ReviewReplyLive.tsx, with the widget's reasons.
//
// A right of reply, not a comment section — `firestore.rules` allows exactly one update, touching only `reply` and
// `replyDate`, and refuses it once `reply` is already on the document. It writes into the contractor's OWN subtree
// (`users/{me}/reviews/{id}`), which is why replying survives an owner-only ruleset while filing a review does not.
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { reviewReplied } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import { MAX_REPLY, type ReplyEngine } from "./replyEngine";

/** The signed-in phone once Firebase has restored the session, as the widget's session hook read it: the uid. */
const signedIn = (): Promise<string | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user: User | null) => {
      off();
      resolve(user?.uid ?? null);
    });
  });

/** The widget's one sentence for a write Firestore refused. */
export const REPLY_FAILED = "تعذر نشر الرد. الرد مسموح مرة واحدة فقط.";

export const firebaseReplyEngine: ReplyEngine = {
  // Only the reviewed party, and only their own subtree.
  async mayReply(subject) {
    return subject.from === "firestore" && (await signedIn()) === subject.phone;
  },

  async reply(subject, review, text) {
    const reply = text.trim();
    if (subject.from !== "firestore" || !reply) return { ok: false, message: REPLY_FAILED };
    try {
      await updateDoc(doc(db, "users", subject.phone, "reviews", review.id), {
        reply: reply.slice(0, MAX_REPLY),
        replyDate: new Date().toISOString().replace("T", " ").replace("Z", ""),
      });
      // The reviewer is the one person waiting on this. Without it a customer who writes a review and gets answered a
      // week later has no way to find out short of reopening the profile — the gap `reviewReplied` was added to the
      // catalogue to close.
      if (review.raterKey) {
        void notify(review.raterKey, reviewReplied({ contractorName: subject.name, contractorPhone: subject.phone, reply }));
      }
      return { ok: true };
    } catch {
      return { ok: false, message: REPLY_FAILED };
    }
  },
};
