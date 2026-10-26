// منصة مقاولون — one of the visitor's own sponsored ads, whole, as the site's model, for the composer's edit (W-5b).
import { adFromJson, type SponsoredAd } from "@/lib/models/sponsoredAd";
import type { MyAd } from "../../../../backend/core/src/ad-write.ts";
import { photosOnce } from "./myPropertyDetail";

/**
 * Core's myAd_ (I9, the API's GET /me/ads/:id) read as the app's API build reads it for its edit form
 * (adJsonFromMine in sponsored_ads_owner.dart): the city by the catalogue's name, the trades by their labels (an id the
 * catalogue does not name is dropped), the advertiser's words as the price, the number on the advert as the contact,
 * the photos by address with a repeated address once (photosOnce, as fetchMineDetail drops them). The publisher is the
 * visitor, whom the API knows by the sign-in: no number, name or picture of theirs is carried, so all three are blank,
 * and the contact is the advert's own or none. The upload behind each photo is handed beside it (`uploads`, by
 * address), which the form sends back.
 */
export function adFromMine(
  m: MyAd, names: { place: string | null; trades: string[] },
): { ad: SponsoredAd; uploads: Record<string, string> } {
  const photos = photosOnce(m.photos);
  const ad = adFromJson({
    title: m.title, details: m.details, kind: m.kind, publisherPhone: "", contactPhone: m.contactPhone ?? "",
    location: names.place ?? "", services: names.trades, price: m.priceText, images: photos.map((p) => p.url),
    date: m.postedAt, expiresAt: m.expiresAt ?? "", status: m.status, reviewNote: m.reviewNote, isActive: m.isActive,
  }, m.id);
  return { ad, uploads: Object.fromEntries(photos.flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))) };
}
