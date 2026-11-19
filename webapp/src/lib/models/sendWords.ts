// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What a form's send says once its save is in. The ✓ face's short line is the site's look (the morphing button's
 * «تم …», V's own examples); the app has no such face — its button simply gives way to the page it returns to.
 */
export const SENT_FACE = {
  /** A new project, goods advert or sponsored ad, sent. */
  sent: "تم الإرسال",
  /** An edit, saved. */
  saved: "تم الحفظ",
} as const;

/** The app's showDoneToast once a NEW one is sent, word for word: the cubit's (a project) or the form's (goods, an ad). */
export const SENT_TOAST = {
  /** user_cubit.dart, uploadAskedService. */
  request: "تم إرسال المشروع للمراجعة، وينشر خلال 24 ساعة",
  /** listing_form_page.dart, _submit. */
  listing: "تم إرسال عرضك للمراجعة",
  /** sponsored_ad_form_page.dart, _submit. */
  advert: "تم إرسال إعلانك للمراجعة",
} as const;

/** The line under a form's send, word for word: what sending it agrees to. Only the sponsored-ad form has one
 *  (sponsored_ad_form_page.dart, the Text under its ProfileActionButton; the property form's is C's). */
export const SEND_TERMS = {
  advert: "بإرسال الإعلان فإنك توافق على شروط الاستخدام. الإعلانات المخالفة تُرفض ويتم إيقاف الحساب المتكرر.",
} as const;
