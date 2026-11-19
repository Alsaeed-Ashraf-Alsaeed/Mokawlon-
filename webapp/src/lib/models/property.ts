// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import { specCount } from "./specCount";
import { OFFER_GROUP_LABEL, offerInfo, typeSpec } from "@/lib/generated/propertySchema";
import { hasAreaQuestion } from "@/lib/models/propertyAsked";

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

/**
 * 0484 — what the publisher checks say of an ad, kept apart from the ad as core keeps them (`checks`, its
 * LicenceChecks, worked out at each read, LICENCE_CHECKS_SQL): {@link Property} is the stored ad, field by field, and
 * these are answers about it, never fields it is written with. «عقاراتي»'s status and the edit form read them.
 */
export interface PropertyChecks {
  /** The ad licence was checked at REGA; an edit keeps that check while the number, type and city are its own. */
  adLicenceChecked: boolean;
  /** A broker's FAL is current (the account's, checked once). */
  falVerified: boolean;
  /** Hidden by its broker's FAL ending (`checks.falHidden`), back by itself on the renewal — «عقاراتي» alone reads it. */
  falHidden: boolean;
}

/** An ad with what the publisher checks say of it: what reads both is handed both. */
export type CheckedProperty = Property & PropertyChecks;

/** The checks as core answers them (`checks`), each one false where none came. */
export function checksFrom(c: { adLicenceChecked?: unknown; falVerified?: unknown; falHidden?: unknown } | null | undefined): PropertyChecks {
  return { adLicenceChecked: c?.adLicenceChecked === true, falVerified: c?.falVerified === true, falHidden: c?.falHidden === true };
}

/** No check has said anything: a Firebase build's ad, which the checks are never asked of. */
export const NO_CHECKS: Readonly<PropertyChecks> = checksFrom(null);

const statusFrom = (v: unknown): PropertyStatus => {
  // Trimmed, as the app's `_statusFrom` and `_dealStatusFrom` read a word (property_model.dart).
  const s = asString(v).trim();
  // Unknown degrades to pending — closed, never approved.
  return s === "approved" || s === "rejected" ? s : "pending";
};

const dealFrom = (v: unknown): PropertyDealStatus => {
  const s = asString(v).trim();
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
  broker: "وسيط عقاري",
  agent: "مفوّض عن المالك",
};

/** The Arabic type name, degrading to a generic noun for unknown keys. Takes a
 *  full listing or a card (`propertyCard.ts`) — only the key is read. */
export function typeLabel(p: { propertyType: string | null }): string {
  return (p.propertyType ? typeSpec(p.propertyType)?.label : undefined) ?? "عقار";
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
export function offerLabel(p: { offerType: string | null; offerGroup: OfferGroup }): string {
  return (
    (p.offerType ? offerInfo(p.offerType)?.label : undefined)
    ?? OFFER_GROUP_LABEL[p.offerGroup] ?? "للبيع"
  );
}

/**
 * The CARD's offer chip: the offer type's label, else its group's, else NOTHING.
 * `offerLabel`'s «للبيع» fallback is unreachable for a Firestore listing (its group
 * always has a label), and would print a claim nobody made on a Postgres card with no
 * offer (`mokawlon-e6`). The card renders no chip for `null`.
 */
export function cardOfferLabel(p: { offerType: string | null; offerGroup: OfferGroup | null }): string | null {
  return (
    (p.offerType ? offerInfo(p.offerType)?.label : undefined)
    ?? (p.offerGroup ? OFFER_GROUP_LABEL[p.offerGroup] : undefined)
    ?? null
  );
}

/** Zero or `null` is «على السوم»: a listing's `price` stores 0 for it, a card `null`. */
export function priceLabel(p: { price: number | null }): string {
  if (p.price === null || p.price <= 0) return "على السوم";
  return Math.trunc(p.price).toLocaleString("en-US");
}

export function priceUnitLabel(p: { offerType: string | null }): string {
  return (p.offerType ? offerInfo(p.offerType)?.priceUnitLabel : undefined) ?? "ريال";
}

/** The counts a scan line is made of — `null` where the listing states none. */
export interface RoomCounts {
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floors: number | null;
  area: number | null;
}

/**
 * A listing's counts, as every surface publishes them: read by `specCount` — the
 * reading Postgres stores in the four count columns — and only where the listing's
 * TYPE declares that key and the value is inside the declared range. A key the
 * type does not declare, or a value outside its range, is not a count this listing
 * states: land has no rooms, an apartment has no floors, and a range is what the
 * detail page has always used to refuse a value typed into the wrong box
 * (`mokawlon-84`, who found the card publishing what the detail refused). The rule
 * is `backend/db/test/room-count-cases.json`, which G1, G5 and this file all run.
 */
/**
 * The key a hotel states its rooms under. Since migration 0209 that value IS its
 * rooms — on the card and for the rooms filter — as core's `ROOMS_KEY_BY_TYPE`
 * says for G1 and G5 (owner, 17 Sep 2026). One entry, pinned against the catalogue
 * by `backend/db/test/0209_hotel_rooms_are_rooms.test.mjs`.
 */
const HOTEL_ROOMS_KEY = { type: "hotel", key: "roomsCount" } as const;

export function roomCountsOf(p: Pick<Property, "propertyType" | "specs" | "area">): RoomCounts {
  const fields = (p.propertyType ? typeSpec(p.propertyType)?.fields : undefined) ?? [];
  const n = (k: string): number | null => {
    const field = fields.find((f) => f.key === k);
    const v = field ? specCount(p.specs[k]) : null;
    if (v === null || !field) return null;
    if (field.min !== undefined && v < field.min) return null;
    if (field.max !== undefined && v > field.max) return null;
    return v;
  };
  return {
    rooms: n(p.propertyType === HOTEL_ROOMS_KEY.type ? HOTEL_ROOMS_KEY.key : "rooms"),
    bedrooms: n("bedrooms"),
    bathrooms: n("bathrooms"),
    floors: n("floors"),
    // Not for a type the form asks no area of (a bed, a parking bay, an advertising board), though an older advert may
    // hold one (property_card.dart's `property.area > 0 && property.hasAreaQuestion`).
    area: p.area > 0 && hasAreaQuestion(p.propertyType) ? p.area : null,
  };
}

/** "٣ غرف · ٢ دورات مياه · ١٨٠ م²" — the scan line. One formatter, for a card and a full listing alike. */
export function formatMetaLine(c: RoomCounts): string {
  const parts: string[] = [];
  if (c.rooms !== null) parts.push(`${c.rooms} غرف`);
  else if (c.bedrooms !== null) parts.push(`${c.bedrooms} غرف نوم`);
  if (c.bathrooms !== null) parts.push(`${c.bathrooms} دورات مياه`);
  if (parts.length === 0 && c.floors !== null) parts.push(`${c.floors} أدوار`);
  if (c.area !== null) parts.push(`${Math.trunc(c.area)} م²`);
  return parts.join(" · ");
}

/**
 * Whether a listing passes the board's "at least N rooms" and "at least N baths"
 * filters. `null` is no filter.
 *
 * THE GREATER OF THE PUBLISHED ROOMS AND BEDROOMS. No type declares both, so under
 * the publication rule this is rooms for the types that have rooms (a hotel's
 * `roomsCount` among them) and bedrooms for the chalet and the rest house, and never
 * a count the card does not show. G1's SQL
 * runs the same cases (`backend/db/test/room-count-cases.json`). A listing that
 * publishes no count passes no threshold, so a threshold of 0 would change the
 * answer — the picker offers 1 to 6 and the URL accepts 1 to 50.
 */
export function meetsRoomFilter(p: Property, rooms: number | null, baths: number | null): boolean {
  // The counts the listing PUBLISHES, so a filter never admits a listing on a count
  // its card does not show.
  const c = roomCountsOf(p);
  if (rooms !== null && Math.max(c.rooms ?? 0, c.bedrooms ?? 0) < rooms) return false;
  if (baths !== null && (c.bathrooms ?? 0) < baths) return false;
  return true;
}

export function metaLine(p: Property): string {
  return formatMetaLine(roomCountsOf(p));
}

/**
 * How an author's own listing is labelled on «عقاراتي». Moderation state, so it
 * is computed from the full listing and handed to the card beside it — the card's
 * own shape carries none of it, because a public board has no business knowing
 * why a listing is not live.
 *
 * The review, the deal, then an ad its broker's FAL ending hid («مخفي حتى تجديد
 * رخصة فال»), a lapsed ad licence («مخفي حتى تجديد ترخيص الإعلان»), the
 * listing's own run («منتهي الصلاحية») — the app's PropertyStatusPill since
 * 650525ef (0484) — then the author's pause. Each of those takes the listing
 * off the board as `isLive` reads it, so «منشور» is said only of one that
 * `isLive` keeps.
 *
 * THE LICENCE AND THE RUN BEFORE THE PAUSE, because `is_active` has two writers
 * on the new backend: the author's pause, and the worker's
 * `retire_expired_properties`, which switches an ad whose licence lapsed off
 * within one interval. Read pause-first, as both halves once read it, a swept
 * ad said «متوقف مؤقتًا» beneath «عقاراتي»'s own notice that its licence had
 * lapsed (rev11, PILL-SIBLINGS, measured). Switching it back on cures neither;
 * the app's PropertyStatusPill reads the same order (PILL-SIBLINGS, the app's
 * half). The new
 * backend's board (properties_live) also asks `owner_visible`, which no client
 * reads: when an owner's fixed-term suspension ends, their ad reads «منشور» but
 * is back on the board only at the worker's next `suspension_end_sweep`.
 */
export interface OwnerStatus {
  label: string;
  tone: "live" | "rejected" | "other";
}

export function ownerStatusOf(p: CheckedProperty, now = Date.now()): OwnerStatus {
  const { label } = ownerPillOf(p, now);
  const tone =
    p.status === "approved" && label === PROPERTY_STATUS_LABEL.approved
      ? "live"
      : p.status === "rejected"
        ? "rejected"
        : "other";
  return { label, tone };
}

/** «عقاراتي»'s status of an ad hidden by its broker's FAL ending (0484), until the renewal (the app's kFalHiddenStatus). */
export const FAL_HIDDEN_STATUS = "مخفي حتى تجديد رخصة فال";
/** «عقاراتي»'s status of an ad whose ad licence ended (0484: the sweep's notice says the same; kLicenceHiddenStatus). */
export const LICENCE_HIDDEN_STATUS = "مخفي حتى تجديد ترخيص الإعلان";

/** The pill's ink, as the app's PropertyStatusPill inks it: red, amber, grey or the brand's green. */
export type OwnerInk = "danger" | "pending" | "muted" | "live";

/** The owner's pill: {@link ownerStatusOf}'s label, in the app's order, with the app's ink. */
export function ownerPillOf(p: CheckedProperty, now = Date.now()): { label: string; ink: OwnerInk } {
  if (p.status === "rejected") return { label: PROPERTY_STATUS_LABEL.rejected, ink: "danger" };
  if (p.status === "pending") return { label: PROPERTY_STATUS_LABEL.pending, ink: "pending" };
  if (p.dealStatus === "closed") return { label: DEAL_STATUS_LABEL.closed, ink: "muted" };
  // Hidden by the FAL's end, back by itself on the renewal: before the lapse and the pause, which neither the owner's
  // switch nor an approval cures (the owner, 18 Nov 2026: «put a status on them hidden till you renew»).
  if (p.falHidden) return { label: FAL_HIDDEN_STATUS, ink: "danger" };
  if (isLicenceExpired(p, now)) return { label: LICENCE_HIDDEN_STATUS, ink: "danger" };
  if (isRunEnded(p, now)) return { label: "منتهي الصلاحية", ink: "danger" };
  if (!p.isActive) return { label: "متوقف مؤقتًا", ink: "muted" };
  return { label: PROPERTY_STATUS_LABEL.approved, ink: "live" };
}

/**
 * The day the composer's date input shows for a stored licence expiry (W-2j): the day the value starts with, as it was
 * written — the site's Firebase stamp («2027-03-01 12:00:00.000000»), the app's (the picker's local midnight through
 * Dart's toString, «2027-03-01 00:00:00.000») and the new backend's day read as Riyadh's midnight
 * («2027-03-01T00:00:00+03:00») alike — and, for any other shape, the day of the instant it names, as before. Read
 * through UTC, a midnight east of UTC was the day before, and an edit would have moved the licence back a day.
 */
export function licenceInputDay(stored: string): string {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(stored.trim())?.[0];
  if (day) return day;
  const d = new Date(stored.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

/** The app's content gate on a property advert's public fields (property_form_page.dart, step 5): the first
 *  refusal among the title, the description, the district and the rights notes, or null. */
export function propertyTextRefusal(f: { title: string; description: string; district: string; rightsNotes: string }): string | null {
  return rejectionReasonForAll([f.title, f.description, f.district, f.rightsNotes]);
}

/** The local day `d` falls on, as a date input's value (`YYYY-MM-DD`). */
function localDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * The days the licence's expiry may be picked from: the app's date picker's `firstDate: now` and
 * `lastDate: now.add(const Duration(days: 366 * 3))` (property_form_page.dart), as a date input's `min` and `max`.
 * The app's picker cannot reach past them; the site's input can be typed into, so the form asks the same bounds.
 */
export function licenceDayBounds(now = new Date()): { min: string; max: string } {
  const last = new Date(now.getTime());
  last.setDate(last.getDate() + 366 * 3);
  return { min: localDay(now), max: localDay(last) };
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
 * Whether the listing's own run is over (`expiresAt`, set at the approval).
 *
 * Errs OPEN, unlike the licence: an end that is absent or does not parse never
 * ends, so a malformed field does not unpublish approved content.
 */
export function isRunEnded(p: Pick<Property, "expiresAt">, now = Date.now()): boolean {
  const expires = parseStamp(p.expiresAt);
  return expires !== null && expires.getTime() <= now;
}

/**
 * The single definition of "belongs on a public surface": the admin's
 * answer, the author's switch, the deal, the listing's own run, and the
 * licence clock — all at once. The listing's own expiry errs OPEN, per
 * `isRunEnded`; the licence errs closed, per `isLicenceExpired`.
 */
export function isLive(p: Property, now = Date.now()): boolean {
  if (p.status !== "approved" || !p.isActive) return false;
  if (p.dealStatus === "closed") return false;
  if (isRunEnded(p, now)) return false;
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
