// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  GEO_INDEX_TTL_MS, MIN_FOR_PAGE, geoIndexFor, geoIndexFromPostgres, heldGeoIndex,
} from "@/lib/data/contractorGeoPostgres";

type Row = Record<string, unknown>;

/** C6's three statements, answered by what each one selects. */
function fakeGeo(cities: Row[], pairs: Row[], unplaced = "0") {
  let statements = 0;
  const db = {
    query: async (sql: string): Promise<{ rows: Row[] }> => {
      statements++;
      if (/ct\.trade_id, t\.label/.test(sql)) return { rows: pairs };
      if (/city_id IS NULL/.test(sql)) return { rows: [{ n: unplaced }] };
      return { rows: cities };
    },
  };
  return { db, count: () => statements };
}

const CITIES = [
  { city_id: 1, name_ar: "الرياض", region_id: 1, n: "9" },
  { city_id: 4, name_ar: "جدة", region_id: 2, n: "3" },
];

describe("the contractor index from Postgres has the Firestore index's shape (8b-ii)", () => {
  it("names, not ids; busiest first, as core orders them", async () => {
    const pairs = [
      { city_id: 1, trade_id: 7, label: "سباك", n: "4" },
      { city_id: 4, trade_id: 9, label: "كهربائي", n: "2" },
    ];
    expect(await geoIndexFromPostgres(fakeGeo(CITIES, pairs).db)).toEqual({
      cities: [{ city: "الرياض", count: 9 }, { city: "جدة", count: 3 }],
      pairs: [
        { city: "الرياض", trade: "سباك", count: 4 },
        { city: "جدة", trade: "كهربائي", count: 2 },
      ],
    });
  });

  it("a pair below the floor gets no page, and the floor is core's two", async () => {
    // Written out, not read from the constant alone: the Firestore index's floor was 2,
    // and a change to core's must be a decision somebody sees here.
    expect(MIN_FOR_PAGE).toBe(2);
    const pairs = [
      { city_id: 1, trade_id: 7, label: "سباك", n: "2" },
      { city_id: 1, trade_id: 9, label: "كهربائي", n: "1" },
    ];
    const { pairs: out } = await geoIndexFromPostgres(fakeGeo(CITIES, pairs).db);
    expect(out.map((p) => p.trade)).toEqual(["سباك"]);
  });

  it("a pair whose city is not in the city list is dropped, never named by its id", async () => {
    const pairs = [{ city_id: 99, trade_id: 7, label: "سباك", n: "5" }];
    const { pairs: out } = await geoIndexFromPostgres(fakeGeo(CITIES, pairs).db);
    expect(out).toEqual([]);
  });
});

describe("the page gets the HELD index in postgres mode — the call site, not only the helper", () => {
  it("geoIndexFor chooses by mode", async () => {
    const pg = async () => ({ cities: [{ city: "pg", count: 1 }], pairs: [] });
    const fs = async () => ({ cities: [], pairs: [] });
    expect((await geoIndexFor({ MOKAWLON_PUBLIC_READS: "postgres" }, pg, fs)).cities).toHaveLength(1);
    expect((await geoIndexFor({}, pg, fs)).cities).toHaveLength(0);
  });

  it("heldGeoIndex reads the database once for repeated renders, and again after the window", async () => {
    let clock = 0;
    const geo = fakeGeo(CITIES, []);
    const get = heldGeoIndex(async () => geo.db, () => clock);
    await Promise.all([get(), get()]);
    await get();
    expect(geo.count()).toBe(3);   // C6's three statements, once
    clock = GEO_INDEX_TTL_MS;
    await get();
    expect(geo.count()).toBe(6);
  });

  it("geoIndex.ts serves exactly the held index", () => {
    // geoIndex.ts is server-only and cannot be imported here, so its choice is pinned by
    // its text, as an allowlist (the twin test in propertyPlacesPostgres.test.ts says why).
    const src = readFileSync(resolve(__dirname, "../data/geoIndex.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    expect(src).toContain("\nconst postgresGeoIndex = heldGeoIndex(publicReader);\n");
    expect(src.match(/\bpostgresGeoIndex\b/g)).toHaveLength(2);
    const body = src.match(/export function geoIndex\(\): Promise<GeoIndex> \{([\s\S]*?)\n\}/);
    expect(body?.[1].trim()).toBe("return geoIndexFor(process.env, postgresGeoIndex, firestoreGeoIndex);");
  });
});
