// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «مراجعة العقارات»'s search, filters and sort on «قيد المراجعة» (owner, 10 Nov 2026: «in the admin app when they approve
 * properties add a lot of filters … like the newest the oldest and with letters and so on like sorting too»): the app's
 * `PropertyQueueFilter` (mobile-app/lib/data/api/property_queue_filter.dart) and its sheet's words
 * (lib/ui/widgets/moderation/property_queue_filters.dart), as the site draws them. Pure: nothing here reads a database or
 * a page, so the server page, the bar and the sheet share one meaning, and the tests read the Dart beside it.
 *
 * ## The wire is the address
 *
 * Every parameter is named as G13 names it (`GET /admin/properties`, backend/api/src/property-routes.ts) and as the app's
 * `toQuery()` sends it, and the queue's own address carries them under the same names: the filter IS the query string, so
 * the server page reads the question out of the address and asks core's `propertyQueuePage` — the very read G13 makes —
 * in-process. One bounded read per submitted search, applied filter or changed order, never one per keystroke: the
 * server answers fifty rows and a count that looks at no more than a thousand.
 *
 * What the app will not send, the site will not read: a search that folds to nothing, an inverted range, waiting days
 * that cannot both hold or past 3650 are `problem`s, said and never asked. An address with a value G13 would refuse is
 * «refused» here too, and says so instead of showing a queue it did not narrow.
 */
import { toLatinDigits } from "@/lib/digits";
import { cutText } from "@/lib/models/chatOpen";

// ------------------------------------------------------------------------------------------------ the filter

/** G13's `sort`, in the app's order (`PropertyQueueSort.values`): `oldest` is the default and is never sent. */
export const PROPERTY_QUEUE_SORTS = [
  "oldest", "newest", "titleAsc", "titleDesc", "priceAsc", "priceDesc", "areaAsc", "areaDesc", "ownerAsc",
] as const;
export type PropertyQueueSort = (typeof PROPERTY_QUEUE_SORTS)[number];

/** G13's `licence`: the advertisement's REGA licence still running, or lapsed. */
export const PROPERTY_QUEUE_LICENCES = ["valid", "lapsed"] as const;
export type PropertyQueueLicence = (typeof PROPERTY_QUEUE_LICENCES)[number];

/** Why a filter is not asked (the app's `PropertyQueueFilterProblem`): each is what G13 would refuse or answer with nothing. */
export type PropertyQueueFilterProblem = "emptyQuery" | "priceRange" | "areaRange" | "waitingRange" | "waitingTooLong";

/** G13's bounds on `q` (code points; sent within this many UTF-16 units) and on the waiting days. */
export const Q_MAX = 60;
export const WAITING_MAX_DAYS = 3650;
/** The page G13 answers: fifty (`PropertyQueueApi.pageSize`). */
export const QUEUE_PAGE_SIZE = 50;

/** What the moderator narrowed the pending queue to, and in what order: every field optional, the set given ANDed. */
export interface PropertyQueueFilter {
  /** Letters: the title, the advertiser's name and the two licence numbers, folded by the server. */
  q: string;
  propertyType: string | null;
  offerType: string | null;
  advertiserRole: string | null;
  /** A province (a region's own row, the picker's whole-province rung): every city in it. Never with a city. */
  regionId: number | null;
  cityId: number | null;
  districtId: number | null;
  licence: PropertyQueueLicence | null;
  hasDisputes: boolean | null;
  hasPhotos: boolean | null;
  priceMin: number | null;
  priceMax: number | null;
  areaMin: number | null;
  areaMax: number | null;
  /** Waiting at least / less than this many days since it entered the queue. */
  waitingOverDays: number | null;
  waitingUnderDays: number | null;
  sort: PropertyQueueSort;
}

export const DEFAULT_QUEUE_FILTER: PropertyQueueFilter = {
  q: "", propertyType: null, offerType: null, advertiserRole: null, regionId: null, cityId: null, districtId: null,
  licence: null, hasDisputes: null, hasPhotos: null, priceMin: null, priceMax: null, areaMin: null, areaMax: null,
  waitingOverDays: null, waitingUnderDays: null, sort: "oldest",
};

/** A filter with `over` set on the default one (`const PropertyQueueFilter(…)`). */
export const queueFilter = (over: Partial<PropertyQueueFilter> = {}): PropertyQueueFilter => ({ ...DEFAULT_QUEUE_FILTER, ...over });

/** `q` as G13 folds it for emptiness: the short-vowel marks (U+064B to U+0652) and the tatweel dropped, then trimmed. */
const folded = (q: string): string => q.replace(/[\u064B-\u0652\u0640]/g, "").trim();

/** The text sent as `q`: trimmed, cut between characters within {@link Q_MAX}, or null when there is no search. */
function queryText(f: PropertyQueueFilter): string | null {
  const t = f.q.trim();
  if (t === "" || folded(t) === "") return null;
  return cutText(t, Q_MAX);
}

/** How many narrowings are on: the search counts one, the place one, each range one. The sort is an order and does not count. */
export function activeCount(f: PropertyQueueFilter): number {
  return [
    f.q.trim() !== "",
    f.propertyType !== null,
    f.offerType !== null,
    f.advertiserRole !== null,
    f.regionId !== null || f.cityId !== null || f.districtId !== null,
    f.licence !== null,
    f.hasDisputes !== null,
    f.hasPhotos !== null,
    f.priceMin !== null || f.priceMax !== null,
    f.areaMin !== null || f.areaMax !== null,
    f.waitingOverDays !== null || f.waitingUnderDays !== null,
  ].filter(Boolean).length;
}

/** Whether anything narrows the queue (the sort aside). */
export const narrows = (f: PropertyQueueFilter): boolean => activeCount(f) > 0;

/** The sheet's narrowings on: the filter's count less the search, which shows in its own box. */
export const sheetCount = (f: PropertyQueueFilter): number => activeCount(f) - (f.q.trim() !== "" ? 1 : 0);

/** The first reason this filter cannot be asked, or null when it can. */
export function filterProblem(f: PropertyQueueFilter): PropertyQueueFilterProblem | null {
  if (f.q.trim() !== "" && folded(f.q) === "") return "emptyQuery";
  if (f.priceMin !== null && f.priceMax !== null && f.priceMin > f.priceMax) return "priceRange";
  if (f.areaMin !== null && f.areaMax !== null && f.areaMin > f.areaMax) return "areaRange";
  if ((f.waitingOverDays ?? 0) > WAITING_MAX_DAYS || (f.waitingUnderDays ?? 0) > WAITING_MAX_DAYS) return "waitingTooLong";
  if (f.waitingOverDays !== null && f.waitingUnderDays !== null && f.waitingOverDays >= f.waitingUnderDays) return "waitingRange";
  return null;
}

/**
 * G13's query beyond `status` and `limit`, as typed values (what core's `propertyQueuePage` takes as its `filter`):
 * only what is set, never an empty `q`, and no `sort` here (it is a parameter of its own).
 */
export function filterWire(f: PropertyQueueFilter): Record<string, string | number | boolean> {
  const q = queryText(f);
  return {
    ...(q !== null && { q }),
    ...(f.propertyType !== null && { propertyType: f.propertyType }),
    ...(f.offerType !== null && { offerType: f.offerType }),
    ...(f.advertiserRole !== null && { advertiserRole: f.advertiserRole }),
    ...(f.regionId !== null && { regionId: f.regionId }),
    ...(f.cityId !== null && { cityId: f.cityId }),
    ...(f.districtId !== null && { districtId: f.districtId }),
    ...(f.licence !== null && { licence: f.licence }),
    ...(f.hasDisputes !== null && { hasDisputes: f.hasDisputes }),
    ...(f.hasPhotos !== null && { hasPhotos: f.hasPhotos }),
    ...(f.priceMin !== null && { priceMin: f.priceMin }),
    ...(f.priceMax !== null && { priceMax: f.priceMax }),
    ...(f.areaMin !== null && { areaMin: f.areaMin }),
    ...(f.areaMax !== null && { areaMax: f.areaMax }),
    ...(f.waitingOverDays !== null && { waitingOverDays: f.waitingOverDays }),
    ...(f.waitingUnderDays !== null && { waitingUnderDays: f.waitingUnderDays }),
  };
}

/** The app's `toQuery()`: {@link filterWire} as strings, and `sort` for any order but the oldest. */
export function filterQuery(f: PropertyQueueFilter): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(filterWire(f))) out[k] = String(v);
  if (f.sort !== "oldest") out.sort = f.sort;
  return out;
}

/** The queue's own address under `f`: the page itself for the default question, else with the G13 names as its query. */
export function queueFilterHref(f: PropertyQueueFilter, base = "/admin/properties"): string {
  const query = new URLSearchParams(filterQuery(f)).toString();
  return query === "" ? base : `${base}?${query}`;
}

/** This filter with `text` as the search, everything else kept. */
export const withQuery = (f: PropertyQueueFilter, text: string): PropertyQueueFilter => ({ ...f, q: text });

/** This filter in `order`, everything else kept. */
export const withSort = (f: PropertyQueueFilter, order: PropertyQueueSort): PropertyQueueFilter => ({ ...f, sort: order });

/** Every narrowing off, the search included; the order kept («مسح التصفية» clears what narrows, not how rows are ordered). */
export const clearedFilter = (f: PropertyQueueFilter): PropertyQueueFilter => queueFilter({ sort: f.sort });

/** `other`'s narrowings with `f`'s search and order: what the sheet hands back, since the box and the menu live outside it. */
export const narrowedAs = (f: PropertyQueueFilter, other: PropertyQueueFilter): PropertyQueueFilter => ({ ...other, q: f.q, sort: f.sort });

// ---------------------------------------------------------------------------------------------- what a number is

/** A number field's text as a number (`_number` in the sheet): "" is no bound (null), anything else that is not a number at or above zero is "bad". */
export type QueueNumber = number | null | "bad";

/**
 * Arabic-Indic and Persian digits read as digits, the Arabic decimal mark (٫) a point, and commas (, ٬) and spaces
 * dropped. "" is "no bound"; anything that is not a number at or above zero is bad. A whole field takes digits alone.
 * (The app's `num.tryParse` also reads a hexadecimal like 0x1F, which no moderator types for a price; not read here.)
 */
export function queueNumber(raw: string, whole = false): QueueNumber {
  const t = toLatinDigits(raw).replace(/\u066B/g, ".").replace(/[,\u066C\s]/g, "");
  if (t === "") return null;
  if (!(whole ? /^\+?\d+$/ : /^\+?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/).test(t)) return "bad";
  const n = Number(t);
  // A minus is not in the pattern, so nothing below zero gets here; a number too big to be one is bad.
  return !Number.isFinite(n) || (whole && !Number.isSafeInteger(n)) ? "bad" : n;
}

// ------------------------------------------------------------------------------------------------- a picked place

/** What the catalogue says of a place by name (the app's `PlaceNames`), enough to ask G13 for it. */
export interface PlaceLookup {
  cityId(name: string): number | null;
  isRegion(cityId: number): boolean;
  districtId(cityId: number, name: string): number | null;
}

/**
 * A picked place as G13's ids, by the board's rule (the app's `propertyQueuePlaceIds`): a region's own row with no district picked
 * is the whole province, `regionId` alone; a city is `cityId`, with `districtId` when a district was picked — a region's own row
 * too, which is the seat city its districts hang on («الرياض» + «العليا»: `cityId` and `districtId`, never `regionId` alone with
 * the district dropped, which queued the whole province under a district's name; pathwalk F66, the owner's item 16). Null when the
 * catalogue does not hold the city, or the district in it: such a pick is said, never widened to the city or to anywhere. An
 * empty pick is no place.
 */
export function propertyQueuePlaceIds(
  names: PlaceLookup, picked: { city: string; district: string },
): { regionId: number | null; cityId: number | null; districtId: number | null } | null {
  const none = { regionId: null, cityId: null, districtId: null };
  if (picked.city.trim() === "") return none;
  const id = names.cityId(picked.city.trim());
  if (id === null) return null;
  const district = picked.district.trim();
  if (district === "") {
    return names.isRegion(id)
      ? { regionId: id, cityId: null, districtId: null }
      : { regionId: null, cityId: id, districtId: null };
  }
  const districtId = names.districtId(id, district);
  return districtId === null ? null : { regionId: null, cityId: id, districtId };
}

// ----------------------------------------------------------------------------------------------- the address's side

/** The queue's address as a page receives it: a value, repeated values, or none. */
export type QueueParams = Record<string, string | string[] | undefined>;

const INT = /^\d+$/;
const DECIMAL = /^\d+(\.\d+)?([eE][+-]?\d+)?$/;
const codePoints = (s: string): number => Array.from(s).length;

/**
 * The question an address asks (the inverse of {@link queueFilterHref}), and whether G13 would refuse it. A value G13's
 * route would answer 400 for — out of its range, not a number, a sort it does not serve, a search of marks only, a
 * repeated name — is not read: the filter keeps what was valid and `refused` is true, so the page says so and asks
 * nothing. A name this page does not know (`tab`, `cursor`, a tracking tag) is none of the question's.
 */
export function queueFilterOfParams(params: QueueParams): { filter: PropertyQueueFilter; refused: boolean } {
  let refused = false;
  const one = (name: string): string | null => {
    const v = params[name];
    if (v === undefined) return null;
    if (typeof v !== "string") { refused = true; return null; }
    return v;
  };
  const text = (name: string, max: number): string | null => {
    const v = one(name);
    if (v === null) return null;
    if (v === "" || codePoints(v) > max) { refused = true; return null; }
    return v;
  };
  const whole = (name: string, min: number, max: number): number | null => {
    const v = one(name);
    if (v === null) return null;
    const n = Number(v);
    if (!INT.test(v) || !Number.isSafeInteger(n) || n < min || n > max) { refused = true; return null; }
    return n;
  };
  const decimal = (name: string): number | null => {
    const v = one(name);
    if (v === null) return null;
    const n = Number(v);
    if (!DECIMAL.test(v) || !Number.isFinite(n)) { refused = true; return null; }
    return n;
  };
  const flag = (name: string): boolean | null => {
    const v = one(name);
    if (v === null) return null;
    if (v !== "true" && v !== "false") { refused = true; return null; }
    return v === "true";
  };
  const pick = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const v = one(name);
    if (v === null) return null;
    if (!(allowed as readonly string[]).includes(v)) { refused = true; return null; }
    return v as T;
  };
  const filter: PropertyQueueFilter = {
    q: text("q", Q_MAX) ?? "",
    propertyType: text("propertyType", 40),
    offerType: text("offerType", 40),
    advertiserRole: text("advertiserRole", 40),
    regionId: whole("regionId", 1, 32767),
    cityId: whole("cityId", 1, 32767),
    districtId: whole("districtId", 1, 2147483647),
    licence: pick("licence", PROPERTY_QUEUE_LICENCES),
    hasDisputes: flag("hasDisputes"),
    hasPhotos: flag("hasPhotos"),
    priceMin: decimal("priceMin"),
    priceMax: decimal("priceMax"),
    areaMin: decimal("areaMin"),
    areaMax: decimal("areaMax"),
    waitingOverDays: whole("waitingOverDays", 0, WAITING_MAX_DAYS),
    waitingUnderDays: whole("waitingUnderDays", 0, WAITING_MAX_DAYS),
    sort: pick("sort", PROPERTY_QUEUE_SORTS) ?? "oldest",
  };
  // The search as it will be SENT is trimmed and cut to sixty UTF-16 units, where the route's cap above counts code points: fifty-nine
  // marks and a letter outside the BMP read as sixty code points (sixty-one units), and are cut to the fifty-nine marks, which fold
  // to nothing, and core refuses (`queue_q_empty`). What the cut leaves is checked as the whole was, so the page says «refused» and never draws the
  // error page.
  const sent = filterWire(filter).q;
  if (typeof sent === "string" && folded(sent) === "") refused = true;
  return { filter, refused: refused || filterProblem(filter) !== null };
}

// ------------------------------------------------------------------------------------------------------ the words

/** The sentences, each the app's const of the same meaning (property_queue_filters.dart), word for word. */
export const QUEUE_FILTER_COPY = {
  // the bar
  searchHint: "ابحث بالعنوان أو اسم المعلن أو رقم الترخيص",
  searchClear: "مسح البحث",
  filters: "تصفية",
  sort: "ترتيب",
  clear: "مسح التصفية",
  // the list's answers
  noMatch: "لا توجد إعلانات تطابق التصفية",
  filterRefused: "تعذر تطبيق التصفية، راجع القيم وحاول مرة أخرى",
  // the sorts
  sortOldest: "الأقدم أولاً",
  sortNewest: "الأحدث أولاً",
  sortTitleAsc: "العنوان (أ - ي)",
  sortTitleDesc: "العنوان (ي - أ)",
  sortPriceAsc: "السعر: الأقل أولاً",
  sortPriceDesc: "السعر: الأعلى أولاً",
  sortAreaAsc: "المساحة: الأصغر أولاً",
  sortAreaDesc: "المساحة: الأكبر أولاً",
  sortOwnerAsc: "اسم المعلن (أ - ي)",
  // the sheet
  sheetTitle: "تصفية الإعلانات",
  all: "الكل",
  type: "نوع العقار",
  offer: "نوع العرض",
  role: "صفة المعلن",
  place: "الموقع",
  placeAny: "كل المواقع",
  placeUnknown: "هذا الموقع غير متاح للتصفية",
  licence: "الترخيص",
  licenceValid: "ساري",
  licenceLapsed: "منتهٍ",
  disputes: "النزاعات",
  disputesYes: "أفصح عن نزاع",
  disputesNo: "بلا نزاع",
  photos: "الصور",
  photosYes: "بصور",
  photosNo: "بلا صور",
  price: "السعر (ريال)",
  area: "المساحة (م²)",
  from: "من",
  to: "إلى",
  waiting: "مدة الانتظار (يوم)",
  waitingAtLeast: "لا تقل عن",
  waitingUnder: "أقل من",
  apply: "تطبيق",
  reset: "مسح الكل",
  numberInvalid: "أدخل أرقاماً صحيحة",
  // what the app will not send
  queryEmpty: "اكتب حرفاً أو رقماً للبحث",
  priceRange: "أقل سعر أكبر من أعلى سعر",
  areaRange: "أصغر مساحة أكبر من أكبر مساحة",
  waitingRange: "مدة الانتظار: الحد الأدنى يجب أن يكون أقل من الحد الأعلى",
  waitingTooLong: "أقصى مدة انتظار 3650 يوماً",
} as const;

/** Each sort's name in the menu, keyed by G13's own word. */
export const QUEUE_SORT_LABEL: Record<PropertyQueueSort, string> = {
  oldest: QUEUE_FILTER_COPY.sortOldest,
  newest: QUEUE_FILTER_COPY.sortNewest,
  titleAsc: QUEUE_FILTER_COPY.sortTitleAsc,
  titleDesc: QUEUE_FILTER_COPY.sortTitleDesc,
  priceAsc: QUEUE_FILTER_COPY.sortPriceAsc,
  priceDesc: QUEUE_FILTER_COPY.sortPriceDesc,
  areaAsc: QUEUE_FILTER_COPY.sortAreaAsc,
  areaDesc: QUEUE_FILTER_COPY.sortAreaDesc,
  ownerAsc: QUEUE_FILTER_COPY.sortOwnerAsc,
};

/** What each problem says (`kPropertyQueueProblems`). */
export const QUEUE_PROBLEM_COPY: Record<PropertyQueueFilterProblem, string> = {
  emptyQuery: QUEUE_FILTER_COPY.queryEmpty,
  priceRange: QUEUE_FILTER_COPY.priceRange,
  areaRange: QUEUE_FILTER_COPY.areaRange,
  waitingRange: QUEUE_FILTER_COPY.waitingRange,
  waitingTooLong: QUEUE_FILTER_COPY.waitingTooLong,
};

/** G13 counted more than it shows. */
export const queueShowing = (shown: number, total: number): string => `يظهر ${shown} من ${total}، ضيّق البحث`;
/** G13 counted past its cap (`totalCapped`). */
export const queueShowingCapped = (shown: number): string => `يظهر ${shown} من أكثر من 1000، ضيّق البحث`;
/** A narrowed queue that shows all it matched. */
export const queueMatches = (total: number): string => `عدد النتائج: ${total}`;
/** A full page from a server that sends no count (`propertyQueueTruncated`). */
export const queueTruncated = (shown: number): string =>
  `يعرض هذا الجدول ${shown} إعلاناً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.`;

/**
 * What the list says above its rows (`_countNote`): with G13's count, how many of how many (or that a narrowed queue
 * shows all it matched); with none, from a server that sends none, the full page said as full. `total` is G13's count at
 * the last read less the rows decided since; `full` is fixed when the read returns.
 */
export function queueCountNote(a: { shown: number; total: number | null; capped: boolean; narrows: boolean; full: boolean }): string | null {
  if (a.total === null) return a.full ? queueTruncated(QUEUE_PAGE_SIZE) : null;
  if (a.capped) return queueShowingCapped(a.shown);
  if (a.total > a.shown) return queueShowing(a.shown, a.total);
  if (a.narrows) return queueMatches(a.total);
  return null;
}

/** Whether there are rows behind the ones shown (`PropertyQueuePage.moreThanShown`): the server counted more, or (with no count) the page came back full. */
export const moreThanShown = (a: { shown: number; total: number | null; capped: boolean }): boolean =>
  a.total === null ? a.shown >= QUEUE_PAGE_SIZE : a.capped || a.total > a.shown;

// ------------------------------------------------------------------------------------------------ the sheet's draft

/**
 * What the filter sheet holds while it is open (`_FilterSheetState`): the choices as they are, the number fields as
 * typed. Nothing reaches the queue until «تطبيق», and closed any other way the sheet changes nothing.
 */
export interface QueueDraft {
  propertyType: string | null;
  offerType: string | null;
  advertiserRole: string | null;
  regionId: number | null;
  cityId: number | null;
  districtId: number | null;
  licence: PropertyQueueLicence | null;
  hasDisputes: boolean | null;
  hasPhotos: boolean | null;
  priceMin: string;
  priceMax: string;
  areaMin: string;
  areaMax: string;
  waitOver: string;
  waitUnder: string;
}

const typed = (n: number | null): string => (n === null ? "" : String(n));

/** The draft a sheet opens on (`_take`): the filter's narrowings, its numbers as text. */
export const draftOf = (f: PropertyQueueFilter): QueueDraft => ({
  propertyType: f.propertyType, offerType: f.offerType, advertiserRole: f.advertiserRole,
  regionId: f.regionId, cityId: f.cityId, districtId: f.districtId,
  licence: f.licence, hasDisputes: f.hasDisputes, hasPhotos: f.hasPhotos,
  priceMin: typed(f.priceMin), priceMax: typed(f.priceMax), areaMin: typed(f.areaMin), areaMax: typed(f.areaMax),
  waitOver: typed(f.waitingOverDays), waitUnder: typed(f.waitingUnderDays),
});

/**
 * «تطبيق» (`_apply`): the draft as a filter on `current`'s search and order, or what is wrong with it, said in the sheet,
 * which stays open. A number that is not one says so first; then the first problem — but a search that folds to nothing
 * is not the sheet's to refuse (it lives outside it): that is the page's to say, and it asks nothing.
 */
export function applyDraft(current: PropertyQueueFilter, d: QueueDraft): { ok: true; filter: PropertyQueueFilter } | { ok: false; message: string } {
  const numbers = [
    queueNumber(d.priceMin), queueNumber(d.priceMax), queueNumber(d.areaMin), queueNumber(d.areaMax),
    queueNumber(d.waitOver, true), queueNumber(d.waitUnder, true),
  ];
  if (numbers.some((n) => n === "bad")) return { ok: false, message: QUEUE_FILTER_COPY.numberInvalid };
  const [priceMin, priceMax, areaMin, areaMax, waitingOverDays, waitingUnderDays] = numbers as (number | null)[];
  const filter = narrowedAs(current, queueFilter({
    propertyType: d.propertyType, offerType: d.offerType, advertiserRole: d.advertiserRole,
    regionId: d.regionId, cityId: d.cityId, districtId: d.districtId,
    licence: d.licence, hasDisputes: d.hasDisputes, hasPhotos: d.hasPhotos,
    priceMin, priceMax, areaMin, areaMax, waitingOverDays, waitingUnderDays,
  }));
  const problem = filterProblem(filter);
  if (problem !== null && problem !== "emptyQuery") return { ok: false, message: QUEUE_PROBLEM_COPY[problem] };
  return { ok: true, filter };
}
