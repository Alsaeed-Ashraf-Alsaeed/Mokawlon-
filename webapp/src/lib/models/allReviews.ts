// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Every review of one contractor, as the app lists them (B2): the profile draws six, then «عرض كل التقييمات (N)»
 * opens the whole list, newest first, fifteen at a time (mobile-app/lib/ui/pages/contractor_reviews_page.dart, and
 * each_worker_page.dart's `_reviewsCard`). Before it, a profile with 39 reviews showed twelve of them on the site, six
 * in the app, and neither had a way to the rest.
 *
 * The words are the app's, word for word, and a test holds them to the Dart.
 */

/** How many reviews the profile draws before the link (`kReviewsOnProfile`). */
export const REVIEWS_ON_PROFILE = 6;

/** The profile's link to the list (`kAllReviewsLink`), followed by the count. */
export const ALL_REVIEWS_LINK = "عرض كل التقييمات";

/** The list's control for the next page (`kLoadMore`). */
export const LOAD_MORE = "عرض المزيد";

/** A next page that did not come (`kLoadMoreFailed`). */
export const LOAD_MORE_FAILED = "تعذر تحميل المزيد، حاول مرة أخرى";

/** A next page asked for with a cursor core cannot read: the API's words for `bad_cursor` (api_messages.dart). */
export const BAD_CURSOR = "تعذر تحميل المزيد، أعد فتح الصفحة";

/**
 * The count the link and the list's title carry: the served count (C2's `ratingCount`), or the reviews in hand when
 * they are more, as the app writes it (`reviewCount > reviews.length ? reviewCount : reviews.length`).
 */
export function reviewsCount(served: number, held: number): number {
  return served > held ? served : held;
}

/** The list's title, the app's (`'التقييمات ($total)'`). */
export function reviewsTitle(served: number, held: number): string {
  return `التقييمات (${reviewsCount(served, held)})`;
}

/**
 * The profile's link to the list, or none: there is one when there are reviews past the six drawn, more in hand or
 * another page behind them (`_hasMoreReviews`). Its address is the profile's own, with `/reviews`.
 */
export function allReviewsLink(
  profilePath: string, served: number, held: number, nextCursor: string | null,
): { href: string; label: string } | null {
  if (held <= REVIEWS_ON_PROFILE && nextCursor === null) return null;
  return { href: `${profilePath}/reviews`, label: `${ALL_REVIEWS_LINK} (${reviewsCount(served, held)})` };
}
