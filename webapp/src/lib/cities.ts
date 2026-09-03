/**
 * The city vocabulary, as the product uses it.
 *
 * `@/lib/generated/geo` and `@/lib/generated/cityAliases` are generated from
 * `mobile-app/lib/data.dart` and must not be hand-edited, so everything that is
 * a *decision* about that data rather than a copy of it lives here: which
 * entries are real places, and which stored spellings mean the same place.
 *
 * The one invariant behind all of it: every city filter in the product compares
 * by equality, so a value that is not in `CITIES` verbatim is invisible to
 * every filter rather than merely ranked lower.
 */
import { CITIES } from "@/lib/generated/geo";
import {
  CITY_ALIASES,
  CITY_ALIASES_UNLISTED,
  canonicalCity,
} from "@/lib/generated/cityAliases";

export { canonicalCity };

/**
 * The "all cities" value that heads `CITIES`. It is a *filter* value — the one
 * entry that clears a city filter — and never a place anyone lives.
 */
export const ALL_CITIES_SENTINEL = "الكل";

/**
 * `CITIES` minus the sentinel: the entries that are actual places.
 *
 * Any form that asks a person where they live or work must offer this list, not
 * `CITIES`. Offering the sentinel is how 439 contractor accounts came to hold
 * `الكل` as their location — a value no city filter can return (`geoIndex`
 * skips it outright) and that the notification fan-out in
 * `functions/index.js` can never match, so those accounts are unreachable by
 * every route the product has for finding a contractor.
 *
 * Filtered by value rather than `slice(1)`: a positional skip is only correct
 * while the sentinel is first, and `CITIES` is regenerated from the Dart.
 */
export const PLACES: string[] = CITIES.filter((c) => c !== ALL_CITIES_SENTINEL);

const PLACE_SET = new Set(PLACES);

/** Whether `value` is a real place — a `CITIES` entry that is not the sentinel. */
export const isPlace = (value: string): boolean => PLACE_SET.has(value.trim());

/**
 * Every stored spelling that resolves to `canonical`, including itself.
 *
 * Needed because a city filter compares by equality: before the normalisation
 * migration has run, `جدة` matches 95 of the 287 contractors in Jeddah. After
 * it runs this returns a single value and callers fall back to `==`.
 *
 * `in` takes up to 30 values and no city here has more than three spellings, so
 * this is always safe to hand to Firestore.
 */
export function spellingsOf(canonical: string): string[] {
  const all = { ...CITY_ALIASES_UNLISTED, ...CITY_ALIASES };
  const variants = Object.entries(all)
    .filter(([, target]) => target === canonical)
    .map(([variant]) => variant);
  return [canonical, ...variants];
}

/**
 * The one method of a Firestore query this module needs, structurally.
 *
 * Spelled out rather than imported so this file stays usable from a client
 * component: `firebase-admin`'s `Query` would drag server-only types into a
 * bundle that only wants `PLACES`.
 */
interface CityQueryable<T> {
  where(field: string, op: "in" | "==", value: unknown): T;
}

/**
 * Narrows `q` to one city, matching every spelling that means it.
 *
 * Takes the raw filter value — a URL query parameter, usually — and folds it to
 * its canonical spelling first, so `?city=جده` and `?city=جدة` are one filter.
 * Returns `q` untouched for an empty value or the sentinel, both of which mean
 * "no city filter": passing either through to `==` would search for a city
 * literally named "الكل" and return nothing.
 */
export function withCityFilter<T extends CityQueryable<T>>(
  q: T,
  location: string | null | undefined,
): T {
  const canonical = canonicalCity(location);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return q;
  const spellings = spellingsOf(canonical);
  return spellings.length > 1
    ? q.where("location", "in", spellings)
    : q.where("location", "==", canonical);
}

/**
 * Whether a stored `location` belongs under the `location` filter, folding both
 * sides. The in-memory counterpart of [withCityFilter], for the request board,
 * which filters after the read rather than in the query.
 */
export function cityMatches(
  stored: string | null | undefined,
  filter: string | null | undefined,
): boolean {
  const canonical = canonicalCity(filter);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return true;
  return canonicalCity(stored) === canonical;
}
