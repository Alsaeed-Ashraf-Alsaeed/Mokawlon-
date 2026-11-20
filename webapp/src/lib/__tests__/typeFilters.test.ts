// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The filters of one type (the app's 9008b09c4): the table is the Dart's, read off type_filters.dart; the rule is the
// app's BoardFilters.copyWith, its cases written out by hand from board_type_filters_test.dart; and every set the drawer
// can apply fits the server's bounds, read from the server's own files.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COUNT_FILTER_PARAMS, NO_SPECS, SPEC_FILTER_MAX_KEYS, SPEC_FILTER_MAX_LENGTH, TYPE_FILTERS, specsKeptFor,
  specsQuery, typeFilterOf, typeFilterOfferedUnder, typeFiltersFor, typeFilterTagLabel, withSpec,
  type SpecValue, type TypeFilterSpec, type TypeSpecs,
} from "@/lib/models/typeFilters";
import {
  NO_RANGES, OFFER_GROUPS, activeCount, boardAreaLabel, boardCountSteps, boardFilters, boardTags, boardTypeHasArea,
  boardWith, clearedBoard, narrows, type BoardFilters,
} from "@/lib/models/boardFilters";
import {
  BUILT_FIELDS, COMMON_FIELDS, PROPERTY_TYPES, RENT_FIELDS, type SpecField as SiteField,
} from "@/lib/generated/propertySchema";
import { parseSpecFilter } from "../../../../backend/core/src/property-spec-filter.ts";
import type { Catalogue } from "../../../../backend/core/src/spec-filter.ts";

const repo = (path: string) => readFileSync(join(process.cwd(), "..", path), "utf8");
const dart = repo("mobile-app/lib/data/properties/type_filters.dart").replace(/\/\/[^\n]*/g, "");

/** A Dart list or argument body split at its top-level commas. */
function splitTop(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if ("([{".includes(ch)) depth++;
    if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

/** What `body` opens with `open` and closes with its matching `close`, the brackets left out. */
function inside(text: string, from: number, open: string, close: string): string {
  const start = text.indexOf(open, from);
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === open) depth++;
    if (text[i] === close && --depth === 0) return text.slice(start + 1, i);
  }
  throw new Error("unbalanced");
}

const nums = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
const ints = new Map([...dart.matchAll(/const List<int> (_\w+) = <int>\[([^\]]*)\];/g)].map((m) => [m[1], nums(m[2])]));
const named = new Map<string, TypeFilterSpec>();
function specOf(expr: string): TypeFilterSpec {
  const known = named.get(expr);
  if (known) return known;
  const m = expr.match(/^TypeFilterSpec\('(\w+)',\s*TypeFilterMode\.(\w+)(?:,\s*([\s\S]+))?\)$/);
  if (!m) throw new Error(`not a TypeFilterSpec: ${expr}`);
  const steps = m[3] === undefined ? [] : m[3].startsWith("<int>[") ? nums(m[3].slice(6, -1)) : ints.get(m[3].trim());
  if (!steps) throw new Error(`no steps named ${m[3]}`);
  return { key: m[1], mode: m[2] as TypeFilterSpec["mode"], steps };
}
for (const m of dart.matchAll(/const TypeFilterSpec (_\w+) = (TypeFilterSpec\([^;]*\));/g)) named.set(m[1], specOf(m[2]));
const lists = new Map([...dart.matchAll(/const List<TypeFilterSpec> (_\w+) = <TypeFilterSpec>\[([\s\S]*?)\];/g)]
  .map((m) => [m[1], splitTop(m[2]).map(specOf)]));
const dartTable = Object.fromEntries(
  splitTop(inside(dart, dart.indexOf("kTypeFilters ="), "{", "}")).map((entry) => {
    const m = entry.match(/^'(\w+)':\s*([\s\S]+)$/);
    if (!m) throw new Error(`not an entry: ${entry}`);
    const value = m[2].trim();
    return [m[1], lists.get(value) ?? splitTop(inside(value, 0, "[", "]")).map(specOf)];
  }),
);

describe("the table is the app's kTypeFilters (type_filters.dart)", () => {
  it("type for type, filter for filter, mode and steps", () => {
    expect(Object.keys(dartTable).length).toBeGreaterThan(30);
    expect(TYPE_FILTERS).toEqual(dartTable);
  });

  it("the counts that ride their own parameters are kCountFilterParams", () => {
    const body = inside(dart, dart.indexOf("kCountFilterParams ="), "{", "}");
    expect(COUNT_FILTER_PARAMS).toEqual(Object.fromEntries([...body.matchAll(/'(\w+)': '(\w+)'/g)].map((m) => [m[1], m[2]])));
  });

  it("every type in it is a catalogue type, and every step sits inside its question's range", () => {
    const problems: string[] = [];
    for (const [type, specs] of Object.entries(TYPE_FILTERS)) {
      const t = PROPERTY_TYPES.find((x) => x.key === type);
      if (!t) problems.push(`${type}: no such type`);
      for (const g of OFFER_GROUPS) {
        for (const f of typeFiltersFor(type, g)) {
          for (const n of f.steps) {
            if (f.field.min === undefined || f.field.max === undefined || n < f.field.min || n > f.field.max) {
              problems.push(`${type}.${f.key} [${g}]: ${n}`);
            }
            // G1's own bound on rooms, baths and floors.
            if (f.countParam !== null && n > 50) problems.push(`${type}.${f.key}: ${n} past 50`);
          }
        }
      }
      for (const s of specs) if ((s.mode === "atLeast" || s.mode === "atMost") !== s.steps.length > 0) problems.push(`${type}.${s.key}`);
    }
    expect(problems).toEqual([]);
  });
});

describe("what one type offers under one tab", () => {
  it("only what the type is asked under the tab, in the catalogue's order", () => {
    const keys = (t: string, g: string) => typeFiltersFor(t, g).map((f) => f.key);
    const apt = keys("apartment", "rent");
    // The catalogue asks an apartment its floor, then the lift, then who it is let to.
    expect(apt.indexOf("floorNumber")).toBeLessThan(apt.indexOf("elevator"));
    expect(apt.indexOf("elevator")).toBeLessThan(apt.indexOf("allowedOccupants"));
    // «الفئة» is asked under the rent offers alone.
    expect(keys("apartment", "sale")).not.toContain("allowedOccupants");
    expect(keys("apartment", "sale")).toContain("elevator");
    expect(keys("residential", "rent")).toEqual([]);
    expect(keys("", "rent")).toEqual([]);
    expect(keys("showroom", "rent")).toEqual([]);
    expect(keys("constructor", "rent")).toEqual([]);
  });

  it("a choice offers its options less the retired ones", () => {
    expect(typeFilterOf("bedSpace", "rent", "allowedOccupants")?.options).toEqual(["عزّاب", "عازبات"]);
    expect(typeFilterOf("room", "rent", "allowedOccupants")?.options).toEqual(["عوائل", "عزّاب", "عازبات"]);
    expect(typeFilterOf("apartment", "rent", "allowedOccupants")?.options).toEqual(["عوائل", "عزّاب", "الجميع"]);
    expect(typeFilterOf("apartment", "sale", "allowedOccupants")).toBeNull();
  });

  it("the type chips are those the tab can hold: a bed space never for sale, an off-plan project never for rent", () => {
    expect(typeFilterOfferedUnder("bedSpace", "sale")).toBe(false);
    expect(typeFilterOfferedUnder("room", "sale")).toBe(false);
    expect(typeFilterOfferedUnder("bedSpace", "rent")).toBe(true);
    expect(typeFilterOfferedUnder("offPlanProject", "rent")).toBe(false);
    expect(typeFilterOfferedUnder("offPlanProject", "sale")).toBe(true);
    expect(typeFilterOfferedUnder("residential", "sale")).toBe(true);
    expect(typeFilterOfferedUnder("", "other")).toBe(true);
    expect(typeFilterOfferedUnder("قصر طائر", "sale")).toBe(false);
  });
});

const RENT = boardFilters({ offerGroup: "rent" });
const SALE = boardFilters({ offerGroup: "sale" });
const specs = (...pairs: [string, SpecValue][]): TypeSpecs => pairs.reduce((s, [k, v]) => withSpec(s, k, v), NO_SPECS);

describe("a set is always one the board can ask (the app's copyWith)", () => {
  it("a new type starts with none of the old type's filters; the same type, or a new place, keeps them", () => {
    const apt = boardWith(boardWith(RENT, { type: "apartment" }), { specs: { elevator: true } });
    expect(apt.specs).toEqual({ elevator: true });
    expect(boardWith(apt, { city: "الرياض" }).specs).toEqual({ elevator: true });
    expect(boardWith(apt, { type: "apartment" }).specs).toEqual({ elevator: true });
    expect(boardWith(apt, { type: "villa" }).specs).toEqual({});
    expect(boardWith(apt, { type: "residential" }).specs).toEqual({});
    expect(boardWith(apt, { type: "" }).specs).toEqual({});
    expect(clearedBoard(apt).specs).toEqual({});
  });

  it("a tab that does not ask «الفئة» drops it and keeps the rest", () => {
    const apt = boardWith(RENT, { type: "apartment", specs: { elevator: true, allowedOccupants: ["عوائل"] } });
    expect(apt.specs).toEqual({ elevator: true, allowedOccupants: ["عوائل"] });
    const sale = boardWith(apt, { offerGroup: "sale" });
    expect(sale.type).toBe("apartment");
    expect(sale.specs).toEqual({ elevator: true });
  });

  it("a type the tab cannot hold goes, with its filters", () => {
    const bed = boardWith(RENT, { type: "bedSpace", specs: { internet: true } });
    expect(bed.specs).toEqual({ internet: true });
    const sale = boardWith(bed, { offerGroup: "sale" });
    expect([sale.type, sale.specs]).toEqual(["", {}]);
    expect(boardWith(SALE, { type: "bedSpace" }).type).toBe("");
    expect(boardWith(RENT, { type: "offPlanProject" }).type).toBe("");
    expect(boardWith(SALE, { type: "offPlanProject" }).type).toBe("offPlanProject");
    expect(boardFilters({ offerGroup: "sale", type: "room" }).type).toBe("");
  });

  it("a filter the type is not asked never gets in, even handed in whole, nor a count, nor a bad value", () => {
    expect(boardWith(RENT, { type: "apartment", specs: { pool: true, elevator: true } }).specs).toEqual({ elevator: true });
    expect(boardWith(RENT, {
      type: "apartment", specs: { rooms: { min: 3 }, bathrooms: { min: 2 }, elevator: true },
    }).specs).toEqual({ elevator: true });
    expect(boardWith(SALE, { type: "hotel", specs: { roomsCount: { min: 10 } } }).specs).toEqual({});
    // Out of the question's range (0 … 200), the wrong bound for its mode, not a whole number, not yes, no option.
    expect(boardWith(RENT, { type: "apartment", specs: { floorNumber: { max: 201 } } }).specs).toEqual({});
    expect(boardWith(RENT, { type: "apartment", specs: { floorNumber: { min: 3 } } }).specs).toEqual({});
    expect(boardWith(RENT, { type: "apartment", specs: { floorNumber: { max: 2.5 } } }).specs).toEqual({});
    expect(boardWith(RENT, { type: "apartment", specs: { elevator: "true" } }).specs).toEqual({});
    expect(boardWith(RENT, { type: "apartment", specs: { furnished: ["مؤثثة"] } }).specs).toEqual({});
    expect(boardWith(RENT, { type: "bedSpace", specs: { allowedOccupants: ["الجميع", "عزّاب"] } }).specs)
      .toEqual({ allowedOccupants: ["عزّاب"] });
  });

  it("a choice keeps the question's own order, whatever order it came in", () => {
    const options = typeFilterOf("apartment", "rent", "furnished")!.options;
    expect(boardWith(RENT, { type: "apartment", specs: { furnished: [...options].reverse() } }).specs)
      .toEqual({ furnished: options });
  });

  it("rooms, bathrooms and the area go where the type has none", () => {
    const r = { ...NO_RANGES, priceMax: 900000, areaMin: 100, rooms: 3, baths: 2 };
    const ranges = (c: Partial<BoardFilters>, from: BoardFilters = RENT) => boardWith(from, { ...c, ranges: r }).ranges;
    expect(ranges({})).toEqual(r);
    expect(ranges({ type: "apartment" })).toEqual(r);
    expect(ranges({ type: "bedSpace" })).toEqual({ ...NO_RANGES, priceMax: 900000 });
    expect(ranges({ type: "residentialLand" }, SALE)).toEqual({ ...NO_RANGES, priceMax: 900000, areaMin: 100 });
    expect(ranges({ type: "land" }, SALE)).toEqual({ ...NO_RANGES, priceMax: 900000, areaMin: 100 });
    expect(boardWith(boardWith(RENT, { type: "bedSpace", ranges: r }), { type: "" }).ranges)
      .toEqual({ ...NO_RANGES, priceMax: 900000 });
  });
});

describe("what each type offers beside its own list", () => {
  it("the count chips: the type's own steps, none where it has no such count, 1+ … 5+ for a group", () => {
    expect(boardCountSteps("apartment", "rent", "rooms")).toEqual([1, 2, 3, 4, 5]);
    expect(boardCountSteps("apartment", "rent", "baths")).toEqual([1, 2, 3, 4, 5]);
    expect(boardCountSteps("workerHousing", "rent", "rooms")).toEqual([5, 10, 20, 50]);
    expect(boardCountSteps("hotel", "sale", "rooms")).toEqual([10, 20, 30, 50]);
    expect(boardCountSteps("hotel", "sale", "baths")).toEqual([]);
    expect(boardCountSteps("room", "rent", "rooms")).toEqual([]);
    expect(boardCountSteps("bedSpace", "rent", "baths")).toEqual([]);
    expect(boardCountSteps("showroom", "rent", "rooms")).toEqual([]);
    expect(boardCountSteps("residential", "rent", "rooms")).toEqual([1, 2, 3, 4, 5]);
    expect(boardCountSteps("land", "sale", "rooms")).toEqual([]);
    expect(boardCountSteps("", "sale", "baths")).toEqual([1, 2, 3, 4, 5]);
  });

  it("the area in the type's own words, «المساحة» for a seeker, a group or every type, and none for a bed", () => {
    expect(boardAreaLabel("apartment", "rent")).toBe("مساحة الشقة");
    expect(boardAreaLabel("residentialLand", "sale")).toBe("مساحة الأرض");
    expect(boardAreaLabel("apartment", "wanted")).toBe("المساحة");
    expect(boardAreaLabel("bedSpace", "rent")).toBeNull();
    expect(boardAreaLabel("residential", "rent")).toBe("المساحة");
    expect(boardAreaLabel("", "rent")).toBe("المساحة");
    expect(boardTypeHasArea("parking")).toBe(false);
    expect(boardTypeHasArea("adSpace")).toBe(false);
    expect(boardTypeHasArea("residential")).toBe(true);
    expect(boardTypeHasArea("")).toBe(true);
  });
});

describe("the wire's text and the pills' words", () => {
  it("floors goes as its own parameter and the rest as one spec, its keys sorted", () => {
    const v = boardWith(SALE, { type: "villa", specs: { pool: true, floors: { min: 2 }, elevator: true } });
    expect(specsQuery(v.specs)).toEqual({ floors: 2, spec: '{"elevator":true,"pool":true}' });
    expect(specsQuery(NO_SPECS)).toEqual({});
    expect(specsQuery(specs(["floors", { min: 3 }]))).toEqual({ floors: 3 });
  });

  it("each pill in the app's words (typeFilterTagLabel)", () => {
    const label = (t: string, g: string, key: string, v: SpecValue) => typeFilterTagLabel(typeFilterOf(t, g, key)!, v);
    expect(label("apartment", "rent", "elevator", true)).toBe("مصعد");
    expect(label("apartment", "rent", "floorNumber", { max: 3 })).toBe("الدور: حتى 3");
    expect(label("apartment", "rent", "floorNumber", { max: 0 })).toBe("الدور: الأرضي");
    expect(label("apartment", "rent", "allowedOccupants", ["عوائل", "عزّاب"])).toBe("الفئة: عوائل، عزّاب");
    expect(label("apartment", "rent", "allowedOccupants", ["عوائل"])).toBe("عوائل");
    expect(label("villa", "sale", "floors", { min: 2 })).toBe("عدد الأدوار: 2 فأكثر");
    expect(label("villa", "sale", "streetWidth", { min: 15 })).toBe("عرض الشارع: 15 م فأكثر");
    expect(label("bedSpace", "rent", "bedsInRoom", { max: 3 })).toBe("عدد الأشخاص في الغرفة: حتى 3");
    for (const t of ["'${f.field.label}: ${chosen.join('، ')}'", "'${f.field.label}: $n$unit فأكثر'",
      "'${f.field.label}: الأرضي'", "'${f.field.label}: حتى $n$unit'"]) expect(dart).toContain(t);
  });
});

describe("the pills and the badge (the board's and the map's alike)", () => {
  it("one pill per filter of the type, in the drawer's order, each with the filters without it", () => {
    const apt = boardWith(RENT, {
      type: "apartment", specs: { elevator: true, allowedOccupants: ["عوائل", "عزّاب"], floorNumber: { max: 3 } },
    });
    const own = boardTags(apt).filter((t) => t.id.startsWith("spec-"));
    expect(own.map((t) => t.label)).toEqual(["الدور: حتى 3", "مصعد", "الفئة: عوائل، عزّاب"]);
    expect(own.map((t) => t.id)).toEqual(["spec-floorNumber", "spec-elevator", "spec-allowedOccupants"]);
    expect(own[1].without.specs).toEqual({ allowedOccupants: ["عوائل", "عزّاب"], floorNumber: { max: 3 } });
    expect(own[1].without.type).toBe("apartment");
    expect(activeCount(apt)).toBe(4);
    expect(narrows(apt)).toBe(true);
    expect(activeCount(boardWith(RENT, { type: "apartment" }))).toBe(1);
  });

  it("the floors pill reads as the card does, and the type's pill takes its filters with it", () => {
    const villa = boardWith(SALE, { type: "villa", specs: { floors: { min: 2 } } });
    expect(boardTags(villa).map((t) => t.label)).toEqual(["فيلا", "عدد الأدوار: 2 فأكثر"]);
    const type = boardTags(villa).find((t) => t.id === "type")!;
    expect(type.without.specs).toEqual({});
    expect(activeCount(type.without)).toBe(0);
    expect(activeCount(villa)).toBe(2);
  });
});

/** The server's catalogue as its seeds are generated: from the same schema the site's mirror is. */
function catalogue(): Catalogue {
  const of = (fields: readonly SiteField[]) =>
    new Map(fields.map((f) => [f.key, { kind: f.kind, options: f.options ?? [], min: f.min ?? null, max: f.max ?? null }]));
  const byOwner = new Map(PROPERTY_TYPES.map((t) => [t.key, of(t.fields)]));
  byOwner.set("COMMON", of(COMMON_FIELDS));
  byOwner.set("BUILT", of(BUILT_FIELDS));
  byOwner.set("RENT", of(RENT_FIELDS));
  return { byOwner, groupOf: new Map(PROPERTY_TYPES.map((t) => [t.key, t.group])) } as unknown as Catalogue;
}

describe("every set the drawer can apply is one the server takes (property-spec-filter.ts, migration 0490)", () => {
  it("no type, under any tab, can apply more keys or a longer spec than the server takes, nor one it refuses", () => {
    const cat = catalogue();
    const problems: string[] = [];
    let most = 0;
    for (const type of Object.keys(TYPE_FILTERS)) {
      for (const g of OFFER_GROUPS) {
        // Everything on at once: every yes, every option, the largest step.
        let all: TypeSpecs = NO_SPECS;
        for (const f of typeFiltersFor(type, g)) {
          if (f.countParam !== null && f.key !== "floors") continue;
          const last = f.steps[f.steps.length - 1];
          all = withSpec(all, f.key, f.mode === "has" ? true : f.mode === "anyOf" ? f.options
            : f.mode === "atLeast" ? { min: last } : { max: last });
        }
        if (JSON.stringify(specsKeptFor(all, type, g)) !== JSON.stringify(all)) problems.push(`${type} [${g}]: the rule drops some`);
        const { spec = "" } = specsQuery(all);
        const keys = Object.keys(all).filter((k) => k !== "floors").length;
        most = Math.max(most, keys);
        if (keys > SPEC_FILTER_MAX_KEYS) problems.push(`${type} [${g}]: ${keys} keys`);
        if (spec.length > SPEC_FILTER_MAX_LENGTH) problems.push(`${type} [${g}]: spec of ${spec.length}`);
        if (spec) {
          try {
            parseSpecFilter(cat, { type, offerGroup: g, spec });
          } catch (err) {
            problems.push(`${type} [${g}]: ${(err as Error).message}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
    // A villa, a duplex or a palace for rent: the comment beside SPEC_FILTER_MAX says ten.
    expect(most).toBe(10);
  });

  it("the site's bound is the server's, read from the server's own files, and the app's", () => {
    expect(repo("backend/core/src/property-spec-filter.ts").match(/export const SPEC_FILTER_MAX = (\d+);/)?.[1])
      .toBe(String(SPEC_FILTER_MAX_KEYS));
    const sql = repo("backend/db/migrations/0490_the_board_filters_by_one_types_own_questions.sql");
    expect(sql.match(/jsonb_array_length\(p_spec\) NOT BETWEEN 1 AND (\d+)/)?.[1]).toBe(String(SPEC_FILTER_MAX_KEYS));
    const server = repo("backend/api/src/server.ts");
    expect([...server.matchAll(/spec: \{ type: 'string', maxLength: (\d+) \}/g)].map((m) => m[1]))
      .toEqual([String(SPEC_FILTER_MAX_LENGTH), String(SPEC_FILTER_MAX_LENGTH)]);
    expect(dart).toContain(`const int kSpecFilterMaxKeys = ${SPEC_FILTER_MAX_KEYS};`);
    expect(dart).toContain(`const int kSpecFilterMaxLength = ${SPEC_FILTER_MAX_LENGTH};`);
  });
});
