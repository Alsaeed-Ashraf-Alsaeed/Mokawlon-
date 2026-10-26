// منصة مقاولون — what the reply under a review on a contractor's page asks of the sign-in the build runs (W-6b):
// whether the visitor is the reviewed contractor, and the one public answer. Firebase's engine makes the widget's own
// session check, write and notice; the new backend's asks B1 and F3. Chosen by replyChoice.ts.

/** The reviewed contractor, as the build's engine addresses them: Firestore's phone with the name a notice carries, or
 *  the new backend's account id. */
export type ReplySubject = { from: "firestore"; phone: string; name: string } | { from: "api"; account: string };

/** The review answered: its id as it was read (migrated ids do not follow `{rater}|{projectDate}`), and on Firestore
 *  the reviewer's phone, the one person waiting on the answer. */
export interface ReplyTarget { id: string; raterKey: string | null }

export type ReplySent = { ok: true } | { ok: false; message: string };

export interface ReplyEngine {
  /** Whether the visitor is the reviewed contractor: the widget is drawn only for them. */
  mayReply(subject: ReplySubject): Promise<boolean>;
  /** The answer, trimmed and cut to MAX_REPLY. */
  reply(subject: ReplySubject, review: ReplyTarget, text: string): Promise<ReplySent>;
}

/** `firestore.rules`' `reply.size() > 0 && reply.size() <= 300`, and F3's maxLength. */
export const MAX_REPLY = 300;
