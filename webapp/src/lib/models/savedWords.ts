// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE WORDS OF THE SAVE BUTTONS, the app's, in one place with no React and no imports, so the heart on a contractor
 * (`savedContractors.ts`), the project's bookmark on a card (`CardSaveButton.tsx`) and the toggle on a property, a listing and a
 * project page (`SaveToggleLive.tsx`) say the same words from one definition without any of them pulling another's code.
 *
 * The heart (save_contractor_button.dart, save_property_button.dart, save_listing_button.dart: the three say the same two tooltips and
 * the same two SnackBars, for two seconds): `tooltip: saved ? 'إزالة من المفضلة' : 'حفظ في المفضلة'`, and after a press
 * `nowSaved ? 'تمت الإضافة إلى المفضلة' : 'تمت الإزالة من المفضلة'`.
 * The project's bookmark (save_request_button.dart): `tooltip: saved ? 'إزالة من الطلبات المحفوظة' : 'حفظ الطلب'`, and
 * `nowSaved ? 'حُفظ الطلب — تجده في «الطلبات المحفوظة»' : 'أُزيل الطلب من المحفوظة'`.
 */

/** The heart's tooltips: a contractor's, a property advert's, a marketplace listing's. */
export const HEART_TIP = { on: "إزالة من المفضلة", off: "حفظ في المفضلة" } as const;
/** The heart's SnackBar after a press: «تمت الإضافة إلى المفضلة» when it is saved now, «تمت الإزالة من المفضلة» when it is not. */
export const HEART_SAID = { on: "تمت الإضافة إلى المفضلة", off: "تمت الإزالة من المفضلة" } as const;
/** How long the word stays: the app's SnackBar's two seconds. */
export const HEART_SAID_MS = 2000;

/** The project bookmark's tooltips. */
export const SAVE_TIP = { on: "إزالة من الطلبات المحفوظة", off: "حفظ الطلب" } as const;
/** The project bookmark's SnackBar after a press (it names the page it lands on, «الطلبات المحفوظة»). */
export const SAVED_SAID = { on: "حُفظ الطلب — تجده في «الطلبات المحفوظة»", off: "أُزيل الطلب من المحفوظة" } as const;
/** How long the word stays: the app's SnackBar's two seconds. */
export const SAVED_SAID_MS = 2000;
