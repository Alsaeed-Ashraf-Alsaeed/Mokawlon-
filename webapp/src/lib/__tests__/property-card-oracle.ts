// منصة مقاولون — fixtures and a FROZEN oracle for the property card's tests.
//
// Not a test file (the runner collects `*.test.ts` only). Shared by
// property-card.test.ts, which checks the card MODEL, and
// property-card-render.test.ts, which checks the card as it RENDERS — so both
// compare against one oracle rather than two copies that can drift.
import {
  DEAL_STATUS_LABEL,
  PROPERTY_STATUS_LABEL,
  isLicenceExpired,
  propertyFromJson,
  type Property,
} from "@/lib/models/property";
import { OFFER_GROUP_LABEL, offerInfo, typeSpec } from "@/lib/generated/propertySchema";
import { abs } from "@/lib/site";
import { safeImageUrl } from "@/lib/safe";

// Values chosen to be findable anywhere they leak, and never shaped like a phone.
export const WITHHELD = {
  ownerPhone: "OWNER-PHONE-SENTINEL-4471",
  contactPhone: "CONTACT-PHONE-SENTINEL-4472",
  ownerName: "OWNER-NAME-SENTINEL-4473",
  ownerImageUrl: "https://img.example/OWNER-IMAGE-SENTINEL-4474",
  nationalAddress: "NATIONAL-ADDRESS-SENTINEL-4475",
  locationUrl: "https://maps.example/LOCATION-SENTINEL-4476",
  description: "DESCRIPTION-SENTINEL-4477",
  falLicenseNumber: "FAL-LICENCE-SENTINEL-4478",
  extraLicenseNumber: "EXTRA-LICENCE-SENTINEL-4479",
  rightsNotes: "RIGHTS-NOTES-SENTINEL-4480",
  reviewNote: "REVIEW-NOTE-SENTINEL-4481",
  reviewedBy: "REVIEWED-BY-SENTINEL-4482",
  adLicenseExpiry: "2999-12-31 23:59:58.448300",
  region: "REGION-SENTINEL-4484",
  lat: 21.4858448,
  lng: 39.1925448,
};

export const raw = (overrides: Record<string, unknown> = {}) => ({
  ...WITHHELD,
  title: "شقة مطلة حي النرجس",
  advertiserRole: "owner",
  propertyType: "apartment",
  offerType: "sale",
  offerGroup: "sale",
  city: "الرياض",
  district: "النرجس",
  area: 180,
  price: 850000,
  // A host `safeImageUrl` serves, so the rendered src tells the first photo from the second.
  images: ["https://storage.googleapis.com/mokawlon-fixture/cover-4493.webp", "https://storage.googleapis.com/mokawlon-fixture/second-4494.webp"],
  specs: { rooms: 3, bathrooms: 2, SPEC_KEY_SENTINEL_4485: "SPEC-VALUE-SENTINEL-4486" },
  adLicenseNumber: "AD-LICENCE-4487",
  date: "2026-08-31 10:00:00.000000",
  expiresAt: "2999-01-01 00:00:00.000000",
  status: "approved",
  dealStatus: "available",
  isActive: true,
  views: 44,
  ...overrides,
});

/**
 * The scan line and the price label each fixture must print, WRITTEN OUT. Not
 * computed: the old scan line read counts with `asNum`, and so does the code under
 * test, so an oracle that calls `asNum` moves with it — `mokawlon-3a` added 10
 * inside `asNum` and every count and price on the card moved with 86 of 86 tests
 * green. Batch 5b changes how counts are read ON PURPOSE; these literals are what
 * make that change red until someone updates them knowingly.
 */
const BASE_META = "3 غرف · 2 دورات مياه · 180 م²";
const BASE_PRICE = "850,000";

export interface Fixture {
  name: string;
  overrides: Record<string, unknown>;
  id?: string;
  meta: string;
  price: string;
}

export const FIXTURES: Fixture[] = [
  { name: "complete", overrides: {}, meta: BASE_META, price: BASE_PRICE },
  { name: "an id that needs encoding", overrides: {}, id: "prop 4489/ع", meta: BASE_META, price: BASE_PRICE },
  { name: "price on request", overrides: { price: 0 }, meta: BASE_META, price: "على السوم" },
  { name: "a fractional price", overrides: { price: 1500.75 }, meta: BASE_META, price: "1,500" },
  { name: "no area", overrides: { area: 0 }, meta: "3 غرف · 2 دورات مياه", price: BASE_PRICE },
  { name: "no counts and no area: an empty scan line", overrides: { area: 0, specs: {} }, meta: "", price: BASE_PRICE },
  { name: "bedrooms, no rooms", overrides: { specs: { bedrooms: 4, bathrooms: 3 } }, meta: "4 غرف نوم · 3 دورات مياه · 180 م²", price: BASE_PRICE },
  { name: "floors only", overrides: { specs: { floors: 2 } }, meta: "2 أدوار · 180 م²", price: BASE_PRICE },
  { name: "counts as strings", overrides: { specs: { rooms: "3", bathrooms: " 2 " } }, meta: BASE_META, price: BASE_PRICE },
  // `asNum` reads Arabic-Indic digits as none, and a fraction as itself. 5b changes both.
  { name: "Arabic-Indic digits (read as none, until 5b)", overrides: { specs: { rooms: "٣", bathrooms: "٢" } }, meta: "180 م²", price: BASE_PRICE },
  { name: "a fractional count (shown as itself, until 5b)", overrides: { specs: { rooms: 2.5 } }, meta: "2.5 غرف · 180 م²", price: BASE_PRICE },
  { name: "a district with no city", overrides: { city: "", district: "النرجس" }, meta: BASE_META, price: BASE_PRICE },
  { name: "a city with no district", overrides: { district: "" }, meta: BASE_META, price: BASE_PRICE },
  { name: "no place at all", overrides: { city: "", district: "" }, meta: BASE_META, price: BASE_PRICE },
  { name: "no photos", overrides: { images: [] }, meta: BASE_META, price: BASE_PRICE },
  { name: "a photo on a host the site does not serve", overrides: { images: ["https://img.example/elsewhere-4495.webp"] }, meta: BASE_META, price: BASE_PRICE },
  { name: "an unknown type", overrides: { propertyType: "castle-4490" }, meta: BASE_META, price: BASE_PRICE },
  { name: "an unknown offer in the rent group", overrides: { offerType: "rent-weekly-4491", offerGroup: "rent" }, meta: BASE_META, price: BASE_PRICE },
  { name: "a yearly rent: an offer label and unit of its own", overrides: { offerType: "yearlyRent", offerGroup: "rent" }, meta: BASE_META, price: BASE_PRICE },
  { name: "wanted to buy, no licence", overrides: { offerType: "wantedBuy", offerGroup: "wanted", adLicenseNumber: "", price: 0 }, meta: BASE_META, price: "على السوم" },
  { name: "reserved", overrides: { dealStatus: "reserved" }, meta: BASE_META, price: BASE_PRICE },
  { name: "pending review", overrides: { status: "pending" }, meta: BASE_META, price: BASE_PRICE },
  { name: "rejected", overrides: { status: "rejected" }, meta: BASE_META, price: BASE_PRICE },
  { name: "closed deal", overrides: { dealStatus: "closed" }, meta: BASE_META, price: BASE_PRICE },
  { name: "paused by its author", overrides: { isActive: false }, meta: BASE_META, price: BASE_PRICE },
  { name: "a lapsed licence", overrides: { adLicenseExpiry: "2020-01-01 00:00:00.000000" }, meta: BASE_META, price: BASE_PRICE },
];

export const fixtureProperty = (f: Fixture): Property =>
  propertyFromJson(raw(f.overrides), f.id ?? `prop-${f.name}`);

// ---------------------------------------------------------------------------
// FROZEN AT 1047769b: what the card and its markup printed from a `Property`
// before the card had a shape of its own. They exist to show that change moved no
// output. The scan line and the price label are NOT here: they depend on how
// numbers are read, which the code under test shares, so they are literals on the
// fixtures above instead.
// ---------------------------------------------------------------------------
export const legacyUnitShown = (p: Property) => p.price > 0;
export const legacyUnit = (p: Property) => offerInfo(p.offerType)?.priceUnitLabel ?? "ريال";
export const legacyOffer = (p: Property) => offerInfo(p.offerType)?.label ?? OFFER_GROUP_LABEL[p.offerGroup] ?? "للبيع";
export const legacyType = (p: Property) => typeSpec(p.propertyType)?.label ?? "عقار";
export const legacyPlace = (p: Property) => (p.district ? `${p.city} · ${p.district}` : p.city);
export const legacyHref = (p: Property) => `/properties/${encodeURIComponent(p.id)}`;
export const legacyCover = (p: Property) => (p.images[0] ? safeImageUrl(p.images[0]) : null);
export const legacyReservedChip = (p: Property, showStatus: boolean) => p.dealStatus === "reserved" && !showStatus;
export function legacyStatus(p: Property): { label: string; tone: "live" | "rejected" | "other" } {
  const label =
    p.status !== "approved" ? PROPERTY_STATUS_LABEL[p.status]
    : p.dealStatus === "closed" ? DEAL_STATUS_LABEL.closed
    : !p.isActive ? "متوقف مؤقتًا"
    : isLicenceExpired(p) ? "منتهي الصلاحية"
    : PROPERTY_STATUS_LABEL.approved;
  // The old className's three branches, named.
  const tone = p.status === "approved" && label === "منشور" ? "live" : p.status === "rejected" ? "rejected" : "other";
  return { label, tone };
}
/** The badge's classes per tone, exactly as the old component wrote them. */
export const LEGACY_TONE_CLASS = {
  live: "bg-accent text-white",
  rejected: "bg-black/55 text-white",
  other: "bg-white/90 text-accent",
} as const;
export function legacyItemList(properties: Property[], listName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: properties.length,
    itemListElement: properties.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "RealEstateListing",
        name: p.title,
        url: abs(`/properties/${encodeURIComponent(p.id)}`),
        ...(p.images[0] ? { image: safeImageUrl(p.images[0]) } : {}),
        ...(p.city ? { areaServed: { "@type": "Place", name: [p.district, p.city].filter(Boolean).join("، ") } } : {}),
        ...(p.area > 0 ? { floorSize: { "@type": "QuantitativeValue", value: p.area, unitCode: "MTK" } } : {}),
        ...(p.price > 0 ? { offers: { "@type": "Offer", price: Math.trunc(p.price), priceCurrency: "SAR" } } : {}),
      },
    })),
  };
}
