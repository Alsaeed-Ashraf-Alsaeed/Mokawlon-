// منصة مقاولون — the reviewed contractor's one reply on the new backend (W-6b), as the app's API build asks and sends
// it (reviews_api.dart: whose profile it is from the account its tokens name, F3 for the answer): B1 names the
// signed-in account, and F3 takes the reply by the review's id as C3 served it, once, and tells the reviewer itself
// (0271's `review_reply`). Each answers by the API's error model; what a refusal means is the engine's.
import { apiGet, apiPost, type ApiResult } from "./client";

/** GET /me (B1): the signed-in account; only its id is read here. 401 for nobody. */
export function myAccount(fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiGet("/me", fetcher);
}

/** POST /reviews/:reviewId/reply (F3), 1–300 characters: when it was replied. 404 `not_found`, 403 `forbidden`
 *  (reason `not_the_subject`), 409 `conflict` (reason `already_replied`). */
export function replyToReview(reviewId: string, reply: string, fetcher?: typeof fetch): Promise<ApiResult<{ repliedAt: string }>> {
  return apiPost(`/reviews/${encodeURIComponent(reviewId)}/reply`, { reply }, fetcher);
}

/** The route a rating of each kind is answered by (my_ratings_api.dart's reply): a project's F3, a property's S-B, a good's S-G2. */
export function ratingReplyPath(kind: "project" | "property" | "good", ratingId: string): string {
  const id = encodeURIComponent(ratingId);
  if (kind === "property") return `/property-reviews/${id}/reply`;
  if (kind === "good") return `/good-reviews/${id}/reply`;
  return `/reviews/${id}/reply`;
}

/** The rated account's one answer to any of its ratings, trimmed as the app sends it: when it was replied. 404 `not_found`,
 *  409 `conflict` (reason `already_replied`), 422 for a length the route refuses. */
export function replyToRating(
  kind: "project" | "property" | "good", ratingId: string, text: string, fetcher?: typeof fetch,
): Promise<ApiResult<{ repliedAt: string }>> {
  return apiPost(ratingReplyPath(kind, ratingId), { reply: text.trim() }, fetcher);
}
