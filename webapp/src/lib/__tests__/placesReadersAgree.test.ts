// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// THE THREE READERS OF `GET /places` GIVE ONE ANSWER (round 16 Q's review, LATER 9, which named `placeNames.ts` the third module-level
// reader of the catalogue, after `placeIds.ts` (the composers' ids) and `catalogues.ts` (the sign-up's and the profile's city), each with
// its own parse and its own cache). They are not merged, for what each is for: `placeNames` is the only one that answers an id with a name
// and a city with «is it a province's seat»; `placeIds` and `catalogues` are the WRITE side and refuse or answer null in their own
// ways, which the composers' tests hold. What would go wrong if they were left alone is drift in the one thing they all answer, a name's
// id, and that is what is held here: one catalogue, full of the rows that tell parses apart (a name twice, a name under two cities, an id
// that is not a number, a row with no name), asked of all three, and the answers compared with each other and with the table a person
// would write by hand.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cityIdFor, forgetCatalogues } from "@/lib/api/catalogues";
import { forgetPlaceIds, placeIdsFor } from "@/lib/api/placeIds";
import { forgetPlaceNames, loadPlaceNames, type PlaceNames } from "@/lib/api/placeNames";

const CATALOGUE = {
  regions: [{ id: 1, name: "منطقة الرياض" }],
  cities: [
    { id: 1, name: "منطقة الرياض", regionId: 1, isRegion: true },
    { id: 7, name: "الرياض", regionId: 1, isRegion: false },
    { id: 8, name: "الرياض", regionId: 1, isRegion: false },
    { id: 9, name: "جدة", regionId: 2, isRegion: false },
    { id: "10", name: "أبها" },
    { name: "بلا رقم" },
    { id: 11 },
    { id: 12.5, name: "نصف" },
    null,
  ],
  districts: [
    { id: 70, name: "النرجس", cityId: 7 },
    { id: 80, name: "النرجس", cityId: 8 },
    { id: 71, name: "الياسمين", cityId: 7 },
    { id: 90, name: "الشاطئ", cityId: 9 },
    { id: 91, name: "الشاطئ", cityId: 9 },
    { id: "92", name: "بلا رقم صحيح", cityId: 9 },
    { id: 93, name: "مدينة نصية", cityId: "9" },
    null,
  ],
};

/** A `fetch` that answers `GET /places` with `answer`, and counts how often it was asked. */
function catalogueFetcher(answer: unknown) {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } }));
  return fetcher as typeof fetcher & typeof fetch;
}

beforeEach(() => {
  forgetPlaceIds();
  forgetCatalogues();
  forgetPlaceNames();
});

const CITY_PROBES = ["الرياض", "منطقة الرياض", "جدة", "أبها", "بلا رقم", "نصف", "", "غير موجودة", "الرياض "];
/** [city, district] pairs, a district asked under a city it is not in included. */
const DISTRICT_PROBES: [string, string][] = [
  ["الرياض", "النرجس"], ["الرياض", "الياسمين"], ["جدة", "الشاطئ"], ["جدة", "النرجس"], ["الرياض", "الشاطئ"], ["جدة", "بلا رقم صحيح"],
  ["جدة", "مدينة نصية"], ["غير موجودة", "النرجس"], ["الرياض", ""], ["الرياض", "غير موجود"],
];

/** What a person reads off the catalogue above: a name is the first row that has it, a district only within its city, a bad row is no row. */
const CITY_IDS: Record<string, number | null> = {
  "الرياض": 7, "منطقة الرياض": 1, "جدة": 9, "أبها": null, "بلا رقم": null, "نصف": null, "": null, "غير موجودة": null, "الرياض ": null,
};
const DISTRICT_IDS: Record<string, number | null> = {
  "الرياض|النرجس": 70, "الرياض|الياسمين": 71, "جدة|الشاطئ": 90, "جدة|النرجس": null, "الرياض|الشاطئ": null, "جدة|بلا رقم صحيح": null,
  "جدة|مدينة نصية": null, "غير موجودة|النرجس": null, "الرياض|": null, "الرياض|غير موجود": null,
};

describe("one catalogue, three readers: the same id for the same name", () => {
  it("the composers' reader (placeIds) answers the hand-written table", async () => {
    const f = catalogueFetcher(CATALOGUE);
    const cities: Record<string, number | null> = {};
    for (const c of CITY_PROBES) {
      const read = await placeIdsFor(c, "", f);
      expect(read.ok, c).toBe(true);
      // `placeIds` trims what it is asked, as the composers hand it a field's text: «الرياض » is «الرياض».
      cities[c] = read.ok ? read.cityId : -1;
    }
    expect(cities).toEqual({ ...CITY_IDS, "الرياض ": 7 });
    for (const [c, d] of DISTRICT_PROBES) {
      const read = await placeIdsFor(c, d, f);
      expect(read.ok && read.districtId, `${c}|${d}`).toBe(DISTRICT_IDS[`${c}|${d}`]);
    }
    expect(f, "one request, kept").toHaveBeenCalledTimes(1);
  });

  it("the sign-up's reader (catalogues) answers the same cities", async () => {
    const f = catalogueFetcher(CATALOGUE);
    const cities: Record<string, number | null> = {};
    for (const c of CITY_PROBES) cities[c] = await cityIdFor(c, f);
    expect(cities).toEqual({ ...CITY_IDS, "الرياض ": 7 });
    expect(f, "one request, kept").toHaveBeenCalledTimes(1);
  });

  it("the moderators' reader (placeNames) answers the same ids, exact: it never trims, its callers hand it the catalogue's own names", async () => {
    const f = catalogueFetcher(CATALOGUE);
    const read = await loadPlaceNames(f);
    expect(read.ok).toBe(true);
    const names = (read as { ok: true; names: PlaceNames }).names;
    const cities: Record<string, number | null> = {};
    for (const c of CITY_PROBES) cities[c] = names.cityId(c);
    expect(cities).toEqual(CITY_IDS);
    for (const [c, d] of DISTRICT_PROBES) {
      const city = names.cityId(c);
      expect(city === null ? null : names.districtId(city, d), `${c}|${d}`).toBe(DISTRICT_IDS[`${c}|${d}`]);
    }
    expect(f, "one request, kept").toHaveBeenCalledTimes(1);
  });

  it("a padded name is the one place they differ, and on purpose: the two write-side readers trim, the read-side one is exact", async () => {
    const f = catalogueFetcher(CATALOGUE);
    expect(await cityIdFor(" الرياض ", f)).toBe(7);
    expect((await placeIdsFor(" الرياض ", " النرجس ", f))).toEqual({ ok: true, cityId: 7, districtId: 70 });
    const read = await loadPlaceNames(f);
    expect(read.ok && read.names.cityId(" الرياض ")).toBeNull();
  });
});

describe("what a catalogue that is not the API's shape does, reader by reader (they differ here on purpose)", () => {
  const NO_DISTRICTS = { cities: CATALOGUE.cities };

  it("the composers' reader refuses, saying why: a write cannot carry a place it could not look up", async () => {
    expect(await placeIdsFor("الرياض", "", catalogueFetcher(NO_DISTRICTS))).toEqual({ ok: false, code: "malformed_catalogue" });
  });

  it("the sign-up's reader still finds a city in the list it has; the moderators' reader reads what is there, as the app's fromJson does", async () => {
    expect(await cityIdFor("الرياض", catalogueFetcher(NO_DISTRICTS))).toBe(7);
    const read = await loadPlaceNames(catalogueFetcher(NO_DISTRICTS));
    expect(read.ok && [read.names.cityId("الرياض"), read.names.districtId(7, "النرجس")]).toEqual([7, null]);
  });
});
