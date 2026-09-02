/**
 * Tolerant field readers, ported from
 * `mobile-app/lib/data/models/json_parsing.dart`.
 *
 * The Firestore documents are not uniformly typed. `stars` is semantically a
 * number but stored as a string; `commulativeRating` can hold NaN in documents
 * written before a divide-by-zero guard existed; `isAvailable` is absent on
 * every account created before the field was introduced. The phone app copes by
 * never trusting a field's declared type, and the website has to cope with
 * exactly the same documents.
 *
 * So these are permissive on purpose. Throwing on a malformed field would take
 * down a page over one bad record written years ago.
 */

/** A number, a string, or nothing at all becomes a string. */
export function asString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

export function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** A list narrowed to its string members, which is how every `List` field here
 *  is actually consumed. */
export function asStringList(v: unknown): string[] {
  return asList(v).map(asString).filter((s) => s.length > 0);
}

/**
 * A finite number, or `fallback`. Strings that look numeric are accepted,
 * because several numeric fields are stored as text.
 *
 * NaN and Infinity are rejected rather than passed through: the Dart comment on
 * `commulativeRating` records that stored NaN used to crash the rating widget,
 * and a NaN reaching React renders as an empty node instead — quieter, but
 * still wrong.
 */
export function asNum(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

/** Like {@link asNum} but preserves "absent" as null, for fields whose absence
 *  is meaningful (an unrated contractor has no `ratingScore` at all). */
export function asNullableNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = asNum(v, NaN);
  return Number.isFinite(n) ? n : null;
}

export function asBool(v: unknown, fallback = false): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    if (v === "true") return true;
    if (v === "false") return false;
  }
  return fallback;
}
