// منصة مقاولون — the property card's public surface, and proof that giving it a
// shape of its own changed nothing a visitor or a crawler sees.
import { describe, expect, it } from "vitest";
import {
  DEAL_STATUS_LABEL,
  PROPERTY_STATUS_LABEL,
  formatMetaLine,
  isLicenceExpired,
  offerLabel,
  ownerStatusOf,
  priceLabel,
  priceUnitLabel,
  propertyFromJson,
  typeLabel,
  type Property,
} from "@/lib/models/property";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { asNum } from "@/lib/models/parse";
import { OFFER_GROUP_LABEL, offerInfo, typeSpec } from "@/lib/generated/propertySchema";
import { propertiesItemList } from "@/lib/seo";
import { abs } from "@/lib/site";
import { safeImageUrl } from "@/lib/safe";

// Values chosen to be findable anywhere they leak, and never shaped like a phone.
const WITHHELD = {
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

const raw = (overrides: Record<string, unknown> = {}) => ({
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
  images: ["https://img.example/cover.webp", "https://img.example/second.webp"],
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

const full = propertyFromJson(raw(), "prop-4488");

describe("the card's public surface", () => {
  // THE CARD'S PUBLIC SURFACE, WRITTEN OUT. Every public property surface — the
  // board, the city pages, the home strip, the similar rail, a shortlist — can show
  // what is in this list and nothing else. EDITING IT CHANGES WHAT THE PRODUCT
  // PUBLISHES: an edit here is a product decision, taken on purpose, never a way to
  // make a failing test pass. It is literal so that it cannot agree with whatever the
  // type or a mapper becomes: read from either, it would. (`mokawlon-3a`.)
  const CARD_KEYS = [
    "adLicenseNumber", "area", "bathrooms", "bedrooms", "city", "coverImage", "dealStatus",
    "district", "floors", "href", "offerGroup", "offerType", "price", "propertyType", "rooms", "title",
  ];

  it("CONTROL — the listing a card is made from carries far more than a card may show", () => {
    for (const key of Object.keys(WITHHELD)) expect(full).toHaveProperty(key);
    expect(Object.keys(full).length).toBeGreaterThan(CARD_KEYS.length);
  });

  it("a card from Firestore has exactly the contract's keys", () => {
    expect(Object.keys(cardFromProperty(full)).sort()).toEqual(CARD_KEYS);
  });

  it("and no value from a withheld field, under any key", () => {
    // The key check alone passes a withheld value renamed into an allowed-looking
    // key; this reads the values.
    const text = JSON.stringify(cardFromProperty(full));
    for (const [field, value] of Object.entries(WITHHELD)) {
      expect(text, `${field} reached the card`).not.toContain(String(value));
    }
    expect(text).not.toContain("SPEC-VALUE-SENTINEL-4486");
    expect(text).not.toContain("SPEC_KEY_SENTINEL_4485");
  });

  it("absence is null: Firestore's 0 and \"\" never reach a card as values", () => {
    const card = cardFromProperty(propertyFromJson(raw({
      price: 0, area: 0, city: "", district: "", adLicenseNumber: "", images: [],
      specs: { rooms: 0, bedrooms: "", bathrooms: -1, floors: "لا يوجد" },
    }), "prop-empty"));
    expect(card).toMatchObject({
      price: null, area: null, city: null, district: null, adLicenseNumber: null,
      coverImage: null, rooms: null, bedrooms: null, bathrooms: null, floors: null,
    });
  });
});

// ---------------------------------------------------------------------------
// FROZEN AT 1047769b: what the card and its markup printed from a `Property`
// before the card had a shape of its own. They exist to show that change moved no
// output. Batch 5b changes how spec digits are read, deliberately, and updates
// these with the declared difference; nothing else should touch them.
// ---------------------------------------------------------------------------
function legacyMetaLine(p: Property): string {
  const parts: string[] = [];
  const n = (k: string): number => asNum(p.specs[k]);
  if (n("rooms") > 0) parts.push(`${n("rooms")} غرف`);
  else if (n("bedrooms") > 0) parts.push(`${n("bedrooms")} غرف نوم`);
  if (n("bathrooms") > 0) parts.push(`${n("bathrooms")} دورات مياه`);
  if (parts.length === 0 && n("floors") > 0) parts.push(`${n("floors")} أدوار`);
  if (p.area > 0) parts.push(`${Math.trunc(p.area)} م²`);
  return parts.join(" · ");
}
const legacyPriceLabel = (p: Property) => (p.price <= 0 ? "على السوم" : Math.trunc(p.price).toLocaleString("en-US"));
const legacyUnit = (p: Property) => offerInfo(p.offerType)?.priceUnitLabel ?? "ريال";
const legacyOffer = (p: Property) => offerInfo(p.offerType)?.label ?? OFFER_GROUP_LABEL[p.offerGroup] ?? "للبيع";
const legacyType = (p: Property) => typeSpec(p.propertyType)?.label ?? "عقار";
const legacyPlace = (p: Property) => (p.district ? `${p.city} · ${p.district}` : p.city);
function legacyStatus(p: Property): { label: string; tone: string } {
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
function legacyItemList(properties: Property[], listName: string) {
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

const FIXTURES: Array<[string, Record<string, unknown>, string?]> = [
  ["complete", {}],
  ["an id that needs encoding", {}, "prop 4489/ع"],
  ["price on request", { price: 0 }],
  ["a fractional price", { price: 1500.75 }],
  ["no area", { area: 0 }],
  ["bedrooms, no rooms", { specs: { bedrooms: 4, bathrooms: 3 } }],
  ["floors only", { specs: { floors: 2 } }],
  ["counts as strings", { specs: { rooms: "3", bathrooms: " 2 " } }],
  ["Arabic-Indic digits (read as none, until 5b)", { specs: { rooms: "٣", bathrooms: "٢" } }],
  ["a fractional count", { specs: { rooms: 2.5 } }],
  ["a district with no city", { city: "", district: "النرجس" }],
  ["no photos", { images: [] }],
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

describe("a card prints what the listing printed before (parity with the frozen oracle)", () => {
  for (const [name, overrides, id] of FIXTURES) {
    it(name, () => {
      const p = propertyFromJson(raw(overrides), id ?? `prop-${name}`);
      const card = cardFromProperty(p);
      expect(card.href).toBe(`/properties/${encodeURIComponent(p.id)}`);
      expect(card.coverImage).toBe(p.images[0] ? p.images[0] : null);
      expect(formatMetaLine(card)).toBe(legacyMetaLine(p));
      expect(priceLabel(card)).toBe(legacyPriceLabel(p));
      expect(card.price !== null && card.price > 0).toBe(p.price > 0);
      expect(priceUnitLabel(card)).toBe(legacyUnit(p));
      expect(offerLabel(card)).toBe(legacyOffer(p));
      expect(typeLabel(card)).toBe(legacyType(p));
      expect(card.district ? `${card.city ?? ""} · ${card.district}` : (card.city ?? "")).toBe(legacyPlace(p));
      expect(Boolean(card.adLicenseNumber)).toBe(Boolean(p.adLicenseNumber));
      expect(card.dealStatus).toBe(p.dealStatus);
      expect(ownerStatusOf(p)).toEqual(legacyStatus(p));
    });
  }

  it("the board's markup, over every fixture at once", () => {
    const properties = FIXTURES.map(([name, overrides, id]) => propertyFromJson(raw(overrides), id ?? `prop-${name}`));
    expect(propertiesItemList(properties.map(cardFromProperty), "لوحة")).toEqual(legacyItemList(properties, "لوحة"));
  });

  it("CONTROL — the fixtures reach every branch the oracle has", () => {
    const properties = FIXTURES.map(([name, overrides, id]) => propertyFromJson(raw(overrides), id ?? `prop-${name}`));
    const tones = new Set(properties.map((p) => legacyStatus(p).tone));
    expect([...tones].sort()).toEqual(["live", "other", "rejected"]);
    const labels = new Set(properties.map((p) => legacyStatus(p).label));
    for (const l of ["منشور", "قيد المراجعة", "مرفوض", DEAL_STATUS_LABEL.closed, "متوقف مؤقتًا", "منتهي الصلاحية"]) {
      expect(labels, `no fixture reaches "${l}"`).toContain(l);
    }
    const metas = properties.map(legacyMetaLine);
    for (const fragment of ["غرف نوم", "دورات مياه", "أدوار", "م²"]) {
      expect(metas.some((m) => m.includes(fragment)), `no fixture prints ${fragment}`).toBe(true);
    }
    expect(properties.some((p) => p.price <= 0) && properties.some((p) => p.price > 0)).toBe(true);
    // An offer type whose label and unit are NOT its group's: without one, a label
    // that ignored the offer type entirely would pass every fixture above — the
    // first version of this file had none, and that mutant survived.
    expect(properties.some((p) => legacyOffer(p) !== OFFER_GROUP_LABEL[p.offerGroup])).toBe(true);
    expect(properties.some((p) => legacyUnit(p) !== "ريال")).toBe(true);
  });
});
