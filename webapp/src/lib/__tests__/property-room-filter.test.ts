// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { meetsRoomFilter, propertyFromJson, roomCountsOf } from "@/lib/models/property";
import { raw } from "./property-card-oracle";

/**
 * WHAT A LISTING PUBLISHES AS ITS ROOM COUNTS, AND WHAT THE BOARD'S FILTERS ADMIT,
 * read from the table G1's card, G1's filter and G5's detail run too
 * (`backend/db/test/room-count-cases.json`), so no two surfaces can disagree. A
 * count is published only where the type declares it and inside its range
 * (`mokawlon-84`: the card had published counts the detail refused); the filter
 * reads the published counts, so it never admits a listing on a count its card
 * does not show.
 */
interface Case {
  name: string;
  type: string;
  specs: Record<string, unknown>;
  card: { rooms: number | null; bedrooms: number | null; bathrooms: number | null; floors: number | null };
  rooms: number | null;
  baths: number | null;
  passes: boolean;
}
const TABLE: { cases: Case[] } = JSON.parse(
  readFileSync(resolve(__dirname, "../../../..", "backend/db/test/room-count-cases.json"), "utf8"),
);

const at = (c: Case) => propertyFromJson(raw({ propertyType: c.type, specs: c.specs }), "p");

describe("the website publishes the counts every case says", () => {
  it.each(TABLE.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const { area: _area, ...counts } = roomCountsOf(at(c));
    expect(counts).toEqual(c.card);
  });
});

describe("the website's room filter answers every case", () => {
  it.each(TABLE.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(meetsRoomFilter(at(c), c.rooms, c.baths)).toBe(c.passes);
  });

  it("CONTROLS — the table passes and refuses on both thresholds, and publishes and withholds", () => {
    const has = (f: (c: Case) => boolean) => TABLE.cases.some(f);
    expect(has((c) => c.rooms !== null && c.passes) && has((c) => c.rooms !== null && !c.passes)).toBe(true);
    expect(has((c) => c.baths !== null && c.passes) && has((c) => c.baths !== null && !c.passes)).toBe(true);
    expect(has((c) => Object.values(c.card).some((v) => v !== null))).toBe(true);
    expect(has((c) => Object.values(c.specs).length > 0 && Object.values(c.card).every((v) => v === null))).toBe(true);
  });
});
