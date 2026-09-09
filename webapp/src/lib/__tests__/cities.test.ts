// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  ALL_CITIES_SENTINEL,
  PLACES,
  REGIONS,
  atCityRung,
  cityMatches,
  citiesOf,
  districtTag,
  districtsOf,
  filterSpellingsFor,
  hasDistricts,
  isDistrictOf,
  isPlace,
  isRegion,
  placeCentre,
  placeCentreFor,
  placeFilterTag,
  placeTagsFor,
  spellingsOf,
  withCityFilter,
} from "@/lib/cities";
import { CITIES } from "@/lib/generated/geo";
import { validateCity } from "@/lib/phone";

describe("PLACES", () => {
  it("is the city list without the filter sentinel", () => {
    expect(CITIES).toContain(ALL_CITIES_SENTINEL);
    expect(PLACES).not.toContain(ALL_CITIES_SENTINEL);
    expect(PLACES).toHaveLength(CITIES.length - 1);
  });

  it("keeps the tatweel spellings the pickers write", () => {
    // Both carry U+0640. "Correcting" either would make every future pick
    // mismatch the stored data.
    expect(PLACES).toContain("مكـة المكرمة");
    expect(PLACES).toContain("الجـوف");
  });

  it("drops the sentinel by value, not by position", () => {
    // `slice(1)` is only correct while the sentinel is first, and `CITIES` is
    // regenerated from the Dart.
    expect(PLACES[0]).not.toBe(ALL_CITIES_SENTINEL);
    expect(PLACES.every((c) => c !== ALL_CITIES_SENTINEL)).toBe(true);
  });
});

describe("validateCity", () => {
  it("refuses the sentinel as a place of residence", () => {
    // The bug this exists to prevent: `CITIES.includes("الكل")` is true, so a
    // form offering the whole list validated cleanly and stored an account that
    // no city filter can return. 451 accounts are already in that state.
    expect(validateCity(ALL_CITIES_SENTINEL, CITIES)).not.toBe(null);
    expect(validateCity(ALL_CITIES_SENTINEL, PLACES)).not.toBe(null);
  });

  it("accepts a real place and refuses an off-list one", () => {
    expect(validateCity("الرياض", PLACES)).toBe(null);
    expect(validateCity(" جدة ", PLACES)).toBe(null);
    expect(validateCity("مدينة غير موجودة", PLACES)).not.toBe(null);
    expect(validateCity("", PLACES)).toBe("برجاء اختيار المدينة");
  });
});

describe("isPlace", () => {
  it("separates real places from the sentinel and from off-list values", () => {
    expect(isPlace("الرياض")).toBe(true);
    expect(isPlace(ALL_CITIES_SENTINEL)).toBe(false);
    // A variant spelling is not itself a place — it needs folding first.
    expect(isPlace("جده")).toBe(false);
  });
});

describe("spellingsOf", () => {
  it("includes the canonical value and every variant that means it", () => {
    const jeddah = spellingsOf("جدة");
    expect(jeddah).toContain("جدة");
    expect(jeddah).toContain("جده");
  });

  it("stays inside Firestore's 30-value `in` limit for every place", () => {
    for (const place of PLACES) {
      expect(spellingsOf(place).length).toBeLessThanOrEqual(30);
    }
  });
});

/** Records what would have been sent to Firestore. */
function fakeQuery() {
  const calls: Array<{ field: string; op: string; value: unknown }> = [];
  const q = {
    calls,
    where(field: string, op: "in" | "==", value: unknown) {
      calls.push({ field, op, value });
      return q;
    },
  };
  return q;
}

describe("withCityFilter", () => {
  it("adds no clause for an empty value or the sentinel", () => {
    // Passing either through to `==` searches for a city literally named
    // "الكل" and returns nothing — the bug the goods dropdown once shipped.
    expect(withCityFilter(fakeQuery(), null).calls).toEqual([]);
    expect(withCityFilter(fakeQuery(), "  ").calls).toEqual([]);
    expect(withCityFilter(fakeQuery(), ALL_CITIES_SENTINEL).calls).toEqual([]);
  });

  it("matches every spelling of a city with variants", () => {
    const { calls } = withCityFilter(fakeQuery(), "جدة");
    expect(calls).toHaveLength(1);
    expect(calls[0].field).toBe("location");
    expect(calls[0].op).toBe("in");
    expect(calls[0].value).toContain("جده");
  });

  it("folds a variant in the filter itself to the canonical spelling", () => {
    // `?city=جده` and `?city=جدة` are one filter, not two.
    const variant = withCityFilter(fakeQuery(), "جده").calls[0];
    const canonical = withCityFilter(fakeQuery(), "جدة").calls[0];
    expect(variant).toEqual(canonical);
  });

  it("uses equality for a city with no variants and no region", () => {
    // A plain city: one spelling, no cities of its own. الرياض would be wrong
    // here — it is a *region*, so it expands to an `in` over its 20 cities.
    const { calls } = withCityFilter(fakeQuery(), "الدرعية");
    expect(calls).toEqual([{ field: "location", op: "==", value: "الدرعية" }]);
  });
});

describe("cityMatches", () => {
  it("treats an empty filter or the sentinel as no filter", () => {
    expect(cityMatches("جدة", null)).toBe(true);
    expect(cityMatches("", ALL_CITIES_SENTINEL)).toBe(true);
  });

  it("folds both sides before comparing", () => {
    expect(cityMatches("جده", "جدة")).toBe(true);
    expect(cityMatches("جدة", "جده")).toBe(true);
    expect(cityMatches("الرياض", "جدة")).toBe(false);
  });

  it("excludes a request with no city from any city filter", () => {
    expect(cityMatches("", "الرياض")).toBe(false);
  });
});

describe("REGIONS", () => {
  it("covers every city exactly once", () => {
    const grouped = Object.values(REGIONS).flat();
    expect(new Set(grouped).size).toBe(grouped.length);
    const names = new Set(Object.keys(REGIONS));
    expect(new Set(grouped)).toEqual(
      new Set(PLACES.filter((p) => !names.has(p))),
    );
  });

  it("is keyed by the 13 region entries that head the list", () => {
    expect(Object.keys(REGIONS)).toHaveLength(13);
    expect(new Set(Object.keys(REGIONS))).toEqual(new Set(PLACES.slice(0, 13)));
    for (const r of Object.keys(REGIONS)) expect(isRegion(r)).toBe(true);
    expect(isRegion("الدرعية")).toBe(false);
  });
});

describe("filterSpellingsFor", () => {
  it("expands a region to itself and its cities", () => {
    const riyadh = filterSpellingsFor("الرياض");
    expect(riyadh).toContain("الرياض");
    // The case the whole thing exists for.
    expect(riyadh).toContain("الدرعية");
    expect(riyadh).toContain("الخرج");
  });

  it("leaves a city as only itself", () => {
    // One-way on purpose: a city filter must not return its whole region.
    expect(filterSpellingsFor("الدرعية")).toEqual(["الدرعية"]);
  });

  it("composes the region expansion with the spelling fold", () => {
    // Makkah region contains جدة, which 192 accounts spell جده.
    const makkah = filterSpellingsFor("مكـة المكرمة");
    expect(makkah).toContain("جدة");
    expect(makkah).toContain("جده");
    // And the region's own variants come along.
    expect(makkah).toContain("مكه المكرمه");
  });

  it("treats blank and the sentinel as no filter", () => {
    expect(filterSpellingsFor("")).toEqual([]);
    expect(filterSpellingsFor(null)).toEqual([]);
    expect(filterSpellingsFor(ALL_CITIES_SENTINEL)).toEqual([]);
  });

  it("returns no duplicates", () => {
    for (const place of PLACES) {
      const v = filterSpellingsFor(place);
      expect(new Set(v).size).toBe(v.length);
    }
  });

  it("stays inside Firestore's 30-value `in` ceiling for every place", () => {
    // Two expansions compose here — region cities AND their spelling variants —
    // so this ceiling is much closer than it looks, and the list is append-only.
    // When this fails, a region has outgrown a single query.
    for (const place of PLACES) {
      expect(filterSpellingsFor(place).length).toBeLessThanOrEqual(30);
    }
  });
});

describe("region filtering end to end", () => {
  it("queries a region as an `in` over its cities", () => {
    const { calls } = withCityFilter(fakeQuery(), "الرياض");
    expect(calls).toHaveLength(1);
    expect(calls[0].op).toBe("in");
    expect(calls[0].value).toContain("الدرعية");
  });

  it("matches a Diriyah contractor against a Riyadh filter", () => {
    // The bug, stated as the product complaint that started this.
    expect(cityMatches("الدرعية", "الرياض")).toBe(true);
    expect(cityMatches("الخرج", "الرياض")).toBe(true);
    // And not the reverse.
    expect(cityMatches("الرياض", "الدرعية")).toBe(false);
    // Nor across regions.
    expect(cityMatches("جدة", "الرياض")).toBe(false);
  });
});

describe("the district rung", () => {
  it("offers the region's own seat first among its cities", () => {
    // الرياض names the province and its capital, and the vocabulary has one
    // string for the pair. Without the seat, somebody in Riyadh proper picks
    // the region and is offered twenty governorates, none of which is home.
    expect(citiesOf("الرياض")[0]).toBe("الرياض");
    expect(citiesOf("الرياض")).toContain("الدرعية");
    expect(citiesOf("الدرعية")).toEqual([]);
  });

  it("only lists districts for cities that have them", () => {
    expect(districtsOf("الرياض")).toContain("النرجس");
    expect(hasDistricts("الرياض")).toBe(true);
    // A finished answer, not a gap: the cascade stops at the city.
    expect(districtsOf("رماح")).toEqual([]);
    expect(hasDistricts("رماح")).toBe(false);
  });

  it("folds a variant spelling before looking the districts up", () => {
    expect(districtsOf("جده")).toEqual(districtsOf("جدة"));
  });

  it("qualifies a district tag by its city", () => {
    // The whole reason the tag is not just the name: حي الرياض is in الجبيل,
    // and an unqualified tag would answer every search for the capital.
    expect(districtTag("الجبيل", "الرياض")).toBe("d:الجبيل:الرياض");
    expect(districtTag("الرياض", "النرجس")).not.toBe(
      districtTag("جدة", "النرجس"),
    );
    expect(districtTag("الرياض", "")).toBe("");
    expect(districtTag("", "النرجس")).toBe("");
  });

  it("writes the district into placeTags alongside the city and region", () => {
    expect(placeTagsFor("الدرعية", "الطريف")).toEqual([
      "الدرعية",
      "الرياض",
      "d:الدرعية:الطريف",
    ]);
    // The city stays first — `similarProperties` reads it as the exact-city tag.
    expect(placeTagsFor("الرياض", "النرجس")[0]).toBe("الرياض");
  });

  it("refuses a district the city does not list", () => {
    // Otherwise an edit that changed its city leaves a tag no filter produces.
    expect(placeTagsFor("جدة", "النرجس")).toEqual(["جدة", "مكـة المكرمة"]);
    expect(isDistrictOf("جدة", "النرجس")).toBe(false);
  });

  it("narrows to one tag, never both", () => {
    // `array-contains` takes a single value, and a district filter that also
    // matched its city would be a city filter with extra steps.
    expect(placeFilterTag("الرياض", "النرجس")).toBe("d:الرياض:النرجس");
    expect(placeFilterTag("الرياض")).toBe("الرياض");
    expect(placeFilterTag("الرياض", "لا يوجد")).toBe("الرياض");
  });
});

describe("where a place is", () => {
  it("gives a city its own frame", () => {
    const [lat, lng, zoom] = placeCentre("جدة")!;
    expect(lat).toBeCloseTo(21.49, 1);
    expect(lng).toBeCloseTo(39.19, 1);
    expect(zoom).toBeGreaterThan(9);
  });

  it("falls back to the region for a city with no centre of its own", () => {
    // A wide frame is a good answer; an invented coordinate is not.
    expect(placeCentre("رماح")).toEqual(placeCentre("الرياض"));
  });

  it("says nothing rather than Riyadh when it knows nothing", () => {
    // The difference between leaving the camera alone and flying it across
    // the Kingdom for no reason.
    expect(placeCentre("")).toBeNull();
    expect(placeCentre("الكل")).toBeNull();
  });

  it("closes in when a district is named", () => {
    const city = placeCentreFor("الرياض")!;
    const district = placeCentreFor("الرياض", "النرجس")!;
    expect(district[0]).toBe(city[0]);
    expect(district[2]).toBeGreaterThan(city[2]);
  });
});

describe("which rung a place is standing at", () => {
  // The regression this pins: in a FILTER, picking «الرياض (المدينة)» beneath
  // المنطقة الرياض used to be read as the province, so the select snapped back
  // to «كل مدن المنطقة» and the حي rung never opened. That made the district
  // filter unreachable for the eight regions that have districts — الرياض,
  // مكـة المكرمة and المدينة المنورة among them, which is most of the market.
  const filter = { filtering: true };
  const form = { filtering: false };

  it("reads an ordinary city as the city, always", () => {
    expect(atCityRung("الدرعية", "", filter)).toBe(true);
    expect(atCityRung("جدة", "", form)).toBe(true);
  });

  it("reads a bare seat as its province when filtering", () => {
    // The wider reading, which is the safe default for a search.
    expect(atCityRung("الرياض", "", filter)).toBe(false);
    expect(atCityRung("مكـة المكرمة", "", filter)).toBe(false);
  });

  it("reads a seat as the city once a حي is under it", () => {
    // A province cannot have a district, so this is unambiguous evidence —
    // and it is what makes a shared `?city=الرياض&district=النرجس` URL open
    // on the right rung.
    expect(atCityRung("الرياض", "النرجس", filter)).toBe(true);
  });

  it("reads a seat as the city when it was picked at that rung", () => {
    expect(atCityRung("الرياض", "", { filtering: true, seatChosen: true }))
      .toBe(true);
  });

  it("has no province reading at all in a form", () => {
    // A form asks where the thing IS; «the whole province» is not an answer.
    expect(atCityRung("الرياض", "", form)).toBe(true);
  });

  it("is nothing when no place is chosen", () => {
    expect(atCityRung("", "", filter)).toBe(false);
    expect(atCityRung(null, null, form)).toBe(false);
  });
});
