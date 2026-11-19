// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { listingFromJson, type Listing } from "@/lib/models/listing";
import { detailFromListing, whyHidden, type ListingDetailView } from "@/lib/models/listingDetail";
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
    views: mine.views,
  }, mine.id);
}

/**
 * The seller's own listing as its page, on the new backend (PILL-SIBLINGS b): what a seller following «عروضي» sees of a
 * listing the board does not show, as the app's API build opens it from the list with its pill. The page's fields as
 * Firestore's page reads them (detailFromListing), with the listing's standing too — its review and note, the pause, the
 * run's end, the posting time — and `hidden` saying why (whyHidden), never null: this read is reached only once the board
 * has declined the address. No report menu and no «مراسلة» — the app's own page draws no contact bar for the seller
 * (listing_page.dart `_isMine`): the seller is the only reader (rev11, PILL-SIBLINGS F3). And no number: the view has
 * no field for one (listingDetail.ts), so the seller's own, which `listingFromMine` carries for the form, stops here.
 */
export function ownListingDetail(
  mine: MyListingDetail, place: { city: string | null; district: string | null }, now = Date.now(),
): ListingDetailView {
  const standing = listingFromJson({
    status: mine.status, reviewNote: mine.reviewNote, isActive: mine.isActive, dealStatus: mine.dealStatus,
    expiresAt: mine.expiresAt ?? "", date: mine.postedAt,
  }, mine.id);
  const l: Listing = {
    ...listingFromMine(mine, place),
    status: standing.status, reviewNote: standing.reviewNote, isActive: standing.isActive,
    expiresAt: standing.expiresAt, date: standing.date,
  };
  return {
    ...detailFromListing(l),
    canonicalPath: `/marketplace/${encodeURIComponent(mine.slug)}`,
    hidden: { status: whyHidden(l, now), reviewNote: l.reviewNote },
    report: null,
    advertKey: null,
  };
}
