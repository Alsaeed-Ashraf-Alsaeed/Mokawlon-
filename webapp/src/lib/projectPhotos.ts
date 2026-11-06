// منصة مقاولون — how many pictures a past project holds, in words (PORTFOLIO-GALLERY, 0365; REVIEW-GAL F5).
// ONE home for the phrase, read by the contractor's own editor and by the public contractor page, so the two
// cannot drift. Arabic counts by number: two is the dual («صورتان»), three to ten take the plural («3 صور»).
// A project holds at most ten (B4's cap), and a one-picture project shows no count at all.

/** «صورتان» for two, «N صور» for three to ten; "" for one or none, which show no count. */
export function projectPhotosLabel(n: number): string {
  if (!Number.isInteger(n) || n < 2) return "";
  if (n === 2) return "صورتان";
  return `${n} صور`;
}
