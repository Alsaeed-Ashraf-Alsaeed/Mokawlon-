// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Every past work of one contractor, as the app lists them (B2, works half): the profile's shelf holds the first twelve
 * (C2's PORTFOLIO_PREVIEW), and «عرض كل الأعمال (N)» under it opens the whole list, newest first, fifteen at a time
 * (mobile-app/lib/ui/pages/contractor_works_page.dart, and each_worker_page.dart's `_projectsSection`). Before it, a
 * profile with 23 works said «(23)» on the site, showed twelve, and had no way to the rest.
 *
 * The words are the app's, word for word, and a test holds them to the Dart.
 */

/** The section's title on the profile, and the list's, before the count. */
export const WORKS_TITLE = "الأعمال السابقة";

/** The profile's link to the list (`kAllWorksLink`), followed by the count. */
export const ALL_WORKS_LINK = "عرض كل الأعمال";

/** The list's first page did not come (`kWorksUnreadable`), and the control that asks again. */
export const WORKS_UNREADABLE = "تعذر تحميل الأعمال";
export const RETRY = "إعادة المحاولة";

/** A contractor with no works, on the profile and on the list. */
export const NO_WORKS = "لم يضف المقاول أعمالاً بعد";

/**
 * The count the title and the link carry: the served count (C2's `portfolioTotal`), or the works in hand when they are
 * more, as the app writes it (`portfolioCount > projects.length ? portfolioCount : projects.length`).
 */
export function worksCount(served: number, held: number): number {
  return served > held ? served : held;
}

/** «الأعمال السابقة (N)», the profile's section and the list's title. */
export function worksTitle(served: number, held: number): string {
  return `${WORKS_TITLE} (${worksCount(served, held)})`;
}

/**
 * The profile's link to the list, or none: there is one when the served count is more than the shelf holds, as the
 * app's footer (`total > projects.length`). Its address is the profile's own, with `/works`.
 */
export function allWorksLink(profilePath: string, served: number, held: number): { href: string; label: string } | null {
  if (worksCount(served, held) <= held) return null;
  return { href: `${profilePath}/works`, label: `${ALL_WORKS_LINK} (${worksCount(served, held)})` };
}
