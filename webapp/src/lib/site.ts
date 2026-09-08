// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The deployed origin, and helpers that need it.
 *
 * `metadataBase` makes Next resolve relative canonicals for us, but two things
 * still need a real absolute URL: JSON-LD, which Next never touches, and
 * anything compared across pages.
 */
export const SITE =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.com";

/**
 * An absolute URL for a site-relative path.
 *
 * Schema.org requires `item` in a `BreadcrumbList` to be an absolute URL, or a
 * global identifier. A relative one is not invalid JSON — it is simply not a
 * URL, so Google drops the breadcrumb rich result silently rather than
 * reporting an error.
 */
export const abs = (path: string): string =>
  path.startsWith("http") ? path : `${SITE}${path.startsWith("/") ? path : `/${path}`}`;
