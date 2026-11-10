// منصة مقاولون — the letters a moderator types, and the letters a stored name has, put on one footing.
//
// A search box that finds «أحمد» only when «أحمد» is typed is a box that misses «احمد», «إحمد» and «أَحمد`». The queue
// search (the admin property queue's `q`, 10 Nov 2026: "with letters") reads a title, an owner's name and two licence
// numbers, all typed by people, so both sides are folded the same way: the three hamza-carrying alefs to a bare alef,
// the alef maqsura to ya, the ta marbuta to ha, the short-vowel marks and the tatweel dropped, Latin letters lowered.
// The fold is written twice, once in TypeScript for what was typed and once in SQL for the column, and
// test/search-key.test.ts holds the two together (a column that folds differently from its needle matches nothing).
//
// LIKE's own characters are not the user's: `%`, `_` and `\` in what was typed match themselves (likePattern), so a
// needle can never widen the match, and a q that is only `%` finds the titles with a percent sign in them.

/** The short-vowel marks (U+064B to U+0652) and the tatweel (U+0640). Kept as a source string for the SQL copy. */
const MARKS = '\\u064B-\\u0652\\u0640';

/** `s` folded: marks dropped, أ إ آ → ا, ى → ي, ة → ه, lowered, trimmed. */
export const searchKey = (s: string): string =>
  s.replace(new RegExp(`[${MARKS}]`, 'g'), '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .toLowerCase().trim();

/** `searchKey`, as SQL over `expr` (a column or an expression that is never NULL: wrap a nullable one in coalesce). */
export const searchKeySql = (expr: string): string =>
  `translate(lower(regexp_replace(${expr}, '[${MARKS}]', '', 'g')), 'أإآىة', 'ااايه')`;

/** A LIKE pattern that finds `key` anywhere, its own `%`, `_` and `\` taken literally. Use with `ESCAPE '\'`. */
export const likePattern = (key: string): string => `%${key.replace(/[\\%_]/g, '\\$&')}%`;
