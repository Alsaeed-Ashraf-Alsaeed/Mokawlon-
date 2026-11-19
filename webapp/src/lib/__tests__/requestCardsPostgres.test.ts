// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { requestCardsFromPostgres } from "@/lib/data/requestCardsPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE POSTGRES REQUESTS BOARD AS THE WEBSITE BUILDS IT (7a): which filters reach core's D1,
 * translated, and that what comes back is a card and nothing more. Core's SQL is held by
 * backend/api's D1 tests.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }, { id: 2, name: "الخرج", regionId: 1, isRegion: false }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);
const trades = makeTrades(async () => [{ id: 7, label: "سباك" }, { id: 9, label: "كهربائي" }]);

const row = (over: Record<string, unknown> = {}) => ({
  id: "01890a5d-ac96-774b-bcce-b302099c0001", slug: "sabaka-alkharj-7h3k9q", details: "ترميم دورة مياه",
  city_id: 2, region_id: 1, district_id: null, project_type_key: "renovation",
  contract_scope: "supplyAndInstall", budget_min: "5000", budget_max: "9000", is_urgent: false,
  applications_count: 2, published_at: new Date("2026-03-04T09:00:00Z"), views: 11,
  trades: [9, 7], photo_count: "3", sort_key: "2026-03-04 09:00:00.123456+00", ...over,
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

/** The board's own WHERE, between the view and the ORDER BY: the card's aggregates have their own. */
const whereOf = (sql: string) => sql.slice(sql.indexOf("FROM request_board b"), sql.lastIndexOf("ORDER BY"));

describe("the board's filters reach core translated", () => {
  it("THE BOARD AS THE PAGE CALLS IT — nothing chosen — is an unfiltered board", async () => {
    const { db, seen } = fakeDb([]);
    await requestCardsFromPostgres(db, places, trades, {
      service: null, location: null, status: "open", postedAfter: null, cursor: null,
    });
    // No filter: the one clause every board carries is the caller's own blocks (H5-0b-1), keyed on
    // `app_account_id()` — which the website, reading as nobody, leaves NULL, so it filters nothing.
    const where = whereOf(seen[0].sql);
    expect(where.slice(where.search(/\bWHERE\b/)).replace(/\s+/g, " ").trim())
      .toBe("WHERE NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = b.customer_id)");
    expect(seen[0].params).toEqual([16]);   // DEFAULT_LIMIT + 1
  });

  it("a city, a region and a trade, each bound", async () => {
    const city = fakeDb([]);
    await requestCardsFromPostgres(city.db, places, trades, { location: "الخرج" });
    expect(whereOf(city.seen[0].sql)).toContain("b.city_id = $");
    expect(city.seen[0].params).toContain(2);
    const region = fakeDb([]);
    await requestCardsFromPostgres(region.db, places, trades, { location: "الرياض" });
    expect(whereOf(region.seen[0].sql)).toContain("b.region_id = $");
    const trade = fakeDb([]);
    await requestCardsFromPostgres(trade.db, places, trades, { service: "سباك" });
    expect(whereOf(trade.seen[0].sql)).toContain("EXISTS (SELECT 1 FROM request_trades");
    expect(trade.seen[0].params).toContain(7);
  });

  it("A PLACE OR A TRADE THAT RESOLVES TO NOTHING IS AN EMPTY BOARD AND NO QUERY", async () => {
    const place = fakeDb([row()]);
    expect(await requestCardsFromPostgres(place.db, places, trades, { location: "أتلانتس" }))
      .toEqual({ cards: [], nextCursor: null });
    expect(place.seen).toHaveLength(0);
    const trade = fakeDb([row()]);
    expect(await requestCardsFromPostgres(trade.db, places, trades, { service: "نجار فضائي" }))
      .toEqual({ cards: [], nextCursor: null });
    expect(trade.seen).toHaveLength(0);
  });

  it("«الكل» is no place filter, as on the Firestore board", async () => {
    const { db, seen } = fakeDb([]);
    await requestCardsFromPostgres(db, places, trades, { location: "الكل" });
    expect(whereOf(seen[0].sql)).not.toMatch(/city_id|region_id/);
  });

  it("a posted-after date becomes Riyadh midnight", async () => {
    const { db, seen } = fakeDb([]);
    await requestCardsFromPostgres(db, places, trades, { postedAfter: "2026-09-10" });
    expect(whereOf(seen[0].sql)).toContain("b.published_at > $");
    expect(seen[0].params).toContain("2026-09-10T00:00:00+03:00");
  });

  it("A FIRESTORE CURSOR RESTARTS AT PAGE ONE; any other failure is thrown", async () => {
    const stale = fakeDb([row()]);
    const page = await requestCardsFromPostgres(stale.db, places, trades, { cursor: "2026-07-15 19:33:53.661033" });
    expect(stale.seen).toHaveLength(1);
    expect(page.cards).toHaveLength(1);
    const minted = encodeCursor(null, "2026-03-04 09:00:00.123456+00", "01890a5d-ac96-774b-bcce-b302099c0001");
    const down = fakeDb([row()], new Error("ECONNRESET"));
    await expect(requestCardsFromPostgres(down.db, places, trades, { cursor: minted })).rejects.toThrow("ECONNRESET");
    expect(down.seen).toHaveLength(1);
  });

  it("THE BOARD NEVER NARROWS BY DISTRICT — it has no district control, and one in the options changes nothing", async () => {
    const { db, seen } = fakeDb([]);
    await requestCardsFromPostgres(db, places, trades,
      { location: "الرياض", district: "العليا" } as Parameters<typeof requestCardsFromPostgres>[3]);
    // The place is the region or the city; `district_id` belongs to the boards that offer
    // the third rung, and reaching for it here would narrow a board whose filter cannot say so.
    expect(whereOf(seen[0].sql)).toContain("b.region_id = $");
    expect(whereOf(seen[0].sql)).not.toContain("district_id");
  });

  it("THE CLOSED TAB (0317): `status: \"closed\"` reads the shown view for the three closed states, each card with its own; every other status is the open board", async () => {
    const closed = fakeDb([row({ status: "inProgress" })]);
    const { cards } = await requestCardsFromPostgres(closed.db, places, trades, { status: "closed" });
    expect(closed.seen[0].sql).toContain("FROM request_shown b");
    expect(closed.seen[0].sql).toContain("b.status IN ('closed', 'inProgress', 'completed')");
    expect(cards[0].status).toBe("inProgress");
    // No other value reaches a tab: a `status=all` link, and any state a hand-edited URL names,
    // is the open board — never a list of pending or rejected requests.
    for (const status of [undefined, "open", "any", "pending", "rejected", "inProgress", "completed"]) {
      const other = fakeDb([]);
      await requestCardsFromPostgres(other.db, places, trades, { status } as Parameters<typeof requestCardsFromPostgres>[3]);
      expect(other.seen[0].sql, String(status)).toContain("FROM request_board b");
      expect(other.seen[0].sql, String(status)).not.toContain("request_shown");
    }
  });

  it("each card is the card: the type's name for the heading, else the trade labels; the scope, the city and the district; the id only as the save key", async () => {
    const { db } = fakeDb([row(), row({ id: "01890a5d-ac96-774b-bcce-b302099c0002", project_type_key: null, district_id: 7, city_id: 1 })]);
    const { cards } = await requestCardsFromPostgres(db, places, trades, {});
    // Design B (ae8844b0): the project type's own name heads the card.
    expect(cards[0].title).toBe("ترميم وتجديد");
    expect(cards[1].title).toBe("كهربائي · سباك");   // the customer's order, not the catalogue's
    expect(cards[0].placeLine).toBe("توريد وتنفيذ · الخرج");
    // The district by its catalogue name (b53a11fa's «الرياض، الملقا»), from the cached catalogue: no read of its own.
    expect(cards[1].placeLine).toBe("توريد وتنفيذ · الرياض، العليا");
    expect(cards[1].trades).toEqual(["كهربائي", "سباك"]);
    expect(cards[0].photoCount).toBe(3);
    expect(cards[0].href).toBe("/requests/sabaka-alkharj-7h3k9q");
    expect(cards.map((c) => c.saveId)).toEqual(["01890a5d-ac96-774b-bcce-b302099c0001", "01890a5d-ac96-774b-bcce-b302099c0002"]);
    expect(JSON.stringify(cards.map((c) => ({ ...c, saveId: null })))).not.toContain("01890a5d");
  });
});
