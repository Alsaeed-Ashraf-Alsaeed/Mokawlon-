// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * «رفض» on one offer, in the app's words (applications_section.dart's `_reject`, phone's batch B1): asked first, the
 * contractor named; said once it lands; the project stays open to the rest. A refusal by name is the API's own
 * sentence, as before.
 */
export const OFFER_REJECT_COPY = {
  title: "رفض العرض",
  action: "رفض",
  done: "تم رفض العرض",
  failed: "تعذر رفض العرض",
} as const;

/** The question's body, naming the contractor whose offer it is. */
export const confirmReject = (name: string): string =>
  `سيتم رفض عرض ${name} وإبلاغه بذلك، ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟`;
