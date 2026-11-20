// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE FILTERS OF ONE TYPE (owner, 19 Nov 2026, first-hand: «this will affect the filters in all the properties so that
 * now the user will pick a room in the filters so the filters should show the filters that are linked to that type
 * only»): the site half of mobile-app/lib/data/properties/type_filters.dart (the app's 9008b09c4). Once ONE type is
 * picked, the board's drawer shows that type's own questions as filters, beside price, area, rooms and bathrooms; a
 * group or «كل الأنواع» shows none of them.
 *
 * What the server takes (pfields batch 4, migration 0490): G1 and the map's pins read `floors` on its own and the rest
 * as ONE `spec` object, only beside a single `type`, and refuse (400 `bad_spec_filter`; core's `parseSpecFilter`) a key
 * the type does not declare under the tab's offer group, an option it does not offer, a number outside its declared
 * range, a text question, the room and bathroom counts (they have their own parameters), and more than
 * [SPEC_FILTER_MAX_KEYS] keys. So nothing here is ever offered that the type is not asked under the tab:
 * [typeFiltersFor] reads that from the catalogue the server's rows are generated from, composed as the form composes
 * it (`questionsUnder`, propertyAsked.ts: the Dart's `fieldsFor`, the type's own declaration first).
 *
 * [TYPE_FILTERS] is the Dart's `kTypeFilters`, copied entry for entry; typeFilters.test.ts parses the Dart and holds
 * this table to it, so a filter the app adds, drops or re-steps turns that test red until the site says the same.
 */
import { PROPERTY_GROUPS, PROPERTY_TYPES, offerInfo, typeSpec, type PropertyTypeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { askedRule, questionsUnder } from "@/lib/models/propertyAsked";

/** The most keys one `spec` may carry: core's `SPEC_FILTER_MAX` (property-spec-filter.ts) and 0490's bound. */
export const SPEC_FILTER_MAX_KEYS = 12;

/** The longest `spec` the server takes, in characters (G1's and G3's querystring schema, `maxLength: 2000`). */
export const SPEC_FILTER_MAX_LENGTH = 2000;

/** How one question narrows the board: at least a number («3 فأكثر»), at most one («حتى 3»), one of the options chosen,
 *  or yes. The Dart's `TypeFilterMode`. */
export type TypeFilterMode = "atLeast" | "atMost" | "anyOf" | "has";

/** One filter in a type's list: the question it reads, how, and — for a number — the steps the drawer offers. */
export interface TypeFilterSpec {
  readonly key: string;
  readonly mode: TypeFilterMode;
  readonly steps: readonly number[];
}

/** The counts the board takes as parameters of their own, never inside `spec` (`kCountFilterParams`): a hotel's rooms
 *  are `roomsCount`, and G1's `rooms` reads them (0209). */
export const COUNT_FILTER_PARAMS: Readonly<Record<string, "rooms" | "baths" | "floors">> = {
  rooms: "rooms",
  roomsCount: "rooms",
  bathrooms: "baths",
  floors: "floors",
};

const at = (key: string, mode: TypeFilterMode, steps: readonly number[] = []): TypeFilterSpec => ({ key, mode, steps });

const COUNT_STEPS = [1, 2, 3, 4, 5];

const ROOMS = at("rooms", "atLeast", COUNT_STEPS);
const BATHROOMS = at("bathrooms", "atLeast", COUNT_STEPS);
const FURNISHED = at("furnished", "anyOf");
const OCCUPANTS = at("allowedOccupants", "anyOf");
const CONDITION = at("condition", "anyOf");
const FACING = at("facing", "anyOf");
const ELEVATOR = at("elevator", "has");
const PRIVATE_ENTRANCE = at("privateEntrance", "has");
const STREET_WIDTH = at("streetWidth", "atLeast", [10, 15, 20, 30, 40]);
const STREETS_COUNT = at("streetsCount", "atLeast", [2, 3, 4]);
const FLOOR_AT_MOST = at("floorNumber", "atMost", [0, 1, 2, 3, 5]);

const VILLA = [
  ROOMS, BATHROOMS, at("floors", "atLeast", [2, 3]), at("pool", "has"), ELEVATOR, at("driverRoom", "has"),
  at("maidRoom", "has"), FURNISHED, FACING, STREET_WIDTH, STREETS_COUNT, CONDITION, OCCUPANTS,
];

const LAND = [FACING, STREET_WIDTH, STREETS_COUNT, at("approvedPlan", "has")];

const LEISURE = [
  at("pool", "has"), at("twoSections", "has"), OCCUPANTS, at("capacity", "atLeast", [20, 50, 100, 200]),
  at("playground", "has"),
];

/** Each type's filters, the Dart's `kTypeFilters` (written by hand there from the plan's §4, never derived from the
 *  catalogue). Listed in any order: the drawer shows them in the catalogue's ([typeFiltersFor]). A type absent here
 *  has no filters beyond price and area. */
export const TYPE_FILTERS: Readonly<Record<string, readonly TypeFilterSpec[]>> = {
  // سكني
  apartment: [ROOMS, BATHROOMS, FURNISHED, ELEVATOR, OCCUPANTS, CONDITION, FLOOR_AT_MOST],
  floor: [ROOMS, BATHROOMS, PRIVATE_ENTRANCE, FLOOR_AT_MOST, FURNISHED, OCCUPANTS],
  villa: VILLA,
  duplex: [
    ROOMS, BATHROOMS, at("pool", "has"), ELEVATOR, at("driverRoom", "has"), at("maidRoom", "has"), FURNISHED, FACING,
    STREET_WIDTH, STREETS_COUNT, CONDITION, OCCUPANTS,
  ],
  townhouse: [
    ROOMS, BATHROOMS, at("floors", "atLeast", [2, 3]), ELEVATOR, at("driverRoom", "has"), at("maidRoom", "has"),
    FURNISHED, FACING, STREET_WIDTH, STREETS_COUNT, CONDITION, OCCUPANTS,
  ],
  traditionalHouse: [ROOMS, BATHROOMS, STREET_WIDTH],
  palace: VILLA,
  residentialBuilding: [
    at("apartmentsCount", "atLeast", [4, 8, 12, 20]), at("floors", "atLeast", [2, 3, 4, 5]), CONDITION, STREET_WIDTH,
  ],
  annex: [PRIVATE_ENTRANCE, FURNISHED, OCCUPANTS],
  studio: [FURNISHED, at("kitchenInstalled", "has"), OCCUPANTS],
  room: [OCCUPANTS, at("privateBathroom", "has"), PRIVATE_ENTRANCE, FURNISHED, at("kitchenAccess", "has")],
  bedSpace: [
    OCCUPANTS, at("bedsInRoom", "atMost", [2, 3, 4]), at("residentKind", "anyOf"), at("privateBathroom", "has"),
    at("mealsIncluded", "has"), at("internet", "has"),
  ],
  hotelApartment: [ROOMS, at("housekeeping", "has")],
  compound: [at("unitTypes", "anyOf"), at("amenities", "anyOf")],
  workerHousing: [at("capacity", "atLeast", [10, 20, 50, 100, 200]), at("rooms", "atLeast", [5, 10, 20, 50])],
  // ترفيهي وموسمي
  restHouse: LEISURE,
  chalet: LEISURE,
  camp: [at("capacity", "atLeast", [10, 20, 50, 100]), at("tentsCount", "atLeast", [2, 4, 6, 10])],
  farm: [at("well", "has"), at("housing", "has")],
  // تجاري
  shop: [at("locationKind", "anyOf"), at("mezzanine", "has")],
  office: [FURNISHED, at("businessCenter", "has")],
  commercialBuilding: [at("floors", "atLeast", [3, 5, 10]), STREET_WIDTH],
  tower: [at("floors", "atLeast", [10, 20, 30, 40]), STREET_WIDTH],
  hotel: [at("starRating", "anyOf"), at("roomsCount", "atLeast", [10, 20, 30, 50])],
  restaurant: [at("equippedKitchen", "has"), at("outdoorSeating", "has")],
  weddingHall: [at("capacity", "atLeast", [100, 300, 500, 1000]), at("twoSections", "has")],
  // صناعي ولوجستي
  warehouse: [at("ceilingHeight", "atLeast", [6, 8, 10, 12]), at("coldStorage", "has"), at("loadingYard", "has")],
  workshop: [at("threePhasePower", "has")],
  factory: [at("threePhasePower", "has"), at("ceilingHeight", "atLeast", [6, 8, 10, 12])],
  // أراضٍ
  residentialLand: LAND,
  commercialLand: LAND,
  industrialLand: LAND,
  mixedUseLand: LAND,
  agriculturalLand: [at("well", "has")],
  // مواقف ومساحات
  parking: [at("covered", "has"), at("guarded", "has"), at("carsCount", "atLeast", [2, 5, 10, 20])],
  adSpace: [at("lit", "has")],
  // قيد الإنشاء
  offPlanProject: [at("unitTypes", "anyOf")],
};

/** Own keys only: «constructor» names no type, whatever `Object.prototype` holds. */
const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;

/** The board's tab: `PropertyOfferGroup`. */
export type BoardOffer = "sale" | "rent" | "wanted" | "other";

/** One filter as the drawer draws it: the entry of [TYPE_FILTERS] and the question it reads for this type under this
 *  tab (`TypeFilter`). */
export interface TypeFilter {
  readonly key: string;
  readonly mode: TypeFilterMode;
  readonly steps: readonly number[];
  readonly field: SpecField;
  /** The parameter G1 takes this count as, or null for a filter that rides in `spec` (`countParam`). */
  readonly countParam: "rooms" | "baths" | "floors" | null;
  /** What a choice offers: the question's options less those retired (still valid in stored answers, never offered
   *  again — the form does not offer them either). */
  readonly options: readonly string[];
}

const offered = (type: PropertyTypeSpec, group: string): boolean =>
  type.offerTypes.some((o) => offerInfo(o)?.group === group);

/** Whether [filter] — a type key, a group's key, or `""` — can be offered under [group]: a type with an offer in it, a
 *  group with such a type, or every type. A bed space is never for sale; an off-plan project is never for rent
 *  (`typeFilterOfferedUnder`). */
export function typeFilterOfferedUnder(filter: string, group: string): boolean {
  if (filter === "") return true;
  const type = typeSpec(filter);
  if (type) return offered(type, group);
  if (PROPERTY_GROUPS.some((g) => g.key === filter)) {
    return PROPERTY_TYPES.some((t) => t.group === filter && offered(t, group));
  }
  return false;
}

/** The questions [type] is asked under some offer of [group], first declaration of each key kept, in the form's order
 *  (`_askedUnder`). */
function askedUnder(type: PropertyTypeSpec, group: string): Map<string, SpecField> {
  const out = new Map<string, SpecField>();
  for (const offerKey of type.offerTypes) {
    if (offerInfo(offerKey)?.group !== group) continue;
    for (const f of questionsUnder(type, offerKey)) if (!out.has(f.key)) out.set(f.key, f);
  }
  return out;
}

/** The filters [typeFilter] offers under [group], in the catalogue's order: none unless [typeFilter] is ONE type, and
 *  only those whose question the type is asked under the tab (`typeFiltersFor`). */
export function typeFiltersFor(typeFilter: string, group: string): TypeFilter[] {
  const type = typeSpec(typeFilter);
  const specs = own(TYPE_FILTERS, typeFilter);
  if (!type || !specs) return [];
  const asked = askedUnder(type, group);
  const order = [...asked.keys()];
  const retired = (key: string) => askedRule(type.key, key).retired ?? [];
  const out: TypeFilter[] = [];
  for (const s of specs) {
    const field = asked.get(s.key);
    if (!field) continue;
    const gone = retired(s.key);
    out.push({
      key: s.key,
      mode: s.mode,
      steps: s.steps,
      field,
      countParam: own(COUNT_FILTER_PARAMS, s.key) ?? null,
      options: (field.options ?? []).filter((o) => !gone.includes(o)),
    });
  }
  return out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

/** The one filter [key] of [typeFilter] under [group], or null when it is not offered there (`typeFilterOf`). */
export function typeFilterOf(typeFilter: string, group: string, key: string): TypeFilter | null {
  return typeFiltersFor(typeFilter, group).find((f) => f.key === key) ?? null;
}

// ------------------------------------------------------------------------------------------------- the values

/** One applied value, as the server reads it: yes, a list of options, `{min}` or `{max}`. */
export type SpecValue = true | readonly string[] | { readonly min: number } | { readonly max: number };

/** The values applied to one type's filters (`TypeSpecFilters`): not rooms and bathrooms (those are the ranges'). The
 *  floors count sits here too, and goes out as its own parameter ([specsQuery]). */
export type TypeSpecs = Readonly<Record<string, SpecValue>>;

export const NO_SPECS: TypeSpecs = Object.freeze({});

/** [specs] with [key] set to [value], or removed when [value] is null or an empty list (`withValue`). */
export function withSpec(specs: TypeSpecs, key: string, value: SpecValue | null): TypeSpecs {
  const next: Record<string, SpecValue> = { ...specs };
  if (value === null || (Array.isArray(value) && value.length === 0)) delete next[key];
  else next[key] = value;
  return next;
}

/** What one value still means for [f], or null (`_kept`): yes is `true`; a choice keeps only the options [f] offers,
 *  in the question's order; a number is a whole number inside the question's declared range. */
function keptValue(f: TypeFilter, value: unknown): SpecValue | null {
  switch (f.mode) {
    case "has":
      return value === true ? true : null;
    case "anyOf": {
      if (!Array.isArray(value)) return null;
      const chosen = f.options.filter((o) => value.includes(o));
      return chosen.length === 0 ? null : chosen;
    }
    case "atLeast":
    case "atMost": {
      const bound = f.mode === "atLeast" ? "min" : "max";
      const n = value !== null && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)[bound]
        : undefined;
      const { min, max } = f.field;
      if (typeof n !== "number" || !Number.isInteger(n) || min === undefined || max === undefined || n < min || n > max) {
        return null;
      }
      return bound === "min" ? { min: n } : { max: n };
    }
  }
}

/**
 * What still applies to [typeFilter] under [group] (`keptFor`): a key the type is not asked there goes, an option it
 * does not offer goes, a number outside the question's range goes, and the room and bathroom counts go (they have
 * parameters of their own). Any set the board builds runs this, so it can never send a filter the server refuses.
 */
export function specsKeptFor(specs: Readonly<Record<string, unknown>>, typeFilter: string, group: string): TypeSpecs {
  const keys = Object.keys(specs);
  if (keys.length === 0) return NO_SPECS;
  const offeredHere = new Map(
    typeFiltersFor(typeFilter, group)
      .filter((f) => f.key !== "rooms" && f.key !== "roomsCount" && f.key !== "bathrooms")
      .map((f) => [f.key, f]),
  );
  const kept: Record<string, SpecValue> = {};
  for (const key of keys) {
    const f = offeredHere.get(key);
    if (!f) continue;
    const v = keptValue(f, specs[key]);
    if (v !== null) kept[key] = v;
  }
  return kept;
}

/** The number applied to [key] (`atLeast`'s min, `atMost`'s max), or null (`numberOf`). */
export function specNumber(specs: TypeSpecs, key: string): number | null {
  const v = own(specs, key);
  if (v === undefined || v === true || Array.isArray(v)) return null;
  const n = "min" in (v as object) ? (v as { min: number }).min : (v as { max: number }).max;
  return Number.isInteger(n) ? n : null;
}

/** The options applied to [key], or none (`optionsOf`). */
export function specOptions(specs: TypeSpecs, key: string): readonly string[] {
  const v = own(specs, key);
  return Array.isArray(v) ? v.filter((o): o is string => typeof o === "string") : [];
}

/** One canonical text for a set: the keys sorted, so the same filters are always the same querystring (and the same
 *  key of the map's held pins). */
export function specsCanonical(specs: TypeSpecs): string {
  return JSON.stringify(Object.fromEntries(Object.keys(specs).sort().map((k) => [k, specs[k]])));
}

/** What G1 and the map's pins take, sent only beside ONE type (`query`): `floors` as its own parameter, the rest as
 *  `spec`, its keys sorted. */
export function specsQuery(specs: TypeSpecs): { floors?: number; spec?: string } {
  const rest = Object.keys(specs).filter((k) => k !== "floors").sort();
  const floors = specNumber(specs, "floors");
  return {
    ...(floors !== null ? { floors } : {}),
    ...(rest.length > 0 ? { spec: JSON.stringify(Object.fromEntries(rest.map((k) => [k, specs[k]]))) } : {}),
  };
}

/** The pill a type filter's applied value reads as on the board (`typeFilterTagLabel`): «مسبح», «مفروشة بالكامل»,
 *  «التأثيث: مفروشة، مفروشة بالكامل», «عرض الشارع: 15 م فأكثر», «عدد الأشخاص في الغرفة: حتى 3», «الدور: الأرضي». */
export function typeFilterTagLabel(f: TypeFilter, value: SpecValue): string {
  const unit = f.field.unit === undefined ? "" : ` ${f.field.unit}`;
  const label = f.field.label;
  switch (f.mode) {
    case "has":
      return label;
    case "anyOf": {
      const chosen = Array.isArray(value) ? value.filter((o): o is string => typeof o === "string") : [];
      return chosen.length === 1 ? chosen[0] : `${label}: ${chosen.join("، ")}`;
    }
    case "atLeast": {
      const n = typeof value === "object" && !Array.isArray(value) ? (value as { min?: number }).min : undefined;
      return `${label}: ${n}${unit} فأكثر`;
    }
    case "atMost": {
      const n = typeof value === "object" && !Array.isArray(value) ? (value as { max?: number }).max : undefined;
      if (f.key === "floorNumber" && n === 0) return `${label}: الأرضي`;
      return `${label}: حتى ${n}${unit}`;
    }
  }
}

/**
 * Whether an advert's stored answers meet [specs]: the Firestore board's refinement, applied to each fetched page after
 * the read as its area, rooms and bathrooms are (Postgres asks core's G1, which reads the published answers). Yes is
 * `true`; a choice matches any option picked, a list answer any of its options; a number is read inside its bounds.
 */
export function meetsTypeSpecs(stored: Readonly<Record<string, unknown>>, specs: Readonly<Record<string, unknown>>): boolean {
  for (const [key, want] of Object.entries(specs)) {
    const have = own(stored, key);
    if (want === true) {
      if (have !== true && have !== "true") return false;
    } else if (Array.isArray(want)) {
      const answers: unknown[] = Array.isArray(have) ? have : [have];
      if (!answers.some((a) => typeof a === "string" && want.includes(a))) return false;
    } else if (want !== null && typeof want === "object") {
      const n = typeof have === "number" ? have : typeof have === "string" && have.trim() !== "" ? Number(have) : NaN;
      const { min, max } = want as { min?: number; max?: number };
      if (!Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) return false;
    } else {
      return false;
    }
  }
  return true;
}
