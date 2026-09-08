// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
 * **These must agree with the Dart exactly, encoding for encoding.** A field the
 * app reads as `false` and the website reads as `true` is not a rendering
 * difference — for `isAvailable` it is a contractor who looks open for work on
 * one and closed on the other.
 */

/**
 * A string. Numbers and booleans are stringified; a non-finite number is
 * corrupt rather than the text "NaN", so it falls back.
 */
export function asString(v: unknown, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") return v;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : fallback;
  if (typeof v === "boolean") return String(v);
  return fallback;
}

/** A string, falling back when it is missing *or* empty. */
export function asNonEmptyString(v: unknown, fallback: string): string {
  const s = asString(v);
  return s === "" ? fallback : s;
}

export function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** A list narrowed to its non-empty string members, which is how every `List`
 *  field here is actually consumed. */
export function asStringList(v: unknown): string[] {
  return asList(v)
    .map((x) => asString(x))
    .filter((s) => s.trim().length > 0);
}

/**
 * A finite number.
 *
 * Accepts numbers, numeric strings and booleans — `true` is 1, matching the
 * Dart. Non-finite values (NaN, Infinity, which older builds wrote into
 * `commulativeRating`) are corrupt and replaced by `fallback`.
 */
export function asNum(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed === "") return fallback;
    const n = Number(trimmed);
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

/**
 * A boolean.
 *
 * Two encodings beyond a real boolean, both of which appear in production and
 * both of which this used to get wrong:
 *
 * - **a number**, where anything non-zero is true. `isAvailable: 0` therefore
 *   means *not* available. Reading it as "not a boolean, use the fallback"
 *   returned `true` — the exact opposite — and showed a contractor as open for
 *   work on the website while the app showed them closed.
 * - **a string**, compared trimmed and lowercased, so `"True"` and `" false "`
 *   are read the way the app reads them rather than falling through.
 */
export function asBool(v: unknown, fallback = false): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v !== 0 : fallback;
  if (typeof v === "string") {
    const normalized = v.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return fallback;
}
