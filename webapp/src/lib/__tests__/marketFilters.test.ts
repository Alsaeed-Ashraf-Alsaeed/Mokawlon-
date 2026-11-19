// منصة مقاولون — the goods board's filters: the app's MarketFilters and MarketRanges, on the site.
//
// Expectations written out by hand; the words the pills print read off the Dart they were copied from.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MARKET_FAMILIES, MARKET_SORTS, MARKET_SORT_LABEL, MAX_BRAND, NO_MARKET_RANGES, categoryFromParam,
  clearedMarket, conditionFromParam, marketActiveCount, marketCategoryFamily, marketCategoryGroup,
  marketCategoryLabel, marketFilters, marketFiltersFrom, marketHref, marketNarrows, marketSearch, marketTags,
  typedBrand, type MarketFilters,
} from "@/lib/models/marketFilters";
import { LISTING_GROUPS, typesInGroup } from "@/lib/generated/listingSchema";
import { SORT_TITLE } from "@/lib/models/boardFilters";

const repo = (path: string) => readFileSync(join(process.cwd(), "..", path), "utf8");
const filtersDart = repo("mobile-app/lib/data/listings/market_filters.dart");
const modelDart = repo("mobile-app/lib/data/models/listing_model.dart");
const sheetDart = repo("mobile-app/lib/ui/widgets/marketplace/market_filters_sheet.dart");
const apiDart = repo("mobile-app/lib/data/api/listings_api.dart");

/** The app's ListingSort names, by the wire word `_sortWord` sends for each. */
const WIRE: Record<string, string> = Object.fromEntries(
  [...apiDart.slice(apiDart.indexOf("_sortWord")).matchAll(/case ListingSort\.(\w+):\s*return '(\w+)';/g)]
    .map((m) => [m[1], m[2]]),
);

const FULL: MarketFilters = marketFilters({
  offerGroup: "rent",
  city: "جدة",
  district: "الروضة",
  category: "binders",
  condition: "used",
  since: 30,
  sort: "priceDesc",
  ranges: { priceMin: null, priceMax: 2000, qtyMin: 1500, brand: "كاتربيلر", deliveryOnly: true },
});

describe("the words are the app's", () => {
  it("each order's pill is kListingSortLabel's, by the word the app sends for it", () => {
    const block = modelDart.slice(modelDart.indexOf("kListingSortLabel"));
    const dart = Object.fromEntries([...block.slice(0, block.indexOf("};")).matchAll(/ListingSort\.(\w+): '([^']+)'/g)]
      .map((m) => [WIRE[m[1]], m[2]]));
    expect(MARKET_SORT_LABEL).toEqual(dart);
  });

  it("each order's row in the drawer is the goods sheet's _sortTitle", () => {
    const block = sheetDart.slice(sheetDart.indexOf("_sortTitle"));
    const dart = Object.fromEntries([...block.slice(0, block.indexOf("};")).matchAll(/ListingSort\.(\w+): '([^']+)'/g)]
      .map((m) => [WIRE[m[1]], m[2]]));
    expect(SORT_TITLE).toEqual(dart);
  });

  it("the orders are the server's SORTS, and every one the app sends", () => {
    const core = repo("backend/core/src/listings.ts").match(/export const SORTS = \[([^\]]*)\]/)?.[1] ?? "";
    expect(core.split(",").map((s) => s.trim().replace(/'/g, "")).filter(Boolean)).toEqual([...MARKET_SORTS]);
    expect(Object.values(WIRE).sort()).toEqual([...MARKET_SORTS].sort());
  });

  it("the pills' templates are the Dart's", () => {
    for (const t of [
      "'كل الأصناف'", "'السعر ${boardSpanLabel(ranges.priceMin, ranges.priceMax)} ريال'",
      "'الكمية: ${groupDigits(ranges.qtyMin!)} فأكثر'", "'الماركة: ${ranges.brand}'", "'التوصيل متوفر'",
    ]) expect(filtersDart, t).toContain(t);
  });

  it("the families are the app's, in its order", () => {
    const schema = repo("mobile-app/lib/data/marketplace/listing_schema.dart");
    const body = schema.match(/enum ListingFamily \{([^}]*)\}/)?.[1] ?? "";
    expect(MARKET_FAMILIES).toEqual(body.split(",").map((s) => s.trim()).filter(Boolean));
  });
});

describe("the pills", () => {
  it("one per applied filter, in the drawer's order", () => {
    expect(marketTags(FULL).map((t) => [t.id, t.label])).toEqual([
      ["place", "الروضة — جدة"],
      ["category", "الأسمنت والروابط"],
      ["condition", "مستعمل"],
      ["since", "آخر ٣٠ يوماً"],
      ["sort", "الأعلى سعراً"],
      ["price", "السعر حتى 2,000 ريال"],
      ["qty", "الكمية: 1,500 فأكثر"],
      ["brand", "الماركة: كاتربيلر"],
      ["delivery", "التوصيل متوفر"],
    ]);
  });

  it("each «×» lifts that one alone; «الأقدم»'s goes back to «الأحدث»", () => {
    const without = (f: MarketFilters, id: string) => marketTags(f).find((t) => t.id === id)!.without;
    expect(without(FULL, "condition")).toEqual({ ...FULL, condition: null });
    expect(without(FULL, "qty").ranges).toEqual({ ...FULL.ranges, qtyMin: null });
    expect(without(FULL, "brand").ranges).toEqual({ ...FULL.ranges, brand: "" });
    expect(without(FULL, "delivery").ranges).toEqual({ ...FULL.ranges, deliveryOnly: false });
    expect(without({ ...FULL, sort: "oldest" }, "sort").sort).toBe("newest");
    expect(clearedMarket(FULL)).toEqual(marketFilters({ offerGroup: "rent" }));
  });

  it("counts nine kinds, and the order alone narrows nothing", () => {
    expect(marketActiveCount(FULL)).toBe(9);
    expect(marketNarrows(marketFilters({ sort: "oldest" }))).toBe(false);
    expect(marketNarrows(marketFilters({ ranges: { ...NO_MARKET_RANGES, deliveryOnly: true } }))).toBe(true);
  });
});

describe("the category", () => {
  it("names a type, a group, or every category; a family is never a filter", () => {
    expect(marketCategoryLabel("")).toBe("كل الأصناف");
    expect(marketCategoryLabel("binders")).toBe("الأسمنت والروابط");
    expect(marketCategoryLabel("materials")).toBe("كل الأصناف");
    expect(categoryFromParam("materials")).toBe("");
    expect(marketCategoryGroup("binders")).toBe("binders");
    expect(marketCategoryFamily("binders")).toBe("materials");
  });

  it("reads a key, or a group's label as the board wrote it before", () => {
    const type = typesInGroup("binders")[0];
    expect(categoryFromParam(type.key)).toBe(type.key);
    expect(marketCategoryGroup(type.key)).toBe("binders");
    expect(categoryFromParam("الأسمنت والروابط")).toBe("binders");
    expect(categoryFromParam("أخرى")).toBe("");
  });

  it("every group holds ten types or fewer, so a group filter is never cut short (H1 takes ten keys)", () => {
    for (const g of LISTING_GROUPS) expect(typesInGroup(g.key).length, g.key).toBeLessThanOrEqual(10);
  });
});

describe("the brand", () => {
  it("is tidied as the server takes it", () => {
    expect(typedBrand("  كاتر   بلر  ")).toBe("كاتر بلر");
    expect(typedBrand("   ")).toBe("");
    // Code points, not UTF-16 units: an emoji is one.
    const long = "😀".repeat(MAX_BRAND + 5);
    expect([...typedBrand(long)].length).toBe(MAX_BRAND);
    expect(typedBrand(`${"ب".repeat(MAX_BRAND - 1)} x`)).toBe("ب".repeat(MAX_BRAND - 1));
  });
});

describe("the URL", () => {
  it("says the filters and reads them back", () => {
    const href = marketHref("/marketplace", FULL);
    expect(href.startsWith("/marketplace?offer=rent&city=")).toBe(true);
    expect(href).toContain("&category=binders&condition=");
    expect(href).toContain("&since=30&sort=priceDesc&pmax=2000&qmin=1500&brand=");
    expect(href.endsWith("&delivery=1")).toBe(true);
    expect(marketFiltersFrom(new URLSearchParams(href.split("?")[1]))).toEqual(FULL);
    expect(marketHref("/marketplace", marketFilters())).toBe("/marketplace");
  });

  it("reads a condition by its label or its key, and nothing else", () => {
    expect(conditionFromParam("مستعمل")).toBe("used");
    expect(conditionFromParam("likeNew")).toBe("likeNew");
    expect(conditionFromParam("")).toBeNull();
    expect(conditionFromParam("isNew")).toBeNull();
  });

  it("reads what no control could have produced as absent", () => {
    expect(marketFiltersFrom({
      offer: "other", sort: "cheapest", since: "3", pmin: "0", qmin: "100000001", delivery: "true", district: "الروضة",
    })).toEqual(marketFilters());
    expect(marketSearch(marketFilters({ ranges: { ...NO_MARKET_RANGES, brand: "" } })).toString()).toBe("");
  });
});
