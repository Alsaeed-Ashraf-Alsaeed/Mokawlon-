// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { listingCardsFromPostgres } from "@/lib/data/listingCardsPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { PAGE_SIZE, categoryKeys } from "@/lib/models/marketplaceBoard";
import { LISTING_GROUPS } from "@/lib/generated/listingSchema";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE POSTGRES MARKETPLACE BOARD AS THE WEBSITE BUILDS IT (6a): which filters reach core's
 * H1, translated. Core's own SQL is held by `backend/api/test/listings.test.ts` and against
 * real rows by `listings.db.test.ts`; this is the translation and the shape.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }, { id: 2, name: "الخرج", regionId: 1, isRegion: false }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);

const row = (over: Record<string, unknown> = {}) => ({
  id: "01890a5d-ac96-774b-bcce-b302099b0001", slug: "asmant-riyadh-7h3k9q", title: "أسمنت",
  description: "DESCRIPTION-SENTINEL-6A", category_key: "cement", offer_type: "sale", offer_group: "sale",
  condition: "isNew", brand: "اليمامة", model: null, quantity: "50.000", min_order: "0", unit_key: "طن",
  unit_raw: null, price: "22.00", price_text: "", price_unit: "perUnit", price_negotiable: false,
  vat_included: false, city_id: 2, region_id: 1, district_id: null, district_raw: "DISTRICT-SENTINEL",
  delivery_scope: "region", delivery_available: true, deal_status: "available", cover_image: null,
  posted_at: new Date("2026-03-04T09:00:00Z"), sort_key: "2026-03-04 09:00:00.123456+00", ...over,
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

/** The statement's own WHERE, between the view and the ORDER BY (the cover subquery has its own). */
const whereOf = (sql: string) => sql.slice(sql.indexOf("FROM listings_live l"), sql.lastIndexOf("ORDER BY"));

const multi = LISTING_GROUPS.map((g) => g.key).find((k) => categoryKeys(k).length > 10)
  ?? LISTING_GROUPS.map((g) => g.key).find((k) => categoryKeys(k).length > 1)!;
const single = LISTING_GROUPS.map((g) => g.key).find((k) => categoryKeys(k).length === 1);

describe("the marketplace filters reach core translated", () => {
  it("THE BOARD AS THE PAGE CALLS IT — every window null, nothing chosen — is an unfiltered board", async () => {
    const { db, seen } = fakeDb([]);
    await listingCardsFromPostgres(db, places, {
      offerGroup: "sale", place: undefined, district: undefined, category: undefined, condition: undefined,
      brand: undefined, deliveryOnly: false, qtyMin: null, priceMin: null, priceMax: null, postedAfter: null,
      sort: "newest", cursor: null,
    });
    expect(whereOf(seen[0].sql)).toContain("l.offer_group = $1");
    expect(whereOf(seen[0].sql)).not.toMatch(/false|price|quantity|category|condition|brand|delivery|posted_at >/);
    expect(seen[0].params).toEqual(["sale", PAGE_SIZE + 1]);
  });

  it("a region, a city, a district — and A PLACE THAT RESOLVES TO NOTHING IS NO QUERY", async () => {
    const region = fakeDb([]);
    await listingCardsFromPostgres(region.db, places, { place: "الرياض" });
    expect(whereOf(region.seen[0].sql)).toContain("l.region_id = $");
    const district = fakeDb([]);
    await listingCardsFromPostgres(district.db, places, { place: "الرياض", district: "العليا" });
    expect(whereOf(district.seen[0].sql)).toContain("l.district_id = $");
    expect(district.seen[0].params).toContain(7);
    const nowhere = fakeDb([row()]);
    expect(await listingCardsFromPostgres(nowhere.db, places, { place: "أتلانتس" })).toEqual({ cards: [], nextCursor: null });
    expect(nowhere.seen).toHaveLength(0);
  });

  it("a group is ANY over EVERY leaf — not Firestore's first ten; a one-leaf group is equality", async () => {
    const g = fakeDb([]);
    await listingCardsFromPostgres(g.db, places, { category: multi });
    expect(whereOf(g.seen[0].sql)).toMatch(/l\.category_key = ANY\(\$\d::text\[\]\)/);
    expect(g.seen[0].params).toContainEqual(categoryKeys(multi));
    if (single) {
      const one = fakeDb([]);
      await listingCardsFromPostgres(one.db, places, { category: single });
      expect(whereOf(one.seen[0].sql)).toMatch(/l\.category_key = \$\d/);
      expect(whereOf(one.seen[0].sql)).not.toContain("ANY");
    }
  });

  it("CONDITION 'new' IS ASKED AS 'isNew' — the label, since 'new' is an invalid enum input", async () => {
    for (const [wire, label] of [["new", "isNew"], ["likeNew", "likeNew"], ["scrap", "scrap"]] as const) {
      const { db, seen } = fakeDb([]);
      await listingCardsFromPostgres(db, places, { condition: wire });
      expect(whereOf(seen[0].sql)).toMatch(/l\.condition = \$\d/);
      expect(seen[0].params).toContain(label);
      expect(seen[0].params).not.toContain(wire === "new" ? "new" : "__none__");
    }
    const none = fakeDb([]);
    await listingCardsFromPostgres(none.db, places, { condition: "" });
    expect(whereOf(none.seen[0].sql)).not.toContain("condition");
  });

  it("brand, delivery, quantity, the price window and a date, each bound; a blank brand filters nothing", async () => {
    const { db, seen } = fakeDb([]);
    await listingCardsFromPostgres(db, places, {
      brand: "  كاتربيلر ", deliveryOnly: true, qtyMin: 10, priceMin: 100, priceMax: 900, postedAfter: "2026-09-10",
    });
    const where = whereOf(seen[0].sql);
    // The brand from its first letters (0478; the owner, 17 Nov 2026: the goods drawer's brand field searches the server):
    // `^@` on the stored fold, never an equality, and still behind `l.brand <> ''`, which the partial index needs.
    for (const bit of ["l.brand <> '' AND l.brand_folded ^@ ar_fold(", "l.delivery_available", "nullif(l.quantity, 0) >= $", "l.price >= $", "l.price <= $", "l.posted_at > $"]) {
      expect(where).toContain(bit);
    }
    expect(seen[0].params).toEqual(expect.arrayContaining(["كاتربيلر", 10, 100, 900, "2026-09-10T00:00:00+03:00"]));
    const blank = fakeDb([]);
    await listingCardsFromPostgres(blank.db, places, { brand: "   " });
    expect(whereOf(blank.seen[0].sql)).not.toContain("brand");
  });

  it("A FIRESTORE CURSOR RESTARTS AT PAGE ONE; any other failure is thrown, never page one again", async () => {
    const stale = fakeDb([row()]);
    const page = await listingCardsFromPostgres(stale.db, places, { cursor: "2026-07-15 19:33:53.661033" });
    expect(stale.seen).toHaveLength(1);
    expect(page.cards).toHaveLength(1);
    const minted = encodeCursor("newest", "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099b0001");
    const down = fakeDb([row()], new Error("ECONNRESET"));
    await expect(listingCardsFromPostgres(down.db, places, { cursor: minted })).rejects.toThrow("ECONNRESET");
    expect(down.seen).toHaveLength(1);
  });

  it("each card is the card, with the city name resolved and nothing core withholds from a card", async () => {
    const { db } = fakeDb([row()]);
    const { cards } = await listingCardsFromPostgres(db, places, {});
    expect(cards[0].city).toBe("الخرج");
    expect(cards[0].condition).toBe("new");
    expect(cards[0].href).toBe("/marketplace/asmant-riyadh-7h3k9q");
    expect(JSON.stringify(cards)).not.toContain("SENTINEL");
  });
});
