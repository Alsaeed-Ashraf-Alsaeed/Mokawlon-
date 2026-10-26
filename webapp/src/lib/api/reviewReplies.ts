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
