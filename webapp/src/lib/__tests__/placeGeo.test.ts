// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Pathwalk F25 (23 Nov 2026), the owner: «this is very important it has to work perfectly the whole map thing». After
 * «الرياض / حي الملقا» the map opened over the city's middle, and a tap there pinned the ad in the wrong district with
 * no word. The site half of the app's place_geo_test.dart and location_pin_check_test.dart, held to the Dart's own
 * numbers and words: the district's own spot is asked of the geocoder (named, inside the city, cached), the camera
 * falls back to the CITY's frame and never to the city's centre at a district's zoom, and a pin far from the picked
 * place is judged so the picker can ask. No test here makes a request: `fetch` is a stand-in and anything it was not
 * told about throws.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});

import { CENTRES } from "@/lib/generated/places";
import { PLACES, REGIONS, canonicalCity, districtsOf, isRegion, ownCentre, placeCentre, placeCentreFor, regionOf } from "@/lib/cities";
import {
  DISTRICT_RADIUS_KM,
  PIN_FAR,
  PIN_MOVED,
  PROVINCE_MARGIN_KM,
  SEAT_RADIUS_KM,
  belongsTo,
  cachedDistrictSpot,
  cityIn,
  centreFor,
  cityRadiusKm,
  districtCentre,
  districtIn,
  distanceKm,
  farBody,
  farQuestion,
  forgetDistrictSpots,
  fullScreenTitle,
  geocodeUrl,
  inAnotherProvince,
  kmText,
  movedBody,
  movedQuestion,
  nameKey,
  nearOf,
  pinHint,
  placeFilledBy,
  queryFor,
  verdict,
  verdictFor,
} from "@/lib/mapbox/placeGeo";

const REPO = join(__dirname, "../../../../");
const DART = (p: string) => readFileSync(join(REPO, "mobile-app/lib", p), "utf8");
const GEO = DART("data/properties/place_geo.dart");
const PICKER = DART("ui/widgets/properties/location_picker.dart");
const PINMAP = DART("ui/widgets/properties/pin_map.dart");
const WEB = (p: string) => readFileSync(join(__dirname, "../../", p), "utf8");

const feature = (text: string, lng: number, lat: number) => ({
  text,
  place_name: `${text}، الرياض، السعودية`,
  center: [lng, lat],
});

/** A fetch that answers every request with these features, and remembers what it was asked. */
function answering(features: unknown[], seen: string[] = [], status = 200) {
  const f = vi.fn(async (url: string) => {
    seen.push(url);
    return new Response(JSON.stringify({ features }), { status, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

beforeEach(() => {
  forgetDistrictSpots();
  vi.stubGlobal("fetch", () => {
    throw new Error("a test made a request it was not told about");
  });
});
afterEach(() => vi.unstubAllGlobals());

const MALQA: readonly [number, number, number] = [24.799, 46.5975, 13.4];

describe("the numbers are the app's", () => {
  it("a district's reach, the city's by frame, the box, the name and the zoom a found district gets", () => {
    expect(GEO).toContain("static const double districtRadiusKm = 7;");
    expect(DISTRICT_RADIUS_KM).toBe(7);
    for (const line of ["if (centre.zoom <= 9.0) return 250;", "if (centre.zoom <= 10.8) return 60;", "return 35;"]) expect(GEO).toContain(line);
    expect(cityRadiusKm([0, 0, 9.0])).toBe(250);
    expect(cityRadiusKm([0, 0, 9.2])).toBe(60);
    expect(cityRadiusKm([0, 0, 10.8])).toBe(60);
    expect(cityRadiusKm([0, 0, 10.9])).toBe(35);
    expect(GEO).toContain("return PlaceCentre(lat, lng, 13.4);");
    expect(GEO).toContain("distanceKm(cityCentre.lat, cityCentre.lng, lat, lng) > radius * 0.6");
    expect(GEO).toContain("'حي $d، $c',");
    expect(GEO).toContain("'types': 'neighborhood,locality,district',");
    expect(GEO).toContain("const Duration(seconds: 6)");
  });

  it("the camera floor for a district nobody has found: a city's zoom, 10.8 at the least", () => {
    expect(readFileSync(join(REPO, "mobile-app/lib/data/places.dart"), "utf8")).toContain(
      "PlaceCentre(centre.lat, centre.lng, centre.zoom < 10.8 ? 10.8 : centre.zoom)",
    );
    const city = placeCentre("الرياض")!;
    const closer = placeCentreFor("الرياض", "الملقا")!;
    expect(closer[0]).toBe(city[0]);
    expect(closer[2]).toBe(10.8);
    expect(closer[2]).toBeLessThan(12);
    // A frame already closer than that stays as it is: no zoom OUT for a district.
    const dammam = placeCentre("الدمام")!;
    expect(dammam[2]).toBeGreaterThan(10.8);
    expect(placeCentreFor("الدمام", "الشاطئ")![2]).toBe(dammam[2]);
    expect(placeCentreFor("الدمام", "")).toEqual(dammam);
    expect(placeCentreFor("", "الملقا")).toBeNull();
  });
});

describe("distance", () => {
  it("Riyadh to Jeddah is about 850 km; a point is no distance from itself", () => {
    expect(distanceKm(24.7136, 46.6753, 21.4858, 39.1925)).toBeGreaterThan(831);
    expect(distanceKm(24.7136, 46.6753, 21.4858, 39.1925)).toBeLessThan(861);
    expect(distanceKm(24.7, 46.6, 24.7, 46.6)).toBeCloseTo(0, 9);
  });

  it("«بنحو»: a decimal under ten kilometres, whole kilometres after", () => {
    expect(kmText(7)).toBe("7 كم");
    expect(kmText(7.04)).toBe("7 كم");
    expect(kmText(7.46)).toBe("7.5 كم");
    expect(kmText(0.2)).toBe("0.2 كم");
    expect(kmText(14.4)).toBe("14 كم");
    expect(kmText(271.6)).toBe("272 كم");
    expect(PICKER).toContain("km < 10 ? '${km.toStringAsFixed(1).replaceFirst('.0', '')} كم' : '${km.round()} كم'");
  });
});

describe("the geocoder's address", () => {
  it("is encoded ONCE: the app asked for the literal «%D8%A7…» and an Arabic search found nothing", () => {
    const url = geocodeUrl("النرجس، الرياض", { language: "ar" });
    const u = new URL(url);
    expect(u.pathname).not.toContain("%25");
    expect(decodeURIComponent(u.pathname)).toBe("/geocoding/v5/mapbox.places/النرجس، الرياض.json");
    expect(u.host).toBe("api.mapbox.com");
    expect(u.searchParams.get("language")).toBe("ar");
  });

  it("a slash in the typed text stays in the text, not in the address", () => {
    const u = new URL(geocodeUrl("شارع 12/3", {}));
    expect(u.pathname.split("/")).toHaveLength(5); // "", geocoding, v5, mapbox.places, <one segment>.json
    expect(decodeURIComponent(u.pathname.split("/")[4])).toBe("شارع 12/3.json");
  });
});

describe("the district's spot, asked of the geocoder", () => {
  it("a district it names, inside the city, is the camera; one request, in Arabic, boxed to the city, and cached", async () => {
    const seen: string[] = [];
    answering([feature("حي الملقا", 46.5975, 24.799)], seen);
    const spot = await districtCentre("الرياض", "الملقا");
    expect(spot).not.toBeNull();
    expect(spot![0]).toBe(24.799);
    expect(spot![1]).toBe(46.5975);
    expect(spot![2]).toBeGreaterThan(13);
    expect(seen).toHaveLength(1);
    const u = new URL(seen[0]);
    expect(decodeURIComponent(u.pathname)).toMatch(/\/حي الملقا، الرياض\.json$/);
    expect(u.pathname).not.toContain("%25");
    expect(u.searchParams.get("language")).toBe("ar");
    expect(u.searchParams.get("country")).toBe("sa");
    expect(u.searchParams.get("bbox")).toBeTruthy();
    // The second ask costs nothing.
    expect(await districtCentre("الرياض", "الملقا")).not.toBeNull();
    expect(seen).toHaveLength(1);
    expect(cachedDistrictSpot("الرياض", "الملقا")![0]).toBe(24.799);
  });

  it("the spelling folds: «الدرعيه» and «الدرعية», with or without «حي »", async () => {
    answering([feature("حي حطين", 46.6008, 24.7539)]);
    expect(await districtCentre("الرياض", "حطين")).not.toBeNull();
    expect(nameKey("حي الدرعيه")).toBe(nameKey("الدرعية"));
  });

  it("a feature with ANOTHER name is not the district", async () => {
    answering([feature("شارع الملقا", 46.66, 24.72)]);
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
  });

  it("a district of the same name in ANOTHER city is refused (outside the city's reach)", async () => {
    // الروضة of Riyadh answering a search from جدة: the box and the distance check both say no.
    answering([feature("الروضة", 46.767, 24.734)]);
    expect(await districtCentre("جدة", "الروضة")).toBeNull();
  });

  it("a far-off answer in the right city is refused too (العارض, 35 km out)", async () => {
    answering([feature("العارض", 47.0004, 24.4992)]);
    expect(await districtCentre("الرياض", "العارض")).toBeNull();
  });

  it("a feature outside the Kingdom, or with no centre, is skipped", async () => {
    answering([{ text: "الملقا", center: [31.2, 30.0] }, { text: "الملقا" }, { text: "الملقا", center: ["a", "b"] }, null]);
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
  });

  it("a failed request is no spot and is NOT remembered; a «not named» answer is", async () => {
    const down = answering([], [], 500);
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
    expect(down).toHaveBeenCalledTimes(2); // an outage was cached as «there is no such district»
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
    answering([]);
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
    const seen: string[] = [];
    answering([], seen);
    expect(await districtCentre("الرياض", "الملقا")).toBeNull();
    expect(seen).toEqual([]); // an answered «not named» was asked again
  });

  it("nothing is asked for no city, no district, or a city the site has no centre OF ITS OWN for", async () => {
    const seen: string[] = [];
    answering([], seen);
    expect(await districtCentre("", "الملقا")).toBeNull();
    expect(await districtCentre("الرياض", " ")).toBeNull();
    expect(await districtCentre("بلدة لا وجود لها", "س")).toBeNull();
    // A town with no centre of its own (its REGION's capital is not where it is): no box round the wrong place.
    expect(CENTRES["الأفلاج"]).toBeUndefined();
    expect(await districtCentre("الأفلاج", "الربيع")).toBeNull();
    expect(seen).toEqual([]);
  });
});

describe("where the camera opens", () => {
  it("the district's own spot when it is known", async () => {
    answering([feature("الملقا", 46.5975, 24.799)]);
    expect((await centreFor("الرياض", "الملقا"))![0]).toBe(24.799);
  });

  it("NOT THE CITY'S MIDDLE AT A DISTRICT'S ZOOM when it is not: the city's frame, no closer than a city", async () => {
    answering([]);
    const city = placeCentre("الرياض")!;
    const c = (await centreFor("الرياض", "حطين"))!;
    expect(c[0]).toBe(city[0]);
    expect(c[2]).toBeLessThan(12); // it said «here is the district» over the middle of the city (F25)
    expect(c[2]).toBeGreaterThanOrEqual(city[2]);
  });

  it("no district: the city's own frame; no place at all: nothing; a failed lookup is the city's frame too", async () => {
    expect((await centreFor("الرياض", ""))![2]).toBe(placeCentre("الرياض")![2]);
    expect(await centreFor("", "")).toBeNull();
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
    expect((await centreFor("الرياض", "حطين"))![2]).toBe(10.8);
  });
});

describe("a pin against the place picked above it", () => {
  it("in the district: fits", () => {
    expect(verdict({ city: "الرياض", district: "الملقا", lat: 24.8075, lng: 46.6355, districtSpot: MALQA })).toBe("fits");
  });

  it("the middle of the city (where the map used to open) is NOT الملقا", () => {
    const city = placeCentre("الرياض")!;
    expect(verdict({ city: "الرياض", district: "الملقا", lat: city[0], lng: city[1], districtSpot: MALQA })).toBe("farFromDistrict");
  });

  it("with no district spot known the CITY is what is judged: another city is far, a pin in it is not", () => {
    // جدة: a city with a centre of its own, 60 km round.
    expect(verdict({ city: "جدة", district: "الروضة", lat: 24.7136, lng: 46.6753 })).toBe("farFromCity");
    expect(verdict({ city: "جدة", district: "", lat: 24.7136, lng: 46.6753 })).toBe("farFromCity");
    expect(verdict({ city: "جدة", district: "الروضة", lat: 21.55, lng: 39.2 })).toBe("fits");
    // الدمام: 35 km. A pin in الأحساء, 150 km away, is not in it.
    expect(verdict({ city: "الدمام", district: "", lat: 25.36, lng: 49.59 })).toBe("farFromCity");
  });

  it("A TOWN THE SITE HAS NO CENTRE OF ITS OWN FOR is never asked about: its region's capital is not where it is (الأفلاج, 271 km from Riyadh's middle)", () => {
    expect(CENTRES["الأفلاج"]).toBeUndefined();
    expect(ownCentre("الأفلاج")).toBeNull();
    expect(verdict({ city: "الأفلاج", district: "", lat: 22.2897, lng: 46.7266 })).toBe("fits");
    // EVERY such place, anywhere in the Kingdom: none of them is questioned.
    let checked = 0;
    for (const place of PLACES) {
      if (CENTRES[place]) continue;
      for (const [lat, lng] of [[24.71, 46.68], [21.49, 39.19], [17.0, 43.0]]) {
        expect(verdict({ city: place, district: "", lat, lng }), place).toBe("fits");
      }
      checked++;
    }
    expect(checked, "the sweep covered too few places (27 of 138 at 23 Nov)").toBeGreaterThanOrEqual(20);
  });

  it("A REGION-NAMED PLACE with no district is read as the PROVINCE: every place of the province is in it (ينبع is 163 km from المدينة المنورة's centre, حفر الباطن 464 km from the Eastern Province's)", () => {
    expect(verdict({ city: "المدينة المنورة", district: "", lat: 24.0895, lng: 38.0637 })).toBe("fits");
    expect(verdict({ city: "المنطقة الشرقية", district: "", lat: 28.434, lng: 45.97 })).toBe("fits");
    expect(verdict({ city: "المنطقة الشرقية", district: "", lat: 28.416, lng: 48.491 }), "الخفجي").toBe("fits");
    expect(verdict({ city: "الرياض", district: "", lat: 25.7284, lng: 45.8673 }), "المجمعة is in the Riyadh province").toBe("fits");
    // THE SWEEP: every place the site has a centre for, under its own province: never asked about. (The app's sweep.)
    let checked = 0;
    for (const [place, centre] of Object.entries(CENTRES)) {
      const province = regionOf(place);
      if (province === "") continue;
      expect(verdict({ city: province, district: "", lat: centre[0], lng: centre[1] }), `${place} under ${province}`).toBe("fits");
      checked++;
    }
    expect(checked, "the sweep covered too few places").toBeGreaterThan(100);
  });

  it("the province of a place is the app's: the vocabulary's own spelling, so `regionOf` reads the same as `AllCities.regionOf` for every place with a centre", () => {
    for (const place of Object.keys(CENTRES)) {
      expect(canonicalCity(place), `${place} is spelled the way an alias would change it`).toBe(place);
      expect(regionOf(place), place).not.toBe("");
    }
    expect(isRegion("الرياض")).toBe(true);
    expect(regionOf("ينبع")).toBe("المدينة المنورة");
    expect(regionOf("حفر الباطن")).toBe("المنطقة الشرقية");
    expect(regionOf("جدة")).toBe("مكـة المكرمة");
  });

  it("A PIN IN ANOTHER PROVINCE IS ASKED ABOUT, for الرياض, مكـة المكرمة and المدينة المنورة as for the rest (they had lost the check)", () => {
    // جدة (Makkah province) under الرياض; الدمام (Eastern) under الرياض; الرياض under مكـة المكرمة.
    expect(verdict({ city: "الرياض", district: "", lat: 21.4858, lng: 39.1925 })).toBe("farFromCity");
    expect(verdict({ city: "الرياض", district: "", lat: 26.4207, lng: 50.0888 })).toBe("farFromCity");
    expect(verdict({ city: "مكـة المكرمة", district: "", lat: 24.7136, lng: 46.6753 })).toBe("farFromCity");
    expect(verdict({ city: "المدينة المنورة", district: "", lat: 21.4858, lng: 39.1925 })).toBe("farFromCity");
    expect(verdict({ city: "المنطقة الشرقية", district: "", lat: 24.7136, lng: 46.6753 })).toBe("farFromCity");
    expect(inAnotherProvince("الرياض", 21.4858, 39.1925)).toBe(true);
    expect(inAnotherProvince("مكـة المكرمة", 21.4858, 39.1925)).toBe(false);
    // Not by excluding the regions: every one of the 13 is judged, none is skipped (a pin in the sea off Jeddah is nobody's, so
    // use the middle of Riyadh, which is in no other province's reach).
    for (const region of Object.keys(REGIONS)) {
      if (region === "الرياض") continue;
      expect(verdict({ city: region, district: "", lat: 24.7136, lng: 46.6753 }), region).toBe("farFromCity");
    }
  });

  it("a pin near a border is given the benefit (the site has centres, not borders): عنيزة's outskirts under الرياض are asked about only when clearly Qassim's", () => {
    // 40 km from the Qassim seat but 40 km from الزلفي too (Riyadh province): not clearly either.
    expect(verdict({ city: "الرياض", district: "", lat: 26.3, lng: 44.4 })).toBe("fits");
  });

  it("A REGION-NAMED PLACE WITH A DISTRICT is the CITY (a province has no حي): a pin 160 km away in المجمعة is not in Riyadh's الروضة", () => {
    expect(verdict({ city: "الرياض", district: "الروضة", lat: 25.7284, lng: 45.8673 })).toBe("farFromCity");
    expect(verdict({ city: "الرياض", district: "الروضة", lat: 24.74, lng: 46.77 })).toBe("fits");
    // The seat of the Eastern Province is 60 km round, not 250.
    expect(verdict({ city: "المنطقة الشرقية", district: "س", lat: 25.36, lng: 49.59 })).toBe("farFromCity");
    // A district whose spot IS known is still the district's question, region or not.
    expect(verdict({ city: "الرياض", district: "الملقا", lat: 21.49, lng: 39.19, districtSpot: MALQA })).toBe("farFromDistrict");
  });

  it("a result belongs to the picked city when the geocoder says so OR it lies within the city's reach", () => {
    // الملقا, which Mapbox files under «الدرعيه» though it is 22 km from Riyadh's middle.
    expect(belongsTo("الرياض", "الدرعيه", 24.799, 46.5975)).toBe(true);
    // «الروضة، المجمعه»: 160 km away and in another city.
    expect(belongsTo("الرياض", "المجمعه", 25.7284, 45.8673)).toBe(false);
    expect(belongsTo("الرياض", "الرياض", 25.7284, 45.8673), "the geocoder's own word").toBe(true);
    expect(belongsTo("", "الرياض", 24.7, 46.6)).toBe(false);
    expect(belongsTo("بلدة لا وجود لها", "مدينة أخرى", 24.7, 46.6)).toBe(false);
    // A region whose frame is province-sized (250 km a city): the seat is still 60, so a result in الأحساء is not the Eastern
    // Province's seat, though it lies inside the province.
    expect(cityRadiusKm(ownCentre("المنطقة الشرقية")!)).toBe(250);
    expect(belongsTo("المنطقة الشرقية", "الأحساء", 25.36, 49.59)).toBe(false);
    expect(belongsTo("المنطقة الشرقية", "الدمام", 26.4207, 50.0888)).toBe(true);
    // The geocoder's spelling folds: «حي الرياض», «الرياض» with a different ة/ه.
    expect(belongsTo("جدة", "حي جدة", 0, 0)).toBe(true);
    expect(belongsTo("المجمعة", "المجمعه", 0, 0)).toBe(true);
  });

  it("the numbers and the branches of the region rule are the Dart's", () => {
    expect(GEO).toContain("static const double provinceMarginKm = 50;");
    expect(GEO).toContain("static const double seatRadiusKm = 60;");
    expect(PROVINCE_MARGIN_KM).toBe(50);
    expect(SEAT_RADIUS_KM).toBe(60);
    for (const line of [
      "return own - other > provinceMarginKm;",
      "final bool hasDistrict = district.trim().isNotEmpty;",
      "if (hasDistrict && districtSpot != null) {",
      "if (cityCentre == null) return PinVerdict.fits;",
      "final bool region = AllCities.isRegion(city.trim());",
      "if (region && !hasDistrict) {",
      "return inAnotherProvince(city.trim(), lat, lng) ? PinVerdict.farFromCity : PinVerdict.fits;",
      "final double radius = region ? math.min(cityRadiusKm(cityCentre), seatRadiusKm) : cityRadiusKm(cityCentre);",
      "return distanceKm(cityCentre.lat, cityCentre.lng, lat, lng) > radius ? PinVerdict.farFromCity : PinVerdict.fits;",
      "if (cityName.isNotEmpty && nameKey(cityName) == nameKey(c)) return true;",
      "return distanceKm(centre.lat, centre.lng, lat, lng) <= radius;",
      "if (of == province) {",
    ]) {
      expect(GEO, line).toContain(line);
    }
    // And the site's own code says the same, as code (a line in a comment must not satisfy this).
    const code = readFileSync(join(__dirname, "../mapbox/placeGeo.ts"), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*") && !l.trimStart().startsWith("/*"))
      .join("\n");
    for (const line of [
      "return own - other > PROVINCE_MARGIN_KM;",
      "if (region && !hasDistrict) return inAnotherProvince(city.trim(), lat, lng) ? \"farFromCity\" : \"fits\";",
      "const radius = region ? Math.min(cityRadiusKm(centre), SEAT_RADIUS_KM) : cityRadiusKm(centre);",
      "return distanceKm(centre[0], centre[1], lat, lng) > radius ? \"farFromCity\" : \"fits\";",
      "if (cityName !== \"\" && nameKey(cityName) === nameKey(c)) return true;",
      "return distanceKm(centre[0], centre[1], lat, lng) <= radius;",
      "if (of === province) {",
      "const region = isRegion(city.trim());",
    ]) {
      expect(code, line).toContain(line);
    }
    // No «not a region» filter anywhere in the place module: the 13 regions ARE a city.
    expect(code).not.toMatch(/!\s*isRegion\(/);
  });

  it("nothing to compare with is never a question", () => {
    expect(verdict({ city: "", district: "", lat: 21.4, lng: 39.1 })).toBe("fits");
    expect(verdict({ city: "بلدة لا وجود لها", district: "", lat: 21.4, lng: 39.1 })).toBe("fits");
  });

  it("a district spot is judged only for a district that is named: a stale spot with no district is not a question", () => {
    expect(verdict({ city: "جدة", district: " ", lat: 21.55, lng: 39.2, districtSpot: MALQA })).toBe("fits");
  });

  it("verdictFor asks the geocoder for the district once, then judges", async () => {
    const seen: string[] = [];
    answering([feature("الملقا", 46.5975, 24.799)], seen);
    expect(verdict({ city: "جدة", district: "الروضة", lat: 24.7136, lng: 46.6753 })).toBe("farFromCity");
    expect(await verdictFor({ city: "الرياض", district: "الملقا", lat: 24.7136, lng: 46.6753 })).toBe("farFromDistrict");
    expect(await verdictFor({ city: "الرياض", district: "الملقا", lat: 24.8075, lng: 46.6355 })).toBe("fits");
    expect(seen).toHaveLength(1);
  });
});

describe("the boundary is the Dart's `>`: a pin EXACTLY at the reach is in, the next one out", () => {
  /** The double `by` steps from `x` (positive: above). */
  const step = (x: number, by: number): number => {
    const v = new DataView(new ArrayBuffer(8));
    v.setFloat64(0, x);
    v.setBigUint64(0, v.getBigUint64(0) + BigInt(by));
    return v.getFloat64(0);
  };
  const nextUp = (x: number): number => step(x, 1);
  /**
   * A pin that is exactly `km` from `from` by the module's own distance, and the pin one step farther. A float cannot be
   * chosen by hand to land on 35, so it is searched for: the largest latitude whose distance is not over `km`, at each of
   * many longitudes inside the reach, until one is exactly `km`.
   */
  function pinAt(from: readonly [number, number], km: number): { at: [number, number]; beyond: [number, number] } {
    const step = km / 111 / 30000;
    for (let k = 0; k < 30000; k++) {
      const lng = from[1] + k * step;
      let lo = from[0];
      let hi = from[0] + 5;
      for (let n = 0; n < 120; n++) {
        const mid = (lo + hi) / 2;
        if (distanceKm(from[0], from[1], mid, lng) <= km) lo = mid;
        else hi = mid;
      }
      if (distanceKm(from[0], from[1], lo, lng) === km && distanceKm(from[0], from[1], nextUp(lo), lng) > km) {
        return { at: [lo, lng], beyond: [nextUp(lo), lng] };
      }
    }
    throw new Error(`no pin exactly ${km} km from ${from} found`);
  }
  /** The site's own earth radius, read from its line (not retyped here), so the proof below is about the code that runs. */
  const SITE_GEO = readFileSync(join(__dirname, "../mapbox/placeGeo.ts"), "utf8");
  const earthKm = Number(/const earthKm = ([\d.]+);/.exec(SITE_GEO)![1]);
  /** Whether SOME double makes the haversine's last product `2 * earthKm * x` equal `km` exactly. */
  const reachable = (km: number): boolean => {
    const c = 2 * earthKm;
    for (let by = -24; by <= 24; by++) if (c * step(km / c, by) === km) return true;
    return false;
  };

  it("a city whose reach is 35 km (a frame past 10.8): exactly 35 fits, one step farther is far", () => {
    const place = Object.keys(CENTRES).find((p) => !isRegion(p) && cityRadiusKm(CENTRES[p]) === 35)!;
    expect(place, "no 35 km city in the vocabulary").toBeTruthy();
    const centre = ownCentre(place)!;
    const { at, beyond } = pinAt([centre[0], centre[1]], 35);
    expect(distanceKm(centre[0], centre[1], at[0], at[1])).toBe(35);
    expect(verdict({ city: place, district: "", lat: at[0], lng: at[1] }), `${place} at exactly 35 km`).toBe("fits");
    expect(verdict({ city: place, district: "", lat: beyond[0], lng: beyond[1] }), `${place} one step beyond`).toBe("farFromCity");
  });

  it("a result's reach (`belongsTo`, the Dart's `<=`), at a city of 35 km: exactly the radius is in, one step farther is out", () => {
    const place = Object.keys(CENTRES).find((p) => !isRegion(p) && cityRadiusKm(CENTRES[p]) === 35)!;
    const centre = ownCentre(place)!;
    const { at, beyond } = pinAt([centre[0], centre[1]], 35);
    expect(belongsTo(place, "", at[0], at[1])).toBe(true);
    expect(belongsTo(place, "", beyond[0], beyond[1])).toBe(false);
  });

  it("7 km and 60 km can never be hit exactly (no double makes the haversine's last product equal them), so `>` against `>=` there is held as the line itself, the site's and the Dart's", () => {
    // The earth radius is the Dart's, and the product the proof is about is the same on both sides: with 6371, 6371.0087 or
    // 6378.137 exactly 7 and exactly 60 ARE reachable (review round 2, R3: a mutant that changed the site's to 6371 survived).
    expect(GEO).toContain("const double earthKm = 6371.0088;");
    expect(SITE_GEO).toContain("const earthKm = 6371.0088;");
    expect(earthKm).toBe(6371.0088);
    expect(GEO).toContain("return 2 * earthKm * math.asin(math.min(1, math.sqrt(a)));");
    expect(SITE_GEO).toContain("return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(a)));");
    expect(reachable(35), "the scan finds the reachable one").toBe(true);
    expect(reachable(250)).toBe(true);
    expect(reachable(DISTRICT_RADIUS_KM)).toBe(false);
    expect(reachable(SEAT_RADIUS_KM)).toBe(false);
    for (const line of [
      "distanceKm(districtSpot.lat, districtSpot.lng, lat, lng) > districtRadiusKm",
      "distanceKm(cityCentre.lat, cityCentre.lng, lat, lng) > radius ? PinVerdict.farFromCity : PinVerdict.fits;",
      "return distanceKm(centre.lat, centre.lng, lat, lng) <= radius;",
    ]) {
      expect(GEO, line).toContain(line);
    }
    const code = readFileSync(join(__dirname, "../mapbox/placeGeo.ts"), "utf8");
    for (const line of [
      'distanceKm(districtSpot[0], districtSpot[1], lat, lng) > DISTRICT_RADIUS_KM ? "farFromDistrict" : "fits"',
      'return distanceKm(centre[0], centre[1], lat, lng) > radius ? "farFromCity" : "fits";',
      "return distanceKm(centre[0], centre[1], lat, lng) <= radius;",
    ]) {
      expect(code, line).toContain(line);
    }
  });
});

describe("the two questions, in the app's words", () => {
  it("the title and the two answers of both dialogs are the Dart's", () => {
    for (const w of [PIN_FAR.title, PIN_FAR.elsewhere, PIN_FAR.keep, PIN_MOVED.title, PIN_MOVED.keep, PIN_MOVED.remove]) {
      expect(PICKER, w).toContain(`Text('${w}')`);
    }
    expect(PICKER).toContain("title: const Text('الموقع بعيد عن المكان المختار')");
    expect(PICKER).toContain("title: const Text('الدبوس بعيد عن المكان الجديد')");
  });

  it("the body of the tap's question: how far, from what, and what to change", () => {
    for (const w of [
      "'الدبوس الذي حدّدته يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city}. '",
      "'إن كان ${widget.subject} هناك فعلًا فغيّر ${ofDistrict ? 'الحي' : 'المدينة'} أولًا، وإلا فاختر نقطة أقرب.'",
      "' بنحو ${_km(PlaceGeo.distanceKm(spot.lat, spot.lng, lat, lng))}'",
    ]) {
      expect(PICKER, w).toContain(w);
    }
    expect(
      farBody({ verdict: "farFromCity", city: "جدة", district: "", lat: 24.7136, lng: 46.6753, subject: "المشروع", spot: placeCentre("جدة") }),
    ).toMatch(/^الدبوس الذي حدّدته يبعد بنحو \d+ كم عن جدة\. إن كان المشروع هناك فعلًا فغيّر المدينة أولًا، وإلا فاختر نقطة أقرب\.$/);
    const district = farBody({ verdict: "farFromDistrict", city: "الرياض", district: " الملقا ", lat: 24.7136, lng: 46.6753, subject: "العقار", spot: MALQA });
    expect(district).toContain("عن حي الملقا في الرياض.");
    expect(district).toContain("فغيّر الحي أولًا");
    expect(district).toContain("إن كان العقار هناك");
    // With no spot to measure from, no distance is claimed.
    expect(farBody({ verdict: "farFromCity", city: "جدة", district: "", lat: 1, lng: 1, subject: "العقار", spot: null })).toMatch(
      /^الدبوس الذي حدّدته يبعد عن جدة\./,
    );
  });

  it("the body of the place-changed question", () => {
    for (const w of [
      "'الدبوس الحالي يبعد$away عن ${ofDistrict ? 'حي ${district.trim()} في $city' : city}. '",
      "'هل تريد إزالته وتحديد الموقع من جديد؟'",
    ]) {
      expect(PICKER, w).toContain(w);
    }
    expect(movedBody({ verdict: "farFromDistrict", city: "الرياض", district: "الملقا", lat: 24.7136, lng: 46.6753, spot: MALQA })).toMatch(
      /^الدبوس الحالي يبعد بنحو 1\d كم عن حي الملقا في الرياض\. هل تريد إزالته وتحديد الموقع من جديد؟$/,
    );
  });
});

describe("the address search", () => {
  it("the picked city is added to what was typed, unless it is already there; Arabic digits become Latin", () => {
    expect(PICKER).toContain("PlaceSearch.queryFor(query, widget.value.city)");
    expect(queryFor("النرجس", "الرياض")).toBe("النرجس، الرياض");
    expect(queryFor("النرجس، الرياض", "الرياض")).toBe("النرجس، الرياض");
    expect(queryFor("شارع ١٢", "")).toBe("شارع 12");
    expect(queryFor("  النرجس ", " الرياض ")).toBe("النرجس، الرياض");
  });

  it("it leans on the picked place: the district's spot, else the city, never Riyadh for another city", async () => {
    expect(nearOf("جدة", "")![0]).toBe(placeCentre("جدة")![0]);
    expect(nearOf("", "")).toBeNull();
    answering([feature("الملقا", 46.5975, 24.799)]);
    await districtCentre("الرياض", "الملقا");
    expect(nearOf("الرياض", "الملقا")![0]).toBe(24.799);
  });
});

describe("a chosen search result fills the place fields only of the city it is IN (the app's `_pickSuggestion`)", () => {
  const result = (neighborhood: string, place: string, lat: number, lng: number) => ({ lat, lng, place, neighborhood });
  // «الروضة، المجمعه» is 160 km from Riyadh's middle; «الملقا، الدرعيه» is the geocoder's word for a district of Riyadh.
  const RAWDA_MAJMAAH = result("الروضة", "المجمعه", 25.7284, 45.8673);
  const MALQA_DIRIYAH = result("الملقا", "الدرعيه", 24.799, 46.5975);

  it("«الروضة، المجمعه» is NOT Riyadh's الروضة: with الرياض picked, no district is filled from it and the city stays", () => {
    expect(placeFilledBy({ city: "الرياض", district: "" }, RAWDA_MAJMAAH)).toEqual({ city: "الرياض", district: "" });
  });

  it("but «الملقا، الدرعيه» still fills الملقا: it lies within the city's reach", () => {
    expect(placeFilledBy({ city: "الرياض", district: "" }, MALQA_DIRIYAH)).toEqual({ city: "الرياض", district: "الملقا" });
  });

  it("a result the geocoder puts IN the picked city fills its district, whatever the distance (the geocoder's own word)", () => {
    expect(placeFilledBy({ city: "الرياض", district: "" }, result("الروضة", "الرياض", 25.7284, 45.8673))).toEqual({ city: "الرياض", district: "الروضة" });
  });

  it("the district is one of the PICKED city's, and only when the result lies in it: a result in جدة fills no district of الرياض, even one both cities list", () => {
    expect(districtsOf("الرياض")).toContain("الروضة");
    expect(districtsOf("جدة")).toContain("الروضة");
    expect(placeFilledBy({ city: "الرياض", district: "" }, result("الروضة", "جدة", 21.5, 39.2))).toEqual({ city: "الرياض", district: "" });
    // The same result with جدة picked is Jeddah's الروضة.
    expect(placeFilledBy({ city: "جدة", district: "" }, result("الروضة", "جدة", 21.55, 39.2))).toEqual({ city: "جدة", district: "الروضة" });
    // A district of the picked city, named by a result in the picked city's reach but with a city the vocabulary does not share.
    expect(placeFilledBy({ city: "جدة", district: "" }, result("الروضة", "الرياض", 24.734, 46.767))).toEqual({ city: "جدة", district: "" });
  });

  it("the author's own district is never overwritten, and a name the vocabulary does not list for the city is dropped", () => {
    expect(placeFilledBy({ city: "الرياض", district: "النرجس" }, MALQA_DIRIYAH)).toEqual({ city: "الرياض", district: "النرجس" });
    expect(placeFilledBy({ city: "الرياض", district: "" }, result("حي لا وجود له", "الرياض", 24.7, 46.7))).toEqual({ city: "الرياض", district: "" });
    expect(placeFilledBy({ city: "الرياض", district: "" }, { lat: 24.7, lng: 46.7, place: "الرياض" })).toEqual({ city: "الرياض", district: "" });
  });

  it("no city picked: the city is the vocabulary's spelling of the result's, then the district of IT; a city the vocabulary has not is not filled", () => {
    expect(placeFilledBy({ city: "", district: "" }, result("الملقا", "الرياض", 24.799, 46.5975))).toEqual({ city: "الرياض", district: "الملقا" });
    expect(placeFilledBy({ city: " ", district: "" }, result("", "الدرعية", 24.74, 46.57)).city).toBe("الدرعية");
    expect(placeFilledBy({ city: "", district: "" }, result("الملقا", "بلدة لا وجود لها", 24.799, 46.5975))).toEqual({ city: "", district: "" });
    expect(placeFilledBy({ city: "", district: "" }, { lat: 24.7, lng: 46.6 })).toEqual({ city: "", district: "" });
  });

  it("the vocabulary's spelling is what is stored: «حي النرجس» and «الدرعيه» fold to the list's «النرجس» and «الدرعية»", () => {
    expect(districtIn("الرياض", ["حي النرجس"])).toBe("النرجس");
    expect(districtIn("الرياض", ["غير موجود", "حي الملقا"]), "the first name the city lists, in the geocoder's order").toBe("الملقا");
    expect(districtIn("الرياض", [])).toBe("");
    expect(districtIn("", ["النرجس"])).toBe("");
    expect(cityIn("الدرعيه")).toBe("الدرعية");
    expect(cityIn("حي الدرعية")).toBe("الدرعية");
    expect(cityIn("")).toBe("");
    expect(cityIn("بلدة لا وجود لها")).toBe("");
    // The sentinel is not a place.
    expect(cityIn("الكل")).toBe("");
  });

  it("with a district CHOSEN the place is the city: a result 160 km away is asked about (it was before the region fix)", () => {
    const q = farQuestion({ city: "الرياض", district: "الروضة", lat: RAWDA_MAJMAAH.lat, lng: RAWDA_MAJMAAH.lng, subject: "العقار" })!;
    expect(q).not.toBeNull();
    expect(q.body).toContain("عن الرياض.");
    expect(q.body).toContain("فغيّر المدينة أولًا");
    expect(farQuestion({ city: "الرياض", district: "الروضة", lat: 24.74, lng: 46.77, subject: "العقار" })).toBeNull();
  });

  it("the rule is the Dart's, line for line", () => {
    for (const line of [
      "final bool fillsCity = widget.showPlaceField && v.city.trim().isEmpty;",
      "final String city = fillsCity ? PlaceSearch.cityIn(suggestion.city) : v.city;",
      "if (fillsCity && city.isNotEmpty) v.city = city;",
      "v.district.trim().isEmpty &&",
      "PlaceGeo.belongsTo(v.city, suggestion.city, suggestion.lat, suggestion.lng)) {",
      "v.district = PlaceSearch.districtIn(v.city, suggestion.districts);",
    ]) {
      expect(PICKER, line).toContain(line);
    }
    for (const line of [
      "final String want = PlaceGeo.nameKey(name);",
      "for (final String district in Districts.of(city)) {",
      "if (PlaceGeo.nameKey(district) == want) return district;",
      "for (final String place in AllCities.places) {",
      "if (PlaceGeo.nameKey(place) == want) return place;",
    ]) {
      expect(GEO, line).toContain(line);
    }
  });

  it("WIRED: the property form fills from placeFilledBy and nothing else (no district tested against the result's own city); the project form fills nothing but the pin", () => {
    const code = (p: string) =>
      WEB(p)
        .split("\n")
        .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*") && !l.trimStart().startsWith("/*"))
        .join("\n");
    const property = code("components/properties/PropertyForm.tsx");
    expect(property).toContain("const filled = placeFilledBy({ city, district }, picked);");
    expect(property).toContain("if (filled.city !== city) setCity(filled.city);");
    expect(property).toContain("if (filled.district !== district) setDistrict(filled.district);");
    expect(property).not.toContain("isDistrictOf(target");
    expect(property).not.toContain("canonicalCity(picked");
    // The picker's callback reads nothing of the result's own city or district (that was the bug: the geocoder's city was
    // the district's judge), and sets the city and the district once each, from what placeFilledBy answered.
    const callback = property.match(/<LocationPicker[\s\S]*?\n        \/>/)?.[0] ?? "";
    expect(callback).toContain("placeFilledBy({ city, district }, picked)");
    expect(callback).not.toMatch(/picked\.(place|neighborhood)/);
    expect(callback.match(/setDistrict\(/g)).toHaveLength(1);
    expect(callback.match(/setCity\(/g)).toHaveLength(1);
    const lib = code("lib/mapbox/placeGeo.ts");
    expect(lib).toContain("if (district.trim() === \"\" && belongsTo(city, picked.place ?? \"\", picked.lat, picked.lng)) {");
    expect(lib).toContain("district = districtIn(city, picked.neighborhood ? [picked.neighborhood] : []);");
    expect(lib).toContain("const filled = form.city.trim() === \"\" ? cityIn(picked.place ?? \"\") : \"\";");
    expect(code("components/me/RequestForm.tsx")).not.toContain("placeFilledBy");
  });
});

describe("the questions the picker raises", () => {
  it("a pin far from the picked CITY is asked about, in the subject's words; one that fits is not", () => {
    const q = farQuestion({ city: "جدة", district: "", lat: 24.7136, lng: 46.6753, subject: "المشروع" })!;
    expect([q.title, q.no, q.yes]).toEqual(["الموقع بعيد عن المكان المختار", "اختيار نقطة أخرى", "تثبيت هنا"]);
    expect(q.body).toContain("إن كان المشروع هناك فعلًا فغيّر المدينة أولًا");
    expect(q.body).not.toContain("العقار");
    expect(farQuestion({ city: "جدة", district: "", lat: 21.55, lng: 39.2, subject: "العقار" })).toBeNull();
  });

  it("THE PROJECT FORM'S SHAPE (no district): الرياض with a pin in جدة or الدمام is asked about, in the subject's words; «اختيار نقطة أخرى» is the safe answer", () => {
    for (const [lat, lng] of [[21.4858, 39.1925], [26.4207, 50.0888]]) {
      const q = farQuestion({ city: "الرياض", district: "", lat, lng, subject: "المشروع" })!;
      expect(q, `${lat},${lng}`).not.toBeNull();
      expect([q.title, q.no, q.yes]).toEqual(["الموقع بعيد عن المكان المختار", "اختيار نقطة أخرى", "تثبيت هنا"]);
      expect(q.body).toContain("عن الرياض.");
      expect(q.body).toContain("إن كان المشروع هناك فعلًا فغيّر المدينة أولًا");
    }
    expect(farQuestion({ city: "الرياض", district: "", lat: 24.7136, lng: 46.6753, subject: "المشروع" })).toBeNull();
    // ينبع under المدينة المنورة, 163 km out, is taken.
    expect(farQuestion({ city: "المدينة المنورة", district: "", lat: 24.0895, lng: 38.0637, subject: "المشروع" })).toBeNull();
  });

  it("a pin far from the DISTRICT is asked about once the district's spot has been looked up, and a tap never waits for it", async () => {
    const at = { city: "الرياض", district: "الملقا", lat: 24.7136, lng: 46.6753, subject: "العقار" };
    // Not looked up yet: a region-named place WITH a district is judged as the city (the seat, 60 km), so the middle of Riyadh
    // fits, and nothing is asked of the network.
    expect(farQuestion(at)).toBeNull();
    // The same pin and the district's far seat: a pin in جدة is asked about even before the district's spot is known.
    expect(farQuestion({ ...at, lat: 21.4858, lng: 39.1925 })!.body).toContain("فغيّر المدينة أولًا");
    answering([feature("الملقا", 46.5975, 24.799)]);
    await districtCentre("الرياض", "الملقا");
    const q = farQuestion(at)!;
    expect(q.body).toContain("عن حي الملقا في الرياض.");
    expect(q.body).toContain("فغيّر الحي أولًا");
    // THE DISTANCE IS FROM THE DISTRICT'S OWN SPOT, not from the city's middle (review K23: a district verdict quoted
    // «يبعد بنحو 0 كم عن حي الملقا» because the pin is Riyadh's middle).
    const fromSpot = kmText(distanceKm(24.799, 46.5975, at.lat, at.lng));
    const fromCity = kmText(distanceKm(placeCentre("الرياض")![0], placeCentre("الرياض")![1], at.lat, at.lng));
    expect(fromSpot).not.toBe(fromCity);
    expect(q.body).toContain(`يبعد بنحو ${fromSpot} عن حي الملقا في الرياض.`);
    expect(q.body).not.toContain(`بنحو ${fromCity} عن`);
    expect(farQuestion({ ...at, lat: 24.8075, lng: 46.6355 })).toBeNull();
  });

  it("the place changing under a pin: the pin that no longer fits is asked about; one that fits the new district is left alone", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      const q = decodeURIComponent(new URL(url).pathname);
      const spot = q.includes("العليا") ? feature("العليا", 46.6845, 24.6931) : feature("الملقا", 46.5975, 24.799);
      return new Response(JSON.stringify({ features: [spot] }), { status: 200 });
    });
    const pin = { lat: 24.7, lng: 46.69 };
    const yes = () => true;
    expect(await movedQuestion({ city: "الرياض", district: "العليا", ...pin, same: yes })).toBeNull();
    expect(cachedDistrictSpot("الرياض", "العليا"), "the spot was not looked up, so «fits» proves nothing").not.toBeNull();
    const q = (await movedQuestion({ city: "الرياض", district: "الملقا", ...pin, same: yes }))!;
    expect([q.title, q.no, q.yes]).toEqual(["الدبوس بعيد عن المكان الجديد", "إبقاء الدبوس", "إزالة الدبوس"]);
    expect(q.body).toContain("عن حي الملقا في الرياض.");
    // The city changed (no district): جدة is judged as a city; a region as its province, so a pin in it fits.
    expect((await movedQuestion({ city: "جدة", district: "", ...pin, same: yes }))!.body).toContain("عن جدة.");
    expect(await movedQuestion({ city: "الرياض", district: "", ...pin, same: yes })).toBeNull();
    // ...and a pin in ANOTHER province does not: الرياض picked under a pin in جدة is asked about, from الرياض's own centre.
    const q2 = (await movedQuestion({ city: "الرياض", district: "", lat: 21.4858, lng: 39.1925, same: yes }))!;
    expect([q2.title, q2.no, q2.yes]).toEqual(["الدبوس بعيد عن المكان الجديد", "إبقاء الدبوس", "إزالة الدبوس"]);
    expect(q2.body).toContain("عن الرياض.");
  });

  it("A PIN MOVED WHILE THE NEW DISTRICT IS LOOKED UP is not judged by the old question (review of e8029e847)", async () => {
    let release: () => void = () => {};
    const slow = new Promise<void>((r) => (release = r));
    vi.stubGlobal("fetch", async () => {
      await slow;
      return new Response(JSON.stringify({ features: [feature("الملقا", 46.5975, 24.799)] }), { status: 200 });
    });
    let current = true;
    const asked = movedQuestion({ city: "الرياض", district: "الملقا", lat: 24.7, lng: 46.69, same: () => current });
    // While the spot is awaited the author places a better pin, inside الملقا.
    current = false;
    release();
    expect(await asked).toBeNull();
    expect(PICKER).toContain("bool same() => mounted && v.city == city && _district == district && v.lat == lat && v.lng == lng;");
  });

  it("the full-screen map's heading and hint are the app's, with the form's subject", () => {
    for (const w of [
      "? 'موقع ${widget.source.subject}'",
      ": 'موقع ${widget.source.subject} في $where'",
      "'${widget.source.district} — ${widget.source.city}'",
      "'اضغط في مكان آخر لنقل الدبوس'",
      "'اضغط على الخريطة لتحديد موقع ${widget.subject}'",
    ]) {
      expect(PINMAP, w).toContain(w);
    }
    expect(fullScreenTitle("المشروع", "الرياض", "")).toBe("موقع المشروع في الرياض");
    expect(fullScreenTitle("العقار", "الرياض", "النرجس")).toBe("موقع العقار في النرجس — الرياض");
    expect(fullScreenTitle("العقار", "", "")).toBe("موقع العقار");
    expect(fullScreenTitle("العقار", " ", " ")).toBe("موقع العقار");
    expect(pinHint("المشروع", false)).toBe("اضغط على الخريطة لتحديد موقع المشروع");
    expect(pinHint("المشروع", true)).toBe("اضغط في مكان آخر لنقل الدبوس");
  });
});

describe("WIRED: the picker takes every pin through the question (code only: a line in a comment must not satisfy a check)", () => {
  const code = (p: string) =>
    WEB(p)
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*") && !l.trimStart().startsWith("/*"))
      .join("\n");
  const picker = code("components/map/LocationPicker.tsx");

  it("a tap, a dragged marker, a chosen result and «موقعي الحالي» all come in by placePin, which asks first", () => {
    expect(picker).toContain("const q = farQuestion({");
    expect(picker).toMatch(/m\.on\("click", \(e\) => \{\s*if \(now\.current\.disabled\) return;\s*void placeRef\.current\(e\.lngLat\.lat, e\.lngLat\.lng\);/);
    expect(picker).toMatch(/mk\.on\("dragend", \(\) => \{\s*const p = mk\.getLngLat\(\);\s*void placeRef\.current\(p\.lat, p\.lng\);/);
    // A DECLINED result is not taken and the list stays so another can be (the app's `_pickSuggestion`): the line that returns
    // on a refusal, held whole (a mutant that dropped the `if (!(…)) return;` closed the list and flew the camera there).
    expect(picker).toContain(
      "if (!(await placePin(place.lat, place.lng, { place: place.place, neighborhood: place.neighborhood }, judged))) return;",
    );
    expect(picker).toContain("void placePin(la, lo).then((taken) => {");
    // Nothing else calls the form's onChange with a pin before the question has been answered.
    expect(picker.match(/onChangeRef\.current\(/g)).toHaveLength(1);
    // A refused pin is neither saved nor drawn: the answer is the question's own, and a «no» puts the marker back.
    expect(picker).toContain("const taken = await acceptPin(la, lo, place);");
    // The place a pin is judged against is the one standing, or, for a result that fills an empty city, the city it fills.
    expect(picker).toContain("city: place ? place.city : now.current.city,");
    expect(picker).toContain("district: place ? place.district : now.current.district,");
    expect(picker).toContain("const fills = now.current.fillsPlace && now.current.city.trim() === \"\";");
    expect(picker).toContain("const judged = fills ? { city: cityIn(place.place), district: \"\" } : undefined;");
    expect(code("components/properties/PropertyForm.tsx")).toMatch(/\n\s*fillsPlace\n\s*onChange=/);
    expect(code("components/me/RequestForm.tsx")).not.toContain("fillsPlace");
    expect(picker).toContain("return q === null ? true : ask(q);");
    expect(picker).toMatch(/if \(!taken\) \{\s*putMarkerBack\(\);\s*return false;\s*\}\s*const m = map\.current;/);
  });

  it("the camera follows the district through the geocoder, the search leans on the place, and the project form's subject is passed", () => {
    expect(picker).toContain("void centreFor(city, district).then((centre) => {");
    expect(picker).not.toContain("placeCentreFor");
    // With no place picked the search leans on Riyadh (the app's `near?.lng ?? MapsConfig.defaultLng`), never on nothing.
    expect(picker).toContain("const lean = nearOf(c, d) ?? DEFAULT_CENTRE;");
    expect(picker).toContain("suggestPlaces(queryFor(q, c), session.current, ctl.signal, [lean[1], lean[0]])");
    expect(PICKER).toContain("'proximity': '${near?.lng ?? MapsConfig.defaultLng},${near?.lat ?? MapsConfig.defaultLat}',");
    expect(picker).toContain("language: MAP_LANGUAGE,");
    expect(picker).toContain("const fullTitle = fullScreenTitle(subject, city, district);");
    // The dialog comes with the first question: a picker that has asked nothing renders no portal (boardTargets.test.ts renders it).
    expect(picker).toMatch(/\{question && \(\s*<Dialog\s+open=\{asking\}/);
    expect(code("components/me/RequestForm.tsx")).toContain("subject={PIN.subject}");
    expect(code("components/properties/PropertyForm.tsx")).not.toContain("subject=");
    expect(code("lib/mapbox/searchBox.ts")).toContain("(near ? `&proximity=${near[0]},${near[1]}` : \"\")");
  });
});
