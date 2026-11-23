// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The wire of one type's own filters (the app's 9008b09c4): the board's URL carries `floors` and `spec` beside ONE type,
// read back through the one rule; the board's G1 read and the map's G3 read take them in the same request they already
// make, `spec` checked by core's own parseSpecFilter; and the Firestore board narrows its page by them after the read.
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  boardFilters, boardFiltersFrom, boardHref, boardOptions, boardSearch, boardWith, pinsKey,
} from "@/lib/models/boardFilters";
import { meetsTypeSpecs } from "@/lib/models/typeFilters";
import { boardQueryFor, cardsFromPostgres } from "@/lib/data/propertyCardsPostgres";
import { pinQueryFor, pinsFromPostgres } from "@/lib/data/propertySurfacesPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { PROPERTY_TYPES, RENT_FIELDS, type SpecField } from "@/lib/generated/propertySchema";
import { resetSpecCatalogue } from "../../../../backend/core/src/property-detail.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";
import type { Catalogue } from "../../../../backend/core/src/spec-filter.ts";

const PLACES: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
  districts: [],
};
const places = makePlaces(async () => PLACES);

/** spec_fields and property_types as the seeds write them from the schema the site's mirror is generated from. */
const fieldRow = (owner: string) => (f: SpecField) => ({
  owner_key: owner, key: f.key, kind: f.kind, options: f.options ?? null, min_value: f.min ?? null, max_value: f.max ?? null,
});
const SPEC_ROWS = [...PROPERTY_TYPES.flatMap((t) => t.fields.map(fieldRow(t.key))), ...RENT_FIELDS.map(fieldRow("RENT"))];
const TYPE_ROWS = PROPERTY_TYPES.map((t) => ({ key: t.key, group_key: t.group }));

/** core's readCatalogue: the two statements loadSpecCatalogue issues. */
const CATALOGUE_SQL = [/^SELECT owner_key, key, kind, options, min_value, max_value\s+FROM spec_fields WHERE catalogue/,
  /^SELECT key, group_key FROM property_types$/];
const isCatalogue = (sql: string) => CATALOGUE_SQL.some((re) => re.test(sql));

function fakeDb() {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  return {
    seen,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        seen.push({ sql, params });
        if (CATALOGUE_SQL[0].test(sql)) return { rows: SPEC_ROWS };
        if (CATALOGUE_SQL[1].test(sql)) return { rows: TYPE_ROWS };
        return { rows: [] };
      },
    },
  };
}

async function catalogue(): Promise<Catalogue> {
  const { loadSpecCatalogue } = await import("../../../../backend/core/src/property-detail.ts");
  resetSpecCatalogue();
  const cat = await loadSpecCatalogue(fakeDb().db);
  resetSpecCatalogue();
  return cat;
}

beforeEach(() => resetSpecCatalogue());

const VILLA = boardFilters({ type: "villa", specs: { pool: true, floors: { min: 2 }, elevator: true } });

describe("the URL carries the type's own filters beside one type, and reads them back through the rule", () => {
  it("floors alone and the rest as one spec, its keys sorted, round trip", () => {
    const search = boardSearch(VILLA);
    expect(search.get("floors")).toBe("2");
    expect(search.get("spec")).toBe('{"elevator":true,"pool":true}');
    expect(boardFiltersFrom(new URLSearchParams(boardHref("/properties", VILLA).split("?")[1]))).toEqual(VILLA);
    // One set is one querystring whatever order it was built in, so the map's held pins are one entry.
    const again = boardFilters({ type: "villa", specs: { elevator: true, floors: { min: 2 }, pool: true } });
    expect(pinsKey(again)).toBe(pinsKey(VILLA));
    expect(pinsKey(VILLA)).toContain("spec=");
  });

  it("drops by the same rule what a hand-edited link holds that the type or the tab cannot", () => {
    const read = (q: Record<string, string>) => boardFiltersFrom({ type: "شقة", offer: "rent", ...q });
    expect(read({ spec: '{"pool":true,"elevator":true}' }).specs).toEqual({ elevator: true });
    expect(read({ spec: '{"rooms":{"min":3},"elevator":true}' }).specs).toEqual({ elevator: true });
    expect(read({ spec: '{"furnished":["مؤثثة"]}' }).specs).toEqual({});
    expect(read({ spec: "not json" }).specs).toEqual({});
    expect(read({ spec: "[true]" }).specs).toEqual({});
    expect(read({ spec: `{"elevator":true,"x":"${"ء".repeat(2000)}"}` }).specs).toEqual({});
    // An apartment has no floors filter; a villa's floors past 50 is no number a step could have set.
    expect(read({ floors: "3" }).specs).toEqual({});
    expect(boardFiltersFrom({ type: "فيلا", floors: "51" }).specs).toEqual({});
    // «الفئة» is a rent question: the same link under للبيع keeps the lift alone.
    expect(read({ offer: "sale", spec: '{"elevator":true,"allowedOccupants":["عوائل"]}' }).specs).toEqual({ elevator: true });
    // A bed space is never for sale: the type goes, and its filters with it.
    expect(boardFiltersFrom({ type: "مساحة سرير", offer: "sale", spec: '{"internet":true}' }))
      .toMatchObject({ type: "", specs: {} });
  });

  it("never writes them beside a group or every type, even when a set holds them", () => {
    const group = { ...boardFilters({ type: "residential" }), specs: { elevator: true } as const };
    expect(boardSearch(group).has("spec")).toBe(false);
    expect(boardOptions(group)).not.toHaveProperty("spec");
    expect(boardOptions({ ...group, type: "" })).not.toHaveProperty("floors");
    expect(boardOptions(VILLA)).toMatchObject({ type: "villa", floors: 2, spec: '{"elevator":true,"pool":true}' });
  });

  it("a tab on the board is built through the rule", () => {
    const bed = boardFilters({ offerGroup: "rent", type: "bedSpace", specs: { internet: true } });
    expect(boardHref("/properties", boardWith(bed, { offerGroup: "sale" }))).toBe("/properties");
    const page = readFileSync(join(process.cwd(), "src/app/properties/(board)/page.tsx"), "utf8");
    expect(page).toContain('href: boardHref("/properties", boardWith(filters, { offerGroup: tab })),');
    expect(page).not.toContain("{ ...filters, offerGroup: tab }");
  });
});

describe("the board's read and the map's read take them in the request they already make", () => {
  it("G1: floors as its own parameter, spec as core's parseSpecFilter reads it", async () => {
    const cat = await catalogue();
    const q = await boardQueryFor(places, boardOptions(VILLA), cat);
    expect(q).toMatchObject({ type: "villa", floors: 2 });
    expect(q!.specFilters).toEqual([{ key: "elevator", op: "yes" }, { key: "pool", op: "yes" }]);
    // The map asks the same question, its order and page aside.
    const { sort: _s, limit: _l, ...narrowing } = q!;
    expect(await pinQueryFor(places, VILLA, cat)).toEqual(narrowing);
  });

  it("a spec core refuses is an EMPTY board and no query, never a wider one; a group takes none", async () => {
    const cat = await catalogue();
    expect(await boardQueryFor(places, { type: "villa", spec: '{"noSuchQuestion":true}' }, cat)).toBeNull();
    const group = await boardQueryFor(places, { type: "residential", spec: '{"elevator":true}', floors: 2 }, cat);
    expect(group).not.toHaveProperty("specFilters");
    expect(group).not.toHaveProperty("floors");
    await expect(boardQueryFor(places, { type: "villa", spec: '{"pool":true}' })).rejects.toThrow(/catalogue/);
  });

  it("the board's one read binds them; a board without a spec reads no catalogue", async () => {
    const plain = fakeDb();
    await cardsFromPostgres(plain.db, places, boardOptions(boardFilters({ type: "villa" })));
    expect(plain.seen.map((s) => s.sql).filter(isCatalogue)).toEqual([]);
    expect(plain.seen).toHaveLength(1);

    const spy = fakeDb();
    await cardsFromPostgres(spy.db, places, boardOptions(VILLA));
    expect(spy.seen.filter((s) => isCatalogue(s.sql))).toHaveLength(2);
    const board = spy.seen.filter((s) => !isCatalogue(s.sql));
    expect(board).toHaveLength(1);
    // Through property_board_page (0493), as the app's board: the type, the floors and the parsed list each at its own
    // named argument, the list as JSON the function reads filter i of (0490).
    const arg = (name: string) => {
      const at = board[0].sql.match(new RegExp(`\\b${name} => \\$(\\d+)`));
      expect(at, name).not.toBeNull();
      return board[0].params[Number(at![1]) - 1];
    };
    expect([arg("p_type"), arg("p_floors")]).toEqual(["villa", 2]);
    expect(JSON.parse(arg("p_spec") as string)).toEqual([{ key: "elevator", op: "yes" }, { key: "pool", op: "yes" }]);
    // A board with no spec sends none: NULL, which the function reads as no such filter.
    const at = plain.seen[0].sql.match(/\bp_spec => \$(\d+)/);
    expect(plain.seen[0].params[Number(at![1]) - 1]).toBeNull();
  });

  it("G3: the pins take floors and the parsed spec as its last two arguments", async () => {
    const spy = fakeDb();
    await pinsFromPostgres(spy.db, places, VILLA);
    const call = spy.seen.find((s) => /property_map_pins/.test(s.sql))!;
    expect(call.params[18]).toBe(2);
    expect(JSON.parse(call.params[19] as string)).toEqual([{ key: "elevator", op: "yes" }, { key: "pool", op: "yes" }]);
    const none = fakeDb();
    await pinsFromPostgres(none.db, places, boardFilters({ type: "villa" }));
    const plain = none.seen.find((s) => /property_map_pins/.test(s.sql))!;
    expect([plain.params[18], plain.params[19]]).toEqual([null, null]);
  });
});

describe("the Firestore board narrows each page by them after the read, as it does the area and the counts", () => {
  it("yes, any option picked, a number inside its bounds", () => {
    expect(meetsTypeSpecs({ elevator: true }, { elevator: true })).toBe(true);
    expect(meetsTypeSpecs({ elevator: "true" }, { elevator: true })).toBe(true);
    expect(meetsTypeSpecs({ elevator: false }, { elevator: true })).toBe(false);
    expect(meetsTypeSpecs({}, { elevator: true })).toBe(false);
    expect(meetsTypeSpecs({ furnished: "مفروشة بالكامل" }, { furnished: ["مفروشة جزئيًا", "مفروشة بالكامل"] })).toBe(true);
    expect(meetsTypeSpecs({ furnished: "غير مفروشة" }, { furnished: ["مفروشة بالكامل"] })).toBe(false);
    expect(meetsTypeSpecs({ amenities: ["مسبح", "نادي"] }, { amenities: ["نادي"] })).toBe(true);
    expect(meetsTypeSpecs({ floors: "3" }, { floors: { min: 2 } })).toBe(true);
    expect(meetsTypeSpecs({ floorNumber: 4 }, { floorNumber: { max: 3 } })).toBe(false);
    expect(meetsTypeSpecs({ floorNumber: 0 }, { floorNumber: { max: 0 } })).toBe(true);
    expect(meetsTypeSpecs({ floorNumber: "" }, { floorNumber: { max: 3 } })).toBe(false);
    expect(meetsTypeSpecs({ elevator: true, pool: false }, { elevator: true, pool: true })).toBe(false);
  });

  it("listProperties reads them beside one type, inside the page's own refinement", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/data/properties.ts"), "utf8");
    expect(src).toContain("const own = typeKeys(type).length === 1 ? specsOf(spec, floors) : null;");
    expect(src).toContain("if (own && !meetsTypeSpecs(p.specs, own)) return false;");
  });
});
