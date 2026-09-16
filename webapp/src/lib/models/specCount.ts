// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A count stated in a listing's free-form specs — rooms, bedrooms, bathrooms,
 * floors — or `null` where the answer states none.
 *
 * THE SAME READING AS POSTGRES. `spec_count()` in
 * `backend/db/migrations/0204_properties_room_counts.sql` computes the four
 * stored columns the Postgres board serves, and this is the website's copy of it,
 * so a listing shows the same count whichever board renders it. Neither is the
 * definition: `backend/db/test/spec-count-cases.json` is, and both are run over it
 * (this one in `spec-count-cases.test.ts`, the SQL one in 0204's tests).
 *
 * A count is a positive whole number up to 32767 (the column is a smallint):
 *   - a JSON number that is whole;
 *   - or text that is only digits, one to five of them, Western, Arabic-Indic or
 *     Persian, with spaces, tabs, carriage returns, newlines and no-break spaces
 *     around it trimmed — and nothing else trimmed.
 * Anything else — a fraction, a sign, a word, an exponent in text, a boolean, an
 * array — states no count.
 *
 * It replaces `asNum` here, which read `"0x10"` as 16, `true` as 1 and `"٣"` as
 * none. Each case where the two disagree is recorded in the table as `cardBefore`.
 */
export function specCount(v: unknown): number | null {
  if (typeof v === "number") {
    return Number.isInteger(v) && v >= 1 && v <= 32767 ? v : null;
  }
  if (typeof v !== "string") return null;
  // `ar_digits`: Arabic-Indic ٠–٩ (U+0660–0669) and Persian ۰–۹ (U+06F0–06F9).
  const folded = v.replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));
  const trimmed = folded.replace(/^[ \t\r\n\u00A0]+|[ \t\r\n\u00A0]+$/g, "");
  if (!/^[0-9]{1,5}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 1 && n <= 32767 ? n : null;
}
