// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { propertyFromJson, type Property } from "@/lib/models/property";
import type { MyPropertyDetail } from "../../../../backend/core/src/property-write.ts";

/**
 * An ad's photos as the app's edit form takes them (fetchMineDetail's dropRepeatedAddresses, H4i): every photo with an
 * upload, and one the migration carried over as an address alone only the first time it appears — the ETL loads every
 * entry of a Firestore ad's images, repeats included, and the server keeps an address once, so a list keeping one twice
 * is refused (the W-2j review's F1). `seen` carries the addresses already drawn from another gallery of the same row:
 * a project's two galleries are one save, and the server counts an address kept in each as a repeat (W-2m).
 */
export function photosOnce<T extends { uploadId: string | null; url: string }>(
  photos: readonly T[], seen: Set<string> = new Set<string>(),
): T[] {
  return photos.filter((p) => p.uploadId !== null || (!seen.has(p.url) && Boolean(seen.add(p.url))));
}

/**
 * One of the visitor's own ads, whole, as the site's model (W-2j): core's myProperty (H4e-3, the API's GET
 * /me/properties/:id) read as the app's API build reads it for its edit form — the place by the catalogue's names,
 * a price of none as 0, the photos by address, a repeated address once — and the licence's day as Riyadh's midnight,
 * the instant core's licence_lapsed turns at (W-2f), so the form's renewal empties the licence exactly when core counts
 * it lapsed.
 */
export function propertyFromMine(
  m: MyPropertyDetail, place: { city: string | null; district: string | null }, phone: string,
): Property {
  return propertyFromJson({
    title: m.title, description: m.description, ownerPhone: phone, contactPhone: m.contactPhone ?? "",
    advertiserRole: m.advertiserRole, propertyType: m.propertyType, offerType: m.offerType, offerGroup: m.offerGroup,
    city: place.city ?? "", district: place.district ?? "", lat: m.lat, lng: m.lng, locationUrl: m.locationUrl,
    nationalAddress: m.nationalAddress, area: m.area, price: m.price ?? 0, priceNegotiable: m.priceNegotiable,
    images: photosOnce(m.photos).map((p) => p.url), specs: m.specs,
    adLicenseNumber: m.adLicenseNumber, adLicenseExpiry: m.adLicenseExpiry ? `${m.adLicenseExpiry}T00:00:00+03:00` : "",
    falLicenseNumber: m.falLicenseNumber, extraLicenseNumber: m.extraLicenseNumber, hasDisputes: m.hasDisputes,
    rightsNotes: m.rightsNotes, date: m.postedAt, expiresAt: m.expiresAt ?? "", status: m.status,
    dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
  }, m.id);
}
