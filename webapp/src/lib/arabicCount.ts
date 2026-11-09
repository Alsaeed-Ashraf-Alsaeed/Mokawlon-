// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A count in Arabic, as the number agrees: one and two by their own words, three to ten with the plural, eleven up
 * with the singular — the app's arabicCounted (arabic_relative_time.dart). Moved here from complaintQueueApi.ts
 * (rev22's N-2), which re-exports it, so a client form can count without the queue's module.
 */
export function arabicCount(n: number, w: { one: string; two: string; few: string; many: string }): string {
  if (n === 1) return w.one;
  if (n === 2) return w.two;
  if (n >= 3 && n <= 10) return `${n} ${w.few}`;
  return `${n} ${w.many}`;
}

/** The app's arabicHourForms and arabicDayForms (arabic_relative_time.dart), as said after «خلال». */
export const ARABIC_HOUR_FORMS = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" } as const;
export const ARABIC_DAY_FORMS = { one: "يوم", two: "يومين", few: "أيام", many: "يومًا" } as const;
