// منصة مقاولون — a rated account's one answer to any of its ratings on the new backend, as my_ratings_api.dart sends it from
// «تقييماتي» (ratings_page.dart's answerRating): a project's by F3, a property's by S-B, a good's by S-G2, once each. And B1, the
// signed-in account (guestSaved.ts reads its id). Each answers by the API's error model; what a refusal means is the caller's
// (ratings/replyBox.ts).
import { apiGet, apiPost, type ApiResult } from "./client";

/** GET /me (B1): the signed-in account; only its id is read here. 401 for nobody. */
export function myAccount(fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiGet("/me", fetcher);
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
