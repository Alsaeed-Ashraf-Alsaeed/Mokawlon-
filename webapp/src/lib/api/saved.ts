// منصة مقاولون — the caller's own saved lists on the new backend (W-2u), as the app's API build reads and writes them
// (mobile-app/lib/data/api/saved_api.dart, SavedApi): L1 reads the ids of one kind, L2 saves one and L3 unsaves it —
// each signed, by the API's own ids: the list is the caller's, and the API knows the caller from the session, never
// from a phone in a path. Each answers by the API's error model; what a refusal means is the engine's.
import { apiGet, apiRequest, type ApiResult } from "./client";

/** The API's name for a list (core's SAVED_KINDS). */
export type ApiSavedKind = "contractor" | "listing" | "request" | "property";

const path = (kind: ApiSavedKind) => `/me/saved/${kind}`;

/** GET /me/saved/:kind (L1): the ids of what the caller saved of one kind, newest first; 401 for nobody. */
export function savedIds(kind: ApiSavedKind, fetcher?: typeof fetch): Promise<ApiResult<{ ids: string[] }>> {
  return apiGet<{ ids: string[] }>(path(kind), fetcher);
}

/** PUT /me/saved/:kind/:id (L2), 204: saved, and saving it again is the same state. 404 when the thing is not there;
 *  409 `self` for one's own profile. */
export function saveItem(kind: ApiSavedKind, id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("PUT", `${path(kind)}/${encodeURIComponent(id)}`, {}, fetcher);
}

/** DELETE /me/saved/:kind/:id (L3), 204 whether or not it was saved. */
export function unsaveItem(kind: ApiSavedKind, id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("DELETE", `${path(kind)}/${encodeURIComponent(id)}`, undefined, fetcher);
}
