// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's own page, as both databases give it (5e).
 *
 * The page used to take the whole Firestore `Property` — forty fields, among them
 * `ownerPhone`, `nationalAddress`, the review state and the status. Core's G5
 * (`backend/core/src/property-detail.ts`) has a different forty: ids instead of
 * names, no coordinate, no owner. So both map INTO this shape and the page reads
 * nothing else. What is not a field here cannot be rendered, or serialised into the
 * HTML through a client component's props; the list is pinned, literally, in
 * `propertyDetail.test.ts`.
 *
 * ## Absence
 *
 * `null` for "not given", never a stand-in: no «للبيع» for a missing offer group, no
 * 0 views for an unknown count, no map for a listing with no coordinate.
 *
 * ## Two fields are Firestore's, for the window before the write flip
 *
 *  - `writeId`: saving, reporting and counting a view still write Firestore, keyed by
 *    the document id. On Postgres it is `property_firestore_id` (0215); null hides the
 *    widgets rather than writing a key Firestore does not know.
 *  - `reportedPhone`: the report menu's owner check and its payload. The Firestore
 *    page has always shipped the owner's LOGIN number here, into a client component's
 *    props and so into the HTML (`mokawlon-e6`, AR). The Postgres page has no such
 *    number to ship, and sends `""`.
 *
 * `lat`/`lng` are Firestore's too: G5 withholds the coordinate on purpose (G3 publishes
 * pins, with a bbox and a cap), so a Postgres page shows the maps link and no map.
 */
import { parseStamp } from "@/lib/models/askedService";
import type {
  AdvertiserRole, OfferGroup, Property, PropertyDealStatus,
} from "@/lib/models/property";
import type { PropertyDetail as CoreDetail } from "../../../../backend/core/src/property-detail.ts";

export interface PropertyDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  /** The key Firestore writes use until the write flip; null hides save, report and the view counter. */
  writeId: string | null;
  title: string;
  description: string;
  images: string[];
  propertyType: string | null;
  offerType: string | null;
  offerGroup: OfferGroup | null;
  advertiserRole: AdvertiserRole | null;
  advertiserName: string;
  priceNegotiable: boolean;
  dealStatus: PropertyDealStatus | null;
  postedAt: Date | null;
  city: string | null;
  district: string | null;
  locationUrl: string;
  lat: number | null;
  lng: number | null;
  specs: Record<string, unknown>;
  price: number | null;
  area: number | null;
  adLicenseNumber: string;
  /** `YYYY-MM-DD`, or `""` when none. */
  adLicenseExpiry: string;
  falLicenseNumber: string;
  extraLicenseNumber: string;
  hasDisputes: boolean;
  rightsNotes: string;
  contactPhone: string;
  views: number | null;
  reportedPhone: string;
}

const ROLES: readonly AdvertiserRole[] = ["owner", "broker", "agent"];
const GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];
const DEALS: readonly PropertyDealStatus[] = ["available", "reserved", "closed"];
const oneOf = <T extends string>(allowed: readonly T[], v: string | null | undefined): T | null =>
  v !== null && v !== undefined && (allowed as readonly string[]).includes(v) ? (v as T) : null;
const given = (s: string | null | undefined): string | null => (s === null || s === undefined || s.trim() === "" ? null : s);
const pad = (n: number) => String(n).padStart(2, "0");

/** A Firestore listing, as its page. */
export function detailFromProperty(p: Property): PropertyDetailView {
  const expiry = parseStamp(p.adLicenseExpiry);
  return {
    canonicalPath: `/properties/${encodeURIComponent(p.id)}`,
    writeId: p.id,
    title: p.title,
    description: p.description,
    images: p.images,
    propertyType: given(p.propertyType),
    offerType: given(p.offerType),
    offerGroup: oneOf(GROUPS, p.offerGroup),
    advertiserRole: oneOf(ROLES, p.advertiserRole),
    advertiserName: p.ownerName,
    priceNegotiable: p.priceNegotiable,
    dealStatus: oneOf(DEALS, p.dealStatus),
    postedAt: parseStamp(p.date),
    city: given(p.city),
    district: given(p.district),
    locationUrl: p.locationUrl,
    lat: p.lat,
    lng: p.lng,
    specs: p.specs,
    price: p.price > 0 ? p.price : null,
    area: p.area > 0 ? p.area : null,
    adLicenseNumber: p.adLicenseNumber,
    adLicenseExpiry: expiry
      ? `${expiry.getFullYear()}-${pad(expiry.getMonth() + 1)}-${pad(expiry.getDate())}`
      : "",
    falLicenseNumber: p.falLicenseNumber,
    extraLicenseNumber: p.extraLicenseNumber,
    hasDisputes: p.hasDisputes,
    rightsNotes: p.rightsNotes,
    contactPhone: p.contactPhone,
    views: p.views,
    reportedPhone: p.ownerPhone,
  };
}

/** A Postgres listing (core's G5), as its page: with its place names and its Firestore id. */
export function detailFromCore(
  d: CoreDetail,
  place: { city: string | null; district: string | null },
  firestoreId: string | null,
): PropertyDetailView {
  const posted = d.postedAt ? new Date(d.postedAt) : null;
  return {
    canonicalPath: `/properties/${encodeURIComponent(d.slug ?? d.id)}`,
    writeId: firestoreId,
    title: d.title,
    description: d.description,
    images: d.images,
    propertyType: given(d.propertyType),
    offerType: given(d.offerType),
    offerGroup: oneOf(GROUPS, d.offerGroup),
    advertiserRole: oneOf(ROLES, d.advertiserRole),
    advertiserName: d.advertiserName,
    priceNegotiable: d.priceNegotiable,
    dealStatus: oneOf(DEALS, d.dealStatus),
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    city: place.city,
    district: place.district,
    locationUrl: d.locationUrl,
    lat: null,
    lng: null,
    specs: d.specs,
    price: d.price !== null && d.price > 0 ? d.price : null,
    area: d.area,
    adLicenseNumber: d.adLicenseNumber,
    adLicenseExpiry: d.adLicenseExpiry && /^\d{4}-\d{2}-\d{2}$/.test(d.adLicenseExpiry) ? d.adLicenseExpiry : "",
    falLicenseNumber: d.falLicenseNumber,
    extraLicenseNumber: d.extraLicenseNumber,
    hasDisputes: d.hasDisputes,
    rightsNotes: d.rightsNotes,
    contactPhone: d.contactPhone,
    views: d.views,
    reportedPhone: "",
  };
}
