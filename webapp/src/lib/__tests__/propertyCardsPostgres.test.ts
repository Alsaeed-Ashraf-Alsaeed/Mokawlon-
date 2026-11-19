// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { cardsFromPostgres } from "@/lib/data/propertyCardsPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { PAGE_SIZE, typeKeys } from "@/lib/models/propertyBoard";
import { cardOfferLabel } from "@/lib/models/property";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE POSTGRES BOARD AS THE WEBSITE BUILDS IT: which filters reach core's G1, and that
 * what comes back is a card and nothing more. Core's own SQL is held by
 * `backend/api/test/properties.test.ts` and against real rows by
 * `properties.db.test.ts`; this is the translation and the shape.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }, { id: 2, name: "الخرج", regionId: 1, isRegion: false }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);

// Sentinels on what core's card carries and a website card must not.
const DESCRIPTION = "DESCRIPTION-SENTINEL-5D";
const row = (over: Record<string, unknown> = {}) => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع",
  description: DESCRIPTION, property_type: "villa", offer_type: "sale", offer_group: "sale",
  advertiser_role: "owner", city_id: 1, region_id: 1, district_id: 7, district_raw: "RAW-DISTRICT-SENTINEL",
  area: "400.00", price: "2500000.00", price_negotiable: true, deal_status: "reserved",
  ad_license_number: "7200012345", cover_image: "https://firebasestorage.googleapis.com/v0/b/x/o/a.webp",
  posted_at: new Date("2026-03-04T09:00:00Z"), rooms: 3, bedrooms: null, bathrooms: 2, floors: null,
  sort_key: "2026-03-04 09:00:00.123456+00",
  ...over,
});

function fakeDb(rows: Record<string, unknown>[], failFirstWith?: Error) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  let calls = 0;
  return {
    seen,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        seen.push({ sql, params });
        if (failFirstWith && calls++ === 0) throw failFirstWith;
        return { rows };
      },
    },
  };
}

// The card's public surface, written out as property-card.test.ts writes it. Editing
// it changes what the product publishes.
const CARD_KEYS = [
  "adLicenseNumber", "area", "bathrooms", "bedrooms", "city", "coverImage", "dealStatus",
  "district", "floors", "href", "offerGroup", "offerType", "price", "propertyType", "rooms", "title",
];

describe("the board's filters reach core translated", () => {
  it("a place, a district, a group of types, a date and a threshold, each bound", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      offerGroup: "rent", place: "الرياض", district: "العليا", type: "residential",
      postedAfter: "2026-09-10", rooms: 3,
    });
    expect(seen).toHaveLength(1);
    const { sql, params } = seen[0];
    expect(sql).toContain("p.district_id = $");
    expect(sql).not.toContain("p.region_id = $");
    expect(params).toContain(7);
    expect(params).toContainEqual(typeKeys("residential"));
    expect(typeKeys("residential").length).toBeGreaterThan(1);
    expect(params).toContain("2026-09-10T00:00:00+03:00");
    expect(params).toContain("rent");
    expect(params).toContain(3);
  });

  it("a region is the whole region; a city is that city", async () => {
    const region = fakeDb([]);
    await cardsFromPostgres(region.db, places, { place: "الرياض" });
    expect(region.seen[0].sql).toContain("p.region_id = $");
    const city = fakeDb([]);
    await cardsFromPostgres(city.db, places, { place: "الخرج" });
    expect(city.seen[0].sql).toContain("p.city_id = $");
  });

  it("A PLACE THAT RESOLVES TO NOTHING IS AN EMPTY BOARD AND NO QUERY — never an unfiltered one", async () => {
    const { db, seen } = fakeDb([row()]);
    expect(await cardsFromPostgres(db, places, { place: "أتلانتس" })).toEqual({ cards: [], nextCursor: null });
    expect(seen).toHaveLength(0);
  });

  /** The statement's own WHERE, between the view and the ORDER BY. */
  const whereOf = (sql: string) => sql.slice(sql.indexOf("FROM properties_live p"), sql.lastIndexOf("ORDER BY"));

  it("THE BOARD AS THE PAGES CALL IT — every range null, no type — is an unfiltered board", async () => {
    // What the board page passes when nothing is chosen: null for each range (`posInt`),
    // no type. A null reaching core as a value is `p.price >= NULL`, and an empty type
    // list is `WHERE false` — both an empty board, and both survived every test
    // before (`mokawlon-47`).
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      offerGroup: "sale", place: undefined, district: undefined, type: undefined, postedAfter: null,
      sort: "newest", priceMin: null, priceMax: null, areaMin: null, areaMax: null, rooms: null, baths: null,
      cursor: null,
    });
    const where = whereOf(seen[0].sql);
    expect(where).toContain("p.offer_group = $1");
    expect(where).not.toMatch(/false|price|area|rooms|bathrooms|property_type|posted_at >/);
    expect(seen[0].params).not.toContain(null);
    // The offer group and the LIMIT, nothing else.
    expect(seen[0].params).toEqual(["sale", PAGE_SIZE + 1]);
  });

  it("an unknown type filters nothing, as on Firestore", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, { type: "no-such-type" });
    expect(whereOf(seen[0].sql)).not.toMatch(/property_type|false/);
  });

  it("one type is equality, which the board's type index serves; a group is ANY", async () => {
    const one = fakeDb([]);
    await cardsFromPostgres(one.db, places, { type: "villa" });
    expect(whereOf(one.seen[0].sql)).toMatch(/p\.property_type = \$\d/);
    expect(whereOf(one.seen[0].sql)).not.toContain("ANY");
    const group = fakeDb([]);
    await cardsFromPostgres(group.db, places, { type: "residential" });
    expect(whereOf(group.seen[0].sql)).toContain("ANY(");
  });

  it("a page is the board's page size unless a caller asks for another", async () => {
    const board = fakeDb([]);
    await cardsFromPostgres(board.db, places, {});
    expect(board.seen[0].params.at(-1)).toBe(PAGE_SIZE + 1);
    const city = fakeDb([]);
    await cardsFromPostgres(city.db, places, { limit: 24 });
    expect(city.seen[0].params.at(-1)).toBe(25);
  });

  it("a database failure is thrown, never answered with page one", async () => {
    const { db, seen } = fakeDb([row()], new Error("connection lost"));
    await expect(cardsFromPostgres(db, places, {
      cursor: encodeCursor("newest", "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099a9001"),
    })).rejects.toThrow("connection lost");
    expect(seen).toHaveLength(1);
  });

  it("a cursor core did not mint restarts at the first page", async () => {
    const { db, seen } = fakeDb([row()]);
    const page = await cardsFromPostgres(db, places, { cursor: "2026-07-15 19:33:53" });
    expect(page.cards).toHaveLength(1);
    expect(seen.every((s) => !s.sql.includes("(p.posted_at, p.id) <"))).toBe(true);
  });

  it("CONTROL: a cursor core did mint is used", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      cursor: encodeCursor("newest", "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099a9001"),
    });
    expect(seen[0].sql).toContain("(p.posted_at, p.id) <");
  });
});

describe("what comes back is a card, and nothing more", () => {
  it("exactly the contract's keys", async () => {
    const { db } = fakeDb([row()]);
    const { cards } = await cardsFromPostgres(db, places, {});
    expect(Object.keys(cards[0]).sort()).toEqual(CARD_KEYS);
  });

  it("no description, advertiser role or typed district when a catalogue district exists", async () => {
    const { db } = fakeDb([row()]);
    const text = JSON.stringify((await cardsFromPostgres(db, places, {})).cards);
    expect(text).not.toContain(DESCRIPTION);
    expect(text).not.toContain("RAW-DISTRICT-SENTINEL");
    expect(text).not.toContain("owner");
  });

  it("a card with no offer group has no offer chip — never «للبيع»", async () => {
    const { db } = fakeDb([row({ offer_group: null, offer_type: null })]);
    const [card] = (await cardsFromPostgres(db, places, {})).cards;
    expect(cardOfferLabel(card)).toBeNull();
    // CONTROL: a card that has one does.
    const { db: db2 } = fakeDb([row()]);
    expect(cardOfferLabel((await cardsFromPostgres(db2, places, {})).cards[0])).not.toBeNull();
  });

  it("the link falls back to the id and is encoded; zero, blank and unknown are null — but an unknown deal is «متاح»", async () => {
    const { db } = fakeDb([row({
      slug: null, price: "0", cover_image: "", property_type: "", offer_type: "", deal_status: "sold",
    })]);
    const [card] = (await cardsFromPostgres(db, places, {})).cards;
    expect(card.href).toBe("/properties/01890a5d-ac96-774b-bcce-b302099a9001");
    // The deal as the app's `_dealStatusFrom` reads it (property_model.dart): a word it does not know is «متاح».
    expect(card).toMatchObject({ price: null, coverImage: null, propertyType: null, offerType: null, dealStatus: "available" });
    const { db: db2 } = fakeDb([row({ slug: "فيلا للبيع/الرياض" })]);
    expect((await cardsFromPostgres(db2, places, {})).cards[0].href)
      .toBe(`/properties/${encodeURIComponent("فيلا للبيع/الرياض")}`);
  });

  it("the names, the slug link, and absence as null — never an invented value", async () => {
    const { db } = fakeDb([row({ offer_group: "bogus", deal_status: null, price: null, area: "0", ad_license_number: "" })]);
    const [card] = (await cardsFromPostgres(db, places, {})).cards;
    // Absent, the deal is «متاح»: the app's API build fills it so (properties_api.dart's `a['dealStatus'] ?? 'available'`).
    expect(card).toMatchObject({
      href: "/properties/villa-sale-riyadh-7h3k9q", city: "الرياض", district: "العليا",
      offerGroup: null, dealStatus: "available", price: null, area: null, adLicenseNumber: null,
      rooms: 3, bathrooms: 2,
    });
  });
});
