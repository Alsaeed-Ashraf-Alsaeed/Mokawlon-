// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property listing, ported from
 * `mobile-app/lib/data/models/property_model.dart`.
 *
 * `properties` follows the `sponsoredAds` governance exactly — create pinned
 * to 'pending' with the review machinery absent, the author's edits forced
 * back through review, the moderator confined to the four review fields —
 * plus the REGA compliance surface: the advertisement licence number and
 * expiry are REQUIRED for everything except 'wanted' posts, and a lapsed
 * licence retires the listing (see `isLive`), because Saudi law requires the
 * licence displayed with the ad and a lapsed one no longer covers it.
 */
import { asBool, asNum, asNullableNum, asString, asStringList } from "./parse";
import { parseStamp } from "./askedService";
import { OFFER_GROUP_LABEL, offerInfo, typeSpec } from "@/lib/generated/propertySchema";

export type PropertyStatus = "pending" | "approved" | "rejected";
export type PropertyDealStatus = "available" | "reserved" | "closed";
export type AdvertiserRole = "owner" | "broker" | "agent";
export type OfferGroup = "sale" | "rent" | "wanted" | "other";

export interface Property {
  id: string;
  title: string;
  description: string;
  ownerPhone: string;
  ownerName: string;
  ownerImageUrl: string;
  contactPhone: string;
  advertiserRole: AdvertiserRole;
  /** A key into the generated catalogue; unknown keys survive verbatim. */
  propertyType: string;
  offerType: string;
  offerGroup: OfferGroup;
  region: string;
  city: string;
  district: string;
  lat: number | null;
  lng: number | null;
  locationUrl: string;
  nationalAddress: string;
  area: number;
  /** Zero means «على السوم» — price on request. */
  price: number;
  priceNegotiable: boolean;
  images: string[];
  /** The per-type answers; the catalogue gives the keys meaning. */
  specs: Record<string, unknown>;
  adLicenseNumber: string;
  adLicenseExpiry: string;
  falLicenseNumber: string;
  extraLicenseNumber: string;
  hasDisputes: boolean;
  rightsNotes: string;
  date: string;
  expiresAt: string;
  status: PropertyStatus;
  dealStatus: PropertyDealStatus;
  reviewNote: string;
  reviewedAt: string;
  reviewedBy: string;
  isActive: boolean;
  views: number;
}

const statusFrom = (v: unknown): PropertyStatus => {
  const s = asString(v);
  // Unknown degrades to pending — closed, never approved.
  return s === "approved" || s === "rejected" ? s : "pending";
};

const dealFrom = (v: unknown): PropertyDealStatus => {
  const s = asString(v);
  return s === "reserved" || s === "closed" ? s : "available";
};

const roleFrom = (v: unknown): AdvertiserRole => {
  const s = asString(v);
  return s === "broker" || s === "agent" ? s : "owner";
};

const offerGroupFrom = (v: unknown): OfferGroup => {
  const s = asString(v);
  return s === "rent" || s === "wanted" || s === "other" ? s : "sale";
};

export function propertyFromJson(
  e: Record<string, unknown>,
  id: string,
): Property {
  const specs =
    e.specs && typeof e.specs === "object" && !Array.isArray(e.specs)
      ? (e.specs as Record<string, unknown>)
      : {};
  return {
    id,
    title: asString(e.title),
    description: asString(e.description),
    ownerPhone: asString(e.ownerPhone),
    ownerName: asString(e.ownerName),
    ownerImageUrl: asString(e.ownerImageUrl),
    contactPhone: asString(e.contactPhone),
    advertiserRole: roleFrom(e.advertiserRole),
    propertyType: asString(e.propertyType, "apartment"),
    offerType: asString(e.offerType, "sale"),
    offerGroup: offerGroupFrom(e.offerGroup),
    region: asString(e.region),
    city: asString(e.city),
    district: asString(e.district),
    lat: asNullableNum(e.lat),
    lng: asNullableNum(e.lng),
    locationUrl: asString(e.locationUrl),
    nationalAddress: asString(e.nationalAddress),
    area: asNum(e.area),
    price: asNum(e.price),
    priceNegotiable: asBool(e.priceNegotiable),
    images: asStringList(e.images),
    specs,
    adLicenseNumber: asString(e.adLicenseNumber),
    adLicenseExpiry: asString(e.adLicenseExpiry),
    falLicenseNumber: asString(e.falLicenseNumber),
    extraLicenseNumber: asString(e.extraLicenseNumber),
    hasDisputes: asBool(e.hasDisputes),
    rightsNotes: asString(e.rightsNotes),
    date: asString(e.date),
    expiresAt: asString(e.expiresAt),
    status: statusFrom(e.status),
    dealStatus: dealFrom(e.dealStatus),
    reviewNote: asString(e.reviewNote),
    reviewedAt: asString(e.reviewedAt),
    reviewedBy: asString(e.reviewedBy),
    isActive: asBool(e.isActive, true),
    views: Math.trunc(asNum(e.views)),
  };
}

/** Ceilings from `_Limits` in `property_form_page.dart` and
 *  `propertyFieldsOk` in `firestore.rules`. ALL THREE MUST STAY IN SYNC. */
export const PROPERTY_LIMITS = {
  title: 80,
  titleMin: 5,
  description: 2000,
  contact: 20,
  district: 60,
  licence: 40,
  rightsNotes: 500,
  nationalAddress: 20,
  reviewNote: 300,
} as const;

export const PROPERTY_STATUS_LABEL: Record<PropertyStatus, string> = {
  pending: "قيد المراجعة",
  approved: "منشور",
  rejected: "مرفوض",
};

export const DEAL_STATUS_LABEL: Record<PropertyDealStatus, string> = {
  available: "متاح",
  reserved: "محجوز",
  closed: "تم البيع / التأجير",
};

export const ADVERTISER_ROLE_LABEL: Record<AdvertiserRole, string> = {
  owner: "مالك العقار",
  broker: "وسيط عقاري مرخّص",
  agent: "مفوّض عن المالك",
};

/** The Arabic type name, degrading to a generic noun for unknown keys. */
export function typeLabel(p: Property): string {
  return typeSpec(p.propertyType)?.label ?? "عقار";
}

/**
 * The offer chip's wording.
 *
 * An `offerType` this build's catalogue does not know used to fall through to
 * "للبيع" — the one wrong answer that reads as a right one, because a listing
 * the rent filter had just selected then wore a for-sale chip. `offerGroup` is
 * stored independently and is the field every board query filters on, so it is
 * the honest fallback: it says less than the type would, but never the
 * opposite.
 */
export function offerLabel(p: Property): string {
  return (
    offerInfo(p.offerType)?.label ?? OFFER_GROUP_LABEL[p.offerGroup] ?? "للبيع"
  );
}

export function priceLabel(p: Property): string {
  if (p.price <= 0) return "على السوم";
  return Math.trunc(p.price).toLocaleString("en-US");
}

export function priceUnitLabel(p: Property): string {
  return offerInfo(p.offerType)?.priceUnitLabel ?? "ريال";
}

/** "٣ غرف · ٢ دورات مياه · ١٨٠ م²" — the card's scan line. */
export function metaLine(p: Property): string {
  const parts: string[] = [];
  const n = (k: string): number => asNum(p.specs[k]);
  if (n("rooms") > 0) parts.push(`${n("rooms")} غرف`);
  else if (n("bedrooms") > 0) parts.push(`${n("bedrooms")} غرف نوم`);
  if (n("bathrooms") > 0) parts.push(`${n("bathrooms")} دورات مياه`);
  if (parts.length === 0 && n("floors") > 0) parts.push(`${n("floors")} أدوار`);
  if (p.area > 0) parts.push(`${Math.trunc(p.area)} م²`);
  return parts.join(" · ");
}

/**
 * Whether the REGA licence has lapsed.
 *
 * Errs CLOSED, unlike the listing's own expiry: an unproven licence is no
 * licence, and the regulation is why the field exists. 'wanted' posts carry
 * none and are exempt.
 */
export function isLicenceExpired(p: Property, now = Date.now()): boolean {
  if (p.offerGroup === "wanted") return false;
  const expiry = parseStamp(p.adLicenseExpiry);
  if (expiry === null) return true;
  return expiry.getTime() <= now;
}

/**
 * The single definition of "belongs on a public surface": the admin's
 * answer, the author's switch, the deal, the listing's own run, and the
 * licence clock — all at once. The listing's own expiry errs OPEN (a
 * malformed field must not unpublish approved content); the licence errs
 * closed, per `isLicenceExpired`.
 */
export function isLive(p: Property, now = Date.now()): boolean {
  if (p.status !== "approved" || !p.isActive) return false;
  if (p.dealStatus === "closed") return false;
  const expires = parseStamp(p.expiresAt);
  if (expires !== null && expires.getTime() <= now) return false;
  return !isLicenceExpired(p, now);
}

/** The maps link the detail page opens: the pasted (whitelisted) link, else
 *  one built from the pin. The caller passes the SANITISED locationUrl —
 *  `safeMapsUrl` — never the raw field. */
export function mapsHref(p: Property, safeLocationUrl: string): string {
  if (safeLocationUrl) return safeLocationUrl;
  if (p.lat !== null && p.lng !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lng}`;
  }
  return "";
}
