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
 * THE POSTGRES BOARD AS THE WEBSITE BUILDS IT: which filters reach core's G1 — through
 * `propertyBoardPage`, as the API's route reads it — and that what comes back is a card
 * and nothing more. What the function does with the arguments is held by
 * `backend/api/test/properties.test.ts` and against real rows by
 * `property-board-page.db.test.ts`; this is the translation and the shape.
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

/**
 * The arguments of the one statement the board sends, by name: `p_x => $n` in the text, its value at $n. The board reads
 * through `property_board_page` (0493), whose statement takes VALUES only, so what the board asks for is these.
 */
function argsOf(call: { sql: string; params: readonly unknown[] }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const m of call.sql.matchAll(/\b(p_[a-z_]+) => \$(\d+)/g)) out[m[1]] = call.params[Number(m[2]) - 1];
  return out;
}

/** The function's nineteen arguments (core's `propertyBoardPage`, 0493), each named once. */
const ARGS = ["p_offer_group", "p_type", "p_types", "p_city", "p_region", "p_district", "p_price_min", "p_price_max",
  "p_area_min", "p_area_max", "p_posted_after", "p_rooms", "p_baths", "p_floors", "p_spec", "p_sort", "p_cursor_key",
  "p_cursor_id", "p_limit"];

/** The arguments a board with nothing chosen sends: the offer group, the order and one card more than a page. */
const NOTHING_CHOSEN = Object.fromEntries(ARGS.map((a) => [a, null]));

describe("the board reads its page as the app's board does: through property_board_page (0493)", () => {
  it("one statement, the definer's, never listProperties' own under row security", async () => {
    // Under row security a price bound, a type's own question and a number range ran after the policy and never as an
    // index condition (0493, 0502: 93,232 buffers against 417 for villas for rent on a 10 m street).
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, { type: "villa", priceMin: 100000 });
    expect(seen).toHaveLength(1);
    expect(seen[0].sql).toMatch(/FROM property_board_page\(/);
    expect(seen[0].sql).not.toMatch(/properties_live|FROM properties\b/);
  });

  it("values only: the text is the same whatever is asked, and every value has its own named argument", async () => {
    const empty = fakeDb([]);
    await cardsFromPostgres(empty.db, places, {});
    const full = fakeDb([]);
    await cardsFromPostgres(full.db, places, {
      offerGroup: "rent", place: "الخرج", type: "villa", postedAfter: "2026-09-10", sort: "priceAsc", priceMin: 1,
      priceMax: 2, areaMin: 3, areaMax: 4, rooms: 5, baths: 6, floors: 2, limit: 9,
      cursor: encodeCursor("priceAsc", "10.00", "01890a5d-ac96-774b-bcce-b302099a9001"),
    });
    expect(full.seen[0].sql).toBe(empty.seen[0].sql);
    expect(Object.keys(argsOf(empty.seen[0])).sort()).toEqual([...ARGS].sort());
    expect(empty.seen[0].params).toHaveLength(ARGS.length);
  });
});

describe("the board's filters reach core translated", () => {
  it("a place, a district, a group of types, a date and a threshold, each at its own argument", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      offerGroup: "rent", place: "الرياض", district: "العليا", type: "residential",
      postedAfter: "2026-09-10", rooms: 3,
    });
    expect(seen).toHaveLength(1);
    expect(typeKeys("residential").length).toBeGreaterThan(1);
    expect(argsOf(seen[0])).toEqual({
      ...NOTHING_CHOSEN,
      p_offer_group: "rent", p_district: 7, p_types: typeKeys("residential"),
      p_posted_after: "2026-09-10T00:00:00+03:00", p_rooms: 3, p_sort: "newest", p_limit: PAGE_SIZE + 1,
    });
  });

  it("a region is the whole region; a city is that city", async () => {
    const region = fakeDb([]);
    await cardsFromPostgres(region.db, places, { place: "الرياض" });
    expect(argsOf(region.seen[0])).toMatchObject({ p_region: 1, p_city: null, p_district: null });
    const city = fakeDb([]);
    await cardsFromPostgres(city.db, places, { place: "الخرج" });
    expect(argsOf(city.seen[0])).toMatchObject({ p_city: 2, p_region: null, p_district: null });
  });

  it("A PLACE THAT RESOLVES TO NOTHING IS AN EMPTY BOARD AND NO QUERY — never an unfiltered one", async () => {
    const { db, seen } = fakeDb([row()]);
    expect(await cardsFromPostgres(db, places, { place: "أتلانتس" })).toEqual({ cards: [], nextCursor: null });
    expect(seen).toHaveLength(0);
  });

  it("THE BOARD AS THE PAGES CALL IT — every range null, no type — is an unfiltered board", async () => {
    // What the board page passes when nothing is chosen: null for each range (`posInt`), no type. There a NULL is «no
    // such filter», and the dangers are a value standing in for it — a 0 bound, or an empty type list, which matches
    // nothing (`mokawlon-47`: both an empty board, and both survived every test before).
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      offerGroup: "sale", place: undefined, district: undefined, type: undefined, postedAfter: null,
      sort: "newest", priceMin: null, priceMax: null, areaMin: null, areaMax: null, rooms: null, baths: null,
      cursor: null,
    });
    // The offer group, the order and the LIMIT, nothing else.
    expect(argsOf(seen[0])).toEqual({ ...NOTHING_CHOSEN, p_offer_group: "sale", p_sort: "newest", p_limit: PAGE_SIZE + 1 });
  });

  it("an unknown type filters nothing, as on Firestore", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, { type: "no-such-type" });
    expect(argsOf(seen[0])).toMatchObject({ p_type: null, p_types: null });
  });

  it("one type is equality, which the board's type index serves; a group is the list", async () => {
    const one = fakeDb([]);
    await cardsFromPostgres(one.db, places, { type: "villa" });
    expect(argsOf(one.seen[0])).toMatchObject({ p_type: "villa", p_types: null });
    const group = fakeDb([]);
    await cardsFromPostgres(group.db, places, { type: "residential" });
    expect(argsOf(group.seen[0])).toMatchObject({ p_type: null, p_types: typeKeys("residential") });
  });

  it("the ranges and the order reach their own arguments, as the drawer set them", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      sort: "priceDesc", priceMin: 100000, priceMax: 900000, areaMin: 200, areaMax: 600, baths: 2,
    });
    expect(argsOf(seen[0])).toMatchObject({
      p_sort: "priceDesc", p_price_min: 100000, p_price_max: 900000, p_area_min: 200, p_area_max: 600, p_baths: 2,
      p_rooms: null,
    });
  });

  it("a page is the board's page size unless a caller asks for another", async () => {
    const board = fakeDb([]);
    await cardsFromPostgres(board.db, places, {});
    expect(argsOf(board.seen[0]).p_limit).toBe(PAGE_SIZE + 1);
    const city = fakeDb([]);
    await cardsFromPostgres(city.db, places, { limit: 24 });
    expect(argsOf(city.seen[0]).p_limit).toBe(25);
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
    // Refused before anything is asked, then the first page: one statement, with no cursor in it.
    expect(seen).toHaveLength(1);
    expect(argsOf(seen[0])).toMatchObject({ p_cursor_key: null, p_cursor_id: null });
  });

  it("CONTROL: a cursor core did mint is used", async () => {
    const { db, seen } = fakeDb([]);
    await cardsFromPostgres(db, places, {
      cursor: encodeCursor("newest", "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099a9001"),
    });
    expect(argsOf(seen[0])).toMatchObject({
      p_cursor_key: "2026-03-04 09:00:00.123456+00", p_cursor_id: "01890a5d-ac96-774b-bcce-b302099a9001",
    });
  });

  it("the next page's cursor is minted from the row past the page, and a page with none has no next", async () => {
    // One card more than asked for says a next page exists; its cursor is the LAST card's, from its raw sort key.
    const { db } = fakeDb([row(), row({ id: "01890a5d-ac96-774b-bcce-b302099a9002" })]);
    const page = await cardsFromPostgres(db, places, { limit: 1 });
    expect(page.cards).toHaveLength(1);
    expect(page.nextCursor).toBe(encodeCursor("newest", "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099a9001"));
    const last = fakeDb([row()]);
    expect((await cardsFromPostgres(last.db, places, { limit: 1 })).nextCursor).toBeNull();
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
