// منصة مقاولون — what the market composer asks of the sign-in the build runs (W-13a): to send a photo, to publish a new
// listing, and to resubmit an edited one. Firebase's engine writes the document as the form did; the new backend's asks
// the API. Chosen by listingChoice.ts.
import type { SpecValue } from "@/components/catalogue/SpecInput";
import type { DeliveryScope, Listing, ListingCondition, PriceUnit } from "@/lib/models/listing";

/**
 * The composer's fields as the form holds them, untrimmed — each engine treats them as its store needs: Firebase's
 * exactly as the form wrote them, the new backend's as the app's API build drafts them (listingDraftToApi).
 */
export interface ListingFields {
  category: string;
  offerType: string;
  /** The type's answers, the empty ones dropped: what is stored as the listing's `specs`. */
  specs: Record<string, SpecValue>;
  /** Lifted out of the answers onto the listing, as the form lifts them: «الحالة» folded, «نطاق التوصيل», the VAT box. */
  condition: ListingCondition;
  deliveryScope: DeliveryScope;
  vatIncluded: boolean;
  title: string;
  description: string;
  quantity: string;
  unit: string;
  minOrder: string;
  price: string;
  priceUnit: PriceUnit;
  priceNegotiable: boolean;
  brand: string;
  model: string;
  city: string;
  district: string;
  contactPhone: string;
  /** In the form's order: each photo's address, beside the upload behind it on the new backend (null in Firebase's). */
  photos: { url: string; uploadId: string | null }[];
}

/** In; an edit's carries `unchanged` when it changed nothing and the store kept the status it had (0347) — the new
 *  backend's alone: on Firebase every edit goes back to review. */
export type ListingSaveResult = { ok: true; unchanged?: true } | { ok: false; message: string };

export interface ListingEngine {
  /**
   * One photo sent: the address it is shown at, and the upload behind it on the new backend. Throws when it does not
   * go up; an `UploadRefused` carries the sentence the picker shows.
   */
  upload(file: File): Promise<{ url: string; uploadId: string | null }>;
  /** A new listing, born pending. `ownerPhone` is the seller Firebase's document names; the new backend knows them by the sign-in. */
  publish(fields: ListingFields, ownerPhone: string): Promise<ListingSaveResult>;
  /** The seller's own edit, back into review — or, when it changed nothing, kept as it was (`unchanged`). */
  resubmit(existing: Listing, fields: ListingFields, ownerPhone: string): Promise<ListingSaveResult>;
}
