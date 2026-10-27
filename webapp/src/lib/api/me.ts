// منصة مقاولون — the signed-in account's own profile writes on the new backend that a signup makes (B2, B3;
// backend/api/src/me-routes.ts), as the app's MeApi.patchMe and putServices make them. Each answers the account
// as the API then reads it (GET /me's view), which a signup does not need: what it needs is whether the write
// was taken.
import { apiRequest, type ApiResult } from "./client";

/** B2: the account's city, by the catalogue's id (an unknown id is refused, `invalid` on `cityId`). */
export function patchMyCity(cityId: number, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", "/me", { cityId }, fetcher);
}

/** How many trades B3 takes (its schema's maxItems), as firestore.rules caps a Firebase account's (isBoundedList). */
export const MAX_TRADES = 20;

/**
 * B3: a contractor's trades, by id: each once and at most MAX_TRADES, as the route takes them (and as the app sends
 * them). A customer is refused (`conflict`, `not_a_contractor`), so a caller sends this for a contractor only. The cut
 * at MAX_TRADES is the sign-up's best effort (W-1); a caller that says «تم الحفظ» refuses more before it sends (W-2b).
 */
export function putMyTrades(tradeIds: readonly number[], fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PUT", "/me/services", { tradeIds: [...new Set(tradeIds)].slice(0, MAX_TRADES) }, fetcher);
}

/**
 * B2: the account's own profile as the editor saves it (W-2b): the name, the city by the catalogue's id, the about,
 * and for a contractor the availability and the hourly rate's words (null for none). The route takes the patch
 * whole or refuses it: `invalid` with the `field`, or `conflict` `not_a_contractor` for a customer's contractor part.
 */
export interface ProfilePatch {
  name: string;
  cityId: number;
  aboutMe: string;
  contractor?: { isAvailable: boolean; hourlyRateText: string | null };
}

export function patchMe(patch: ProfilePatch, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", "/me", patch, fetcher);
}

/**
 * B2's photo (0235), a route of its own: the upload behind it, by U2's id, never an address (W-2d). The route answers
 * the account as it now is; `not_found` for an upload that is not the caller's, `conflict` `upload_not_complete` for
 * one U2 has not confirmed.
 */
export function putMyPhoto(uploadId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PUT", "/me/photo", { uploadId }, fetcher);
}

/** No photo: the account's is cleared, and the upload behind it detached for the sweep (0235). */
export function deleteMyPhoto(fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", "/me/photo", undefined, fetcher);
}

/** M3: unblock one account (the API's DELETE /me/blocked/:userId); twice is once. */
export function deleteMyBlock(accountId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `/me/blocked/${encodeURIComponent(accountId)}`, undefined, fetcher);
}

/**
 * BG: a code, by WhatsApp, to the account's own login number, before B6 deletes anything (0224); how long it lives.
 * Signed-only, as B6: both need a sign-in, so a guest's retry could only be refused again — signed-only, an ended sign-in
 * is refused once, in the sentence the header's SignInEnded says too (the W-11a review's n1).
 */
export function requestDeleteCode(fetcher?: typeof fetch): Promise<ApiResult<{ expiresInSeconds: number }>> {
  return apiRequest<{ expiresInSeconds: number }>("POST", "/me/delete-code", {}, fetcher, { signedOnly: true });
}

/** B6: the account deleted with BG's code — a SOFT delete that ends every sign-in inside it and clears this browser's
 *  cookies (0210, 0224). A wrong code is counted and leaves the visitor signed in. */
export function deleteMyAccount(code: string, fetcher?: typeof fetch): Promise<ApiResult<{ done: boolean }>> {
  return apiRequest<{ done: boolean }>("DELETE", "/me", { code }, fetcher, { signedOnly: true });
}
