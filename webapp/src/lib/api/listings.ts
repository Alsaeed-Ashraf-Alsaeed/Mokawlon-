// منصة مقاولون — the seller's writes to their own market listings on the new backend (W-2g), as the app's API build
// sends them (mobile-app/lib/data/api/listings_writes.dart): the availability, pausing and resuming a listing and marking
// it sold, and the withdrawal.
import { apiRequest, type ApiResult } from "./client";
import type { ListingDealStatus } from "@/lib/models/listing";

/** The keys that change, and no others: the route takes at least one. */
export interface ListingAvailability {
  isActive?: boolean;
  dealStatus?: ListingDealStatus;
}

/** PATCH /listings/:id/availability: answers the listing's flags. */
export function patchListingAvailability(id: string, flags: ListingAvailability, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PATCH", `/listings/${encodeURIComponent(id)}/availability`, flags, fetcher);
}

/** DELETE /listings/:id: the listing withdrawn, so it leaves the seller's list and the market; 204. */
export function deleteListing(id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `/listings/${encodeURIComponent(id)}`, undefined, fetcher);
}
