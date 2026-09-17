// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PLACE_INDEX_TTL_MS, heldPlaceIndex, makePlaceIndex, placeIndexFor, placeIndexFromPostgres,
} from "@/lib/data/propertyPlacesPostgres";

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

describe("the page gets the HELD index in postgres mode — the call site, not only the helper", () => {
  it("placeIndexFor chooses by mode", async () => {
    const pg = async () => ({ cities: [{ city: "pg", count: 1, byOffer: { sale: 1, rent: 0, wanted: 0, other: 0 } }] });
    const fs = async () => ({ cities: [] });
    expect((await placeIndexFor({ MOKAWLON_PUBLIC_READS: "postgres" }, pg, fs)).cities).toHaveLength(1);
    expect((await placeIndexFor({}, pg, fs)).cities).toHaveLength(0);
  });

  it("heldPlaceIndex reads the database once for repeated renders", async () => {
    let statements = 0;
    const db = { query: async (sql: string) => {
      statements++;
      return { rows: /count\(\*\) AS n/.test(sql) ? [{ n: "0" }] : [] };
    } };
    const get = heldPlaceIndex(async () => db, () => 0);
    await get(); await get(); await get();
    expect(statements).toBe(2);   // G4's two statements, once
  });

  it("propertyPlaces.ts serves exactly the held index — the line whose revert passed every test", () => {
    // propertyPlaces.ts is server-only and cannot be imported here, so its choice is
    // pinned by its text — as an ALLOWLIST: a list of forbidden names failed open to a
    // shadowed binding and to an aliased import (`mokawlon-47`). Block comments are
    // removed whole, not line by line.
    const src = readFileSync(resolve(__dirname, "../data/propertyPlaces.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    // The held index is built once, at module level, from the public reader…
    expect(src).toContain("\nconst postgresIndex = heldPlaceIndex(publicReader);\n");
    // …named nowhere else but where it is handed to the chooser…
    expect(src.match(/\bpostgresIndex\b/g)).toHaveLength(2);
    // …and the exported function's body is that one call and nothing more.
    const body = src.match(/export function propertyPlaceIndex\(\): Promise<PropertyPlaceIndex> \{([\s\S]*?)\n\}/);
    expect(body?.[1].trim()).toBe("return placeIndexFor(process.env, postgresIndex, firestoreIndex);");
  });
});

