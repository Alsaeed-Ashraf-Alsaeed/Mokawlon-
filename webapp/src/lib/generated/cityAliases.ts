/**
 * City spelling variants, GENERATED from `backend/tools/normalize_cities.js`.
 *
 * Every city filter compares by **equality** against an `AllCities.cities`
 * entry, so a document spelled differently is invisible to that filter rather
 * than merely ranked lower. The migration tool rewrites stored values; this map
 * lets the website fold variants at read time as well, which matters for two
 * reasons: it is correct before the migration has run, and it stays correct if
 * a client ever writes a variant again.
 *
 * The canonical value is whichever spelling is in `AllCities.cities`, even when
 * it is the rarer one and even when it looks wrong: `مكـة المكرمة` and `الجـوف`
 * carry a tatweel (U+0640) because that is what the picker writes, and
 * "correcting" them would make every future pick mismatch the data.
 */

export const CITY_ALIASES: Record<string, string> = {
  "مكة المكرمة": "مكـة المكرمة",
  "مكه المكرمه": "مكـة المكرمة",
  "جده": "جدة",
  "المنطقه الشرقيه": "المنطقة الشرقية",
  "المدينه المنوره": "المدينة المنورة",
  "المدينه المنورة": "المدينة المنورة",
  "الطايف": "الطائف",
  "الباحه": "الباحة",
  "ابها": "أبها",
  "الجوف": "الجـوف",
  "الاحساء": "الأحساء",
  "الإحساء": "الأحساء",
  // جازان — `جيزان` is the same ي/ا split as `جده`/`جدة` one city over, and
  // `ar_fold` does not bridge ا and ي, so it resolves to nothing. Three
  // contractors in Jazan were invisible to a Jazan filter. Found by a
  // reviewer reading the 145 unresolved location strings in the export.
  "جيزان": "جازان",
  "بريده": "بريدة"
};

/** Groups where neither spelling is in AllCities, so the mapping is a
 *  judgement rather than a correction. `السعوديه` is deliberately absent: it is
 *  a country, not a city, and inventing a place for it would be worse than
 *  leaving it. */
export const CITY_ALIASES_UNLISTED: Record<string, string> = {
  "مكه": "مكـة المكرمة",
  "مكة": "مكـة المكرمة",
  "الشرقيه": "المنطقة الشرقية",
  "الشرقية": "المنطقة الشرقية"
};

/** The canonical spelling for a stored location. Whitespace runs collapse
 *  too — 'الرياض  الخرج' and 'الرياض الخرج' are the same typed answer. */
export function canonicalCity(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/\s+/g, " ");
  return CITY_ALIASES[trimmed] ?? CITY_ALIASES_UNLISTED[trimmed] ?? trimmed;
}
