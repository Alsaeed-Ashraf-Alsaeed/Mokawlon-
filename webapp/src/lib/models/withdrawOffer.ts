// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor taking back their own quote, in the app's words (my_offers_page.dart's `_withdraw` and
 * applications_section.dart's `_withdrawMine`: the same dialog, the same toasts). The app asks this one question wherever
 * a quote is withdrawn, so the site asks it on «عروضي», on the project's page and on «عرضي على هذا المشروع» alike: the
 * dialog's title, its sentence, «إلغاء», and the red «سحب العرض».
 */
export const WITHDRAW_COPY = {
  action: "سحب العرض",
  title: "سحب العرض",
  // kWithdrawConfirmLine (applications_section.dart): what the customer sees, and that a withdrawn offer closes the project to
  // its contractor for good (0510; the owner, 23 Nov 2026: «they will not be able to apply again for this»).
  body: "سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك.",
  cancel: "إلغاء",
  confirm: "سحب العرض",
  done: "تم سحب عرضك",
  failed: "تعذر سحب العرض، حاول مرة أخرى",
} as const;

/** service_application_model.dart's `canWithdraw`: a quote the customer has not yet decided on. */
export function canWithdraw(status: string): boolean {
  return status === "pending";
}
