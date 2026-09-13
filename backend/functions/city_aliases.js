// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
'use strict';

/**
 * City spelling variants, for the notification fan-out.
 *
 * A THIRD copy of a table that also lives in
 * `webapp/src/lib/generated/cityAliases.ts` and originates in
 * `backend/tools/normalize_cities.js`. Copied rather than shared because `functions/`
 * deploys as its own package and can import from neither. The drift is guarded:
 * `backend/rules-tests/city-aliases-drift.test.js` compares this file against the
 * webapp's and fails if they disagree.
 *
 * Why the fan-out needs it at all: `onAskedServiceCreated` finds contractors
 * with `where('location', '==', <the project's city>)`. That is an equality
 * match, so a contractor filed under a variant spelling — 192 accounts were
 * stored as `جده` before the normalisation migration, and the unlisted variants
 * (`مكه`, `الشرقيه`) were never migrated at all — is matched by nothing. The
 * request looks published and notifies fewer people than it should, or nobody,
 * and the only trace is an `onAskedServiceCreated matched nobody` log line.
 *
 * The canonical value is whichever spelling is in `AllCities.cities`, even when
 * it is the rarer one and even when it looks wrong: `مكـة المكرمة` and `الجـوف`
 * carry a tatweel (U+0640) because that is what the pickers write.
 */

/** Variants whose canonical form is an `AllCities.cities` entry. */
const CITY_ALIASES = {
  'مكة المكرمة': 'مكـة المكرمة',
  'مكه المكرمه': 'مكـة المكرمة',
  'جده': 'جدة',
  'المنطقه الشرقيه': 'المنطقة الشرقية',
  'المدينه المنوره': 'المدينة المنورة',
  'المدينه المنورة': 'المدينة المنورة',
  'الطايف': 'الطائف',
  'الباحه': 'الباحة',
  'ابها': 'أبها',
  'الجوف': 'الجـوف',
  'الاحساء': 'الأحساء',
  'الإحساء': 'الأحساء',
  // جازان — `جيزان` is the same ي/ا split as `جده`/`جدة` one city over, and
  // `ar_fold` does not bridge ا and ي, so it resolves to nothing. Three
  // contractors in Jazan were invisible to a Jazan filter.
  'جيزان': 'جازان',
  'بريده': 'بريدة',
};

/**
 * Groups where neither spelling is in `AllCities.cities`, so the mapping is a
 * judgement rather than a correction. `السعوديه` is deliberately absent: it is
 * a country, not a city.
 */
const CITY_ALIASES_UNLISTED = {
  'مكه': 'مكـة المكرمة',
  'مكة': 'مكـة المكرمة',
  'الشرقيه': 'المنطقة الشرقية',
  'الشرقية': 'المنطقة الشرقية',
};

/**
 * The cities inside each of the 13 launch regions. Mirrors `AllCities.regions`
 * in `mobile-app/lib/data.dart`; `backend/rules-tests/city-aliases-drift.test.js` pins
 * them together.
 *
 * The city list is flat — regions and their cities are peers — so a project
 * posted in الرياض reached only contractors who had picked الرياض itself, never
 * the ones in الدرعية or الخرج. They are in the Riyadh region and were exactly
 * who the project wanted.
 *
 * One-way: a region matches its cities, a city matches only itself.
 */
const REGIONS = {
  'الرياض': [
    'الدرعية',
    'الخرج',
    'الدوادمي',
    'المجمعة',
    'الزلفي',
    'شقراء',
    'وادي الدواسر',
    'الأفلاج',
    'حوطة بني تميم',
    'عفيف',
    'السليل',
    'ضرما',
    'المزاحمية',
    'رماح',
    'ثادق',
    'حريملاء',
    'الحريق',
    'الغاط',
    'مرات',
    'القويعية',
  ],
  'مكـة المكرمة': [
    'جدة',
    'الطائف',
    'رابغ',
    'الجموم',
    'خليص',
    'الكامل',
    'الليث',
    'القنفذة',
    'أضم',
    'بحرة',
    'تربة',
    'الخرمة',
    'رنية',
    'العرضيات',
  ],
  'المدينة المنورة': [
    'ينبع',
    'العلا',
    'مهد الذهب',
    'الحناكية',
    'بدر',
    'خيبر',
    'وادي الفرع',
  ],
  'القصيم': [
    'بريدة',
    'عنيزة',
    'الرس',
    'المذنب',
    'البكيرية',
    'البدائع',
    'الأسياح',
    'النبهانية',
    'عيون الجواء',
    'رياض الخبراء',
    'الشماسية',
  ],
  'المنطقة الشرقية': [
    'الدمام',
    'الخبر',
    'الظهران',
    'الأحساء',
    'الهفوف',
    'المبرز',
    'الجبيل',
    'القطيف',
    'سيهات',
    'صفوى',
    'تاروت',
    'رأس تنورة',
    'بقيق',
    'النعيرية',
    'قرية العليا',
    'الخفجي',
    'حفر الباطن',
  ],
  'عسير': [
    'أبها',
    'خميس مشيط',
    'بيشة',
    'النماص',
    'محايل عسير',
    'ظهران الجنوب',
    'تثليث',
    'سراة عبيدة',
    'رجال ألمع',
    'أحد رفيدة',
    'المجاردة',
    'بلقرن',
    'تنومة',
    'بارق',
  ],
  'تبوك': [
    'الوجه',
    'ضباء',
    'تيماء',
    'أملج',
    'حقل',
    'البدع',
  ],
  'حائل': [
    'بقعاء',
    'الغزالة',
    'الشنان',
    'موقق',
  ],
  'الحدود الشمالية': [
    'عرعر',
    'رفحاء',
    'طريف',
    'العويقيلة',
  ],
  'جازان': [
    'صبيا',
    'أبو عريش',
    'صامطة',
    'بيش',
    'الدرب',
    'فرسان',
    'ضمد',
    'أحد المسارحة',
    'العارضة',
    'الريث',
    'الدائر',
    'فيفاء',
  ],
  'نجران': [
    'شرورة',
    'حبونا',
    'بدر الجنوب',
    'يدمة',
    'ثار',
    'خباش',
  ],
  'الباحة': [
    'بلجرشي',
    'المندق',
    'المخواة',
    'قلوة',
    'العقيق',
    'القرى',
  ],
  'الجـوف': [
    'سكاكا',
    'القريات',
    'دومة الجندل',
    'طبرجل',
  ],
};

/** The "all cities" filter value. Never a place. */
const ALL_CITIES_SENTINEL = 'الكل';

/** The canonical spelling for a stored location. Whitespace runs collapse too. */
function canonicalCity(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return CITY_ALIASES[trimmed] || CITY_ALIASES_UNLISTED[trimmed] || trimmed;
}

/**
 * Every stored spelling that means `canonical`, including itself.
 *
 * Safe to hand to an `in` filter: Firestore takes up to 30 values and no city
 * here has more than three spellings.
 */
function spellingsOf(canonical) {
  const all = Object.assign({}, CITY_ALIASES_UNLISTED, CITY_ALIASES);
  const variants = Object.keys(all).filter((v) => all[v] === canonical);
  return [canonical].concat(variants);
}

/**
 * Every stored spelling a filter on `location` should match, folding the region
 * expansion and the spelling variants together.
 *
 * Empty means "no filter" — never "match nothing".
 */
function filterSpellingsFor(location) {
  const canonical = canonicalCity(location);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return [];
  const places = [canonical].concat(REGIONS[canonical] || []);
  const out = [];
  for (const place of places) {
    for (const spelling of spellingsOf(place)) {
      if (!out.includes(spelling)) out.push(spelling);
    }
  }
  return out;
}

/**
 * Narrows `query` to one place, matching every spelling and — for a region —
 * every city inside it.
 *
 * Returns the query untouched for an empty value or the sentinel, both of which
 * mean "every city": passing either to `==` searches for somewhere literally
 * named 'الكل' and matches nothing.
 */
function withCityFilter(query, location) {
  const values = filterSpellingsFor(location);
  if (values.length === 0) return query;
  return values.length > 1
    ? query.where('location', 'in', values)
    : query.where('location', '==', values[0]);
}

module.exports = {
  ALL_CITIES_SENTINEL,
  REGIONS,
  filterSpellingsFor,
  CITY_ALIASES,
  CITY_ALIASES_UNLISTED,
  canonicalCity,
  spellingsOf,
  withCityFilter,
};
