// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { makePlaces, RELOAD_AFTER_MS } from "@/lib/data/placeCatalogue";
import { PLACES, REGIONS, districtsOf, isRegion, placeFilterTag } from "@/lib/cities";
import { CITY_ALIASES, CITY_ALIASES_UNLISTED } from "@/lib/generated/cityAliases";
import { DISTRICTS } from "@/lib/generated/places";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * THE POSTGRES BOARD'S PLACE FILTER, HELD TO THE FIRESTORE BOARD'S TAG, over the whole
 * vocabulary and every stored alias spelling. The catalogue is built from the website's
 * own vocabulary with made-up ids; that the real seed holds the same names is
 * `backend/api/test/places.db.test.ts`.
 *
 * The Firestore board canonicalises INSIDE `placeFilterTag`; the port compares exactly,
 * and 18 alias spellings returned an empty board when the caller forgot (`mokawlon-3e`).
 */
function catalogueFromVocabulary(): PlaceCatalogue {
  const regions = Object.keys(REGIONS).map((name, i) => ({ id: i + 1, name }));
  const cities: PlaceCatalogue["cities"] = [];
  for (const r of regions) {
    cities.push({ id: cities.length + 1, name: r.name, regionId: r.id, isRegion: true });
    for (const c of REGIONS[r.name]) cities.push({ id: cities.length + 1, name: c, regionId: r.id, isRegion: false });
  }
  const districts: PlaceCatalogue["districts"] = [];
  for (const [city, names] of Object.entries(DISTRICTS)) {
    const row = cities.find((c) => c.name === city);
    if (!row) continue;
    for (const name of names) districts.push({ id: districts.length + 1, cityId: row.id, name });
  }
  return { regions, cities, districts };
}
const CAT = catalogueFromVocabulary();

/** What the Firestore board's one tag means, as the Postgres filter should say it. */
function expectedFrom(place: string, district?: string) {
  const tag = placeFilterTag(place, district);
  if (tag.startsWith("d:")) {
    const [, city, name] = tag.split(":");
    const cityId = CAT.cities.find((c) => c.name === city)!.id;
    return { district: CAT.districts.find((d) => d.cityId === cityId && d.name === name)!.id };
  }
  if (isRegion(tag)) return { region: CAT.regions.find((r) => r.name === tag)!.id };
  const city = CAT.cities.find((c) => c.name === tag);
  return city ? { city: city.id } : { none: true };
}

describe("the vocabulary the catalogue is built from", () => {
  it("covers every place, so a miss below is the filter's and not the fixture's", () => {
    const names = new Set(CAT.cities.map((c) => c.name));
    expect(PLACES.filter((p) => !names.has(p))).toEqual([]);
    expect(CAT.districts.length).toBeGreaterThan(500);
  });
});

describe("boardPlaceFilter says what placeFilterTag says", () => {
  const places = makePlaces(async () => CAT);

  it("for every place", async () => {
    const wrong: string[] = [];
    for (const p of PLACES) {
      if (JSON.stringify(await places.boardPlaceFilter(p)) !== JSON.stringify(expectedFrom(p))) wrong.push(p);
    }
    expect(wrong).toEqual([]);
  });

  it("for every listed district of every place", async () => {
    const wrong: string[] = [];
    let n = 0;
    for (const p of PLACES) {
      for (const d of districtsOf(p)) {
        n++;
        if (JSON.stringify(await places.boardPlaceFilter(p, d)) !== JSON.stringify(expectedFrom(p, d))) {
          wrong.push(`${p} / ${d}`);
        }
      }
    }
    expect(n).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });

  it("FOR EVERY STORED ALIAS SPELLING, passed raw — the case that returned an empty board", async () => {
    const aliases = { ...CITY_ALIASES, ...CITY_ALIASES_UNLISTED };
    expect(Object.keys(aliases).length).toBeGreaterThanOrEqual(18);
    const wrong: string[] = [];
    for (const raw of Object.keys(aliases)) {
      const got = await places.boardPlaceFilter(raw);
      if (JSON.stringify(got) !== JSON.stringify(expectedFrom(raw))) wrong.push(`${raw}: ${JSON.stringify(got)}`);
    }
    expect(wrong).toEqual([]);
    // CONTROL: the ordinary spelling of Makkah is one of them, and it is not an empty board.
    expect(await places.boardPlaceFilter("مكة المكرمة")).not.toEqual({ none: true });
  });

  it("no place is no filter, and a place in no vocabulary matches nothing", async () => {
    expect(await places.boardPlaceFilter(undefined)).toEqual({});
    // «الكل» is the all-cities value: the whole board, as Firestore skips it.
    expect(await places.boardPlaceFilter("الكل")).toEqual({});
    expect(await places.boardPlaceFilter(" الكل ")).toEqual({});
    expect(await places.boardPlaceFilter("الكل", "العليا")).toEqual({});
    expect(await places.boardPlaceFilter("أتلانتس")).toEqual({ none: true });
  });
});

describe("a miss reloads the catalogue once, at most once a minute", () => {
  const empty: PlaceCatalogue = { regions: [], cities: [], districts: [] };

  it("a place added after the first load is found once the catalogue is old enough", async () => {
    let clock = 0;
    let loads = 0;
    const places = makePlaces(async () => (loads++ === 0 ? empty : CAT), () => clock);
    expect(await places.boardPlaceFilter("جدة")).toEqual({ none: true });
    expect(loads).toBe(1);
    clock = RELOAD_AFTER_MS;
    expect(await places.boardPlaceFilter("جدة")).not.toEqual({ none: true });
    expect(loads).toBe(2);
  });

  it("a hand-typed URL does not reload on every request", async () => {
    let clock = 0;
    let loads = 0;
    const places = makePlaces(async () => { loads++; return CAT; }, () => clock);
    for (let i = 0; i < 5; i++) await places.boardPlaceFilter("أتلانتس");
    expect(loads).toBe(1);
    clock = RELOAD_AFTER_MS;
    await places.boardPlaceFilter("أتلانتس");
    await places.boardPlaceFilter("أتلانتس");
    expect(loads).toBe(2);
  });

  it("a card id the catalogue does not hold reloads the same way, and a failed load is not kept", async () => {
    let clock = RELOAD_AFTER_MS;
    let loads = 0;
    const places = makePlaces(async () => {
      loads++;
      if (loads === 1) throw new Error("down");
      return loads === 2 ? empty : CAT;
    }, () => clock);
    await expect(places.cardPlaceNames({ cityId: 1, districtId: null })).rejects.toThrow("down");
    // The failure was not kept: the next call loads again (the empty catalogue), and
    // a catalogue that young is not reloaded on its miss.
    expect(await places.cardPlaceNames({ cityId: 1, districtId: null })).toEqual({ city: null, district: null });
    expect(loads).toBe(2);
    clock += RELOAD_AFTER_MS;
    expect(await places.cardPlaceNames({ cityId: 1, districtId: null }))
      .toEqual({ city: CAT.cities[0].name, district: null });
    expect(loads).toBe(3);
  });
});
