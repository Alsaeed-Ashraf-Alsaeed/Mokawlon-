// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Relative-time labels, shared by every card.
 *
 * Arabic has a dual, so one/two/many are three grammatical forms rather than a
 * count and a noun — the same treatment `responseLabel` gives the response-time
 * badge. This began as `postedLabel` on a request; the moment ads and listings
 * wanted a posted-time too, the ladder moved here so all three climb the same
 * one.
 */
export function agoLabel(d: Date | null, now = new Date()): string | null {
  if (!d) return null;
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days === 2) return "منذ يومين";
  if (days < 11) return `منذ ${days} أيام`;
  if (days < 30) return `منذ ${days} يوماً`;
  const months = Math.floor(days / 30);
  if (months === 1) return "منذ شهر";
  if (months === 2) return "منذ شهرين";
  if (months < 11) return `منذ ${months} أشهر`;
  const years = Math.floor(days / 365);
  if (years <= 1) return "منذ سنة";
  if (years === 2) return "منذ سنتين";
  return `منذ ${years} سنوات`;
}
