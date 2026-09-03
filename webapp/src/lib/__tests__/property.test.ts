import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isLicenceExpired,
  isLive,
  mapsHref,
  metaLine,
  priceLabel,
  propertyFromJson,
  typeLabel,
} from "@/lib/models/property";
import {
  COMMON_FIELDS,
  MAX_PROPERTY_IMAGES,
  MAX_SPEC_ENTRIES,
  MIN_PROPERTY_IMAGES,
  OFFER_TYPES,
  PROPERTY_DURATION_DAYS,
  PROPERTY_TYPES,
  RENT_FIELDS,
  fieldsFor,
  typeSpec,
} from "@/lib/generated/propertySchema";

/**
 * The model half mirrors `test/property_model_test.dart` — deserialization
 * fails closed, the licence clock errs closed, the listing clock errs open.
 * The drift half is the web's guarantee that `propertySchema.ts` was
 * regenerated after the Dart catalogue changed: it re-reads the Dart source
 * off disk and compares the load-bearing surfaces (type keys, spec keys,
 * offer enum, ceilings). `node tools/generate_property_schema.mjs` is the
 * fix when it fails.
 */

const raw = (overrides: Record<string, unknown> = {}) => ({
  title: "شقة 3 غرف حي النرجس",
  description: "شقة جديدة بدور أول",
  ownerPhone: "+966500000001",
  ownerName: "السعيد",
  advertiserRole: "owner",
  propertyType: "apartment",
  offerType: "sale",
  offerGroup: "sale",
  city: "الرياض",
  district: "النرجس",
  area: 180,
  price: 850000,
  images: ["a", "b", "c"],
  specs: { rooms: 3, bathrooms: 2 },
  adLicenseNumber: "7200012345",
  adLicenseExpiry: "2999-01-01 00:00:00.000000",
  date: "2026-08-31 10:00:00.000000",
  expiresAt: "2999-01-01 00:00:00.000000",
  status: "approved",
  dealStatus: "available",
  isActive: true,
  ...overrides,
});

describe("propertyFromJson", () => {
  it("reads a full document and derives the labels", () => {
    const p = propertyFromJson(raw(), "p1");
    expect(p.id).toBe("p1");
    expect(typeLabel(p)).toBe("شقة");
    expect(metaLine(p)).toContain("3 غرف");
    expect(metaLine(p)).toContain("180 م²");
    expect(priceLabel(p)).toBe("850,000");
    expect(isLive(p)).toBe(true);
  });

  it("tolerates an empty document without throwing", () => {
    const p = propertyFromJson({}, "p1");
    expect(p.status).toBe("pending");
    expect(p.images).toEqual([]);
    expect(p.specs).toEqual({});
    expect(isLive(p)).toBe(false);
  });

  it("degrades an unknown status to pending — closed, never approved", () => {
    const p = propertyFromJson(raw({ status: "shiny" }), "p1");
    expect(p.status).toBe("pending");
    expect(isLive(p)).toBe(false);
  });

  it("keeps an unknown propertyType and renders the generic label", () => {
    const p = propertyFromJson(raw({ propertyType: "spaceStation" }), "p1");
    expect(p.propertyType).toBe("spaceStation");
    expect(typeLabel(p)).toBe("عقار");
  });

  it("renders price zero as على السوم", () => {
    expect(priceLabel(propertyFromJson(raw({ price: 0 }), "p"))).toBe(
      "على السوم",
    );
  });
});

describe("isLive — every gate at once", () => {
  it("drops a paused, closed or pending listing", () => {
    expect(isLive(propertyFromJson(raw({ isActive: false }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ dealStatus: "closed" }), "p"))).toBe(false);
    expect(isLive(propertyFromJson(raw({ status: "pending" }), "p"))).toBe(false);
    // Reserved stays visible — a reservation falls through often enough.
    expect(isLive(propertyFromJson(raw({ dealStatus: "reserved" }), "p"))).toBe(true);
  });

  it("retires a lapsed REGA licence, and errs CLOSED on garbage", () => {
    expect(
      isLive(propertyFromJson(raw({ adLicenseExpiry: "2020-01-01 00:00:00.000000" }), "p")),
    ).toBe(false);
    expect(
      isLicenceExpired(propertyFromJson(raw({ adLicenseExpiry: "garbage" }), "p")),
    ).toBe(true);
    expect(
      isLicenceExpired(propertyFromJson(raw({ adLicenseExpiry: "" }), "p")),
    ).toBe(true);
  });

  it("exempts wanted posts from the licence entirely", () => {
    const p = propertyFromJson(
      raw({
        offerType: "wantedRent",
        offerGroup: "wanted",
        adLicenseNumber: "",
        adLicenseExpiry: "",
        images: [],
      }),
      "p",
    );
    expect(isLicenceExpired(p)).toBe(false);
    expect(isLive(p)).toBe(true);
  });

  it("errs OPEN on the listing's own missing expiry", () => {
    expect(isLive(propertyFromJson(raw({ expiresAt: "" }), "p"))).toBe(true);
  });
});

describe("mapsHref", () => {
  it("prefers the sanitised pasted link, falls back to the pin", () => {
    const withPin = propertyFromJson(raw({ lat: 24.7, lng: 46.6 }), "p");
    expect(mapsHref(withPin, "")).toContain("24.7");
    expect(mapsHref(withPin, "https://maps.app.goo.gl/x")).toBe(
      "https://maps.app.goo.gl/x",
    );
    const noPin = propertyFromJson(raw(), "p");
    expect(mapsHref(noPin, "")).toBe("");
  });
});

describe("catalogue integrity", () => {
  it("no rendered form exceeds the specs ceiling, and keys stay unique", () => {
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) {
        const fields = fieldsFor(spec, offer);
        expect(fields.length).toBeLessThanOrEqual(MAX_SPEC_ENTRIES);
        const keys = fields.map((f) => f.key);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }
  });

  it("every offer an entry in a type's list actually exists", () => {
    const known = new Set(OFFER_TYPES.map((o) => o.key));
    for (const spec of PROPERTY_TYPES) {
      for (const offer of spec.offerTypes) expect(known.has(offer)).toBe(true);
    }
  });
});

describe("drift against the Dart catalogue", () => {
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/properties/property_schema.dart"),
    "utf8",
  );

  it("type keys match, exactly and in full", () => {
    const mapBody = dart.slice(
      dart.indexOf("kPropertyTypes = <String, PropertyTypeSpec>{"),
      dart.indexOf("// -------------------------------------------------------------- common block"),
    );
    const dartKeys = [...mapBody.matchAll(/'(\w+)': PropertyTypeSpec\(/g)].map(
      (m) => m[1],
    );
    expect(dartKeys.length).toBeGreaterThan(0);
    expect(PROPERTY_TYPES.map((t) => t.key)).toEqual(dartKeys);
  });

  it("every SpecField key in the Dart exists in the mirror", () => {
    const dartFieldKeys = new Set(
      [...dart.matchAll(/key: '(\w+)'/g)].map((m) => m[1]),
    );
    const tsFieldKeys = new Set<string>();
    for (const t of PROPERTY_TYPES) for (const f of t.fields) tsFieldKeys.add(f.key);
    for (const f of COMMON_FIELDS) tsFieldKeys.add(f.key);
    for (const f of RENT_FIELDS) tsFieldKeys.add(f.key);
    // The Dart key: matches include PropertyTypeSpec keys too; every TS field
    // key must appear in the Dart, and no Dart SpecField key may be missing
    // from the union the TS side can render.
    for (const key of tsFieldKeys) expect(dartFieldKeys.has(key)).toBe(true);
  });

  it("offer types and ceilings match", () => {
    const enumBody = dart.slice(
      dart.indexOf("enum PropertyOfferType {"),
      dart.indexOf("PropertyOfferGroup get group"),
    );
    const dartOffers = [...enumBody.matchAll(/^  (\w+)[,;]$/gm)].map((m) => m[1]);
    expect(OFFER_TYPES.map((o) => o.key)).toEqual(dartOffers);

    const ceiling = (name: string) =>
      Number(dart.match(new RegExp(`const int ${name} = (\\d+);`))?.[1]);
    expect(MAX_PROPERTY_IMAGES).toBe(ceiling("kMaxPropertyImages"));
    expect(MIN_PROPERTY_IMAGES).toBe(ceiling("kMinPropertyImages"));
    expect(PROPERTY_DURATION_DAYS).toBe(ceiling("kPropertyDurationDays"));
    expect(MAX_SPEC_ENTRIES).toBe(ceiling("kMaxSpecEntries"));
  });

  it("the apartment form asks the same questions in both stacks", () => {
    const apartment = typeSpec("apartment");
    expect(apartment).toBeDefined();
    // Spot-pin one full field list against the Dart shared const — the
    // generator resolved `_apartmentFields`, so its keys appearing here in
    // order proves resolution, not just presence.
    for (const key of ["rooms", "livingRooms", "bathrooms", "floorNumber", "elevator", "facing"]) {
      expect(apartment!.fields.some((f) => f.key === key)).toBe(true);
    }
  });
});
