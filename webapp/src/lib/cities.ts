// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
import { CENTRES, DISTRICTS, type Centre } from "@/lib/generated/places";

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
 * `CITIES`. Offering the sentinel is how 451 contractor accounts came to hold
 * `الكل` as their location — 451 of them, plus 189 marketplace listings that
 * inherited it (measured 2026-09-03). It is a value no city filter can return
 * (`geoIndex`
 * skips it outright) and that the notification fan-out in
 * `backend/functions/index.js` can never match, so those accounts are unreachable by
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
 * The cities inside each of the 13 launch regions. Mirrors `AllCities.regions`
 * in `mobile-app/lib/data.dart`; `generatedDrift.test.ts` pins the two together.
 *
 * `CITIES` is *flat* — it holds the regions and the cities inside them as peers
 * — and every filter compares by equality, so a contractor who picked الدرعية
 * was invisible to a customer filtering الرياض even though Diriyah is in the
 * Riyadh region and both people meant the same place.
 *
 * The expansion is one-way, and that asymmetry is the design: a *region* filter
 * matches the region and its cities, a *city* filter matches only that city.
 * Widening the other direction would make every city filter return its whole
 * region.
 */
export const REGIONS: Record<string, string[]> = {
  "الرياض": [
    "الدرعية",
    "الخرج",
    "الدوادمي",
    "المجمعة",
    "الزلفي",
    "شقراء",
    "وادي الدواسر",
    "الأفلاج",
    "حوطة بني تميم",
    "عفيف",
    "السليل",
    "ضرما",
    "المزاحمية",
    "رماح",
    "ثادق",
    "حريملاء",
    "الحريق",
    "الغاط",
    "مرات",
    "القويعية",
  ],
  "مكـة المكرمة": [
    "جدة",
    "الطائف",
    "رابغ",
    "الجموم",
    "خليص",
    "الكامل",
    "الليث",
    "القنفذة",
    "أضم",
    "بحرة",
    "تربة",
    "الخرمة",
    "رنية",
    "العرضيات",
  ],
  "المدينة المنورة": [
    "ينبع",
    "العلا",
    "مهد الذهب",
    "الحناكية",
    "بدر",
    "خيبر",
    "وادي الفرع",
  ],
  "القصيم": [
    "بريدة",
    "عنيزة",
    "الرس",
    "المذنب",
    "البكيرية",
    "البدائع",
    "الأسياح",
    "النبهانية",
    "عيون الجواء",
    "رياض الخبراء",
    "الشماسية",
  ],
  "المنطقة الشرقية": [
    "الدمام",
    "الخبر",
    "الظهران",
    "الأحساء",
    "الهفوف",
    "المبرز",
    "الجبيل",
    "القطيف",
    "سيهات",
    "صفوى",
    "تاروت",
    "رأس تنورة",
    "بقيق",
    "النعيرية",
    "قرية العليا",
    "الخفجي",
    "حفر الباطن",
  ],
  "عسير": [
    "أبها",
    "خميس مشيط",
    "بيشة",
    "النماص",
    "محايل عسير",
    "ظهران الجنوب",
    "تثليث",
    "سراة عبيدة",
    "رجال ألمع",
    "أحد رفيدة",
    "المجاردة",
    "بلقرن",
    "تنومة",
    "بارق",
  ],
  "تبوك": [
    "الوجه",
    "ضباء",
    "تيماء",
    "أملج",
    "حقل",
    "البدع",
  ],
  "حائل": [
    "بقعاء",
    "الغزالة",
    "الشنان",
    "موقق",
  ],
  "الحدود الشمالية": [
    "عرعر",
    "رفحاء",
    "طريف",
    "العويقيلة",
  ],
  "جازان": [
    "صبيا",
    "أبو عريش",
    "صامطة",
    "بيش",
    "الدرب",
    "فرسان",
    "ضمد",
    "أحد المسارحة",
    "العارضة",
    "الريث",
    "الدائر",
    "فيفاء",
  ],
  "نجران": [
    "شرورة",
    "حبونا",
    "بدر الجنوب",
    "يدمة",
    "ثار",
    "خباش",
  ],
  "الباحة": [
    "بلجرشي",
    "المندق",
    "المخواة",
    "قلوة",
    "العقيق",
    "القرى",
  ],
  "الجـوف": [
    "سكاكا",
    "القريات",
    "دومة الجندل",
    "طبرجل",
  ],
};

/** Whether `value` names one of the 13 regions rather than a city. */
export const isRegion = (value: string): boolean =>
  Object.prototype.hasOwnProperty.call(REGIONS, value.trim());

/**
 * The region a place belongs to: itself when it is a region, its containing
 * region when it is a city, and `""` when neither. Mirrors
 * `AllCities.regionOf` in `mobile-app/lib/data.dart`.
 */
export function regionOf(value: string | null | undefined): string {
  const place = canonicalCity(value);
  if (!place || place === ALL_CITIES_SENTINEL) return "";
  if (isRegion(place)) return place;
  for (const [region, cities] of Object.entries(REGIONS)) {
    if (cities.includes(place)) return region;
  }
  return "";
}

/**
 * The place values a listing is filed under: its city, plus the region that
 * city sits in. Written to `properties.placeTags` and matched with
 * `array-contains`, which is what lets one indexed field answer both "in
 * الدرعية" and "in الرياض" — see the note on `placeTags` in
 * `mobile-app/lib/data/models/property_model.dart`.
 */
export function placeTagsFor(
  city: string | null | undefined,
  district?: string | null,
): string[] {
  const canonical = canonicalCity(city);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return [];
  const region = regionOf(canonical);
  const neighbourhood = isDistrictOf(canonical, district)
    ? districtTag(canonical, district)
    : "";
  return [
    // The city stays first: `similarProperties` reads it as the exact-city tag.
    canonical,
    ...(region && region !== canonical ? [region] : []),
    ...(neighbourhood ? [neighbourhood] : []),
  ];
}

/**
 * Every stored spelling a filter on `location` should match, folding both the
 * region expansion and the spelling variants.
 *
 * The region entries themselves matter as much as their cities: the 13 were the
 * whole list at launch, so most of the directory is filed under a region rather
 * than any city.
 *
 * Returns an empty array for "no filter" — blank or the sentinel — which
 * callers must read as "add no clause", never as "match nothing".
 */
export function filterSpellingsFor(
  location: string | null | undefined,
): string[] {
  const canonical = canonicalCity(location);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return [];
  const places = [canonical, ...(REGIONS[canonical] ?? [])];
  // Each place may itself be stored under a variant spelling, so both folds
  // compose: filtering مكـة المكرمة has to reach a contractor stored as جده.
  return [...new Set(places.flatMap(spellingsOf))];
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
  const values = filterSpellingsFor(location);
  if (values.length === 0) return q;
  return values.length === 1
    ? q.where("location", "==", values[0])
    : q.where("location", "in", values);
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
  const values = filterSpellingsFor(filter);
  if (values.length === 0) return true;
  return values.includes(canonicalCity(stored));
}

/* ---------------------------------------------------------------------------
 * The district rung
 *
 * `REGIONS` gave the vocabulary two levels and the product asked for three. A
 * city filter over الرياض is a filter over seven million people; the district
 * is where a search actually lands, and it was a free-text box — so «النرجس»,
 * «حي النرجس» and «النرجس » were three districts to an equality filter and one
 * to the person typing them. Now it is picked, from `DISTRICTS`, exactly as the
 * city is picked from `CITIES`.
 * ------------------------------------------------------------------------- */

/**
 * The city rung for `region`: the region's own seat first, then its
 * governorates.
 *
 * The seat is the region entry itself — الرياض names both the province and the
 * city, and the vocabulary has one string for the pair because that is what the
 * stored documents hold. Mirrors `AllCities.citiesOf`.
 */
export function citiesOf(region: string | null | undefined): string[] {
  const key = canonicalCity(region);
  const inner = REGIONS[key];
  return inner ? [key, ...inner] : [];
}

/** The districts of `city`, or `[]` when the vocabulary lists none. Empty is a
 *  finished answer: the cascade simply stops at the city. */
export function districtsOf(city: string | null | undefined): string[] {
  return DISTRICTS[canonicalCity(city)] ?? [];
}

/** Whether the cascade has a district rung for `city`. */
export const hasDistricts = (city: string | null | undefined): boolean =>
  districtsOf(city).length > 0;

/** Whether `district` is a listed district of `city`. */
export function isDistrictOf(
  city: string | null | undefined,
  district: string | null | undefined,
): boolean {
  const d = (district ?? "").trim();
  return d.length > 0 && districtsOf(city).includes(d);
}

/**
 * The indexed tag a district is filed and filtered under.
 *
 * **Qualified by its city, and it has to be.** District names repeat across the
 * Kingdom — حي الرياض is in الجبيل, حي العزيزية is in nine cities — and
 * `placeTags` is one flat `array-contains` field shared with the city and
 * region tags. An unqualified 'الرياض' written as a district of الجبيل would be
 * returned by every search for the capital. Mirrors `Districts.tag`.
 */
export function districtTag(
  city: string | null | undefined,
  district: string | null | undefined,
): string {
  const c = canonicalCity(city);
  const d = (district ?? "").trim();
  return c && d ? `d:${c}:${d}` : "";
}

/**
 * The `placeTags` value that answers a filter for `city` narrowed to
 * `district`, or the city's own tag when no district is asked for.
 *
 * One value, never a list: the board sends `array-contains`, and narrowing is
 * the whole point — a district filter that also matched its city would be a
 * city filter with extra steps.
 */
export function placeFilterTag(
  city: string | null | undefined,
  district?: string | null,
): string {
  const tag = districtTag(city, district);
  if (tag && isDistrictOf(city, district)) return tag;
  return canonicalCity(city);
}

/**
 * Whether `city` is standing at the CITY rung, or at the REGION rung above it.
 *
 * The two are the same string. الرياض names the province and its capital, and
 * the vocabulary has one entry for the pair because that is what the stored
 * documents hold. So a cascade cannot tell them apart from the value alone, and
 * a control that guesses gets it wrong in a way that looks like it is ignoring
 * you: pick المنطقة الرياض, then pick «الرياض (المدينة)» beneath it, and if the
 * guess is "region" the select snaps back to «كل مدن المنطقة» and the حي rung
 * never opens. That is what this decides, and it was wrong for the eight
 * regions that have districts — including the three biggest cities in the
 * country.
 *
 * Three answers, in order:
 *
 *  * a **form** has no "whole province" option — it asks where the thing IS —
 *    so any value is the city;
 *  * an ordinary city can only ever mean itself;
 *  * a seat means the city only on evidence: a حي chosen under it (which a
 *    province cannot have), or the reader having just picked it at that rung.
 *    With neither, a filter reads it as the province, which is the wider and
 *    therefore safer default.
 */
export function atCityRung(
  city: string | null | undefined,
  district: string | null | undefined,
  { filtering, seatChosen = false }: { filtering: boolean; seatChosen?: boolean },
): boolean {
  const value = (city ?? "").trim();
  if (!value) return false;
  if (!filtering) return true;
  if (!isRegion(value)) return true;
  return Boolean((district ?? "").trim()) || seatChosen;
}

/* ---------------------------------------------------------------------------
 * Where a place is
 * ------------------------------------------------------------------------- */

export type { Centre };

/** Riyadh at national zoom — where a camera with nothing better opens. */
export const DEFAULT_CENTRE: Centre = [24.7136, 46.6753, 5.2];

/**
 * The camera for a place, degrading one rung at a time: an unlisted city falls
 * back to its region's frame. `null` for "nowhere in particular", which a
 * caller must read as "leave the camera alone" rather than "fly to Riyadh".
 * Mirrors `PlaceCentres.of`.
 */
export function placeCentre(place: string | null | undefined): Centre | null {
  const value = canonicalCity(place);
  if (!value || value === ALL_CITIES_SENTINEL) return null;
  const exact = CENTRES[value];
  if (exact) return exact;
  const region = regionOf(value);
  if (!region || region === value) return null;
  return CENTRES[region] ?? null;
}

/**
 * The centre a place has OF ITS OWN: `CENTRES`, with no fallback. `placeCentre` answers a town that has none with its
 * REGION's centre, which is right for where a camera opens and wrong for judging a pin: the capital's middle is 271 km
 * from الأفلاج's own streets (review of e8029e847, 23 Nov 2026: 27 of 138 places were asked about a pin that was in
 * them). Mirrors `PlaceGeo.ownCentre`.
 */
export function ownCentre(place: string | null | undefined): Centre | null {
  return CENTRES[canonicalCity(place)] ?? null;
}

/**
 * The camera for a city narrowed to one of its districts, when nothing better is known: the CITY's frame, at no less
 * than a city's zoom.
 *
 * It used to be the city's centre at a district's zoom (13.2), which looked like «here is the district» and was the
 * middle of the city: pathwalk F25 (23 Nov 2026), «after choosing «الرياض / حي الملقا» the map opens over
 * Al-Wurud/Olaya». There is still no per-district table here and there should not be (500 hand entered centres would
 * rot): a district's own spot is asked of the geocoder, once, by `centreFor` (`lib/mapbox/placeGeo.ts`), which falls
 * back to this. Mirrors `PlaceCentres.forCityDistrict`.
 */
export function placeCentreFor(
  city: string | null | undefined,
  district?: string | null,
): Centre | null {
  const centre = placeCentre(city);
  if (!centre) return null;
  if (!(district ?? "").trim()) return centre;
  return [centre[0], centre[1], centre[2] < 10.8 ? 10.8 : centre[2]];
}
