// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PINS_TTL_MS, heldPins, pinsFor, pinsFromPostgres, sitemapFromPostgres, stripFromPostgres,
} from "@/lib/data/propertySurfacesPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeHeld } from "@/lib/data/held";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE HOME STRIP, THE MAP'S PINS AND THE SITEMAP FROM POSTGRES (5f): every address is the
 * slug, every place a name, and nothing beyond the shapes the surfaces already read.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);
const ID = "01890a5d-ac96-774b-bcce-b302099a9001";
const DESCRIPTION = "STRIP-DESCRIPTION-SENTINEL";

const cardRow = {
  id: ID, slug: "villa-riyadh-7h3k9q", title: "فيلا للبيع", description: DESCRIPTION, property_type: "villa",
  offer_type: "sale", offer_group: "sale", advertiser_role: "owner", city_id: 1, region_id: 1, district_id: 7,
  district_raw: null, area: "400", price: "2500000", price_negotiable: false, deal_status: "available",
  ad_license_number: "7200012345", cover_image: "https://firebasestorage.googleapis.com/v0/b/x/o/a.webp",
  posted_at: new Date("2026-03-04T09:00:00Z"), rooms: 3, bedrooms: null, bathrooms: 2, floors: null,
};
const pinRow = {
  id: ID, slug: "villa-riyadh-7h3k9q", lng: 46.67, lat: 24.71, title: "فيلا للبيع", price: null,
  price_negotiable: false, property_type: "villa", offer_type: null, offer_group: "rent", city_id: 1,
  district_id: 7, cover_image: "https://evil.example/x.png",
};
const db = (rows: Record<string, unknown>[]) => ({ query: async () => ({ rows }) });
const spy = (rows: Record<string, unknown>[]) => {
  const params: unknown[][] = [];
  return { params, db: { query: async (_sql: string, p: readonly unknown[] = []) => { params.push([...p]); return { rows }; } } };
};

describe("the home strip", () => {
  it("is cards: the contract's keys, names and slug links, no description", async () => {
    const cards = await stripFromPostgres(db([cardRow]), places, 6);
    expect(cards[0]).toMatchObject({ href: "/properties/villa-riyadh-7h3k9q", city: "الرياض", district: "العليا" });
    expect(JSON.stringify(cards)).not.toContain(DESCRIPTION);
  });
  it("asks core for the number the page asks for", async () => {
    const { db: d, params } = spy([]);
    await stripFromPostgres(d, places, 4);
    expect(params[0]).toEqual([4]);
  });
});

describe("the map's pins", () => {
  it("link by slug, name their place, label an absent price and offer honestly, and sanitise the image", async () => {
    const [pin] = await pinsFromPostgres(db([pinRow]), places);
    expect(pin).toEqual({
      id: "villa-riyadh-7h3k9q", lat: 24.71, lng: 46.67, title: "فيلا للبيع",
      price: "على السوم", priceUnit: "", offer: "للإيجار", type: "فيلا", city: "الرياض", district: "العليا",
      thumb: "/brand/default.png", offerGroup: "rent",
    });
  });
  it("a pin with no offer group and no offer type has no offer — never «للبيع»", async () => {
    const [pin] = await pinsFromPostgres(db([{ ...pinRow, offer_group: null, offer_type: null }]), places);
    expect(pin.offer).toBe("");
    expect(pin.offerGroup).toBe("");
  });
  it("a typed district shows on the pin when no catalogue district was chosen, as on the card", async () => {
    const [pin] = await pinsFromPostgres(db([{ ...pinRow, district_id: null, district_raw: "حي النرجس" }]), places);
    expect(pin.district).toBe("حي النرجس");
  });
  it("a pin with no slug still links, by id", async () => {
    const [pin] = await pinsFromPostgres(db([{ ...pinRow, slug: null }]), places);
    expect(pin.id).toBe(ID);
  });
});

describe("the sitemap", () => {
  it("lists slug paths with their last change", async () => {
    expect(await sitemapFromPostgres(db([{ slug: "فيلا-الرياض", updated_at: new Date("2026-03-04T09:00:00Z") }])))
      .toEqual([{ path: `/properties/${encodeURIComponent("فيلا-الرياض")}`, lastModified: "2026-03-04T09:00:00.000Z" }]);
  });
});

describe("makeHeld", () => {
  it("shares one read within the window, reads again after it, and does not keep a failure", async () => {
    let clock = 0, loads = 0;
    const get = makeHeld(async () => { if (loads++ === 1) throw new Error("down"); return loads; }, 1000, () => clock);
    expect(await Promise.all([get(), get()])).toEqual([1, 1]);
    clock = 1000;
    await expect(get()).rejects.toThrow("down");
    expect(await get()).toBe(3);
  });
});

describe("the map gets the HELD pins in postgres mode — the call site, not only the helper", () => {
  it("heldPins reads once across repeated map requests", async () => {
    let reads = 0;
    const counting = { query: async () => { reads++; return { rows: [pinRow] }; } };
    const get = heldPins(async () => counting, () => places, PINS_TTL_MS, () => 0);
    await get(); await get(); await get();
    expect(reads).toBe(1);
  });
  it("pinsFor chooses by mode", async () => {
    const pg = async () => [{ id: "pg" } as never];
    const fs = async () => [];
    expect(await pinsFor({ MOKAWLON_PUBLIC_READS: "postgres" }, pg, fs)).toHaveLength(1);
    expect(await pinsFor({}, pg, fs)).toHaveLength(0);
  });
  it("propertyPins.ts serves exactly the held pins — pinned as an allowlist", () => {
    // Server-only, so pinned by text: an unheld read here passed every test
    // (`mokawlon-47`), and a response body cannot tell held from unheld.
    const src = readFileSync(resolve(__dirname, "../data/propertyPins.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    expect(src).toContain("\nconst postgresPins = heldPins(publicReader, places);\n");
    expect(src.match(/\bpostgresPins\b/g)).toHaveLength(2);
    const body = src.match(/export function livePropertyPins\(\): Promise<PropertyPin\[\]> \{([\s\S]*?)\n\}/);
    expect(body?.[1].trim()).toBe("return pinsFor(process.env, postgresPins, () => livePinsCached());");
  });
});

