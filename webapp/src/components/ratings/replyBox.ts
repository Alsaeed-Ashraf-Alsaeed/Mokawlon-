// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOX THAT ANSWERS A RATING, as rules (review_widgets.dart's ReviewReplySheet and SendsFromBox, ratings_cubit.dart's _reply):
// the words are counted in code points, as the server counts them, and stop at the kind's most; blank words are not sent; and a
// send that failed either stays in the box with the words (a failure worth another try: api_client.dart's sendMayBeTriedAgain) or
// closes it and is said by the page, which reads the ratings again when the world moved (answered elsewhere, taken down).
import { apiMessage } from "@/lib/api/messages";
import type { ApiResult } from "@/lib/api/client";
import { REPLY_MAX, replyFailureText, type RatingKind } from "@/lib/models/ratings";

/** How many characters the server counts in `s`: code points, so an emoji is one and a mark is one. */
export const codePoints = (s: string): number => Array.from(s).length;

/** `s` cut to `max` code points, never through the middle of one. */
export const cutTo = (s: string, max: number): string => (codePoints(s) > max ? Array.from(s).slice(0, max).join("") : s);

/** The words as they are sent, or null for none worth sending: trimmed, not blank, within the kind's most. */
export function replyToSend(kind: RatingKind, text: string): string | null {
  const clean = text.trim();
  return clean === "" || codePoints(clean) > REPLY_MAX[kind] ? null : clean;
}

/** A send worth another try from the same box: no answer, the server's own fault, or too many tries (sendMayBeTriedAgain). */
export function mayTryAgain(r: { status: number; error: { code: string } }): boolean {
  return r.error.code === "network" || r.status >= 500 || r.error.code === "rate_limited";
}

export type ReplyOutcome =
  /** Taken: the answer is drawn under the rating, the box closes, «تم نشر ردك». */
  | { kind: "done"; text: string; at: string }
  /** Not taken, worth another try: said inside the box, which keeps the words. */
  | { kind: "retry"; say: string }
  /** Refused: the box closes and the page says it; `moved` when the rating changed under it, so the page reads it again. */
  | { kind: "refused"; say: string; moved: boolean };

/** What one send came to, as the app's box and page act on it. */
export function replyOutcome(sent: string, r: ApiResult<{ repliedAt: string }>): ReplyOutcome {
  if (r.ok) return { kind: "done", text: sent, at: typeof r.data?.repliedAt === "string" ? r.data.repliedAt : new Date().toISOString() };
  const say = replyFailureText(r.error, apiMessage({ code: "network" }));
  if (mayTryAgain(r)) return { kind: "retry", say };
  return { kind: "refused", say, moved: r.error.code === "conflict" || r.error.code === "not_found" };
}
