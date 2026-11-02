// منصة مقاولون — what the seller's controls under one of their listings ask of the sign-in the build runs (W-2g): to
// set its availability (pause or resume it, mark it sold or back on offer) and to delete it. Firebase's engine writes the
// listing's document; the new backend's asks the API. Chosen by myListingChoice.ts.
import type { ListingDealStatus, ListingStatus, SellerStatus } from "@/lib/models/listing";
import type { ListingAvailability } from "@/lib/api/listings";

/** What the controls read of a listing, and nothing else: they are a client component, whose props the page carries. */
export interface MyListingRow {
  id: string;
  status: ListingStatus;
  isActive: boolean;
  dealStatus: ListingDealStatus;
  reviewNote: string;
  /** Its label and the ended-run notice, decided on the server (`sellerStatusOf`) by the server's clock. */
  sellerStatus: SellerStatus;
}

/** `reload`: the listing's run ended under the page (`run_ended`), so the list is read again and the card redrawn as
 *  ended, its switch gone, with the line kept (rev11's S-b on SWITCH-RUN). */
export type MyListingResult = { ok: true } | { ok: false; message: string; reload?: boolean };

export interface MyListingEngine {
  setAvailability(id: string, flags: ListingAvailability): Promise<MyListingResult>;
  remove(id: string): Promise<MyListingResult>;
}

/** The controls' line for a failure their engine does not name. */
export const RUN_FAILED = "تعذّر التنفيذ، حاول مرة أخرى.";
