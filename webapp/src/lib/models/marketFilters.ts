// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Everything that narrows or orders the goods board («السوق»), as one value: what the drawer behind «الفلاتر» edits
 * as a draft and hands back whole, what the board's applied pills read, and what the board's URL carries — the site
 * half of `mobile-app/lib/data/listings/market_filters.dart` and `market_ranges.dart` (owner, 17 Nov 2026: «do the
 * same for the goods», as the property board's drawer, «cover everything»).
 *
 * The offer group is always set — the board's primary tab — so it is never counted as a filter and «مسح الكل» keeps it.
 *
 * ## The category travels as a KEY
 *
 * A group, or one of its types. Never a family: a family's types outnumber the ten H1 takes at once (مواد بناء has
 * 74), so the drawer uses one to reach its groups and filters by nothing until a group or a type is picked. Labels
 * cannot carry it — «أخرى» names a type in most groups and a family besides — so the URL writes the key, and still
 * reads a group's label, which is what the board wrote before the drawer.
 */
import {
  LISTING_FAMILY_LABEL,
  LISTING_GROUPS,
  groupInfo,
  typeSpec,
  type ListingFamily,
} from "@/lib/generated/listingSchema";
import { CONDITION_LABEL, type ListingCondition, type ListingOfferGroup } from "@/lib/models/listing";
import type { ListingsOptions } from "@/lib/data/listings";
import { sinceDate } from "@/lib/since";
import {
  POSTED_SINCE,
  groupDigits,
  placeLabel,
  postedSinceFor,
  spanLabel,
  type FilterTag,
} from "@/lib/models/boardFilters";

export const MARKET_OFFER_GROUPS: readonly ListingOfferGroup[] = ["sale", "rent", "wanted"];

/** The orders H1 takes (core's SORTS in backend/core/src/listings.ts): the app's `ListingSort` by its wire words. */
export const MARKET_SORTS = ["newest", "oldest", "priceAsc", "priceDesc"] as const;
export type MarketSort = (typeof MARKET_SORTS)[number];

/** A pill's words for an order: the app's `kListingSortLabel` (listing_model.dart). */
export const MARKET_SORT_LABEL: Record<MarketSort, string> = {
  newest: "الأحدث",
  oldest: "الأقدم",
  priceAsc: "الأقل سعراً",
  priceDesc: "الأعلى سعراً",
};

/** A condition anybody shops for: every one but «لم تُذكر». */
export type StatedCondition = Exclude<ListingCondition, "">;
export const MARKET_CONDITIONS: readonly StatedCondition[] = ["new", "likeNew", "used", "refurbished", "scrap"];

/** The «المزيد» set — the price window, a quantity floor, the brand, delivery — as H1 takes it (`MarketRanges`). */
export interface MarketRanges {
  priceMin: number | null;
  priceMax: number | null;
  qtyMin: number | null;
  /** From its first letters (0478), `""` for every brand. */
  brand: string;
  deliveryOnly: boolean;
}

export const NO_MARKET_RANGES: MarketRanges = { priceMin: null, priceMax: null, qtyMin: null, brand: "", deliveryOnly: false };

/** The site's bounds for the market board (`MarketRanges.maxPrice`, `maxQty`), and H1's `brand` maxLength. */
export const MAX_MARKET_PRICE = 100_000_000_000;
export const MAX_QTY = 100_000_000;
export const MAX_BRAND = 60;
export const QTY_DIGITS = 8;

/**
 * The brand as typed, made one the server takes (`MarketRanges.typedBrand`): blanks at either end gone and runs of
 * them one space, and no more than [MAX_BRAND] code points — H1 refuses a longer one. Blanks only are no brand.
 */
export function typedBrand(raw: string): string {
  const tidy = raw.trim().replace(/\s+/g, " ");
  const points = [...tidy];
  return points.length <= MAX_BRAND ? tidy : points.slice(0, MAX_BRAND).join("").trimEnd();
}

export const marketRangesAny = (r: MarketRanges): boolean =>
  r.priceMin !== null || r.priceMax !== null || r.qtyMin !== null || r.brand !== "" || r.deliveryOnly;

export interface MarketFilters {
  offerGroup: ListingOfferGroup;
  city: string;
  district: string;
  /** A type key, a group key, or `""` for every category. Never a family. */
  category: string;
  /** `null` for every condition. */
  condition: StatedCondition | null;
  since: number;
  sort: MarketSort;
  ranges: MarketRanges;
}

export function marketFilters(partial: Partial<MarketFilters> = {}): MarketFilters {
  return {
    offerGroup: partial.offerGroup ?? "sale",
    city: partial.city ?? "",
    district: partial.city ? (partial.district ?? "") : "",
    category: partial.category ?? "",
    condition: partial.condition ?? null,
    since: partial.since ?? 0,
    sort: partial.sort ?? "newest",
    ranges: { ...NO_MARKET_RANGES, ...partial.ranges },
  };
}

export const clearedMarket = (f: MarketFilters): MarketFilters => marketFilters({ offerGroup: f.offerGroup });

export const mHasPlace = (f: MarketFilters): boolean => f.city !== "";
export const mHasCategory = (f: MarketFilters): boolean => f.category !== "";
export const mHasCondition = (f: MarketFilters): boolean => f.condition !== null;
export const mHasSince = (f: MarketFilters): boolean => f.since !== 0;
export const mHasSort = (f: MarketFilters): boolean => f.sort !== "newest";
export const mHasPrice = (f: MarketFilters): boolean => f.ranges.priceMin !== null || f.ranges.priceMax !== null;
export const mHasQty = (f: MarketFilters): boolean => f.ranges.qtyMin !== null;
export const mHasBrand = (f: MarketFilters): boolean => f.ranges.brand !== "";
export const mHasDelivery = (f: MarketFilters): boolean => f.ranges.deliveryOnly;

/** What the «الفلاتر» badge shows (`activeCount`). */
export function marketActiveCount(f: MarketFilters): number {
  return [mHasPlace(f), mHasCategory(f), mHasCondition(f), mHasSince(f), mHasSort(f), mHasPrice(f), mHasQty(f),
    mHasBrand(f), mHasDelivery(f)].filter(Boolean).length;
}

/** Whether anything narrows the rows; the order alone narrows nothing (`narrows`). */
export const marketNarrows = (f: MarketFilters): boolean =>
  mHasPlace(f) || mHasCategory(f) || mHasCondition(f) || mHasSince(f) || marketRangesAny(f.ranges);

/** A category filter's name: the type, the whole group, or «كل الأصناف» (`marketCategoryLabel`). */
export function marketCategoryLabel(filter: string): string {
  if (filter === "") return "كل الأصناف";
  const type = typeSpec(filter);
  if (type) return type.label;
  return groupInfo(filter)?.label ?? "كل الأصناف";
}

/** The group a category filter sits in — the group itself, or the group of its type — or null. */
export function marketCategoryGroup(filter: string): string | null {
  if (filter === "") return null;
  const type = typeSpec(filter);
  if (type) return type.group;
  return groupInfo(filter) ? filter : null;
}

/** The family a category filter sits in, or null. */
export function marketCategoryFamily(filter: string): ListingFamily | null {
  const group = marketCategoryGroup(filter);
  return group ? ((groupInfo(group)?.family as ListingFamily | undefined) ?? null) : null;
}

/** The families, in the catalogue's order (`ListingFamily.values`). */
export const MARKET_FAMILIES = Object.keys(LISTING_FAMILY_LABEL) as ListingFamily[];

/** The applied filters, one pill each, in the drawer's order (`tags`). */
export function marketTags(f: MarketFilters): FilterTag<MarketFilters>[] {
  const out: FilterTag<MarketFilters>[] = [];
  const r = f.ranges;
  if (mHasPlace(f)) out.push({ id: "place", label: placeLabel(f), without: { ...f, city: "", district: "" } });
  if (mHasCategory(f)) out.push({ id: "category", label: marketCategoryLabel(f.category), without: { ...f, category: "" } });
  if (f.condition !== null) {
    out.push({ id: "condition", label: CONDITION_LABEL[f.condition], without: { ...f, condition: null } });
  }
  if (mHasSince(f)) out.push({ id: "since", label: postedSinceFor(f.since).label, without: { ...f, since: 0 } });
  if (mHasSort(f)) out.push({ id: "sort", label: MARKET_SORT_LABEL[f.sort], without: { ...f, sort: "newest" } });
  if (mHasPrice(f)) {
    out.push({
      id: "price",
      label: `السعر ${spanLabel(r.priceMin, r.priceMax)} ريال`,
      without: { ...f, ranges: { ...r, priceMin: null, priceMax: null } },
    });
  }
  if (r.qtyMin !== null) {
    out.push({ id: "qty", label: `الكمية: ${groupDigits(r.qtyMin)} فأكثر`, without: { ...f, ranges: { ...r, qtyMin: null } } });
  }
  if (mHasBrand(f)) out.push({ id: "brand", label: `الماركة: ${r.brand}`, without: { ...f, ranges: { ...r, brand: "" } } });
  if (mHasDelivery(f)) {
    out.push({ id: "delivery", label: "التوصيل متوفر", without: { ...f, ranges: { ...r, deliveryOnly: false } } });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------ the URL

type Search = URLSearchParams | Record<string, string | string[] | undefined>;

function read(search: Search, key: string): string {
  if (search instanceof URLSearchParams) return search.get(key) ?? "";
  const v = search[key];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function posInt(raw: string, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null;
}

/** A `category` value back to its key: a key, or a group's label (the board's old links). A family is no filter. */
export function categoryFromParam(raw: string): string {
  const v = raw.trim();
  if (v === "") return "";
  if (typeSpec(v) || groupInfo(v)) return v;
  return LISTING_GROUPS.find((g) => g.label === v)?.key ?? "";
}

/** A `condition` value: a condition's label (what the board writes), or its wire key. */
export function conditionFromParam(raw: string): StatedCondition | null {
  const v = raw.trim();
  return MARKET_CONDITIONS.find((c) => CONDITION_LABEL[c] === v || c === v) ?? null;
}

/** The filters a goods-board URL says. Anything a control could not have produced is read as absent. */
export function marketFiltersFrom(search: Search): MarketFilters {
  const offer = read(search, "offer");
  const city = read(search, "city").trim();
  const sort = read(search, "sort");
  const since = Number(read(search, "since"));
  return {
    offerGroup: (MARKET_OFFER_GROUPS as readonly string[]).includes(offer) ? (offer as ListingOfferGroup) : "sale",
    city: city === "الكل" ? "" : city,
    district: city && city !== "الكل" ? read(search, "district").trim() : "",
    category: categoryFromParam(read(search, "category")),
    condition: conditionFromParam(read(search, "condition")),
    since: POSTED_SINCE.some((o) => o.days === since && since > 0) ? since : 0,
    sort: (MARKET_SORTS as readonly string[]).includes(sort) ? (sort as MarketSort) : "newest",
    ranges: {
      priceMin: posInt(read(search, "pmin"), MAX_MARKET_PRICE),
      priceMax: posInt(read(search, "pmax"), MAX_MARKET_PRICE),
      qtyMin: posInt(read(search, "qmin"), MAX_QTY),
      brand: typedBrand(read(search, "brand")),
      deliveryOnly: read(search, "delivery") === "1",
    },
  };
}

/** The filters as the goods board's query string, defaults left out, in one fixed order. */
export function marketSearch(f: MarketFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.offerGroup !== "sale") p.set("offer", f.offerGroup);
  if (f.city) p.set("city", f.city);
  if (f.city && f.district) p.set("district", f.district);
  if (f.category) p.set("category", f.category);
  if (f.condition) p.set("condition", CONDITION_LABEL[f.condition]);
  if (f.since) p.set("since", String(f.since));
  if (f.sort !== "newest") p.set("sort", f.sort);
  const r = f.ranges;
  if (r.priceMin !== null) p.set("pmin", String(r.priceMin));
  if (r.priceMax !== null) p.set("pmax", String(r.priceMax));
  if (r.qtyMin !== null) p.set("qmin", String(r.qtyMin));
  if (r.brand) p.set("brand", r.brand);
  if (r.deliveryOnly) p.set("delivery", "1");
  return p;
}

export function marketHref(base: string, f: MarketFilters): string {
  const s = marketSearch(f).toString();
  return s ? `${base}?${s}` : base;
}

/**
 * The filters as the goods board's data layer takes them (`ListingsOptions`): the place, a حي only under it, the
 * category key, the condition, the «المزيد» set (the brand to H1, matched from its first letters), the window as its
 * first day, the order.
 */
export function marketOptions(f: MarketFilters): ListingsOptions {
  return {
    offerGroup: f.offerGroup,
    place: f.city || undefined,
    district: f.city && f.district ? f.district : undefined,
    category: f.category || undefined,
    condition: f.condition ?? undefined,
    brand: f.ranges.brand || undefined,
    deliveryOnly: f.ranges.deliveryOnly,
    qtyMin: f.ranges.qtyMin,
    priceMin: f.ranges.priceMin,
    priceMax: f.ranges.priceMax,
    postedAfter: sinceDate(f.since ? String(f.since) : null),
    sort: f.sort,
  };
}
