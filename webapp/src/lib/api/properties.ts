// منصة مقاولون — the owner's writes to their own property ads on the new backend (W-2f), as the app's API build sends
// them (mobile-app/lib/data/api/properties_writes.dart): the flags, pausing and resuming an ad and marking its deal,
// the withdrawal, and a new ad (W-2i).
import { apiPost, apiRequest, type ApiResult } from "./client";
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

/** What G7 answers for a new ad: born pending, at its public address. */
export interface PublishedProperty {
  id: string;
  slug: string;
  status: string;
}

/** POST /properties (G7): a new ad, born pending, from the draft the composer's engine made (`DRAFT_BODY`). */
export function postProperty(body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<PublishedProperty>> {
  return apiPost<PublishedProperty>("/properties", body, fetcher);
}
