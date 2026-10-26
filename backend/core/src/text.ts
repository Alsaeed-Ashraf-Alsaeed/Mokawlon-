// منصة مقاولون — a cap on text, cut between characters, never inside one (W-7a).
//
// `s.slice(0, n)` cuts at a UTF-16 index. Where that falls inside a surrogate pair it keeps the first half alone,
// which UTF-8 cannot carry, so the driver writes it as U+FFFD and the row ends in «�»; where it falls between the
// code points of one character it keeps a different one (a flag as a lone regional letter, a family as its first
// member, a letter without the shadda typed on it). And it counts in the wrong unit here: the API's schemas
// (Ajv's maxLength) and Postgres's length() count code points, so a text the schema let through at its cap could
// still be cut by a slice to the same number, without a word to the person who typed it. The app's P-19 fixed the
// same shape on the phone, counting UTF-16 there because Firestore's rules do.
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * `text` cut to at most `max` characters as the schemas and Postgres count them (code points), at a boundary between
 * characters as a reader sees them (grapheme clusters). The character across the cap is left out whole, so the
 * result is never longer than a code-point cut and every cap still holds; a text within the cap comes back as it is.
 * One character longer than the cap by itself (a letter under hundreds of marks) comes back as '' — the text's own.
 */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text; // UTF-16 units are never fewer than code points
  let kept = '';
  let points = 0;
  for (const { segment } of GRAPHEMES.segment(text)) {
    const n = Array.from(segment).length;
    if (points + n > max) break;
    kept += segment;
    points += n;
  }
  return kept;
}
