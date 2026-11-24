// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// F66, THE SITE'S HALF (pathwalk, the owner's item 16): a DISTRICT PICKED UNDER A REGION'S OWN ENTRY («الرياض» + «العليا») is asked as that
// district, not as the whole province. Eight of the thirteen regions' own entries are the seat city their districts hang on (254 of the 612
// districts), and the app asked `region=` with the district dropped, which listed the whole province under a district's name. The app now
// asks `district=` (with `city=`), and `region=` only while no district is picked, on the property board, the map's pins, the moderators'
// queue and the market board. The site's moderators' queue is `propertyQueueFilter.test.ts`; its boards ask core's `placeFilter`, which
// puts a district it holds first and the province second: held here, with the Dart's own lines, for the property board, its map and the
// market board.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listingCardsFromPostgres } from "@/lib/data/listingCardsPostgres";
import { boardQueryFor } from "@/lib/data/propertyCardsPostgres";
import { pinQueryFor } from "@/lib/data/propertySurfacesPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { boardFilters } from "@/lib/models/boardFilters";
import { placeFilter, type PlaceCatalogue } from "../../../../backend/core/src/places.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app/lib", p), "utf8");

/** The app's own catalogue for F66 (listings_api_test.dart): a region's own entry with a district of its own, and a city in it. */
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [
    { id: 10, name: "الرياض", regionId: 1, isRegion: true },
    { id: 11, name: "الخرج", regionId: 1, isRegion: false },
  ],
  districts: [
    { id: 100, cityId: 11, name: "النهضة" },
    { id: 101, cityId: 10, name: "العليا" },
  ],
};
const places = makePlaces(async () => CAT);

function fakeDb() {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  return { seen, db: { query: async (sql: string, params: readonly unknown[] = []) => (seen.push({ sql, params }), { rows: [] }) } };
}
/** The statement's own WHERE, between the view and the ORDER BY. */
const whereOf = (sql: string) => sql.slice(sql.indexOf("FROM listings_live l"), sql.lastIndexOf("ORDER BY"));

describe("the app: region= only while no district is picked, on the property board and the market board", () => {
  it("the property board's own lines (and the map's pins and the queue, which ask through the same catalogue)", () => {
    const api = dart("data/api/properties_api.dart");
    expect(api).toContain("final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);");
    expect(api).toContain("final bool region = cityId != null && names.isRegion(cityId) && districtId == null;");
    expect(api).toContain("if (cityId != null) region ? 'region' : 'city': '$cityId',");
    // The old pair, which read a region's own row as the whole province whatever district was picked, is gone.
    expect(api).not.toContain("final bool region = cityId != null && names.isRegion(cityId);");
    expect(api).not.toContain("cityId == null || region || district.isEmpty ? null : names.districtId(cityId, district)");
  });

  it("the market board's own lines, the property board's rule", () => {
    const api = dart("data/api/listings_api.dart");
    expect(api).toContain("final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);");
    expect(api).toContain("final bool region = cityId != null && names.isRegion(cityId) && districtId == null;");
    expect(api).toContain("if (cityId != null) region ? 'region' : 'city': '$cityId',");
    expect(api).not.toContain("final bool region = cityId != null && names.isRegion(cityId);");
    expect(api).not.toContain("cityId == null || region || district.isEmpty ? null : names.districtId(cityId, district)");
  });
});

describe("the site's boards already say it: core's placeFilter puts a district it holds before the province", () => {
  it("«الرياض» + «العليا» is district 101 alone (the server's `district_id`, which belongs to the city), never the province", async () => {
    expect(placeFilter(CAT, "الرياض", "العليا")).toEqual({ district: 101 });
    expect(await places.boardPlaceFilter("الرياض", "العليا")).toEqual({ district: 101 });
  });

  it("CONTROLS, as the app's: «الرياض» alone is the whole province; a city that is no region's entry keeps its district; a district the seat does not hold stays the province", async () => {
    expect(await places.boardPlaceFilter("الرياض")).toEqual({ region: 1 });
    expect(await places.boardPlaceFilter("الرياض", "")).toEqual({ region: 1 });
    expect(await places.boardPlaceFilter("الخرج", "النهضة")).toEqual({ district: 100 });
    // النهضة hangs on الخرج, not on الرياض: the board's own fallback for a district it cannot name (the app asks region=10 for it too).
    expect(await places.boardPlaceFilter("الرياض", "النهضة")).toEqual({ region: 1 });
  });

  it("the property board and its map ask G1 and G3 for the district, with no region and no city beside it", async () => {
    const board = await boardQueryFor(places, { place: "الرياض", district: "العليا" });
    expect(board).toMatchObject({ district: 101 });
    expect(board).not.toHaveProperty("region");
    expect(board).not.toHaveProperty("city");
    const pins = await pinQueryFor(places, boardFilters({ city: "الرياض", district: "العليا" }));
    expect(pins).toMatchObject({ district: 101 });
    expect(pins).not.toHaveProperty("region");
    expect(await boardQueryFor(places, { place: "الرياض" })).toMatchObject({ region: 1 });
  });

  it("the market board asks H1 for the district: `l.district_id =`, and no `l.region_id =` over the province", async () => {
    const asked = fakeDb();
    await listingCardsFromPostgres(asked.db, places, { place: "الرياض", district: "العليا" });
    const where = whereOf(asked.seen[0].sql);
    expect(where).toContain("l.district_id = $");
    expect(where).not.toContain("l.region_id = $");
    expect(asked.seen[0].params).toContain(101);
    const province = fakeDb();
    await listingCardsFromPostgres(province.db, places, { place: "الرياض" });
    expect(whereOf(province.seen[0].sql)).toContain("l.region_id = $");
    expect(whereOf(province.seen[0].sql)).not.toContain("l.district_id = $");
  });
});
