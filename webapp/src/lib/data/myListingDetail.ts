// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { listingFromJson, type Listing } from "@/lib/models/listing";
import type { MyListingDetail } from "../../../../backend/core/src/listing-write.ts";
import { photosOnce } from "./myPropertyDetail";

/** The API's condition as the site's model names it: the enum's `isNew` is the model's `new` (the reverse of the draft's). */
const CONDITION: Record<string, string> = { isNew: "new" };

/**
 * One of the seller's own listings, whole, as the site's model (W-13b): core's myListing (H4a, the API's GET
 * /me/listings/:id) read as the app's API build reads it for its edit form (listingJsonFromApi) — the place by the
 * catalogue's names, the unit by its key or else the migrated text, a price of none as 0, the enums' unstated as none,
 * the photos by address, a repeated address once (photosOnce). Only what the form and the new backend's engine read is
 * carried: it crosses into a client component, so it is in the page, and the page is the seller's alone.
 */
export function listingFromMine(mine: MyListingDetail, place: { city: string | null; district: string | null }): Listing {
  return listingFromJson({
    title: mine.title, description: mine.description, category: mine.categoryKey, offerType: mine.offerType,
    offerGroup: mine.offerGroup, condition: mine.condition === null ? "" : CONDITION[mine.condition] ?? mine.condition,
    brand: mine.brand, model: mine.model, quantity: mine.quantity, unit: mine.unitKey ?? mine.unitRaw ?? "",
    minOrder: mine.minOrder, price: mine.price ?? 0, priceUnit: mine.priceUnit ?? "", priceNegotiable: mine.priceNegotiable,
    priceText: mine.priceText, vatIncluded: mine.vatIncluded, city: place.city ?? "", district: place.district ?? "",
    locationUrl: mine.locationUrl, deliveryScope: mine.deliveryScope ?? "", contactPhone: mine.contactPhone ?? "",
    images: photosOnce(mine.photos).map((p) => p.url), specs: mine.specs, dealStatus: mine.dealStatus,
  }, mine.id);
}
