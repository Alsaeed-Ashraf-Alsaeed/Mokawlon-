// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The app's sign-in words, where the site's sign-in said its own: the welcome screen's (welcome_screen.dart) and the code page's
 * (otp_page.dart). One set for every place the site draws `PhoneOtpFlow`: the public funnel (`QuoteRequestForm`) and `/login`
 * (round 17, the lead's decision on batch B0's open question: «the site should be the same as the phone»). A plain module with no
 * React, so a page that only needs the words does not pull the funnel's form with them (`engineOnDemand.test.ts` holds what each
 * route reaches).
 */

/** The step titles: the welcome screen's («سجّل دخولك بالجوال للمتابعة») and the code page's («التحقق من الرقم»). The wall carries its own
 *  «حساب جديد». */
export const SIGN_IN_TITLES = { phone: "سجّل دخولك بالجوال للمتابعة", code: "التحقق من الرقم" } as const;

/** The code step's button (otp_page.dart: «تأكيد»). */
export const CODE_BUTTON = "تأكيد";

/** The two words the app says on its own screens where the site's flow says its own by default: the welcome screen's button
 *  (welcome_screen.dart) and the code page's label (otp_page.dart). */
export const SIGN_IN_WORDS = { send: "تسجيل الدخول", codeLabel: "أدخل رمز التحقق" } as const;
