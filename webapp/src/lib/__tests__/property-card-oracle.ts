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
import { asNum } from "@/lib/models/parse";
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

export const FIXTURES: Array<[string, Record<string, unknown>, string?]> = [
  ["complete", {}],
  ["an id that needs encoding", {}, "prop 4489/ع"],
  ["price on request", { price: 0 }],
  ["a fractional price", { price: 1500.75 }],
  ["no area", { area: 0 }],
  ["no counts and no area: an empty scan line", { area: 0, specs: {} }],
  ["bedrooms, no rooms", { specs: { bedrooms: 4, bathrooms: 3 } }],
  ["floors only", { specs: { floors: 2 } }],
  ["counts as strings", { specs: { rooms: "3", bathrooms: " 2 " } }],
  ["Arabic-Indic digits (read as none, until 5b)", { specs: { rooms: "٣", bathrooms: "٢" } }],
  ["a fractional count", { specs: { rooms: 2.5 } }],
  ["a district with no city", { city: "", district: "النرجس" }],
  ["a city with no district", { district: "" }],
  ["no place at all", { city: "", district: "" }],
  ["no photos", { images: [] }],
  ["a photo on a host the site does not serve", { images: ["https://img.example/elsewhere-4495.webp"] }],
  ["an unknown type", { propertyType: "castle-4490" }],
  ["an unknown offer in the rent group", { offerType: "rent-weekly-4491", offerGroup: "rent" }],
  ["a yearly rent: an offer label and unit of its own", { offerType: "yearlyRent", offerGroup: "rent" }],
  ["wanted to buy, no licence", { offerType: "wantedBuy", offerGroup: "wanted", adLicenseNumber: "", price: 0 }],
  ["reserved", { dealStatus: "reserved" }],
  ["pending review", { status: "pending" }],
  ["rejected", { status: "rejected" }],
  ["closed deal", { dealStatus: "closed" }],
  ["paused by its author", { isActive: false }],
  ["a lapsed licence", { adLicenseExpiry: "2020-01-01 00:00:00.000000" }],
];

export const fixtureProperty = ([name, overrides, id]: [string, Record<string, unknown>, string?]): Property =>
  propertyFromJson(raw(overrides), id ?? `prop-${name}`);

// ---------------------------------------------------------------------------
// FROZEN AT 1047769b: what the card and its markup printed from a `Property`
// before the card had a shape of its own. They exist to show that change moved no
// output. Batch 5b changes how spec digits are read, deliberately, and updates
// these with the declared difference; nothing else should touch them.
// ---------------------------------------------------------------------------
export function legacyMetaLine(p: Property): string {
  const parts: string[] = [];
  const n = (k: string): number => asNum(p.specs[k]);
  if (n("rooms") > 0) parts.push(`${n("rooms")} غرف`);
  else if (n("bedrooms") > 0) parts.push(`${n("bedrooms")} غرف نوم`);
  if (n("bathrooms") > 0) parts.push(`${n("bathrooms")} دورات مياه`);
  if (parts.length === 0 && n("floors") > 0) parts.push(`${n("floors")} أدوار`);
  if (p.area > 0) parts.push(`${Math.trunc(p.area)} م²`);
  return parts.join(" · ");
}
export const legacyPriceLabel = (p: Property) =>
  (p.price <= 0 ? "على السوم" : Math.trunc(p.price).toLocaleString("en-US"));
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
