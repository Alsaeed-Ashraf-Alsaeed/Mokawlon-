// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A CSS length as pixels, for the few places script has to agree with a
 * token (`--header-h: 4.5rem`): `rem` and `em` against the root's font size,
 * `px` as written, anything else 0 — a margin of 0 is a safe wrong answer.
 */
export function cssLengthPx(value: string, rootFontPx = 16): number {
  const m = /^\s*(-?\d*\.?\d+)\s*(px|rem|em)?\s*$/.exec(value);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return m[2] === "rem" || m[2] === "em" ? n * rootFontPx : n;
}
