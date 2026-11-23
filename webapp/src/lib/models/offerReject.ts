// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

/** The question's body, naming the contractor whose offer it is (the app's rejectConfirmLine): what refusing does to the
 *  offer and to its contractor — the offer is closed for good, neither edited nor sent again, and the contractor is not invited
 *  to the project again (0510, 0506 while it was claimed; the owner, 23 Nov 2026, first-hand: «you have to tell the user this in
 *  alert when they press refuse», «the user cna't reinvite») — and that the project stays open. */
export const confirmReject = (name: string): string =>
  `سيتم رفض عرض ${name} وإبلاغه بذلك، ويُغلق العرض: لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، ولا يمكنك دعوته إليه مرة أخرى. `
  + "ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟";
