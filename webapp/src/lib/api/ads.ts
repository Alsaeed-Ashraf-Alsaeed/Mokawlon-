// منصة مقاولون — the publisher's writes to their own sponsored ads on the new backend (W-5a, W-5b), as the app's API build
// sends them (mobile-app/lib/data/api/sponsored_ads_writes.dart): publishing, the edit, pausing and resuming, the renewal, the withdrawal.
import { apiRequest, type ApiResult } from "./client";

/** PATCH /ads/:id/active (I5): answers the ad's flag. Not an edit: an approved ad keeps its approval. */
export function patchAdActive(id: string, isActive: boolean, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", `/ads/${encodeURIComponent(id)}/active`, { isActive }, fetcher);
}

/**
 * POST /ads/:id/renew (I12, R22-W13-2): an approved ad whose run has ended, back to review with no run held; its new
 * thirty days start at the approval. `{}`, as the app's ApiClient sends it. 409 `not_renewable` for any other state.
 */
export function renewAd(id: string, fetcher?: typeof fetch): Promise<ApiResult<{ id: string; status: string }>> {
  return apiRequest("POST", `/ads/${encodeURIComponent(id)}/renew`, {}, fetcher);
}

/** DELETE /ads/:id (I6): the ad withdrawn, off the strip and the publisher's list, its photos let go; 204. */
export function deleteAd(id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `/ads/${encodeURIComponent(id)}`, undefined, fetcher);
}

/** POST /ads (I3): a new ad, born pending; answers its id, slug and status. */
export function postAd(body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiRequest("POST", "/ads", body, fetcher);
}

/** PUT /ads/:id (I4): the publisher's edit, which sends the ad back to review — or, when it changed nothing, keeps the
 *  status it had (0347); answers its new status. */
export function putAd(id: string, body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<{ id: string; status: string }>> {
  return apiRequest<{ id: string; status: string }>("PUT", `/ads/${encodeURIComponent(id)}`, body, fetcher);
}
