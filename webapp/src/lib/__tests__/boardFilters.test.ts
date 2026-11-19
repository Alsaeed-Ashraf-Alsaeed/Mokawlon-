// منصة مقاولون — the property board's filters: the app's BoardFilters, on the site.
//
// The expectations are written out by hand: a test that took its expected labels from the model would pass whatever
// the model said. The words the pills and the drawer's orders print are read off the Dart they were copied from.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOARD_SORTS, BOARD_SORT_LABEL, NO_RANGES, POSTED_SINCE, SORT_TITLE, activeCount, boardFilters,
  boardFiltersFrom, boardHref, boardSearch, boardTags, boardTypeGroup, boardTypeHasRooms, boardTypeLabel,
  clearedBoard, groupDigits, inBoardOrder, narrows, pinsKey, placeLabel, sameNarrowing, spanLabel,
  typeFromParam, wholeNumber, withPlace, type BoardFilters,
} from "@/lib/models/boardFilters";
import { PROPERTY_GROUPS, PROPERTY_TYPES } from "@/lib/generated/propertySchema";

const repo = (path: string) => readFileSync(join(process.cwd(), "..", path), "utf8");
const filtersDart = repo("mobile-app/lib/data/properties/board_filters.dart");
const sheetDart = repo("mobile-app/lib/ui/widgets/properties/board_filters_sheet.dart");
const schemaDart = repo("mobile-app/lib/data/properties/property_schema.dart");

const FULL: BoardFilters = boardFilters({
  offerGroup: "rent",
  city: "الرياض",
  district: "النرجس",
  type: "villa",
  since: 7,
  sort: "priceAsc",
  ranges: { priceMin: 500000, priceMax: 900000, areaMin: 300, areaMax: null, rooms: 3, baths: 2 },
});

describe("the words are the app's", () => {
  it("each order's pill is kPropertySortLabel's", () => {
    const block = schemaDart.slice(schemaDart.indexOf("kPropertySortLabel"));
    const dart = Object.fromEntries([...block.slice(0, block.indexOf("};")).matchAll(/PropertySort\.(\w+): '([^']+)'/g)]
      .map((m) => [m[1], m[2]]));
    expect(BOARD_SORT_LABEL).toEqual(dart);
  });

  it("each order's row in the drawer is _sortTitle's", () => {
    const block = sheetDart.slice(sheetDart.indexOf("_sortTitle"));
    const dart = Object.fromEntries([...block.slice(0, block.indexOf("};")).matchAll(/PropertySort\.(\w+): '([^']+)'/g)]
      .map((m) => [m[1], m[2]]));
    expect(SORT_TITLE).toEqual(dart);
  });

  it("the orders are the app's enum and the server's SORTS, in that order", () => {
    const enumBody = schemaDart.match(/enum PropertySort \{([^}]*)\}/)?.[1] ?? "";
    expect(enumBody.split(",").map((s) => s.trim()).filter(Boolean)).toEqual([...BOARD_SORTS]);
    const core = repo("backend/core/src/properties.ts").match(/export const SORTS = \[([^\]]*)\]/)?.[1] ?? "";
    expect(core.split(",").map((s) => s.trim().replace(/'/g, "")).filter(Boolean)).toEqual([...BOARD_SORTS]);
  });

  it("the posted-since windows are kPostedSinceOptions, in their order", () => {
    const dart = repo("mobile-app/lib/data/posted_since.dart");
    const list = dart.slice(dart.indexOf("kPostedSinceOptions"));
    const options = [...list.slice(0, list.indexOf("];")).matchAll(/PostedSince\((\d+), '([^']+)'\)/g)]
      .map((m) => ({ days: Number(m[1]), label: m[2] }));
    expect(POSTED_SINCE).toEqual(options);
  });

  it("the pills' templates are the Dart's", () => {
    for (const t of [
      "'كل المناطق'", "'$district — $city'", "'كل الأنواع'",
      "'السعر ${boardSpanLabel(ranges.priceMin, ranges.priceMax)} ريال'",
      "'المساحة ${boardSpanLabel(ranges.areaMin, ranges.areaMax)} م²'",
      "'الغرف: ${ranges.rooms} فأكثر'", "'دورات المياه: ${ranges.baths} فأكثر'",
      "'من ${groupDigits(min)} إلى ${groupDigits(max)}'", "'من ${groupDigits(min)}'", "'حتى ${groupDigits(max)}'",
    ]) expect(filtersDart, t).toContain(t);
  });
});

describe("the pills", () => {
  it("one per applied filter, in the drawer's order, in the app's words", () => {
    expect(boardTags(FULL).map((t) => [t.id, t.label])).toEqual([
      ["place", "النرجس — الرياض"],
      ["type", "فيلا"],
      ["since", "آخر أسبوع"],
      ["sort", "السعر: من الأقل"],
      ["price", "السعر من 500,000 إلى 900,000 ريال"],
      ["area", "المساحة من 300 م²"],
      ["rooms", "الغرف: 3 فأكثر"],
      ["baths", "دورات المياه: 2 فأكثر"],
    ]);
  });

  it("each «×» lifts that one filter alone, the offer kept", () => {
    const tags = boardTags(FULL);
    const without = (id: string) => tags.find((t) => t.id === id)!.without;
    expect(without("place")).toEqual({ ...FULL, city: "", district: "" });
    expect(without("type")).toEqual({ ...FULL, type: "" });
    expect(without("since")).toEqual({ ...FULL, since: 0 });
    // «الأقدم»'s «×» goes back to «الأحدث» (c6a5d5b2), as every order's does.
    expect(without("sort")).toEqual({ ...FULL, sort: "newest" });
    expect(boardTags({ ...FULL, sort: "oldest" }).find((t) => t.id === "sort")).toMatchObject({ label: "الأقدم" });
    expect(boardTags({ ...FULL, sort: "oldest" }).find((t) => t.id === "sort")!.without.sort).toBe("newest");
    expect(without("price").ranges).toEqual({ ...FULL.ranges, priceMin: null, priceMax: null });
    expect(without("area").ranges).toEqual({ ...FULL.ranges, areaMin: null, areaMax: null });
    expect(without("rooms").ranges).toEqual({ ...FULL.ranges, rooms: null });
    expect(without("baths").ranges).toEqual({ ...FULL.ranges, baths: null });
    for (const t of tags) expect(t.without.offerGroup).toBe("rent");
  });

  it("none at all when nothing is applied, and «مسح الكل» keeps the offer", () => {
    expect(boardTags(boardFilters({ offerGroup: "wanted" }))).toEqual([]);
    expect(clearedBoard(FULL)).toEqual(boardFilters({ offerGroup: "rent" }));
  });

  it("the spans and the place read the app's way", () => {
    expect(spanLabel(1, 2)).toBe("من 1 إلى 2");
    expect(spanLabel(1250000, null)).toBe("من 1,250,000");
    expect(spanLabel(null, 900000)).toBe("حتى 900,000");
    expect(spanLabel(null, null)).toBe("");
    expect(groupDigits(100000000000)).toBe("100,000,000,000");
    expect(placeLabel({ city: "", district: "" })).toBe("كل المناطق");
    expect(placeLabel({ city: "جدة", district: "" })).toBe("جدة");
  });
});

describe("the badge and the empty board", () => {
  it("counts each thing that narrows or reorders, the offer never", () => {
    expect(activeCount(FULL)).toBe(8);
    expect(activeCount(boardFilters({ offerGroup: "other" }))).toBe(0);
    expect(activeCount(boardFilters({ sort: "oldest" }))).toBe(1);
  });

  it("an order alone narrows nothing", () => {
    expect(narrows(boardFilters({ sort: "priceDesc" }))).toBe(false);
    expect(narrows(boardFilters({ since: 30 }))).toBe(true);
    expect(narrows(boardFilters({ ranges: { ...NO_RANGES, baths: 1 } }))).toBe(true);
  });
});

describe("the place", () => {
  it("a new city drops the حي unless one is given with it", () => {
    expect(withPlace(FULL, "جدة")).toMatchObject({ city: "جدة", district: "" });
    expect(withPlace(FULL, "الرياض")).toMatchObject({ city: "الرياض", district: "النرجس" });
    expect(withPlace(FULL, "جدة", "الروضة")).toMatchObject({ city: "جدة", district: "الروضة" });
    expect(withPlace(FULL, "")).toMatchObject({ city: "", district: "" });
  });
});

describe("the type", () => {
  it("names the type, its group, or every type", () => {
    expect(boardTypeLabel("")).toBe("كل الأنواع");
    expect(boardTypeLabel("villa")).toBe("فيلا");
    expect(boardTypeLabel("residential")).toBe("سكني");
    expect(boardTypeLabel("no-such-type")).toBe("كل الأنواع");
    expect(boardTypeGroup("villa")).toBe("residential");
    expect(boardTypeGroup("land")).toBe("land");
    expect(boardTypeGroup("")).toBeNull();
  });

  it("rooms and bathrooms mean nothing under land and spaces, and something under the rest", () => {
    expect(boardTypeHasRooms("land")).toBe(false);
    expect(boardTypeHasRooms("space")).toBe(false);
    for (const t of PROPERTY_TYPES.filter((t) => t.group === "land" || t.group === "space")) {
      expect(boardTypeHasRooms(t.key), t.key).toBe(false);
    }
    expect(boardTypeHasRooms("")).toBe(true);
    expect(boardTypeHasRooms("villa")).toBe(true);
    expect(boardTypeHasRooms("commercial")).toBe(true);
  });

  it("travels as a label the catalogue holds once, and reads back from a label or a key", () => {
    const labels = [...PROPERTY_GROUPS.map((g) => g.label), ...PROPERTY_TYPES.map((t) => t.label)];
    expect(new Set(labels).size).toBe(labels.length);
    expect(typeFromParam("سكني")).toBe("residential");
    expect(typeFromParam("فيلا")).toBe("villa");
    expect(typeFromParam("villa")).toBe("villa");
    expect(typeFromParam("land")).toBe("land");
    expect(typeFromParam("قصر طائر")).toBe("");
  });
});

describe("the URL", () => {
  it("says the filters, defaults left out, and reads them back", () => {
    const href = boardHref("/properties", FULL);
    expect(href).toBe(
      "/properties?offer=rent&city=%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6&district=%D8%A7%D9%84%D9%86%D8%B1%D8%AC%D8%B3"
      + "&type=%D9%81%D9%8A%D9%84%D8%A7&since=7&sort=priceAsc&pmin=500000&pmax=900000&amin=300&rooms=3&baths=2",
    );
    expect(boardFiltersFrom(new URLSearchParams(href.split("?")[1]))).toEqual(FULL);
    expect(boardHref("/properties", boardFilters())).toBe("/properties");
    expect(boardHref("/properties/map", boardFilters({ sort: "oldest" }))).toBe("/properties/map?sort=oldest");
  });

  it("reads what no control could have produced as absent, never clamped", () => {
    const f = boardFiltersFrom({
      offer: "all", district: "النرجس", type: "قصر طائر", since: "2", sort: "cheapest",
      pmin: "0", pmax: "1.5", amin: "-3", amax: "10000001", rooms: "51", baths: "٣",
    });
    expect(f).toEqual(boardFilters());
  });

  it("takes «الكل» as every place, and a حي only under a city", () => {
    expect(boardFiltersFrom({ city: "الكل", district: "النرجس" })).toMatchObject({ city: "", district: "" });
    expect(boardFiltersFrom({ city: "الرياض", district: "النرجس" })).toMatchObject({ city: "الرياض", district: "النرجس" });
    expect(boardSearch(boardFilters({ city: "", district: "النرجس" })).has("district")).toBe(false);
  });

  it("holds the map's pins under the filters, the order aside", () => {
    expect(pinsKey({ ...FULL, sort: "newest" })).toBe(pinsKey(FULL));
    expect(pinsKey({ ...FULL, sort: "oldest" })).toBe(pinsKey(FULL));
    expect(sameNarrowing(FULL, { ...FULL, sort: "priceDesc" })).toBe(true);
    expect(sameNarrowing(FULL, { ...FULL, since: 30 })).toBe(false);
    expect(pinsKey(FULL)).not.toContain("sort");
  });
});

describe("a typed number", () => {
  it("reads Arabic-Indic and Persian digits and the grouping commas, above zero and within the bound", () => {
    expect(wholeNumber("٥٠٠,٠٠٠", 100_000_000_000)).toBe(500000);
    expect(wholeNumber("۱۲۳", 1000)).toBe(123);
    expect(wholeNumber("1,250,000", 100_000_000_000)).toBe(1250000);
    expect(wholeNumber("0", 10)).toBeNull();
    expect(wholeNumber("", 10)).toBeNull();
    expect(wholeNumber("11", 10)).toBeNull();
  });
});

describe("the map's list in the board's order", () => {
  const rows = [
    { id: "a", price: 300 }, { id: "b", price: null }, { id: "c", price: 100 }, { id: "d", price: 300 }, { id: "e", price: 0 },
  ];
  const ids = (sort: (typeof BOARD_SORTS)[number]) => inBoardOrder(rows, sort, (r) => r.price).map((r) => r.id).join("");

  it("newest as sent, oldest reversed", () => {
    expect(ids("newest")).toBe("abcde");
    expect(ids("oldest")).toBe("edcba");
  });

  it("by price both ways, an advert with no price last, ties in the server's order", () => {
    expect(ids("priceAsc")).toBe("cadbe");
    expect(ids("priceDesc")).toBe("adcbe");
  });
});
