// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Everything that narrows or orders the public property board, as one value: what the drawer behind «الفلاتر» edits
 * as a draft and hands back whole, what the board's applied pills read, and what the board's URL carries — the site
 * half of `mobile-app/lib/data/properties/board_filters.dart` (owner, 17 Nov 2026: one drawer — the offer, the place,
 * the type, the time, then the order by time or by price, and the price from–to).
 *
 * The offer group is always set — it is the board's primary tab, and there is no «all offers» query to fall back to —
 * so it is never counted as a filter and «مسح الكل» keeps it.
 *
 * ## The URL is the state
 *
 * The board is a server page: what it shows is what its query string says, so a filter applied is a navigation and a
 * board read, ONE per «عرض النتائج» however many fields changed (the app's one read per apply). The same string
 * carries the filters from the list to the map and back («القائمة»), so the two views ask the same question. A type
 * travels as its Arabic LABEL, as it always has (the home page's group links write `?type=<label>`): the property
 * catalogue's labels are unique, which a test holds.
 */
import { PROPERTY_GROUPS, PROPERTY_TYPES, typeSpec } from "@/lib/generated/propertySchema";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";
import type { OfferGroup } from "@/lib/models/property";
import { TYPE_AREA } from "@/lib/models/propertyAsked";
import {
  NO_SPECS, SPEC_FILTER_MAX_LENGTH, specsKeptFor, specsQuery, typeFilterOfferedUnder, typeFilterTagLabel,
  typeFiltersFor, withSpec, type TypeSpecs,
} from "@/lib/models/typeFilters";
import { keepDigits } from "@/lib/digits";
import { sinceDate } from "@/lib/since";
import type { PropertiesOptions } from "@/lib/data/properties";

export const OFFER_GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];

/** The orders G1 takes (core's SORTS in backend/core/src/properties.ts), the board's default first. */
export const BOARD_SORTS = ["newest", "oldest", "priceAsc", "priceDesc"] as const;
export type BoardSort = (typeof BOARD_SORTS)[number];

/** A pill's words for an order: the app's `kPropertySortLabel` (property_schema.dart). */
export const BOARD_SORT_LABEL: Record<BoardSort, string> = {
  newest: "الأحدث",
  oldest: "الأقدم",
  priceAsc: "السعر: من الأقل",
  priceDesc: "السعر: من الأعلى",
};

/** An order as the drawer's «الترتيب» names it: the app's `_sortTitle` (board_filters_sheet.dart). */
export const SORT_TITLE: Record<BoardSort, string> = {
  newest: "الأحدث أولًا",
  oldest: "الأقدم أولًا",
  priceAsc: "من الأقل سعرًا إلى الأعلى",
  priceDesc: "من الأعلى سعرًا إلى الأقل",
};

export const isPriceSort = (sort: BoardSort): boolean => sort === "priceAsc" || sort === "priceDesc";

/** One «تاريخ النشر» window: the app's `PostedSince` (posted_since.dart). `0` is «أي وقت», no window at all. */
export interface PostedSinceOption {
  days: number;
  label: string;
}

/** The app's `kPostedSinceOptions`, widest first — the drawer's pills, in their order. */
export const POSTED_SINCE: readonly PostedSinceOption[] = [
  { days: 0, label: "أي وقت" },
  { days: 1, label: "آخر ٢٤ ساعة" },
  { days: 7, label: "آخر أسبوع" },
  { days: 30, label: "آخر ٣٠ يوماً" },
  { days: 90, label: "آخر ٣ أشهر" },
];

/** The window [days] names, or «أي وقت» when it names none — rejected, never clamped (`postedSinceFor`). */
export function postedSinceFor(days: number): PostedSinceOption {
  return POSTED_SINCE.find((o) => o.days === days) ?? POSTED_SINCE[0];
}

/** The board's six ranges, as G1 takes them; `null` is no filter. The app's `BoardRanges`. */
export interface BoardRanges {
  priceMin: number | null;
  priceMax: number | null;
  areaMin: number | null;
  areaMax: number | null;
  rooms: number | null;
  baths: number | null;
}

export const NO_RANGES: BoardRanges = {
  priceMin: null, priceMax: null, areaMin: null, areaMax: null, rooms: null, baths: null,
};

/** The bounds a range is read within (`BoardRanges.maxPrice` …): past them a number is no filter, never clamped. */
export const MAX_PRICE = 100_000_000_000;
export const MAX_AREA = 10_000_000;
export const MAX_COUNT = 50;

/** How many digits each field takes as typed (the drawer's `GroupedDigitsFormatter(maxDigits)`). */
export const PRICE_DIGITS = 11;
export const AREA_DIGITS = 7;

export interface BoardFilters {
  offerGroup: OfferGroup;
  /** A city or a region, `""` for every place. */
  city: string;
  /** A حي of `city`, `""` for every district. Meaningless without a city. */
  district: string;
  /** A catalogue type key, a group key, or `""` for every type. */
  type: string;
  /** The «تاريخ النشر» window in days, `0` for any time. */
  since: number;
  sort: BoardSort;
  ranges: BoardRanges;
  /**
   * The ONE type's own filters (owner, 19 Nov 2026: «the filters should show the filters that are linked to that type
   * only»): none unless `type` is one type ([boardWith]). The floors count rides here too, and goes out as its own
   * parameter (`specsQuery`, typeFilters.ts).
   */
  specs: TypeSpecs;
}

/** What [boardWith] may replace; a field left out is kept. */
export type BoardChanges = Partial<Omit<BoardFilters, "ranges" | "specs">> & {
  ranges?: Partial<BoardRanges>;
  specs?: Readonly<Record<string, unknown>>;
};

const EVERYTHING: BoardFilters = {
  offerGroup: "sale", city: "", district: "", type: "", since: 0, sort: "newest", ranges: NO_RANGES, specs: NO_SPECS,
};

/**
 * THE ONE RULE every set of filters is built through: the app's `BoardFilters.copyWith` (9008b09c4). [f] with the
 * fields of [c] replaced, and always as the board can ask them under the tab:
 *  - a type with no offer under the tab goes with it, as a حي goes with its city: a bed space is never for sale, an
 *    off-plan project never for rent, and a type the drawer does not show would narrow the board out of sight;
 *  - the type's own filters belong to the type, so a new type starts with none, and any set keeps only what the type
 *    is asked under the tab («الفئة» is a rent question: it goes when the tab turns to للبيع), so neither the drawer,
 *    a tab on the board nor a hand-edited URL can send what G1 refuses (400 `bad_spec_filter`);
 *  - rooms, bathrooms and the area go where the drawer does not offer them ([boardRangesFor]): each could only match
 *    nothing.
 * A chip in the drawer, a tab, a pill's «×» and a URL read on load or from a shared link all build their set here.
 */
export function boardWith(f: BoardFilters, c: BoardChanges = {}): BoardFilters {
  const offerGroup = c.offerGroup ?? f.offerGroup;
  const city = (c.city ?? f.city).trim();
  const wanted = c.type ?? f.type;
  const type = typeFilterOfferedUnder(wanted, offerGroup) ? wanted : "";
  return {
    offerGroup,
    city,
    // A حي belongs to the city above it: a new city drops it unless one is given with it, and no city holds none.
    district: city ? (c.district ?? (city === f.city ? f.district : "")).trim() : "",
    type,
    since: c.since ?? f.since,
    sort: c.sort ?? f.sort,
    ranges: boardRangesFor(type, offerGroup, { ...f.ranges, ...c.ranges }),
    specs: specsKeptFor(c.specs ?? (type === f.type ? f.specs : NO_SPECS), type, offerGroup),
  };
}

/** A set from nothing: every field the board's default but those given, through the one rule. */
export function boardFilters(partial: BoardChanges = {}): BoardFilters {
  return boardWith(EVERYTHING, partial);
}

/** Every filter off, the offer tab kept (`cleared()`). */
export const clearedBoard = (f: BoardFilters): BoardFilters => boardFilters({ offerGroup: f.offerGroup });

/** A new place: a حي belongs to the city above it, so a new city drops it unless one is given with it (`copyWith`). */
export function withPlace(f: BoardFilters, city: string, district?: string): BoardFilters {
  return boardWith(f, { city, district: district ?? (city.trim() === f.city ? f.district : "") });
}

export const hasPlace = (f: BoardFilters): boolean => f.city !== "";
export const hasType = (f: BoardFilters): boolean => f.type !== "";
export const hasSince = (f: BoardFilters): boolean => f.since !== 0;
export const hasSort = (f: BoardFilters): boolean => f.sort !== "newest";
export const hasPrice = (f: BoardFilters): boolean => f.ranges.priceMin !== null || f.ranges.priceMax !== null;
export const hasArea = (f: BoardFilters): boolean => f.ranges.areaMin !== null || f.ranges.areaMax !== null;
export const hasRooms = (f: BoardFilters): boolean => f.ranges.rooms !== null;
export const hasBaths = (f: BoardFilters): boolean => f.ranges.baths !== null;

export const rangesAny = (r: BoardRanges): boolean =>
  r.priceMin !== null || r.priceMax !== null || r.areaMin !== null || r.areaMax !== null || r.rooms !== null
  || r.baths !== null;

/** What the «الفلاتر» badge shows: one for each thing that narrows or reorders the board, each of the type's own
 *  filters included — one pill each in [boardTags] (`activeCount`). */
export function activeCount(f: BoardFilters): number {
  return [hasPlace(f), hasType(f), hasSince(f), hasSort(f), hasPrice(f), hasArea(f), hasRooms(f), hasBaths(f)]
    .filter(Boolean).length + Object.keys(f.specs).length;
}

/** Whether anything narrows the rows (the order alone narrows nothing): «no match for your filters» against
 *  «nothing here yet» (`narrows`). */
export const narrows = (f: BoardFilters): boolean => hasPlace(f) || hasType(f) || hasSince(f) || rangesAny(f.ranges);

/** Equal filters, the order aside: the map's pins answer the same whatever the order (the app's pins cache key). */
export function sameNarrowing(a: BoardFilters, b: BoardFilters): boolean {
  return pinsKey(a) === pinsKey(b);
}

/** The place as the board names it: the حي first, the rung the reader is checking (`placeLabel`). */
export function placeLabel(f: { city: string; district: string }): string {
  if (f.city === "") return "كل المناطق";
  return f.district === "" ? f.city : `${f.district} — ${f.city}`;
}

/** A type filter's name: the type, the whole group, or «كل الأنواع» (`boardTypeLabel`). */
export function boardTypeLabel(filter: string): string {
  if (filter === "") return "كل الأنواع";
  const type = typeSpec(filter);
  if (type) return type.label;
  return PROPERTY_GROUPS.find((g) => g.key === filter)?.label ?? "كل الأنواع";
}

/** The group a type filter sits in — the group itself, or the group of its type — or null (`boardTypeGroup`). */
export function boardTypeGroup(filter: string): string | null {
  if (filter === "") return null;
  const type = typeSpec(filter);
  if (type) return type.group;
  return PROPERTY_GROUPS.some((g) => g.key === filter) ? filter : null;
}

/** Whether rooms and bathrooms mean anything under a type filter: not for land, nor for a parking space or a bare
 *  plot of space, where a «3 rooms or more» would match nothing (`boardTypeHasRooms`). */
export function boardTypeHasRooms(filter: string): boolean {
  const group = boardTypeGroup(filter);
  return group !== "land" && group !== "space";
}

/**
 * The steps the drawer's count chips offer for [param] — `rooms` («عدد الغرف») or `baths` («دورات المياه») — under
 * [typeFilter] and [group]; none when the chips are not shown (`boardCountSteps`). ONE type reads its own list
 * (`typeFiltersFor`): a workers' housing counts its rooms by the tens, a hotel its `roomsCount`, and a room, a studio or
 * a bed space has no such chip at all. A group or every type keeps 1+ … 5+ wherever the group has rooms.
 */
export function boardCountSteps(typeFilter: string, group: string, param: "rooms" | "baths"): readonly number[] {
  if (typeSpec(typeFilter)) return typeFiltersFor(typeFilter, group).find((f) => f.countParam === param)?.steps ?? [];
  return boardTypeHasRooms(typeFilter) ? [1, 2, 3, 4, 5] : [];
}

/** Whether the board asks an area under [typeFilter]: a group and every type always do, and ONE type only when its form
 *  asks one — a bed, a parking bay and an advertising board have none (`boardTypeHasArea`). */
export function boardTypeHasArea(typeFilter: string): boolean {
  return !typeSpec(typeFilter) || TYPE_AREA[typeFilter] !== null;
}

/**
 * The drawer's area block in the ONE type's own words («مساحة الأرض», «مساحة الشقة»), or null when the type is asked no
 * area and the block is hidden (`boardAreaLabel`, board_filters_sheet.dart). A group, every type, and a «مطلوب» ad
 * (whose area is what the seeker needs) read «المساحة».
 */
export function boardAreaLabel(typeFilter: string, group: string): string | null {
  if (!boardTypeHasArea(typeFilter)) return null;
  const area = typeSpec(typeFilter) ? TYPE_AREA[typeFilter] : undefined;
  return !area || group === "wanted" ? "المساحة" : area.label;
}

/** [ranges] as the board can ask them under [typeFilter] and [group] (`boardRangesFor`): a count the drawer does not
 *  offer there and an area the type is not asked are dropped; the price is every type's. */
export function boardRangesFor(typeFilter: string, group: string, ranges: BoardRanges): BoardRanges {
  const rooms = ranges.rooms === null || boardCountSteps(typeFilter, group, "rooms").length > 0;
  const baths = ranges.baths === null || boardCountSteps(typeFilter, group, "baths").length > 0;
  const area = (ranges.areaMin === null && ranges.areaMax === null) || boardTypeHasArea(typeFilter);
  if (rooms && baths && area) return ranges;
  return {
    priceMin: ranges.priceMin,
    priceMax: ranges.priceMax,
    areaMin: area ? ranges.areaMin : null,
    areaMax: area ? ranges.areaMax : null,
    rooms: rooms ? ranges.rooms : null,
    baths: baths ? ranges.baths : null,
  };
}

/** The types of one group, in the catalogue's order (`typesInGroup`). */
export const propertyTypesIn = (group: string) => PROPERTY_TYPES.filter((t) => t.group === group);

/** 1250000 → «1,250,000» (`groupDigits`). */
export function groupDigits(value: number): string {
  const raw = String(Math.trunc(value));
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    if (i > 0 && (raw.length - i) % 3 === 0) out += ",";
    out += raw[i];
  }
  return out;
}

/** «من 500,000 إلى 900,000», «من 500,000», «حتى 900,000». Words, not a dash: a dash between two numbers in a
 *  right-to-left line is read in either order (`boardSpanLabel`). */
export function spanLabel(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `من ${groupDigits(min)} إلى ${groupDigits(max)}`;
  if (min !== null) return `من ${groupDigits(min)}`;
  if (max !== null) return `حتى ${groupDigits(max)}`;
  return "";
}

/**
 * The site's rule for a board range, as the app reads it (`boardWholeNumber` over `asciiDigits`): the digits typed —
 * Arabic-Indic and Persian read as 0–9, the grouping commas dropped — as a whole number above zero and within [max],
 * or no filter at all. Never clamped: a number past the bound is what a control could not have meant.
 */
export function wholeNumber(raw: string | null | undefined, max: number): number | null {
  const digits = keepDigits(raw ?? "");
  if (digits === "") return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null;
}

/** A query-string integer: digits only, above zero and within [max], or absent (the page's old `posInt`). */
function posInt(raw: string | null | undefined, max: number): number | null {
  if (raw === null || raw === undefined || !/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null;
}

/** One applied filter as a pill on the board: its label, and the filters with it removed (`BoardFilterTag`). */
export interface FilterTag<F> {
  id: string;
  label: string;
  without: F;
}

/**
 * The applied filters, one pill each, in the drawer's order; each knows the filters without it, built through the one
 * rule (`tags`): the type's «×» takes the type's own filters with it. Then the type's own filters, one pill each in the
 * drawer's order («مصعد», «الدور: حتى 3», «الفئة: عوائل، عزّاب», «عدد الأدوار: 2 فأكثر»), each lifting itself alone.
 */
export function boardTags(f: BoardFilters): FilterTag<BoardFilters>[] {
  const out: FilterTag<BoardFilters>[] = [];
  const r = f.ranges;
  const without = (c: BoardChanges) => boardWith(f, c);
  if (hasPlace(f)) out.push({ id: "place", label: placeLabel(f), without: without({ city: "", district: "" }) });
  if (hasType(f)) out.push({ id: "type", label: boardTypeLabel(f.type), without: without({ type: "" }) });
  if (hasSince(f)) out.push({ id: "since", label: postedSinceFor(f.since).label, without: without({ since: 0 }) });
  if (hasSort(f)) out.push({ id: "sort", label: BOARD_SORT_LABEL[f.sort], without: without({ sort: "newest" }) });
  if (hasPrice(f)) {
    out.push({
      id: "price",
      label: `السعر ${spanLabel(r.priceMin, r.priceMax)} ريال`,
      without: without({ ranges: { priceMin: null, priceMax: null } }),
    });
  }
  if (hasArea(f)) {
    out.push({
      id: "area",
      label: `المساحة ${spanLabel(r.areaMin, r.areaMax)} م²`,
      without: without({ ranges: { areaMin: null, areaMax: null } }),
    });
  }
  if (hasRooms(f)) {
    out.push({ id: "rooms", label: `الغرف: ${r.rooms} فأكثر`, without: without({ ranges: { rooms: null } }) });
  }
  if (hasBaths(f)) {
    out.push({ id: "baths", label: `دورات المياه: ${r.baths} فأكثر`, without: without({ ranges: { baths: null } }) });
  }
  for (const t of typeFiltersFor(f.type, f.offerGroup)) {
    const value = Object.prototype.hasOwnProperty.call(f.specs, t.key) ? f.specs[t.key] : undefined;
    if (value === undefined) continue;
    out.push({ id: `spec-${t.key}`, label: typeFilterTagLabel(t, value), without: without({ specs: withSpec(f.specs, t.key, null) }) });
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

/** A `type` value back to its key: a group's or a type's label (what the board writes), or a key itself. */
export function typeFromParam(raw: string): string {
  const v = raw.trim();
  if (v === "") return "";
  const group = PROPERTY_GROUPS.find((g) => g.label === v);
  if (group) return group.key;
  const type = PROPERTY_TYPES.find((t) => t.label === v);
  if (type) return type.key;
  if (typeSpec(v) || PROPERTY_GROUPS.some((g) => g.key === v)) return v;
  return "";
}

/** The `spec` a URL carries, as an object for the rule to check, or none: JSON no longer than the server takes. */
function specParam(raw: string): Record<string, unknown> {
  if (raw === "" || raw.length > SPEC_FILTER_MAX_LENGTH) return {};
  try {
    const v: unknown = JSON.parse(raw);
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A type key as the URL writes it: its label. */
export const typeToParam = (key: string): string => (key === "" ? "" : boardTypeLabel(key));

/**
 * The filters a board URL says, read on load or from a shared link. Anything a control could not have produced is read
 * as absent, never clamped, and the set is built through the one rule ([boardWith]): a type the tab cannot hold, and a
 * count or an area the type has none of, are dropped rather than sent.
 */
export function boardFiltersFrom(search: Search): BoardFilters {
  const offer = read(search, "offer");
  const city = read(search, "city").trim();
  const sort = read(search, "sort");
  const since = Number(read(search, "since"));
  return boardFilters({
    offerGroup: (OFFER_GROUPS as readonly string[]).includes(offer) ? (offer as OfferGroup) : "sale",
    city: city === "الكل" ? "" : city,
    // Only alongside a city: a district on its own names nothing the query can narrow.
    district: city && city !== "الكل" ? read(search, "district").trim() : "",
    type: typeFromParam(read(search, "type")),
    since: POSTED_SINCE.some((o) => o.days === since && since > 0) ? since : 0,
    sort: (BOARD_SORTS as readonly string[]).includes(sort) ? (sort as BoardSort) : "newest",
    ranges: {
      priceMin: posInt(read(search, "pmin"), MAX_PRICE),
      priceMax: posInt(read(search, "pmax"), MAX_PRICE),
      areaMin: posInt(read(search, "amin"), MAX_AREA),
      areaMax: posInt(read(search, "amax"), MAX_AREA),
      rooms: posInt(read(search, "rooms"), MAX_COUNT),
      baths: posInt(read(search, "baths"), MAX_COUNT),
    },
    // The ONE type's own filters, as the board writes them: `floors` alone, the rest as one `spec`. What the type is not
    // asked under the tab, or a value it does not take, the rule drops.
    specs: { ...specParam(read(search, "spec")), ...floorsParam(posInt(read(search, "floors"), MAX_COUNT)) },
  });
}

const floorsParam = (n: number | null): Record<string, unknown> => (n === null ? {} : { floors: { min: n } });

/** The ONE type's own filters as the wire takes them — `floors` and `spec`, its keys sorted — and only beside one type
 *  (`if (propertyTypes.length == 1) ...specs.query`, properties_api.dart): G1 and G3 refuse them beside a group. */
const specWire = (f: BoardFilters): { floors?: number; spec?: string } => (typeSpec(f.type) ? specsQuery(f.specs) : {});

/** The filters as the board's query string, defaults left out, in one fixed order. */
export function boardSearch(f: BoardFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.offerGroup !== "sale") p.set("offer", f.offerGroup);
  if (f.city) p.set("city", f.city);
  if (f.city && f.district) p.set("district", f.district);
  if (f.type) p.set("type", typeToParam(f.type));
  if (f.since) p.set("since", String(f.since));
  if (f.sort !== "newest") p.set("sort", f.sort);
  const r = f.ranges;
  for (const [k, v] of [["pmin", r.priceMin], ["pmax", r.priceMax], ["amin", r.areaMin], ["amax", r.areaMax],
    ["rooms", r.rooms], ["baths", r.baths]] as const) {
    if (v !== null) p.set(k, String(v));
  }
  const { floors, spec } = specWire(f);
  if (floors !== undefined) p.set("floors", String(floors));
  if (spec !== undefined) p.set("spec", spec);
  return p;
}

/** A board address: [base] (the list or the map) under [f]. */
export function boardHref(base: string, f: BoardFilters): string {
  const s = boardSearch(f).toString();
  return s ? `${base}?${s}` : base;
}

/**
 * The filters as the board's data layer takes them (`PropertiesOptions`): the place, a حي only under its place, the
 * type key, the window as its first day, the order, the six ranges, and beside ONE type its `floors` and `spec`. One
 * translation for the list and the map, so the two ask the same question in the same read they already make.
 */
export function boardOptions(f: BoardFilters): PropertiesOptions {
  return {
    offerGroup: f.offerGroup,
    place: f.city || undefined,
    district: f.city && f.district ? f.district : undefined,
    type: f.type || undefined,
    postedAfter: sinceDate(f.since ? String(f.since) : null),
    sort: f.sort,
    ...f.ranges,
    ...specWire(f),
  };
}

/** What the map's pins are held and asked under: the filters, the order aside (it changes no pin). */
export function pinsKey(f: BoardFilters): string {
  return boardSearch({ ...f, sort: "newest" }).toString();
}

export { OFFER_GROUP_LABEL };

/**
 * The map's list in the board's order (the drawer's «الترتيب»): the pins come newest first from the server, so newest
 * is their order and oldest its reverse; by price, an advert with no price is the tail both ways, as on the list. Ties
 * keep the server's order (`inBoardOrder`, properties_map_page.dart).
 */
export function inBoardOrder<T>(rows: readonly T[], sort: BoardSort, priceOf: (row: T) => number | null): T[] {
  if (sort === "newest") return [...rows];
  if (sort === "oldest") return [...rows].reverse();
  const indexed = rows.map((row, i) => ({ row, i, price: priceOf(row) }));
  indexed.sort((a, b) => {
    const aNone = a.price === null || a.price <= 0;
    const bNone = b.price === null || b.price <= 0;
    if (aNone !== bNone) return aNone ? 1 : -1;
    if (!aNone && !bNone) {
      const by = sort === "priceAsc" ? (a.price as number) - (b.price as number) : (b.price as number) - (a.price as number);
      if (by !== 0) return by;
    }
    return a.i - b.i;
  });
  return indexed.map((e) => e.row);
}
