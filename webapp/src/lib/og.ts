// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The share image for a page.
 *
 * Next replaces a parent's `openGraph` object wholesale when a child declares
 * one — it does not merge the two — so the brand image set in the root layout
 * reached exactly none of the six pages that set a title or a URL of their own.
 * Every one of them shared as a blank rectangle, including the homepage.
 *
 * Passing a page's own photo through here keeps that behaviour where it is
 * wanted (a listing shares as the thing being listed) and supplies the brand
 * card everywhere else, instead of `undefined` — which is what the "no photo"
 * branch of those pages used to evaluate to.
 */
export const BRAND_OG = {
  url: "/brand/og.png",
  width: 1200,
  height: 630,
  alt: "مقاولون",
};

export function ogImages(
  own?: string | null,
): ({ url: string } | typeof BRAND_OG)[] {
  return own ? [{ url: own }] : [BRAND_OG];
}
