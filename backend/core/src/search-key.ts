// منصة مقاولون — the letters and digits a moderator types, and the ones a stored name has, put on one footing.
//
// A search box that finds «أحمد» only when «أحمد» is typed is a box that misses «احمد», «إحمد» and «أَحمد`». The queue
// search (the admin property queue's `q`, 10 Nov 2026: "with letters") reads a title, an owner's name and two licence
// numbers, all typed by people, so both sides are folded the same way: the three hamza-carrying alefs to a bare alef,
// the alef maqsura to ya, the ta marbuta to ha, the short-vowel marks and the tatweel dropped, Latin letters lowered.
//
// DIGITS ARE FOLDED TOO (owner, 4 Dec 2026, «add arabic numbers everywhere»): the Arabic-Indic digits ٠-٩ (U+0660 to
// U+0669) and the Persian ones ۰-۹ (U+06F0 to U+06F9) are each read as 0-9. A moderator whose keyboard types ٧٢٠٠٠١٢٣٤٥
// finds the licence stored as 7200012345, and a title a person typed with ٣ in it is found by a 3. The licence numbers
// are stored as typed, so the fold is on BOTH sides, as with the letters, and no stored key and no index holds it.
//
// The fold is written twice, once in TypeScript for what was typed and once in SQL for the column. Two tests hold the
// two together, because a column that folds differently from its needle matches nothing: backend/api/test/
// search-key.test.ts (no database) and the fold test in backend/api/test/admin-property-queue.db.test.ts. In SQL the
// fold is one translate(), whose two strings MUST be the same length: a longer FROM string does not fail, it deletes
// the characters that have no partner.
//
// LIKE's own characters are not the user's: `%`, `_` and `\` in what was typed match themselves (likePattern), so a
// needle can never widen the match, and a q that is only `%` finds the titles with a percent sign in them.

/** The short-vowel marks (U+064B to U+0652) and the tatweel (U+0640). Kept as a source string for the SQL copy. */
const MARKS = '\\u064B-\\u0652\\u0640';

/** The ten digits of a script, from its zero's code point: the Arabic-Indic ٠-٩ at U+0660, the Persian ۰-۹ at U+06F0. */
const digitsFrom = (zero: number): string => Array.from({ length: 10 }, (_, i) => String.fromCharCode(zero + i)).join('');
const ARABIC_INDIC = digitsFrom(0x0660);
const PERSIAN = digitsFrom(0x06F0);

/** `s` folded: marks dropped, أ إ آ → ا, ى → ي, ة → ه, ٠-٩ and ۰-۹ → 0-9, lowered, trimmed. */
export const searchKey = (s: string): string =>
  s.replace(new RegExp(`[${MARKS}]`, 'g'), '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .toLowerCase().trim();

/** `searchKey`, as SQL over `expr` (a column or an expression that is never NULL: wrap a nullable one in coalesce). */
export const searchKeySql = (expr: string): string =>
  `translate(lower(regexp_replace(${expr}, '[${MARKS}]', '', 'g')), 'أإآىة${ARABIC_INDIC}${PERSIAN}', 'ااايه${'0123456789'.repeat(2)}')`;

/** A LIKE pattern that finds `key` anywhere, its own `%`, `_` and `\` taken literally. Use with `ESCAPE '\'`. */
export const likePattern = (key: string): string => `%${key.replace(/[\\%_]/g, '\\$&')}%`;
