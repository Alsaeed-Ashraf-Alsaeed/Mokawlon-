// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The place catalogue for pages that read Postgres: ids to names and back
 * (`backend/core/src/places.ts`), and THE ONLY WAY the website calls it.
 *
 * ## Spellings are canonicalised here, not by each caller
 *
 * Core compares names exactly. The Firestore board canonicalised inside
 * `placeFilterTag`, so every caller got the stored alias spellings for free —
 * «مكة المكرمة» without its tatweel, «جده», «المنطقه الشرقيه». Left to callers, all
 * 18 of them returned an empty board while Firestore matched 13 to 176 listings each
 * (`mokawlon-3e`, measured). So `boardPlaceFilter` runs `canonicalCity` first, and
 * `placeCatalogue.test.ts` holds every alias spelling to its canonical answer.
 *
 * ## Loaded once per server process, and again on a miss
 *
 * Reference data: 13 regions, 138 cities, 612 districts, changed only by a migration
 * or a reseed, and the seed never moves an existing id. An ADDITION would be
 * invisible to a running process, so a lookup that misses — a place that resolves to
 * nothing, an id no row names — reloads once, at most once a minute, so a hand-typed
 * URL cannot turn every request into three reads. A failed load is not kept.
 *
 * Only for `postgres` mode: `publicReader` refuses to open while public pages read
 * Firestore, which is the point.
 */
import {
  NO_PLACE, placeCatalogue, placeFilter, placeNamesOf,
  type PlaceCatalogue, type PlaceFilter,
} from "../../../../backend/core/src/places.ts";
import { ALL_CITIES_SENTINEL, canonicalCity } from "@/lib/cities";
import { publicReader } from "@/lib/postgres/reader";

/** The shortest interval between two reloads triggered by a miss. */
export const RELOAD_AFTER_MS = 60_000;

export interface Places {
  boardPlaceFilter(place?: string | null, district?: string | null): Promise<PlaceFilter>;
  cardPlaceNames(row: { cityId: number | null; districtId: number | null; districtRaw?: string | null }):
    Promise<{ city: string | null; district: string | null }>;
}

/** Built from a loader and a clock, so the reload rule can be tested without a database. */
export function makePlaces(load: () => Promise<PlaceCatalogue>, now: () => number = Date.now): Places {
  let loaded: Promise<PlaceCatalogue> | undefined;
  let loadedAt = 0;
  const get = (): Promise<PlaceCatalogue> => {
    if (!loaded) {
      loadedAt = now();
      loaded = load().catch((err: unknown) => { loaded = undefined; throw err; });
    }
    return loaded;
  };
  /** Runs `ask`; when it misses and the catalogue is old enough, reloads once and asks again. */
  const withReload = async <T>(ask: (cat: PlaceCatalogue) => T, missed: (answer: T) => boolean): Promise<T> => {
    const first = ask(await get());
    if (!missed(first) || now() - loadedAt < RELOAD_AFTER_MS) return first;
    loaded = undefined;
    return ask(await get());
  };
  return {
    boardPlaceFilter: (place, district) => {
      const canonical = canonicalCity(place);
      // «الكل» is the "all cities" filter value, not a place: the Firestore board skips
      // it, so it is no filter here too — never NO_PLACE, which would empty a board
      // old and shared URLs still carry (`mokawlon-47`).
      if (canonical === ALL_CITIES_SENTINEL) return Promise.resolve({});
      return withReload((cat) => placeFilter(cat, canonical, district), (f) => f === NO_PLACE);
    },
    cardPlaceNames: (row) => withReload(
      (cat) => placeNamesOf(cat, row),
      (names) => (row.cityId !== null && names.city === null)
        || (row.districtId !== null && !(names.district ?? "")),
    ),
  };
}

let shared: Places | undefined;

/** The process's catalogue, read through the public reader. */
export function places(): Places {
  shared ??= makePlaces(() => publicReader().then((db) => placeCatalogue(db)));
  return shared;
}
