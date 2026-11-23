// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { contractorCardsFromPostgres, endsTheList, restartedAtPageOne } from "@/lib/data/contractorCardsPostgres";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE POSTGRES DIRECTORY AS THE WEBSITE BUILDS IT (8a): which filters reach core's C1,
 * translated. Core's SQL is held by backend/api's C1 tests.
 */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }, { id: 2, name: "الخرج", regionId: 1, isRegion: false }],
  districts: [],
};
const places = makePlaces(async () => CAT);
const trades = makeTrades(async () => [{ id: 7, label: "سباك" }, { id: 9, label: "كهربائي" }]);

const row = (over: Record<string, unknown> = {}) => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k", name: "مؤسسة البناء",
  image_url: "", about_me: "ABOUT-SENTINEL", city_id: 2, region_id: 1, verification_status: "verified",
  is_available: true, rating_count: 4, rating_avg: "4.5", avg_response_minutes: "42.5",
  created_at: new Date("2025-01-02T03:04:05Z"), trades: [9, 7], portfolio_count: "3",
  sort_key: "2025-01-02 03:04:05.123456+00", ...over,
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

/** The directory's own WHERE, between the view and the ORDER BY: the card's aggregates have their own. */
const BLOCKS = "NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = d.id)";
const whereOf = (sql: string) => sql.slice(sql.indexOf("FROM contractor_directory d"), sql.lastIndexOf("ORDER BY"));

describe("the directory's filters reach core translated", () => {
  it("THE BOARD AS THE PAGE CALLS IT — nothing chosen — is the newest board, its two standing clauses the caller's blocks and the public set", async () => {
    const { db, seen } = fakeDb([]);
    await contractorCardsFromPostgres(db, places, trades, {
      service: null, location: null, byRating: false, verifiedOnly: false, minRating: null, joinedAfter: null, cursor: null,
    });
    // core leaves out a contractor the caller blocked (W-8b), and states the public set (0338), which row security alone
    // stated while every reader was nobody. The site reads as a guest: its blocks are none, and the public set is its own.
    expect(whereOf(seen[0].sql).replace(/\s+/g, " ").trim()).toBe(`FROM contractor_directory d WHERE ${BLOCKS} AND d.owner_visible`);
    expect(seen[0].sql).toContain("ORDER BY d.created_at DESC");
    expect(seen[0].params).toEqual([16]);
  });

  it("a city, a region and a trade, each bound", async () => {
    const city = fakeDb([]);
    await contractorCardsFromPostgres(city.db, places, trades, { location: "الخرج" });
    expect(whereOf(city.seen[0].sql)).toContain("d.city_id = $");
    const region = fakeDb([]);
    await contractorCardsFromPostgres(region.db, places, trades, { location: "الرياض" });
    expect(whereOf(region.seen[0].sql)).toContain("d.region_id = $");
    const trade = fakeDb([]);
    await contractorCardsFromPostgres(trade.db, places, trades, { service: "سباك" });
    expect(whereOf(trade.seen[0].sql)).toContain("FROM contractor_trades t WHERE t.account_id = d.id AND t.trade_id = $");
    expect(trade.seen[0].params).toContain(7);
  });

  it("A PLACE OR A TRADE THAT RESOLVES TO NOTHING IS AN EMPTY BOARD AND NO QUERY", async () => {
    for (const opts of [{ location: "أتلانتس" }, { service: "نجار فضائي" }]) {
      const { db, seen } = fakeDb([row()]);
      expect(await contractorCardsFromPostgres(db, places, trades, opts)).toEqual({ cards: [], nextCursor: null, restarted: false });
      expect(seen).toHaveLength(0);
    }
  });

  it("the rating order, a rating floor that FORCES it, and «موثق فقط»", async () => {
    // The order is the FAIR score of the overall (0456; the owner, 15 Nov 2026: «one with 5 ratings can be on top of one with
    // 20 rating with 4.9 right»), never the project-only score it was.
    const byRating = fakeDb([]);
    await contractorCardsFromPostgres(byRating.db, places, trades, { byRating: true });
    expect(byRating.seen[0].sql).toContain("ORDER BY d.rating_fair DESC NULLS LAST");
    expect(byRating.seen[0].sql).not.toContain("rating_score");
    const floor = fakeDb([]);
    await contractorCardsFromPostgres(floor.db, places, trades, { minRating: 4 });
    expect(floor.seen[0].sql).toContain("ORDER BY d.rating_fair DESC NULLS LAST");
    // On the stars the card shows, the overall (the owner, 15 Nov 2026, asked which number «٤٫٥ نجوم فأعلى» reads: «use the
    // starts on hte cards and this should be the over all rating»); 8b's score floor is superseded.
    expect(whereOf(floor.seen[0].sql)).toContain("d.rating_overall >= $");
    expect(whereOf(floor.seen[0].sql)).not.toContain("rating_score");
    expect(floor.seen[0].params).toContain(4);
    const verified = fakeDb([]);
    await contractorCardsFromPostgres(verified.db, places, trades, { verifiedOnly: true });
    expect(whereOf(verified.seen[0].sql)).toContain("d.verification_status = 'verified'");
  });

  it("«انضم خلال» is Riyadh midnight under the newest order, and dropped under the rating order", async () => {
    const newest = fakeDb([]);
    await contractorCardsFromPostgres(newest.db, places, trades, { joinedAfter: "2026-09-10" });
    // The comparison answers to the Riyadh DAY of the instant, never the instant (54a fix):
    // the card publishes the join day, and a finer WHERE would leak the rest by bisection.
    expect(whereOf(newest.seen[0].sql)).toContain("d.created_at > (date_trunc('day', $");
    expect(newest.seen[0].params).toContain("2026-09-10T00:00:00+03:00");
    const rated = fakeDb([]);
    await contractorCardsFromPostgres(rated.db, places, trades, { joinedAfter: "2026-09-10", byRating: true });
    expect(whereOf(rated.seen[0].sql)).not.toContain("created_at >");
  });

  it("A FIRESTORE CURSOR RESTARTS AT PAGE ONE; any other failure is thrown", async () => {
    const stale = fakeDb([row()]);
    const page = await contractorCardsFromPostgres(stale.db, places, trades, { cursor: "+9665XXXXXXXX" });
    expect(stale.seen).toHaveLength(1);
    expect(page.cards).toHaveLength(1);
    // And says so, whatever page the visitor started on (rev11's B-a): the board's «عرض المزيد» ends on it.
    expect(page.restarted).toBe(true);
    const minted = encodeCursor("newest", "2025-01-02 03:04:05.123456+00", "01890a5d-ac96-774b-bcce-b302099d0001");
    const down = fakeDb([row()], new Error("ECONNRESET"));
    await expect(contractorCardsFromPostgres(down.db, places, trades, { cursor: minted })).rejects.toThrow("ECONNRESET");
    expect(down.seen).toHaveLength(1);
  });

  it("each card is the card: trade labels in the contractor's order, the city's name, no phone, and the account's id in ONE place: `saveId`, what the heart saves by", async () => {
    const { db } = fakeDb([row()]);
    const { cards } = await contractorCardsFromPostgres(db, places, trades, {});
    expect(cards[0].trades).toEqual(["كهربائي", "سباك"]);
    expect(cards[0].city).toBe("الخرج");
    expect(cards[0].href).toBe("/contractor/moassasat-albinaa-7h3k");
    // The id the heart saves by (L2 takes the API's own id and nothing else; C1 serves it to anybody, and the profile page
    // already carries it): in `saveId` alone, never in an address, a name or another field.
    expect(cards[0].saveId).toBe("01890a5d-ac96-774b-bcce-b302099d0001");
    expect(JSON.stringify(cards).replace(cards[0].saveId ?? "", "")).not.toMatch(/SENTINEL|9665|01890a5d/);
  });
});

describe("a load-more that came back as page one again", () => {
  const card = (href: string) => ({ href }) as Parameters<typeof restartedAtPageOne>[1][number];
  const page = (restarted: boolean, ...hrefs: string[]) => ({ cards: hrefs.map(card), nextCursor: "next", restarted });

  it("ends the list when the reader says it restarted, from any page the visitor started on (rev11's B-a)", async () => {
    // A visitor who arrived on a later page by a `?after=` link: page one is not in hand (`pageOneFirst` null).
    expect(endsTheList(page(true, "/contractor/a"), null)).toBe(true);
    expect(endsTheList(page(true, "/contractor/a"), "/contractor/z")).toBe(true);
    // A genuine next page goes on, from page one or from a later one.
    expect(endsTheList(page(false, "/contractor/c"), null)).toBe(false);
    expect(endsTheList(page(false, "/contractor/c"), "/contractor/a")).toBe(false);
    // Firestore's reader says nothing: its guard is the first card, when page one is known.
    expect(endsTheList(page(false, "/contractor/a"), "/contractor/a")).toBe(true);
    // A cursor the reader takes reads no restart.
    const { db } = fakeDb([row()]);
    const minted = encodeCursor("newest", "2025-01-02 03:04:05.123456+00", "01890a5d-ac96-774b-bcce-b302099d0001");
    expect((await contractorCardsFromPostgres(db, places, trades, { cursor: minted })).restarted).toBe(false);
  });

  it("is what the board's «عرض المزيد» asks, with the page it read", () => {
    const board = readFileSync(join(__dirname, "..", "..", "app", "contractors", "(board)", "page.tsx"), "utf8");
    const loadMore = board.slice(board.indexOf("async function loadMore("), board.indexOf("const filtered ="));
    expect(loadMore).toMatch(/const page = await listContractorCards\(/);
    expect(loadMore).toMatch(/if \(endsTheList\(page, pageOneFirst\)\) return \{ rows: null, next: null, href: null \};/);
  });

  it("is recognised by its first card, and only when page one is known", () => {
    expect(restartedAtPageOne("/contractor/a", [card("/contractor/a"), card("/contractor/b")])).toBe(true);
    // A genuine next page, an empty one, and a reader who started past page one.
    expect(restartedAtPageOne("/contractor/a", [card("/contractor/c")])).toBe(false);
    expect(restartedAtPageOne("/contractor/a", [])).toBe(false);
    expect(restartedAtPageOne(null, [card("/contractor/a")])).toBe(false);
  });
});
