// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The "posted within the last N days" filter, shared by every board.
 *
 * ## Why this is free
 *
 * Firestore requires a range filter's field to be the first `orderBy`. Every
 * listing on this site already orders by `date` descending, so a range on
 * `date` rides the composite indexes that exist rather than needing new ones —
 * `status + offerGroup + date DESC` serves `date >= x` exactly as it serves the
 * plain ordering. That is the whole reason this particular filter was the one
 * added to all four boards: it costs nothing to serve and nothing to index.
 *
 * ## Why it compares strings
 *
 * `date` is a stringified Dart `DateTime.now()` — "2026-09-04 09:15:22.418000".
 * A `YYYY-MM-DD` prefix compares correctly against that: every stamp from that
 * day sorts after the bare date, so `>= "2026-08-07"` means "from the 7th
 * onward". Nothing here parses the stored value, which is the point — the
 * comparison is done in the type the field actually has.
 */

/** The windows every board offers, newest first. */
export const SINCE_OPTIONS = [
  { value: "1", label: "آخر ٢٤ ساعة" },
  { value: "7", label: "آخر أسبوع" },
  { value: "30", label: "آخر ٣٠ يوماً" },
  { value: "90", label: "آخر ٣ أشهر" },
] as const;

// `Set<string>` explicitly: inferred from the tuple it would only accept the
// four literals, and the whole point is to test an arbitrary query-string value.
const ALLOWED = new Set<string>(SINCE_OPTIONS.map((o) => o.value));

/**
 * `days` as the `date` string the query compares against, or null when the
 * value is absent or not one this UI can produce.
 *
 * Rejecting rather than clamping is deliberate: a hand-edited `?since=99999`
 * should behave as "no filter", not as a filter no control could have set and
 * no "clear" button knows to remove.
 */
export function sinceDate(days: string | undefined | null): string | null {
  if (!days || !ALLOWED.has(days)) return null;
  const at = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000);
  return at.toISOString().slice(0, 10);
}
