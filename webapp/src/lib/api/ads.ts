// منصة مقاولون — the publisher's writes to their own sponsored ads on the new backend (W-5a), as the app's API build
// sends them (mobile-app/lib/data/api/sponsored_ads_writes.dart): pausing and resuming an ad, and the withdrawal.
import { apiRequest, type ApiResult } from "./client";

/** PATCH /ads/:id/active (I5): answers the ad's flag. Not an edit: an approved ad keeps its approval. */
export function patchAdActive(id: string, isActive: boolean, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", `/ads/${encodeURIComponent(id)}/active`, { isActive }, fetcher);
}

/** DELETE /ads/:id (I6): the ad withdrawn, off the strip and the publisher's list, its photos let go; 204. */
export function deleteAd(id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `/ads/${encodeURIComponent(id)}`, undefined, fetcher);
}
