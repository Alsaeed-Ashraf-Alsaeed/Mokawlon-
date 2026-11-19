// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The words of a list read a page at a time, as the app writes them: «عرض المزيد», the sentence for a page that did not
 * come, and the API's for a cursor it cannot read. Written for the list of every review (B2); that list is gone from the
 * app and from here (c681900d), and the words now live on the list of every work (contractor_works_page.dart's kLoadMore
 * and kLoadMoreFailed), which `/contractor/[address]/works` draws.
 *
 * The words are the app's, word for word, and a test holds them to the Dart (allReviews.test.ts).
 */

/** The list's control for the next page (`kLoadMore`). */
export const LOAD_MORE = "عرض المزيد";

/** A next page that did not come (`kLoadMoreFailed`). */
export const LOAD_MORE_FAILED = "تعذر تحميل المزيد، حاول مرة أخرى";

/** A next page asked for with a cursor core cannot read: the API's words for `bad_cursor` (api_messages.dart). */
export const BAD_CURSOR = "تعذر تحميل المزيد، أعد فتح الصفحة";
