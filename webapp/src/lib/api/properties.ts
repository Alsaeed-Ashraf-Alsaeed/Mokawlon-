// منصة مقاولون — the owner's writes to their own property ads on the new backend (W-2f), as the app's API build sends
// them (mobile-app/lib/data/api/properties_writes.dart): the flags, pausing and resuming an ad and marking its deal,
// and the withdrawal.
import { apiRequest, type ApiResult } from "./client";
import type { PropertyDealStatus } from "@/lib/models/property";

/** The keys that change, and no others: the route takes at least one. */
export interface PropertyFlags {
  isActive?: boolean;
  dealStatus?: PropertyDealStatus;
}

/** PATCH /properties/:id/flags: answers the row's flags, or refuses an ad switched back on without a current licence. */
export function patchPropertyFlags(id: string, flags: PropertyFlags, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", `/properties/${encodeURIComponent(id)}/flags`, flags, fetcher);
}

/** DELETE /properties/:id: the ad withdrawn, so it leaves the owner's list and every board; 204. */
export function deleteProperty(id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `/properties/${encodeURIComponent(id)}`, undefined, fetcher);
}
