// منصة مقاولون — a view counted on the new backend (W-2x): one open of a property's page (G11) or a project's (D8), by
// the API's own id, signed by the session's cookies — the account is the dedup key, once a day, and the server knows
// the owner, whose own view it does not count. No viewer key is sent: as the app's API build counts a project's views
// (requests_api.dart's recordView), only a signed-in visitor is counted.
import { apiRequest, type ApiResult } from "./client";

/** POST /properties/:id/views (G11): `counted` false for a view already counted today or the owner's own; 404 when the
 *  listing is not live. */
export function recordPropertyView(id: string, fetcher?: typeof fetch): Promise<ApiResult<{ counted: boolean }>> {
  return apiRequest<{ counted: boolean }>("POST", `/properties/${encodeURIComponent(id)}/views`, {}, fetcher);
}

/** POST /listings/:id/views (H8): the same for a marketplace listing (rev11's FEATURE REVIEW 27, F-1). */
export function recordListingView(id: string, fetcher?: typeof fetch): Promise<ApiResult<{ counted: boolean }>> {
  return apiRequest<{ counted: boolean }>("POST", `/listings/${encodeURIComponent(id)}/views`, {}, fetcher);
}

/** POST /ads/:id/views (I7): the same for an announcement. */
export function recordAdView(id: string, fetcher?: typeof fetch): Promise<ApiResult<{ counted: boolean }>> {
  return apiRequest<{ counted: boolean }>("POST", `/ads/${encodeURIComponent(id)}/views`, {}, fetcher);
}

/** POST /requests/:id/views (D8): the same for a project; its own customer is not counted. */
export function recordRequestView(id: string, fetcher?: typeof fetch): Promise<ApiResult<{ counted: boolean }>> {
  return apiRequest<{ counted: boolean }>("POST", `/requests/${encodeURIComponent(id)}/views`, {}, fetcher);
}
