// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { NO_TRADE, RELOAD_AFTER_MS, makeTrades } from "@/lib/data/tradeCatalogue";

/**
 * THE TRADE CATALOGUE (7a): a label to the id Postgres stores, ids back to labels, and the
 * reload rule — the place catalogue's, for its reason.
 */
const CAT = [{ id: 1, label: "مقاول عام" }, { id: 7, label: "سباك" }, { id: 9, label: "كهربائي" }];

describe("the filter a board's trade name becomes", () => {
  it("a listed trade is its id; no trade asked is no filter", async () => {
    const t = makeTrades(async () => CAT);
    expect(await t.tradeFilter("سباك")).toEqual({ trade: 7 });
    expect(await t.tradeFilter("  سباك  ")).toEqual({ trade: 7 });
    for (const none of [undefined, null, "", "   "]) expect(await t.tradeFilter(none)).toEqual({});
  });

  it("A TRADE NOBODY HAS IS AN EMPTY BOARD, NEVER AN UNFILTERED ONE", async () => {
    const t = makeTrades(async () => CAT);
    expect(await t.tradeFilter("نجار فضائي")).toBe(NO_TRADE);
  });
});

describe("ids back to labels, for the card's heading", () => {
  it("in the order given, and an id the catalogue does not name is dropped", async () => {
    const t = makeTrades(async () => CAT);
    expect(await t.tradeNames([7, 1])).toEqual(["سباك", "مقاول عام"]);
    expect(await t.tradeNames([])).toEqual([]);
    expect(await t.tradeNames([7, 404])).toEqual(["سباك"]);
  });
});

describe("the reload rule", () => {
  it("loads once, reloads on a MISS after the window, and never keeps a failed load", async () => {
    let clock = 0;
    let loads = 0;
    const t = makeTrades(async () => { loads += 1; return loads >= 2 ? [...CAT, { id: 11, label: "دهان" }] : CAT; }, () => clock);
    expect(await t.tradeFilter("سباك")).toEqual({ trade: 7 });
    expect(await t.tradeFilter("مقاول عام")).toEqual({ trade: 1 });
    expect(loads).toBe(1);
    // A miss inside the window does not reload.
    expect(await t.tradeFilter("دهان")).toBe(NO_TRADE);
    expect(loads).toBe(1);
    // A miss after it reloads once and asks again — a trade added by a reseed.
    clock = RELOAD_AFTER_MS;
    expect(await t.tradeFilter("دهان")).toEqual({ trade: 11 });
    expect(loads, "the miss did not reload the catalogue exactly once").toBe(2);
  });

  it("a NAME that misses reloads too, since an id can be as new as a label", async () => {
    let clock = 0;
    let loads = 0;
    const t = makeTrades(async () => { loads += 1; return loads >= 2 ? [...CAT, { id: 11, label: "دهان" }] : CAT; }, () => clock);
    expect(await t.tradeNames([7])).toEqual(["سباك"]);
    // Inside the window an unknown id is simply dropped, at one load.
    expect(await t.tradeNames([11])).toEqual([]);
    expect(loads).toBe(1);
    clock = RELOAD_AFTER_MS;
    expect(await t.tradeNames([11])).toEqual(["دهان"]);
    expect(loads).toBe(2);
  });

  it("a load that fails is not remembered", async () => {
    let loads = 0;
    const t = makeTrades(async () => { loads += 1; if (loads === 1) throw new Error("down"); return CAT; });
    await expect(t.tradeFilter("سباك")).rejects.toThrow("down");
    expect(await t.tradeFilter("سباك")).toEqual({ trade: 7 });
  });
});
