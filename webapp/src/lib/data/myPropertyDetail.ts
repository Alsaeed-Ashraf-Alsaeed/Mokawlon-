// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { checksFrom, propertyFromJson, type CheckedProperty } from "@/lib/models/property";
import { detailFromProperty, whyPropertyHidden, type PropertyDetailView } from "@/lib/models/propertyDetail";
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
 * it lapsed. With it, what the publisher checks say of it (core's `checks`, 0484), which the edit form reads.
 */
export function propertyFromMine(
  m: MyPropertyDetail, place: { city: string | null; district: string | null }, phone: string,
): CheckedProperty {
  return {
    ...propertyFromJson({
      title: m.title, description: m.description, ownerPhone: phone, contactPhone: m.contactPhone ?? "",
      advertiserRole: m.advertiserRole, propertyType: m.propertyType, offerType: m.offerType, offerGroup: m.offerGroup,
      city: place.city ?? "", district: place.district ?? "", lat: m.lat, lng: m.lng, locationUrl: m.locationUrl,
      nationalAddress: m.nationalAddress, area: m.area, price: m.price ?? 0, priceNegotiable: m.priceNegotiable,
      images: photosOnce(m.photos).map((p) => p.url), specs: m.specs,
      adLicenseNumber: m.adLicenseNumber, adLicenseExpiry: m.adLicenseExpiry ? `${m.adLicenseExpiry}T00:00:00+03:00` : "",
      falLicenseNumber: m.falLicenseNumber, extraLicenseNumber: m.extraLicenseNumber, hasDisputes: m.hasDisputes,
      rightsNotes: m.rightsNotes, date: m.postedAt, expiresAt: m.expiresAt ?? "", status: m.status,
      dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
    }, m.id),
    ...checksFrom(m.checks),
  };
}

/**
 * The owner's own ad as its page, on the new backend (PILL-SIBLINGS c): what an owner following «عقاراتي» sees of an ad
 * the board does not show, as the app's API build opens it from the list with its pill. The page's fields as Firestore's
 * page reads them (detailFromProperty over propertyFromMine), and `hidden` saying why (whyPropertyHidden), never null:
 * this read is reached only once the board has declined the address. Nothing the public page on the new backend would
 * not draw, and nothing that writes: no save, no view counted, no report menu, no «مراسلة» (`writeId` and `saveKey` null) —
 * the count is shown, the database's own, as the public page now shows it (rev11's FEATURE REVIEW 27, F-2); the pin is
 * shown too, the one its own read carries (the public page draws it since 23 Nov 2026, pathwalk F28) — and no call or
 * WhatsApp button to the owner's own number: the view has no field for a number (contact through the app only), and the
 * app's own page draws no contact bar for its owner (property_page.dart `_isMine`; rev11, PILL-SIBLINGS F3).
 *
 * The «المعلن» row names the owner, with their photo, from their own account (`me`, core's readMe in the same read; the
 * app's `_me`, property_page.dart): the owner's read carries no name for its owner, and the profile's door answers live
 * ads only, so a waiting or closed ad of theirs read «أحد المستخدمين» with no picture. No account read: as before.
 */
export function ownPropertyDetail(
  mine: MyPropertyDetail, place: { city: string | null; district: string | null }, now = Date.now(),
  me: { name: string; imageUrl: string } | null = null,
): PropertyDetailView {
  const p = propertyFromMine(mine, place, "");
  return {
    ...detailFromProperty(p),
    advertiserName: me?.name.trim() ?? "",
    advertiserImageUrl: me?.imageUrl.trim() ?? "",
    canonicalPath: `/properties/${encodeURIComponent(mine.slug)}`,
    writeId: null,
    saveKey: null,
    views: mine.views,
    reportedPhone: "",
    // The day as core gives it (Riyadh's, to_char), as the public Postgres page prints it — not the instant
    // propertyFromMine makes of it for the licence rule, which a page that formats in the server's own zone would print
    // a day early anywhere west of Riyadh.
    adLicenseExpiry: mine.adLicenseExpiry && /^\d{4}-\d{2}-\d{2}$/.test(mine.adLicenseExpiry) ? mine.adLicenseExpiry : "",
    // The server's mark (0484), as the public page reads it: the owner's own row carries the FAL number, which their page
    // does not draw. The extra licence's badge stands with the number the row carries (property_page.dart: «The owner's
    // own rows carry the number; the public detail only the mark»).
    falVerified: mine.checks?.falVerified === true,
    hidden: { status: whyPropertyHidden(p, now), reviewNote: p.reviewNote },
  };
}
