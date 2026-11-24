// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «قيد المراجعة»'s search, filters and sort (owner, 10 Nov 2026), the site's half: what the site asks G13 for each choice is
// what the app asks (the wire contract, read from the Dart and from the server's own route), what it refuses to ask, how it
// reads the count, and the words — each of the app's consts, whole.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUEUE_FILTER, PROPERTY_QUEUE_SORTS, QUEUE_FILTER_COPY, QUEUE_PAGE_SIZE, QUEUE_PROBLEM_COPY, QUEUE_SORT_LABEL, Q_MAX,
  WAITING_MAX_DAYS, activeCount, clearedFilter, filterProblem, filterQuery, filterWire, moreThanShown, narrowedAs, narrows,
  propertyQueuePlaceIds, queueCountNote, queueFilter, queueFilterHref, queueFilterOfParams, queueMatches, queueNumber,
  queueShowing, queueShowingCapped, queueTruncated, sheetCount, withQuery, withSort, type PlaceLookup,
  type PropertyQueueFilter, type PropertyQueueFilterProblem,
} from "@/lib/models/propertyQueueFilter";

const REPO = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(REPO, "mobile-app", p), "utf8");
const FILTER = APP("lib/data/api/property_queue_filter.dart");
const SHEET = APP("lib/ui/widgets/moderation/property_queue_filters.dart");
const PAGE = APP("lib/ui/pages/property_queue_api_page.dart");
const API = APP("lib/data/api/property_queue_api.dart");
const ROUTES = readFileSync(join(REPO, "backend/api/src/property-routes.ts"), "utf8");
const CORE = readFileSync(join(REPO, "backend/core/src/property-write.ts"), "utf8");

/** The app's own test's «every field» filter: all sixteen narrowings and the sort. */
const ALL = queueFilter({
  q: "x", propertyType: "villa", offerType: "sale", advertiserRole: "owner", regionId: 1, cityId: 2, districtId: 3,
  licence: "lapsed", hasDisputes: true, hasPhotos: true, priceMin: 1, priceMax: 2, areaMin: 1, areaMax: 2,
  waitingOverDays: 1, waitingUnderDays: 2, sort: "newest",
});

describe("THE WIRE: every parameter and sort the site asks is the one the app sends and the server declares", () => {
  it("the app's toQuery(), line by line: only what is set, under G13's own names, the sort only when it is not the oldest", () => {
    for (const line of [
      "if (_query != null) 'q': _query!,",
      "if (propertyType != null) 'propertyType': propertyType!,",
      "if (offerType != null) 'offerType': offerType!,",
      "if (advertiserRole != null) 'advertiserRole': advertiserRole!,",
      "if (regionId != null) 'regionId': '$regionId',",
      "if (cityId != null) 'cityId': '$cityId',",
      "if (districtId != null) 'districtId': '$districtId',",
      "if (licence != null) 'licence': licence!.name,",
      "if (hasDisputes != null) 'hasDisputes': '$hasDisputes',",
      "if (hasPhotos != null) 'hasPhotos': '$hasPhotos',",
      "if (priceMin != null) 'priceMin': '$priceMin',",
      "if (priceMax != null) 'priceMax': '$priceMax',",
      "if (areaMin != null) 'areaMin': '$areaMin',",
      "if (areaMax != null) 'areaMax': '$areaMax',",
      "if (waitingOverDays != null) 'waitingOverDays': '$waitingOverDays',",
      "if (waitingUnderDays != null) 'waitingUnderDays': '$waitingUnderDays',",
      "if (sort != PropertyQueueSort.oldest) 'sort': sort.name,",
    ]) expect(FILTER, line).toContain(line);
    // The names the Dart sends, in its order, are the names the site sends.
    const body = FILTER.slice(FILTER.indexOf("Map<String, String> toQuery() =>"), FILTER.indexOf("/// This filter with [text] as the search"));
    const sent = [...body.matchAll(/'(\w+)': /g)].map((m) => m[1]);
    expect(sent).toHaveLength(17);
    expect(Object.keys(filterQuery(ALL))).toEqual(sent);
  });

  it("the server declares every name the site sends on G13, and serves every sort the site offers, in the app's order", () => {
    for (const name of Object.keys(filterQuery(ALL))) expect(ROUTES, name).toContain(`${name}: { type:`);
    const served = /PROPERTY_QUEUE_SORTS = \[([^\]]*)\]/.exec(CORE)![1];
    expect([...served.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual([...PROPERTY_QUEUE_SORTS]);
    const dart = /enum PropertyQueueSort \{([^}]*)\}/.exec(FILTER)![1];
    expect(dart.split(",").map((s) => s.trim()).filter(Boolean)).toEqual([...PROPERTY_QUEUE_SORTS]);
    // The route reads the sort and the narrowings from the same query, and the count with the rows.
    expect(ROUTES).toContain("sort: { type: 'string', enum: [...PROPERTY_QUEUE_SORTS] },");
    expect(CORE).toContain("export async function propertyQueuePage(");
    expect(ROUTES).toContain("propertyQueuePage(tx, { limit, filter, sort })");
  });

  it("the bounds the site holds are the app's and the route's: sixty letters, 3650 days, fifty a page", () => {
    expect(FILTER).toContain("static const int qMax = 60;");
    expect(FILTER).toContain("static const int waitingMaxDays = 3650;");
    expect(API).toContain("static const int pageSize = 50;");
    expect([Q_MAX, WAITING_MAX_DAYS, QUEUE_PAGE_SIZE]).toEqual([60, 3650, 50]);
    expect(ROUTES).toContain("q: { type: 'string', minLength: 1, maxLength: 60 },");
    expect(ROUTES).toContain("waitingOverDays: { type: 'integer', minimum: 0, maximum: 3650 },");
    expect(ROUTES).toContain("waitingUnderDays: { type: 'integer', minimum: 0, maximum: 3650 },");
    expect(ROUTES).toContain("limit: { type: 'integer', minimum: 1, maximum: 50 },");
    expect(CORE).toContain("export const QUEUE_COUNT_CAP = 1000;");
  });

  it("THE DEFAULT asks exactly what the queue always asked (nothing beyond status and limit), and a blank search sends no q", () => {
    expect(filterQuery(DEFAULT_QUEUE_FILTER)).toEqual({});
    expect(filterQuery(queueFilter({ q: "   " }))).toEqual({});
    expect(queueFilterHref(DEFAULT_QUEUE_FILTER)).toBe("/admin/properties");
    // The page's own address for a sort alone.
    expect(queueFilterHref(queueFilter({ sort: "newest" }))).toBe("/admin/properties?sort=newest");
  });

  it("EVERY CHOICE goes by G13's own name and value, as the app's test has it: the search trimmed, the place, the flags, the ranges, the days, a sort", () => {
    expect(filterQuery(queueFilter({
      q: "  أحمد  ", propertyType: "villa", offerType: "yearlyRent", advertiserRole: "broker", cityId: 7, districtId: 70,
      licence: "lapsed", hasDisputes: true, hasPhotos: false, priceMin: 0, priceMax: 1500000.5,
      areaMin: 100, areaMax: 400, waitingOverDays: 3, waitingUnderDays: 30, sort: "ownerAsc",
    }))).toEqual({
      q: "أحمد", propertyType: "villa", offerType: "yearlyRent", advertiserRole: "broker", cityId: "7", districtId: "70",
      licence: "lapsed", hasDisputes: "true", hasPhotos: "false", priceMin: "0", priceMax: "1500000.5", areaMin: "100",
      areaMax: "400", waitingOverDays: "3", waitingUnderDays: "30", sort: "ownerAsc",
    });
    expect(filterQuery(queueFilter({ regionId: 1, licence: "valid", sort: "newest" }))).toEqual({ regionId: "1", licence: "valid", sort: "newest" });
    // The typed values core takes: the numbers numbers, the flags flags, no sort among them.
    expect(filterWire(queueFilter({ cityId: 7, hasPhotos: false, priceMax: 120.5, sort: "newest" }))).toEqual({ cityId: 7, hasPhotos: false, priceMax: 120.5 });
  });

  it("A SEARCH past sixty is cut between characters within the sixty, never sent whole to be refused; marks and tatweel alone are no search", () => {
    expect(FILTER).toContain("return cutText(t, qMax);");
    expect(filterQuery(queueFilter({ q: "ب".repeat(70) })).q).toBe("ب".repeat(60));
    // A mark kept with its letter: the cut never lands between them.
    const marked = "بَ".repeat(40);
    const cut = filterQuery(queueFilter({ q: marked })).q;
    expect(cut.length).toBeLessThanOrEqual(60);
    expect(cut.endsWith("بَ")).toBe(true);
    expect(filterQuery(queueFilter({ q: "\u0640\u064E" }))).toEqual({});
    expect(filterQuery(queueFilter({ q: " فيلا " })).q).toBe("فيلا");
    // The set the app strips to ask «is there anything to search», one for one.
    const range = `RegExp('[${"\u064B"}-${"\u0652"}${"\u0640"}]')`;
    expect(FILTER).toContain(`static String _folded(String q) => q.replaceAll(${range}, '').trim();`);
  });

  it("the count on the button, as the app's test has it: the place one, each range one, the search its own box, the sort none", () => {
    const f = queueFilter({
      q: "فيلا", cityId: 7, districtId: 70, priceMin: 1, priceMax: 2, areaMax: 9, waitingOverDays: 1, waitingUnderDays: 5,
      hasPhotos: false, sort: "areaDesc",
    });
    expect([activeCount(f), sheetCount(f)]).toEqual([6, 5]);
    expect(clearedFilter(f)).toEqual(queueFilter({ sort: "areaDesc" }));
    expect(narrows(queueFilter({ sort: "newest" }))).toBe(false);
    expect(narrows(queueFilter({ q: " x " }))).toBe(true);
    // «مسح التصفية» keeps the order; what the sheet hands back keeps the search and the order too.
    expect(FILTER).toContain("PropertyQueueFilter cleared() => PropertyQueueFilter(sort: sort);");
    const sheet = queueFilter({ propertyType: "villa", licence: "valid", q: "ignored", sort: "oldest" });
    expect(narrowedAs(queueFilter({ q: "فيلا", sort: "newest" }), sheet)).toEqual({ ...sheet, q: "فيلا", sort: "newest" });
    expect(withQuery(f, "زيد").q).toBe("زيد");
    expect(withSort(f, "oldest").sort).toBe("oldest");
  });
});

describe("WHAT G13 WOULD REFUSE OR ANSWER WITH NOTHING is not asked", () => {
  it("a search of marks and tatweel only, an inverted price or area, waiting days that cannot both hold, or past 3650 — an equal pair is a range", () => {
    const bad: [PropertyQueueFilter, PropertyQueueFilterProblem][] = [
      [queueFilter({ q: " \u064E\u0640\u0651 " }), "emptyQuery"],
      [queueFilter({ priceMin: 500, priceMax: 100 }), "priceRange"],
      [queueFilter({ areaMin: 401, areaMax: 400 }), "areaRange"],
      [queueFilter({ waitingOverDays: 10, waitingUnderDays: 10 }), "waitingRange"],
      [queueFilter({ waitingOverDays: 3651 }), "waitingTooLong"],
      [queueFilter({ waitingUnderDays: 3651 }), "waitingTooLong"],
    ];
    for (const [f, problem] of bad) expect(filterProblem(f), problem).toBe(problem);
    for (const ok of [
      queueFilter({ q: "أَحمد" }), queueFilter({ priceMin: 100, priceMax: 100 }), queueFilter({ areaMin: 400, areaMax: 400 }),
      queueFilter({ waitingOverDays: 9, waitingUnderDays: 10 }), queueFilter({ waitingOverDays: 3650 }),
    ]) expect(filterProblem(ok)).toBeNull();
    // The app's order of asking: the search first, then the price, the area, too long, then the pair.
    const at = (s: string) => FILTER.indexOf(s);
    const order = [
      "if (q.trim().isNotEmpty && _folded(q).isEmpty) return PropertyQueueFilterProblem.emptyQuery;",
      "if (priceMin != null && priceMax != null && priceMin! > priceMax!) return PropertyQueueFilterProblem.priceRange;",
      "if (areaMin != null && areaMax != null && areaMin! > areaMax!) return PropertyQueueFilterProblem.areaRange;",
      "if ((waitingOverDays ?? 0) > waitingMaxDays || (waitingUnderDays ?? 0) > waitingMaxDays) {",
      "if (waitingOverDays != null && waitingUnderDays != null && waitingOverDays! >= waitingUnderDays!) {",
    ].map(at);
    expect(order.every((i) => i >= 0), JSON.stringify(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The first wins where two hold.
    expect(filterProblem(queueFilter({ q: "\u0640", priceMin: 5, priceMax: 1 }))).toBe("emptyQuery");
    expect(filterProblem(queueFilter({ priceMin: 5, priceMax: 1, waitingOverDays: 9999 }))).toBe("priceRange");
    expect(filterProblem(queueFilter({ waitingOverDays: 9999, waitingUnderDays: 5 }))).toBe("waitingTooLong");
  });

  it("each problem says what the app says of it", () => {
    for (const [problem, key] of [
      ["emptyQuery", "QueryEmpty"], ["priceRange", "PriceRange"], ["areaRange", "AreaRange"],
      ["waitingRange", "WaitingRange"], ["waitingTooLong", "WaitingTooLong"],
    ] as const) {
      expect(SHEET).toContain(`PropertyQueueFilterProblem.${problem}: kPropertyQueue${key},`);
      expect(QUEUE_PROBLEM_COPY[problem]).toBe(QUEUE_FILTER_COPY[`${key[0].toLowerCase()}${key.slice(1)}` as keyof typeof QUEUE_FILTER_COPY]);
    }
  });
});

describe("a number field, as the sheet reads it", () => {
  it("«» is no bound; Arabic-Indic and Persian digits are digits; the Arabic decimal mark is a point; commas and spaces go", () => {
    expect(SHEET).toContain("final String t = toLatinDigits(raw).replaceAll('٫', '.').replaceAll(RegExp('[,٬\\\\s]'), '');");
    expect(queueNumber("")).toBeNull();
    expect(queueNumber("   ")).toBeNull();
    expect(queueNumber("٥٠٠")).toBe(500);
    expect(queueNumber("۱۲۰")).toBe(120);
    expect(queueNumber("1٬500٬000")).toBe(1500000);
    expect(queueNumber("1,500,000")).toBe(1500000);
    expect(queueNumber("120٫5")).toBe(120.5);
    expect(queueNumber("120.5")).toBe(120.5);
    expect(queueNumber(".5")).toBe(0.5);
    expect(queueNumber("0")).toBe(0);
  });

  it("anything that is not a number at or above zero is bad; a whole field takes digits alone", () => {
    expect(SHEET).toContain("if (n == null || n < 0 || (n is double && !n.isFinite)) return const _Bad();");
    for (const raw of ["x", "-5", "1.2.3", "٣س", "NaN", "Infinity", "1e999", "--1", "12abc"]) expect(queueNumber(raw), raw).toBe("bad");
    expect(queueNumber("3", true)).toBe(3);
    expect(queueNumber("٣٠", true)).toBe(30);
    for (const raw of ["3.5", "3٫5", "3.0", "3.", "-1", "x"]) expect(queueNumber(raw, true), raw).toBe("bad");
    // The waiting fields are the whole ones, the price and area the others.
    expect(SHEET).toContain("_number(_waitOver.text, whole: true), _number(_waitUnder.text, whole: true),");
  });
});

describe("a picked place as G13's ids, by the board's rule", () => {
  // The app's own catalogue for this test: a region's own row (id 1: the seat city, which has districts of its own, 10), a city in it (7)
  // with a district (70).
  const names: PlaceLookup = {
    cityId: (n) => ({ "منطقة الرياض": 1, "الرياض": 7 } as Record<string, number>)[n] ?? null,
    isRegion: (id) => id === 1,
    districtId: (city, n) => (city === 7 && n === "النرجس" ? 70 : city === 1 && n === "العليا" ? 10 : null),
  };
  it("a region's own row is the whole province (regionId alone) while no district is picked, a city its cityId and district; one the catalogue does not hold is null, never widened", () => {
    expect(propertyQueuePlaceIds(names, { city: "", district: "" })).toEqual({ regionId: null, cityId: null, districtId: null });
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "" })).toEqual({ regionId: 1, cityId: null, districtId: null });
    expect(propertyQueuePlaceIds(names, { city: "الرياض", district: "" })).toEqual({ regionId: null, cityId: 7, districtId: null });
    expect(propertyQueuePlaceIds(names, { city: "الرياض", district: "النرجس" })).toEqual({ regionId: null, cityId: 7, districtId: 70 });
    expect(propertyQueuePlaceIds(names, { city: "جدة", district: "" })).toBeNull();
    expect(propertyQueuePlaceIds(names, { city: "الرياض", district: "حي لا يوجد" })).toBeNull();
  });

  it("F66: a district picked under a region's own row (الرياض + العليا) is asked as city and district, never as regionId alone with the district dropped", () => {
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "العليا" })).toEqual({ regionId: null, cityId: 1, districtId: 10 });
    // Spaces around either name are the picker's, not the catalogue's.
    expect(propertyQueuePlaceIds(names, { city: " منطقة الرياض ", district: " العليا " })).toEqual({ regionId: null, cityId: 1, districtId: 10 });
    // A district the region's own row does not hold is said, not widened to the province (the old rule answered regionId 1 for it).
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "النرجس" })).toBeNull();
    // The province itself is still asked as regionId alone, once no district is picked: the same pick with the district cleared.
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "  " })).toEqual({ regionId: 1, cityId: null, districtId: null });
  });

  it("the app's lines, whole: the region branch only while no district is picked, the district looked up under the picked row itself", () => {
    for (const line of [
      "if (picked.isEmpty) return (regionId: null, cityId: null, districtId: null);",
      "if (id == null) return null;",
      "final String district = picked.district.trim();\n  if (district.isEmpty) {\n    return names.isRegion(id)\n        ? (regionId: id, cityId: null, districtId: null)\n        : (regionId: null, cityId: id, districtId: null);\n  }",
      "final int? districtId = names.districtId(id, district);",
      "return districtId == null ? null : (regionId: null, cityId: id, districtId: districtId);",
    ]) expect(SHEET, line).toContain(line);
    // The old rule's line, which answered the province for a region's row whatever district was picked, is gone.
    expect(SHEET).not.toContain("if (names.isRegion(id)) return (regionId: id, cityId: null, districtId: null);");
    const site = readFileSync(join(__dirname, "..", "models", "propertyQueueFilter.ts"), "utf8");
    expect(site).toContain("  const district = picked.district.trim();\n  if (district === \"\") {\n    return names.isRegion(id)\n      ? { regionId: id, cityId: null, districtId: null }\n      : { regionId: null, cityId: id, districtId: null };\n  }");
    expect(site).not.toContain("if (names.isRegion(id)) return { regionId: id, cityId: null, districtId: null };");
  });
});

describe("THE COUNT LINE", () => {
  it("the app's four branches, in its order, with its words", () => {
    for (const line of [
      "if (_total == null) return _full ? _note(propertyQueueTruncated(PropertyQueueApi.pageSize)) : null;",
      "if (_capped) return _note(propertyQueueShowingCapped(shown));",
      "if (_total! > shown) return _note(propertyQueueShowing(shown, _total!));",
      "if (_filter.narrows) return _note(propertyQueueMatches(_total!));",
    ]) expect(PAGE, line).toContain(line);
    for (const line of [
      "String propertyQueueShowing(int shown, int total) => 'يظهر $shown من $total، ضيّق البحث';",
      "String propertyQueueShowingCapped(int shown) => 'يظهر $shown من أكثر من 1000، ضيّق البحث';",
      "String propertyQueueMatches(int total) => 'عدد النتائج: $total';",
    ]) expect(SHEET, line).toContain(line);
    expect(PAGE).toContain("'يعرض هذا الجدول $shown إعلاناً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.';");
    expect(queueShowing(50, 120)).toBe("يظهر 50 من 120، ضيّق البحث");
    expect(queueShowingCapped(50)).toBe("يظهر 50 من أكثر من 1000، ضيّق البحث");
    expect(queueMatches(3)).toBe("عدد النتائج: 3");
    expect(queueTruncated(50)).toBe("يعرض هذا الجدول 50 إعلاناً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.");
  });

  it("how many of how many, capped past a thousand; a narrowed queue that shows all says how many matched; the rest says nothing", () => {
    const note = (shown: number, total: number | null, over: Partial<{ capped: boolean; narrows: boolean; full: boolean }> = {}) =>
      queueCountNote({ shown, total, capped: false, narrows: false, full: false, ...over });
    expect(note(50, 120)).toBe("يظهر 50 من 120، ضيّق البحث");
    expect(note(50, 1000, { capped: true })).toBe("يظهر 50 من أكثر من 1000، ضيّق البحث");
    expect(note(3, 3, { narrows: true })).toBe("عدد النتائج: 3");
    expect(note(3, 3)).toBeNull();
    // A decided row leaves one fewer waiting: the count falls with it, and a total fallen to the shown says no more.
    expect(note(49, 49, { narrows: true })).toBe("عدد النتائج: 49");
    // A capped count is «more than shown» even when the totals tie.
    expect(note(1, 1, { capped: true })).toBe("يظهر 1 من أكثر من 1000، ضيّق البحث");
    // No count (a server that sends none): the full page said as full.
    expect(note(50, null, { full: true })).toBe(queueTruncated(50));
    expect(note(7, null)).toBeNull();
  });

  it("whether there is more behind the rows: the count's word, or a full page where there is none", () => {
    expect(moreThanShown({ shown: 1, total: 1, capped: true })).toBe(true);
    expect(moreThanShown({ shown: 1, total: 1, capped: false })).toBe(false);
    expect(moreThanShown({ shown: 50, total: 120, capped: false })).toBe(true);
    expect(moreThanShown({ shown: 50, total: null, capped: false })).toBe(true);
    expect(moreThanShown({ shown: 49, total: null, capped: false })).toBe(false);
  });
});

describe("THE WORDS: every const of the app's filter bar and sheet, whole", () => {
  const dartName = (key: string) => `kPropertyQueue${key[0].toUpperCase()}${key.slice(1)}`;

  it("each sentence is the app's const of the same name, byte for byte", () => {
    for (const [key, value] of Object.entries(QUEUE_FILTER_COPY)) {
      expect(SHEET, key).toContain(`const String ${dartName(key)} = '${value}';`);
    }
  });

  it("and the app has no word the site lacks: every const String of the file is drawn", () => {
    const declared = [...SHEET.matchAll(/^const String (kPropertyQueue\w+) = '/gm)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(40);
    expect(declared.sort()).toEqual(Object.keys(QUEUE_FILTER_COPY).map(dartName).sort());
  });

  it("the nine orders, in the menu's order and by their names", () => {
    expect(PROPERTY_QUEUE_SORTS).toHaveLength(9);
    for (const sort of PROPERTY_QUEUE_SORTS) {
      expect(SHEET, sort).toContain(`PropertyQueueSort.${sort}: kPropertyQueueSort${sort[0].toUpperCase()}${sort.slice(1)},`);
      expect(QUEUE_SORT_LABEL[sort]).toBe(QUEUE_FILTER_COPY[`sort${sort[0].toUpperCase()}${sort.slice(1)}` as keyof typeof QUEUE_FILTER_COPY]);
    }
    expect(SHEET).toContain("for (final PropertyQueueSort s in PropertyQueueSort.values)");
  });
});

describe("THE ADDRESS is the question: read back as it was asked, refused where G13 would refuse", () => {
  const asked = (f: PropertyQueueFilter) =>
    queueFilterOfParams(Object.fromEntries(new URLSearchParams(queueFilterHref(f).split("?")[1] ?? "")));

  it("every choice survives its own address", () => {
    for (const f of [
      ALL, DEFAULT_QUEUE_FILTER, queueFilter({ regionId: 1, licence: "valid" }), queueFilter({ q: "أحمد", sort: "ownerAsc" }),
      queueFilter({ priceMin: 0, priceMax: 1500000.5, hasPhotos: false, hasDisputes: false }),
    ]) {
      const back = asked(f);
      expect(back.refused).toBe(false);
      // The search comes back as it was sent: trimmed and cut.
      expect(back.filter).toEqual({ ...f, q: filterQuery(f).q ?? "" });
    }
    expect(asked(queueFilter({ q: "  أحمد " })).filter.q).toBe("أحمد");
  });

  it("THE CAP'S UNIT: the address counts code points, as the route's schema does; the cut that is sent counts UTF-16 units", () => {
    // A house is one code point and two units: thirty-one of them are within sixty code points (the route accepts them) and over sixty units.
    const house = String.fromCodePoint(0x1f3e0);
    const q = house.repeat(31);
    const back = queueFilterOfParams({ q });
    expect(back.refused).toBe(false);
    expect(back.filter.q).toBe(q);
    expect(filterWire(back.filter).q).toBe(house.repeat(30));
    expect(queueFilterOfParams({ q: house.repeat(60) }).refused).toBe(false);
    expect(queueFilterOfParams({ q: house.repeat(61) }).refused).toBe(true);
    // The exact-match names count the same way: twenty-one houses are forty-two units and twenty-one code points, within forty.
    expect(queueFilterOfParams({ propertyType: house.repeat(21) }).refused).toBe(false);
    expect(queueFilterOfParams({ offerType: house.repeat(40) }).refused).toBe(false);
    expect(queueFilterOfParams({ advertiserRole: house.repeat(41) }).refused).toBe(true);
  });

  it("A SEARCH THE CUT WOULD EMPTY is refused: sixty code points the route takes, cut to sixty units, can be nothing but marks (core would refuse it)", () => {
    const fatha = String.fromCharCode(0x64e);
    const letter = String.fromCodePoint(0x1d400);
    const address = fatha.repeat(59) + letter;
    // Sixty code points (the route's cap) and sixty-one units (the cut's): the cut leaves fifty-nine marks, which fold to nothing.
    expect([Array.from(address).length, address.length]).toEqual([60, 61]);
    const back = queueFilterOfParams({ q: address });
    expect(back.refused).toBe(true);
    expect(filterWire(back.filter).q).toBe(fatha.repeat(59));
    // The whole of it is a search (the letter is one), so the problem rule alone, which reads the whole, lets it by: the check is the cut's.
    expect(filterProblem(back.filter)).toBeNull();
    // With a letter inside the cut it is a search: sixty units, nothing cut, and the same address with a Basic Latin letter is read.
    const kept = queueFilterOfParams({ q: fatha.repeat(59) + "ب" });
    expect(kept.refused).toBe(false);
    expect(filterWire(kept.filter).q).toBe(fatha.repeat(59) + "ب");
    expect(queueFilterOfParams({ q: fatha.repeat(58) + letter }).refused).toBe(false);
  });

  it("a name this page does not know is none of the question's (the tab, the cursor, a tag)", () => {
    expect(queueFilterOfParams({ tab: "pending", cursor: "C", utm_source: "x" })).toEqual({ filter: DEFAULT_QUEUE_FILTER, refused: false });
  });

  it("a value G13 would answer 400 for is not read, and the question is said refused", () => {
    for (const params of [
      { sort: "bogus" }, { regionId: "0" }, { regionId: "32768" }, { cityId: "x" }, { districtId: "2147483648" }, { licence: "none" },
      { hasPhotos: "yes" }, { hasDisputes: "1" }, { priceMin: "-5" }, { priceMin: "abc" }, { waitingOverDays: "3651" },
      { waitingUnderDays: "1.5" }, { q: "" }, { q: "ب".repeat(61) }, { q: "\u0640\u064E" }, { propertyType: "" },
      { offerType: "x".repeat(41) }, { q: ["a", "b"] }, { priceMin: "5", priceMax: "1" }, { areaMin: "5", areaMax: "1" },
      { waitingOverDays: "5", waitingUnderDays: "5" },
    ] as Record<string, string | string[]>[]) {
      expect(queueFilterOfParams(params).refused, JSON.stringify(params)).toBe(true);
    }
    // What was valid beside a refused value is kept, so the bar still shows the question as far as it was read.
    expect(queueFilterOfParams({ q: "فيلا", sort: "bogus" })).toEqual({ filter: queueFilter({ q: "فيلا" }), refused: true });
    // An unknown value of an exact-match name is a question with no rows, not a refusal (the route's rule).
    expect(queueFilterOfParams({ propertyType: "castle" }).refused).toBe(false);
    // A province and a city together are ANDed by the server, not refused: the app never sends both, and the address is not stricter than the route.
    expect(queueFilterOfParams({ regionId: "1", cityId: "2" }).refused).toBe(false);
  });
});
