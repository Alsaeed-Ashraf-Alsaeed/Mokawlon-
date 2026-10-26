// منصة مقاولون — the reply under a review on the new backend (W-6b), as the app's API build decides and sends it
// (each_worker_page.dart over reviews_api.dart): the widget is the reviewed contractor's alone, told by the signed-in
// account (B1's id) being the page's; the answer is F3's, by the review's id as C3 served it. F3 tells the reviewer
// itself, inside the reply (0271's `review_reply`), so nothing here sends a notice: two for one reply otherwise.
import { myAccount, replyToReview } from "@/lib/api/reviewReplies";
import { MAX_REPLY, type ReplyEngine } from "./replyEngine";

/** The app's one sentence for a reply that did not land, whatever F3 said (each_worker_page.dart's _replyToReview). */
export const REPLY_NOT_SENT = "تعذر نشر الرد، حاول مرة أخرى";

/** The signed-in account's id: one B1 for every reply widget on the page, which all ask it as they mount, shared while
 *  it is asked and never kept after it answers. The site signs in and out by navigating in place (AccountMenu, the
 *  login page), so this module outlives a sign-in, and a kept id would answer for whoever was signed in first. */
let asking: Promise<string | null> | null = null;
function myId(): Promise<string | null> {
  asking ??= myAccount()
    .then((r) => (r.ok ? r.data.id : null))
    .finally(() => {
      asking = null;
    });
  return asking;
}

export const apiReplyEngine: ReplyEngine = {
  async mayReply(subject) {
    return subject.from === "api" && (await myId()) === subject.account;
  },

  async reply(subject, review, text) {
    const reply = Array.from(text.trim()).slice(0, MAX_REPLY).join("");
    if (subject.from !== "api" || !reply) return { ok: false, message: REPLY_NOT_SENT };
    const sent = await replyToReview(review.id, reply);
    return sent.ok ? { ok: true } : { ok: false, message: REPLY_NOT_SENT };
  },
};
