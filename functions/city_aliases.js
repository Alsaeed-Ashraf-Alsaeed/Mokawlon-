'use strict';

/**
 * City spelling variants, for the notification fan-out.
 *
 * A THIRD copy of a table that also lives in
 * `webapp/src/lib/generated/cityAliases.ts` and originates in
 * `tools/normalize_cities.js`. Copied rather than shared because `functions/`
 * deploys as its own package and can import from neither. The drift is guarded:
 * `rules-tests/city-aliases-drift.test.js` compares this file against the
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
 * Narrows `query` to one city, matching every spelling of it.
 *
 * Returns the query untouched for an empty value or the sentinel, both of which
 * mean "every city": passing either to `==` searches for somewhere literally
 * named 'الكل' and matches nothing.
 */
function withCityFilter(query, location) {
  const canonical = canonicalCity(location);
  if (!canonical || canonical === ALL_CITIES_SENTINEL) return query;
  const spellings = spellingsOf(canonical);
  return spellings.length > 1
    ? query.where('location', 'in', spellings)
    : query.where('location', '==', canonical);
}

module.exports = {
  ALL_CITIES_SENTINEL,
  CITY_ALIASES,
  CITY_ALIASES_UNLISTED,
  canonicalCity,
  spellingsOf,
  withCityFilter,
};
