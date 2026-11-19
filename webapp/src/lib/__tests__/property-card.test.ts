// منصة مقاولون — the property card MODEL: its public surface, and proof that giving
// it a shape of its own changed nothing a visitor or a crawler sees. How the card
// RENDERS is property-card-render.test.ts; both use property-card-oracle.ts.
import { describe, expect, it } from "vitest";
import {
  formatMetaLine,
  cardOfferLabel,
  ownerStatusOf,
  priceLabel,
  priceUnitLabel,
  propertyFromJson,
  typeLabel,
} from "@/lib/models/property";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { propertiesItemList } from "@/lib/seo";
import { abs } from "@/lib/site";
import { FIXTURES, SITE, WITHHELD, expectedItemList, fixtureProperty, raw } from "./property-card-oracle";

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

describe("the card model carries what the listing carried (against the written-out expectations)", () => {
  // Only the MODEL and the helpers it feeds. What the component does with them —
  // the place line, the chips, the image — is asserted on rendered markup in
  // property-card-render.test.ts, not re-derived here: an inline copy of the
  // component's expression stays right while the component drifts. (`mokawlon-2f`.)
  for (const fixture of FIXTURES) {
    it(fixture.name, () => {
      const p = fixtureProperty(fixture);
      const card = cardFromProperty(p);
      expect(formatMetaLine(card)).toBe(fixture.meta);
      expect(priceLabel(card)).toBe(fixture.price);
      expect(priceUnitLabel(card)).toBe(fixture.unit);
      expect(cardOfferLabel(card)).toBe(fixture.offer);
      expect(typeLabel(card)).toBe(fixture.type);
      expect(ownerStatusOf(p)).toEqual(fixture.status);
      // The card keeps the stored URL; `safeImageUrl` runs when it renders.
      expect(card.coverImage).toBe(fixture.cover === null ? null : p.images[0]);
    });
  }

  it("the board's markup, over every fixture at once", () => {
    const properties = FIXTURES.map(fixtureProperty);
    expect(propertiesItemList(properties.map(cardFromProperty), "لوحة")).toEqual(expectedItemList(FIXTURES, "لوحة"));
  });

  it("CONTROL — the markup's origin is the literal the expectations use", () => {
    // `abs()` is the one shared helper the JSON-LD expectation depends on through
    // its URL, so it is pinned here on its own terms rather than trusted.
    expect(abs("/properties/x")).toBe(`${SITE}/properties/x`);
  });

  it("CONTROL — the fixtures reach every branch the oracle has", () => {
    const properties = FIXTURES.map(fixtureProperty);
    const tones = new Set(FIXTURES.map((f) => f.status.tone));
    expect([...tones].sort()).toEqual(["live", "other", "rejected"]);
    const labels = new Set(FIXTURES.map((f) => f.status.label));
    for (const l of ["منشور", "قيد المراجعة", "مرفوض", "تم البيع / التأجير", "متوقف مؤقتًا", "منتهي الصلاحية", "مخفي حتى تجديد ترخيص الإعلان", "مخفي حتى تجديد رخصة فال"]) {
      expect(labels, `no fixture reaches "${l}"`).toContain(l);
    }
    const metas = FIXTURES.map((f) => f.meta);
    for (const fragment of ["غرف نوم", "دورات مياه", "أدوار", "م²"]) {
      expect(metas.some((m) => m.includes(fragment)), `no fixture prints ${fragment}`).toBe(true);
    }
    expect(metas.some((m) => m === ""), "no fixture has an empty scan line").toBe(true);
    expect(metas.some((m) => m !== ""), "no fixture has a scan line").toBe(true);
    const prices = FIXTURES.map((f) => f.price);
    expect(prices.includes("على السوم") && prices.some((x) => x !== "على السوم")).toBe(true);
    // An offer type whose label and unit are NOT its group's: without one, a label
    // that ignored the offer type entirely would pass every fixture above — the
    // first version of this file had none, and that mutant survived.
    expect(FIXTURES.some((f) => f.offer === "إيجار سنوي"), "no offer label of its own").toBe(true);
    expect(FIXTURES.some((f) => f.unit !== "ريال"), "no unit of its own").toBe(true);
    expect(properties.length).toBe(FIXTURES.length);
  });
});
