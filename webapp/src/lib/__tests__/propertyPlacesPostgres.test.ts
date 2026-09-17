// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { placeIndexFromPostgres } from "@/lib/data/propertyPlacesPostgres";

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
