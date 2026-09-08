// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
export function placeTagsFor(city: string | null | undefined): string[] {
  const canonical = canonicalCity(city);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return [];
  const region = regionOf(canonical);
  return region && region !== canonical ? [canonical, region] : [canonical];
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
