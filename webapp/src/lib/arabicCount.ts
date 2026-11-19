// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/** The four words a count is said with: one and two by their own words, then the plural (3–10) and the accusative singular
 *  (11 and up), each after the number. */
export interface CountForms {
  one: string;
  two: string;
  few: string;
  many: string;
}

/**
 * A count in Arabic, as the number agrees: one and two by their own words, three to ten with the plural, eleven up
 * with the singular — the app's arabicCounted (arabic_relative_time.dart). Moved here from complaintQueueApi.ts
 * (rev22's N-2), which re-exports it, so a client form can count without the queue's module.
 *
 * Past a hundred the last two digits decide, as they do when the number is read out (the app's d34c6c5e, 15 Nov 2026):
 * «103 تقييمات», «112 تقييمًا»; and 100, 101, 102, 200, 1000 take the plain singular, «100 تقييم», «100 عرض», never
 * «100 عرضًا», because the noun after مئة and ألف is genitive and loses its tanween. The plain singular is the last form
 * without its tanween. Zero takes it too («0 تقييم»).
 */
export function arabicCount(n: number, w: CountForms): string {
  if (n === 1) return w.one;
  if (n === 2) return w.two;
  const tail = n % 100;
  if (tail >= 3 && tail <= 10) return `${n} ${w.few}`;
  if (tail >= 11) return `${n} ${w.many}`;
  return `${n} ${withoutTanween(w.many)}`;
}

/** «تقييمًا» → «تقييم», «خطأً» → «خطأ»; a word with no tanween («دقيقة») comes back as it is. The fathatan is written either
 *  before the alif or after it, and both are found in the app's words (arabic_relative_time.dart's _withoutTanween). */
export function withoutTanween(word: string): string {
  const fathatan = "ً";
  const alif = "ا";
  if (word.endsWith(`${fathatan}${alif}`) || word.endsWith(`${alif}${fathatan}`)) return word.slice(0, -2);
  if (word.endsWith(fathatan)) return word.slice(0, -1);
  return word;
}

/** The app's arabicHourForms and arabicDayForms (arabic_relative_time.dart), as said after «خلال». */
export const ARABIC_HOUR_FORMS = { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" } as const;
export const ARABIC_DAY_FORMS = { one: "يوم", two: "يومين", few: "أيام", many: "يومًا" } as const;

/** How a count of offers is said: «عرض», «عرضان», «5 عروض», «12 عرضًا», «100 عرض» (the project card, the request page). */
export const ARABIC_OFFER_FORMS = { one: "عرض", two: "عرضان", few: "عروض", many: "عرضًا" } as const;

/**
 * How many ratings, in the words Arabic counts them by (the app's ratingsCounted, profile_rating_card.dart): «تقييم واحد»,
 * «تقييمان» («تقييمين» after a preposition: «من تقييمين»), «7 تقييمات», «12 تقييمًا», «100 تقييم»; past a hundred the last two
 * digits decide: «103 تقييمات», «112 تقييمًا», «200 تقييم». (phone's finding, 15 Nov 2026, on «مقاول 1»'s page: «من 7 تقييم».)
 */
export function ratingsCounted(n: number, opts: { afterPreposition?: boolean } = {}): string {
  if (n === 1) return "تقييم واحد";
  if (n === 2) return opts.afterPreposition ? "تقييمين" : "تقييمان";
  return arabicCount(n, { one: "تقييم واحد", two: "تقييمان", few: "تقييمات", many: "تقييمًا" });
}

/** «(3 تقييمات)»: how many ratings a number is made of, in brackets (the app's kPublisherRatingCount). */
export function ratingCountInBrackets(n: number): string {
  return `(${ratingsCounted(n)})`;
}
