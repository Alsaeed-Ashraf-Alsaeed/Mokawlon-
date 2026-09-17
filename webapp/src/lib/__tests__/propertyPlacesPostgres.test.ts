// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { PLACE_INDEX_TTL_MS, makePlaceIndex, placeIndexFromPostgres } from "@/lib/data/propertyPlacesPostgres";

describe("the city index from Postgres has the Firestore index's shape", () => {
  it("names, totals and the per-offer breakdown, busiest first as core orders them", async () => {
    const rows = [
      { city_id: 1, name_ar: "الرياض", region_id: 1, total: "5", sale: "3", rent: "2", wanted: "0", other: "0" },
      { city_id: 4, name_ar: "جدة", region_id: 2, total: "1", sale: "0", rent: "0", wanted: "1", other: "0" },
    ];
    const db = { query: async (sql: string) => ({ rows: /count\(\*\) AS n/.test(sql) ? [{ n: "7" }] : rows }) };
    expect(await placeIndexFromPostgres(db)).toEqual({
      cities: [
        { city: "الرياض", count: 5, byOffer: { sale: 3, rent: 2, wanted: 0, other: 0 } },
        { city: "جدة", count: 1, byOffer: { sale: 0, rent: 0, wanted: 1, other: 0 } },
      ],
    });
  });
});

describe("the Postgres city index is held, not read per render", () => {
  const index = { cities: [] };
  it("two calls within the window are one read — the city page's metadata and page", async () => {
    let clock = 0, loads = 0;
    const get = makePlaceIndex(async () => { loads++; return index; }, () => clock);
    await Promise.all([get(), get()]);
    await get();
    expect(loads).toBe(1);
    clock = PLACE_INDEX_TTL_MS;
    await get();
    expect(loads).toBe(2);
  });
  it("a failed read is not held", async () => {
    let loads = 0;
    const get = makePlaceIndex(async () => { if (loads++ === 0) throw new Error("down"); return index; }, () => 0);
    await expect(get()).rejects.toThrow("down");
    await expect(get()).resolves.toBe(index);
    expect(loads).toBe(2);
  });
});

