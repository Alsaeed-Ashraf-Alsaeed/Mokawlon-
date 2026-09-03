import { describe, expect, it } from "vitest";
import {
  ALL_CITIES_SENTINEL,
  PLACES,
  cityMatches,
  isPlace,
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
    // no city filter can return. 439 accounts are already in that state.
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

  it("uses equality for a city with no variants", () => {
    const { calls } = withCityFilter(fakeQuery(), "الرياض");
    expect(calls).toEqual([{ field: "location", op: "==", value: "الرياض" }]);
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
