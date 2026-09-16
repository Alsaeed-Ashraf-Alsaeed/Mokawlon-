// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { meetsRoomFilter, propertyFromJson } from "@/lib/models/property";
import { raw } from "./property-card-oracle";

/**
 * THE BOARD'S ROOMS AND BATHS FILTER, as cases, read from the table G1's SQL runs
 * too (`backend/db/test/room-filter-cases.json`), so the two boards cannot disagree
 * on which listings pass. The filter lived inside the Firestore query with no test
 * (`mokawlon-3e`: a `?? 1` where `?? 0` stands would pass a listing that states no
 * count under "1 or more"). The website filters on the GREATER of rooms and
 * bedrooms, while its card shows rooms, else bedrooms (`mokawlon-84`); the table's
 * ignore-cases put an ignored key beside a read one, which is the shape an SQL
 * `CASE WHEN rooms IS NOT NULL` gets wrong.
 */
interface Case {
  name: string;
  specs: Record<string, unknown>;
  rooms: number | null;
  baths: number | null;
  passes: boolean;
}
const TABLE: { cases: Case[] } = JSON.parse(
  readFileSync(resolve(__dirname, "../../../..", "backend/db/test/room-filter-cases.json"), "utf8"),
);

const at = (specs: Record<string, unknown>) => propertyFromJson(raw({ specs }), "p");

describe("the website's room filter answers every case in the shared table", () => {
  it.each(TABLE.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(meetsRoomFilter(at(c.specs), c.rooms, c.baths)).toBe(c.passes);
  });

  it("CONTROL — the table has cases that pass and cases that do not, on both thresholds", () => {
    const has = (f: (c: Case) => boolean) => TABLE.cases.some(f);
    expect(has((c) => c.rooms !== null && c.passes) && has((c) => c.rooms !== null && !c.passes)).toBe(true);
    expect(has((c) => c.baths !== null && c.passes) && has((c) => c.baths !== null && !c.passes)).toBe(true);
  });
});
