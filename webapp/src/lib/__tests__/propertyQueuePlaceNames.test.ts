// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The places catalogue the moderators' queue filter maps a picked place by (the app's `PlaceNames`, places_api.dart): ids to names and
// names to ids, read from `GET /places` when the sheet opens — once a session — and not kept when it failed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetPlaceNames, loadPlaceNames, placeNamesFrom } from "@/lib/api/placeNames";
import { propertyQueuePlaceIds } from "@/lib/models/propertyQueueFilter";

const DART = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/api/places_api.dart"), "utf8");

const PLACES = {
  regions: [{ id: 1, name: "منطقة الرياض" }, { id: 2, name: "مكة المكرمة" }],
  cities: [
    { id: 1, name: "منطقة الرياض", regionId: 1, isRegion: true },
    { id: 7, name: "الرياض", regionId: 1, isRegion: false },
    { id: 8, name: "الرياض", regionId: 1, isRegion: false },
    // A region's own entry that is the seat city its districts hang on (eight of the thirteen are; pathwalk F66, the app's own fixture).
    { id: 2, name: "مكة المكرمة", regionId: 2, isRegion: true },
  ],
  districts: [
    { id: 70, name: "النرجس", cityId: 7 }, { id: 80, name: "النرجس", cityId: 8 }, { id: 71, name: "الياسمين", cityId: 7 },
    { id: 72, name: "العزيزية", cityId: 2 },
  ],
};

describe("PlaceNames, as the app reads them", () => {
  const names = placeNamesFrom(PLACES);

  it("a name is the first row that has it; a district only within its city; a region by its own flag; an id the catalogue lacks is ''", () => {
    expect(names.cityId("الرياض")).toBe(7);
    expect(names.cityId("جدة")).toBeNull();
    expect(names.isRegion(1)).toBe(true);
    expect(names.isRegion(7)).toBe(false);
    expect(names.isRegion(999)).toBe(false);
    expect(names.districtId(7, "النرجس")).toBe(70);
    expect(names.districtId(8, "النرجس")).toBe(80);
    expect(names.districtId(8, "الياسمين")).toBeNull();
    expect([names.cityName(7), names.cityName(null), names.cityName(999), names.districtName(70), names.districtName(null)]).toEqual(["الرياض", "", "", "النرجس", ""]);
    for (const line of [
      "if (c.name == name) return c.id;",
      "bool isRegion(int cityId) => cities[cityId]?.isRegion == true;",
      "if (d.cityId == cityId && d.name == name) return d.id;",
      "String cityName(dynamic id) => id == null ? '' : (cities[_int(id)]?.name ?? '');",
    ]) expect(DART, line).toContain(line);
  });

  it("tolerant of a missing or malformed list, as the app's fromJson is; rows without ids are not rows", () => {
    expect(placeNamesFrom(null).cityId("الرياض")).toBeNull();
    expect(placeNamesFrom({ cities: "x", districts: [null, 3] }).districtId(1, "x")).toBeNull();
    expect(placeNamesFrom({ cities: [{ id: "7", name: "الرياض" }, { name: "جدة" }, { id: 9, name: "أبها" }] }).cityId("أبها")).toBe(9);
    expect(placeNamesFrom({ cities: [{ id: "7", name: "الرياض" }] }).cityId("الرياض")).toBeNull();
  });

  it("the filter's mapping reads it as the Dart's test does: a province alone, a city with its district, an unknown pick null", () => {
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "" })).toEqual({ regionId: 1, cityId: null, districtId: null });
    expect(propertyQueuePlaceIds(names, { city: "الرياض", district: "النرجس" })).toEqual({ regionId: null, cityId: 7, districtId: 70 });
    expect(propertyQueuePlaceIds(names, { city: "الرياض", district: "حي لا يوجد" })).toBeNull();
  });

  it("F66, as the Dart's test does: a district under a region's own entry is the seat city and its district, the entry alone the province, and a district that hangs on another city is said, not widened", () => {
    expect(propertyQueuePlaceIds(names, { city: "مكة المكرمة", district: "العزيزية" })).toEqual({ regionId: null, cityId: 2, districtId: 72 });
    expect(propertyQueuePlaceIds(names, { city: "مكة المكرمة", district: "" })).toEqual({ regionId: 2, cityId: null, districtId: null });
    expect(propertyQueuePlaceIds(names, { city: "مكة المكرمة", district: "النرجس" })).toBeNull();
    // The old answer for this pick was the whole province: the Dart's test no longer says it.
    expect(propertyQueuePlaceIds(names, { city: "منطقة الرياض", district: "النرجس" })).toBeNull();
  });
});

describe("the catalogue's read: one request a session, none kept that failed", () => {
  beforeEach(() => forgetPlaceNames());
  afterEach(() => vi.unstubAllGlobals());
  const stub = (answers: Array<[number, unknown] | "throws">) => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      const a = answers[Math.min(calls.length - 1, answers.length - 1)];
      if (a === "throws") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(a[1]), { status: a[0], headers: { "Content-Type": "application/json" } });
    }));
    return calls;
  };

  it("reads GET /places once and keeps it", async () => {
    const calls = stub([[200, PLACES]]);
    const first = await loadPlaceNames();
    const second = await loadPlaceNames();
    expect(calls).toEqual(["/api/v1/places"]);
    expect(first.ok && first.names.cityId("الرياض")).toBe(7);
    expect(second).toBe(first);
  });

  it("a failure is the API's own refusal and is asked again next time", async () => {
    const calls = stub(["throws", [200, PLACES]]);
    const failed = await loadPlaceNames();
    expect(failed).toEqual({ ok: false, error: { code: "network" } });
    const again = await loadPlaceNames();
    expect(again.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("the route is the public catalogue the API serves", () => {
    const routes = readFileSync(join(__dirname, "..", "..", "..", "..", "backend/api/src/server.ts"), "utf8");
    expect(routes).toContain("app.get('/api/v1/places', {");
  });
});
