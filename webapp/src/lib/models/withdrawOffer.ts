// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor taking back their own quote, in the app's words (my_offers_page.dart's `_withdraw`: its dialog, its
 * toasts). The app asks this one question wherever a quote is withdrawn, so the site asks it on «عروضي» and on the
 * project's page alike.
 */
export const WITHDRAW_COPY = {
  action: "سحب العرض",
  body: "سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا.",
  done: "تم سحب عرضك",
  failed: "تعذر سحب العرض، حاول مرة أخرى",
} as const;

/** service_application_model.dart's `canWithdraw`: a quote the customer has not yet decided on. */
export function canWithdraw(status: string): boolean {
  return status === "pending";
}
