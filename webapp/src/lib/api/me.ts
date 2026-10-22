// منصة مقاولون — the signed-in account's own profile writes on the new backend that a signup makes (B2, B3;
// backend/api/src/me-routes.ts), as the app's MeApi.patchMe and putServices make them. Each answers the account
// as the API then reads it (GET /me's view), which a signup does not need: what it needs is whether the write
// was taken.
import { apiRequest, type ApiResult } from "./client";

/** B2: the account's city, by the catalogue's id (an unknown id is refused, `invalid` on `cityId`). */
export function patchMyCity(cityId: number, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", "/me", { cityId }, fetcher);
}

/**
 * B3: a contractor's trades, by id: each once and at most twenty, as the route takes them (and as the app sends
 * them). A customer is refused (`conflict`, `not_a_contractor`), so a caller sends this for a contractor only.
 */
export function putMyTrades(tradeIds: readonly number[], fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PUT", "/me/services", { tradeIds: [...new Set(tradeIds)].slice(0, 20) }, fetcher);
}
