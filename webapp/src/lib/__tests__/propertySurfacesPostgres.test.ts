// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PINS_HELD_SETS, PINS_TTL_MS, heldPins, pinQueryFor, pinsFor, pinsFromPostgres, sitemapFromPostgres,
  stripFromPostgres,
} from "@/lib/data/propertySurfacesPostgres";
import { boardQueryFor } from "@/lib/data/propertyCardsPostgres";
import { boardFilters, boardOptions, type BoardFilters } from "@/lib/models/boardFilters";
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
    const { pins: [pin], truncated } = await pinsFromPostgres(db([pinRow]), places);
    expect(pin).toEqual({
      id: "villa-riyadh-7h3k9q", lat: 24.71, lng: 46.67, title: "فيلا للبيع",
      price: "على السوم", amount: null, priceUnit: "", offer: "للإيجار", type: "فيلا", city: "الرياض", district: "العليا",
      thumb: "/brand/default.png", offerGroup: "rent",
    });
    expect(truncated).toBe(false);
  });
  it("carry the price as a number beside its label, for the map's price orders", async () => {
    const { pins: [pin] } = await pinsFromPostgres(db([{ ...pinRow, price: "2500000" }]), places);
    expect(pin).toMatchObject({ price: "2,500,000", amount: 2500000, priceUnit: "ريال" });
  });
  it("a pin with no offer group and no offer type has no offer — never «للبيع»", async () => {
    const { pins: [pin] } = await pinsFromPostgres(db([{ ...pinRow, offer_group: null, offer_type: null }]), places);
    expect(pin.offer).toBe("");
    expect(pin.offerGroup).toBe("");
  });
  it("a typed district shows on the pin when no catalogue district was chosen, as on the card", async () => {
    const { pins: [pin] } = await pinsFromPostgres(db([{ ...pinRow, district_id: null, district_raw: "حي النرجس" }]), places);
    expect(pin.district).toBe("حي النرجس");
  });
  it("a pin with no slug still links, by id", async () => {
    const { pins: [pin] } = await pinsFromPostgres(db([{ ...pinRow, slug: null }]), places);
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

describe("the map's pins ask the board's question (3eb0ef22)", () => {
  // The G3 call's bound values, in property_map_pins's order (core's property-pins.ts).
  const ARGS = ["offerGroup", "type", "types", "city", "region", "district", "priceMin", "priceMax", "areaMin",
    "areaMax", "postedAfter", "rooms", "baths", "west", "south", "east", "north", "limit"];
  const callOf = async (f: BoardFilters) => {
    const { db: d, params } = spy([]);
    await pinsFromPostgres(d, places, f);
    return params.length ? Object.fromEntries(ARGS.map((k, i) => [k, params[0][i]])) : null;
  };

  it("the board's G1 query, field for field, its order and its page aside", async () => {
    const f = boardFilters({
      offerGroup: "rent", city: "الرياض", district: "العليا", type: "villa", since: 7, sort: "priceDesc",
      ranges: { priceMin: 1000, priceMax: 9000, areaMin: 120, areaMax: 600, rooms: 3, baths: 2 },
    });
    const board = await boardQueryFor(places, boardOptions(f));
    const pins = await pinQueryFor(places, f);
    const { sort, limit, ...narrowing } = board!;
    expect(sort).toBe("priceDesc");
    expect(limit).toBeGreaterThan(0);
    expect(pins).toEqual(narrowing);
    expect(pins).toMatchObject({ offerGroup: "rent", district: 7, type: "villa", priceMin: 1000, priceMax: 9000,
      areaMin: 120, areaMax: 600, rooms: 3, baths: 2 });
    expect(pins!.postedAfter).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+03:00$/);
  });

  it("reach core bound: a group as its types, a region as a region, the offer always", async () => {
    const call = await callOf(boardFilters({ offerGroup: "sale", city: "الرياض", type: "residential" }));
    expect(call).toMatchObject({ offerGroup: "sale", type: null, region: 1, city: null, district: null, limit: 501 });
    expect(Array.isArray(call!.types) && (call!.types as string[]).includes("villa")).toBe(true);
    expect(await callOf(boardFilters({ offerGroup: "wanted" }))).toMatchObject({ offerGroup: "wanted", region: null,
      types: null, priceMin: null, postedAfter: null, west: null });
  });

  it("a place the catalogue does not know is no pins, and no query", async () => {
    expect(await callOf(boardFilters({ city: "أتلانتس" }))).toBeNull();
    expect(await pinsFromPostgres(db([pinRow]), places, boardFilters({ city: "أتلانتس" })))
      .toEqual({ pins: [], truncated: false });
  });

  it("say when the cap was reached", async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({ ...pinRow, id: `${ID.slice(0, -3)}${String(i).padStart(3, "0")}` }));
    const page = await pinsFromPostgres(db(many), places);
    expect(page.truncated).toBe(true);
    expect(page.pins).toHaveLength(500);
  });
});

describe("the map gets the HELD pins in postgres mode — the call site, not only the helper", () => {
  const counted = () => {
    const seen: unknown[][] = [];
    return { seen, db: { query: async (_sql: string, p: readonly unknown[] = []) => { seen.push([...p]); return { rows: [pinRow] }; } } };
  };

  it("heldPins reads once across repeated map requests under the same filters, whatever the order", async () => {
    const { seen, db: d } = counted();
    const get = heldPins(async () => d, () => places, PINS_TTL_MS, () => 0);
    const f = boardFilters({ offerGroup: "rent" });
    await get(f); await get({ ...f, sort: "oldest" }); await get({ ...f, sort: "priceAsc" });
    expect(seen).toHaveLength(1);
  });

  it("a filter changed is a new read, and an answer is never served for filters it was not read for", async () => {
    const { seen, db: d } = counted();
    const get = heldPins(async () => d, () => places, PINS_TTL_MS, () => 0);
    await get(boardFilters({ offerGroup: "rent" }));
    await get(boardFilters({ offerGroup: "sale" }));
    await get(boardFilters({ offerGroup: "rent", since: 30 }));
    await get(boardFilters({ offerGroup: "rent" }));
    expect(seen.map((p) => p[0])).toEqual(["rent", "sale", "rent"]);
  });

  it("reads a set again after the window, and lets the set asked longest ago go past the bound", async () => {
    let clock = 0;
    const { seen, db: d } = counted();
    const get = heldPins(async () => d, () => places, PINS_TTL_MS, () => clock, 2);
    const a = boardFilters({ offerGroup: "rent" }), b = boardFilters({ offerGroup: "sale" }), c = boardFilters({ offerGroup: "other" });
    await get(a); await get(b); await get(a);
    expect(seen).toHaveLength(2);
    await get(c); // b was asked longest ago: it goes
    await get(a);
    expect(seen).toHaveLength(3);
    await get(b);
    expect(seen).toHaveLength(4);
    clock = PINS_TTL_MS;
    await get(b);
    expect(seen).toHaveLength(5);
    expect(PINS_HELD_SETS).toBeGreaterThan(1);
  });

  it("pinsFor chooses by mode, with the filters", async () => {
    const pg = async (f: BoardFilters) => ({ pins: [{ id: f.offerGroup } as never], truncated: false });
    const fs = async () => ({ pins: [], truncated: false });
    expect((await pinsFor({ MOKAWLON_PUBLIC_READS: "postgres" }, pg, fs, boardFilters({ offerGroup: "rent" }))).pins)
      .toEqual([{ id: "rent" }]);
    expect((await pinsFor({}, pg, fs, boardFilters())).pins).toHaveLength(0);
  });
  it("propertyPins.ts serves exactly the held pins — pinned as an allowlist", () => {
    // Server-only, so pinned by text: an unheld read here passed every test
    // (`mokawlon-47`), and a response body cannot tell held from unheld.
    const src = readFileSync(resolve(__dirname, "../data/propertyPins.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    expect(src).toContain("\nconst postgresPins = heldPins(publicReader, places);\n");
    expect(src.match(/\bpostgresPins\b/g)).toHaveLength(2);
    const body = src.match(/export function livePropertyPins\(f: BoardFilters\): Promise<PinsPage> \{([\s\S]*?)\n\}/);
    expect(body?.[1].trim()).toBe("return pinsFor(process.env, postgresPins, firestorePins, f);");
  });
});

