// منصة مقاولون — the seller's writes to their own market listings on the new backend (W-2g), as the app's API build
// sends them (mobile-app/lib/data/api/listings_writes.dart): the availability, pausing and resuming a listing and marking
// it sold, the withdrawal, a new listing (W-13a) and an edit (W-13b).
import { apiPost, apiRequest, type ApiResult } from "./client";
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

/** What H4 answers for a new listing: born pending, at its public address. */
export interface PublishedListing {
  id: string;
  slug: string;
  status: string;
}

/** POST /listings (H4): a new listing, born pending, from the draft the composer's engine made (`DRAFT_BODY`). */
export function postListing(body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<PublishedListing>> {
  return apiPost<PublishedListing>("/listings", body, fetcher);
}

/** PUT /listings/:id (H5): the listing as it now stands, back into review; answers its new status. */
export function putListing(id: string, body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<{ id: string; status: string }>> {
  return apiRequest<{ id: string; status: string }>("PUT", `/listings/${encodeURIComponent(id)}`, body, fetcher);
}
