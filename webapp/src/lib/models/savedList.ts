// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «المفضلة»: the words of the saved list, the app's own (mobile-app/lib/ui/pages/saved_page.dart and
 * saved_contractors_page.dart; profile_page.dart's row). The heart on a contractor says «حفظ في المفضلة» and «تمت الإضافة إلى
 * المفضلة», so the page it lands on carries that name, in the account rail and as the page's own title (it was «المحفوظات», the
 * site's word for it until the app had a row of its own).
 *
 * A plain module, with no `"use client"`: a page file may export nothing but its page, so the words live here, for the page, the
 * rail and the tests that hold them to the Dart.
 */

/** The page's title and the rail's row (the app's `AppTheme.appBar(context, 'المفضلة')` / the profile's `title: 'المفضلة'`). */
export const SAVED_TITLE = "المفضلة";

/** The profile row's line under it (`kSavedTileValue`). */
export const SAVED_TILE_VALUE = "المقاولون والعقارات وإعلانات السوق التي حفظتها";

/** The app's three tabs, as the site's sections head their lists (`kSavedContractorsTab`, `kSavedPropertiesTab`, `kSavedListingsTab`). */
export const SAVED_TAB = { contractors: "المقاولون", properties: "العقارات", listings: "إعلانات السوق" } as const;

/** The contractors' tab with nothing in it: the app's first tab, so what an empty list says. */
export const NO_SAVED_CONTRACTORS = "لا يوجد مقاولون في المفضلة";
export const NO_SAVED_CONTRACTORS_HINT = "اضغط على القلب في ملف أي مقاول لحفظه هنا والرجوع إليه لاحقًا.";
