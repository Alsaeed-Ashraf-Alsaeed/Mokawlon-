// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The measure everything on the site is set to.
 *
 * Before this there were six of them — `max-w-md`, `xl`, `2xl`, `3xl`, `4xl`,
 * `5xl`, `6xl` — chosen per page, so no two pages agreed on where the content
 * started and the site had no spine. Three widths, each with a reason:
 *
 * * `site` (1200px) — the default. Wide enough that a three-up card grid gives
 *   360px columns rather than the 300px `max-w-6xl` was producing, which is
 *   what made a desktop viewport read as three phones side by side.
 * * `wide` (1360px) — galleries and the directory, where a fourth column is
 *   worth more than the extra margin.
 * * `prose` (68ch) — running text. Legal pages, the support page, an article.
 *   Measured in characters because line length is a reading constraint, not a
 *   pixel one.
 *
 * The gutter grows with the viewport instead of staying at the phone's 16px:
 * content that runs to the very edge of a 27" display is the other half of why
 * the old pages felt like a stretched app.
 */
export function Container({
  width = "site",
  className = "",
  children,
  as: Tag = "div",
}: {
  width?: "site" | "wide" | "prose";
  className?: string;
  children: React.ReactNode;
  as?: "div" | "section" | "header" | "footer" | "main" | "nav";
}) {
  const measure =
    width === "wide"
      ? "max-w-wide"
      : width === "prose"
        ? "max-w-prose"
        : "max-w-site";

  return (
    <Tag className={`mx-auto w-full ${measure} px-5 sm:px-8 lg:px-10 ${className}`}>
      {children}
    </Tag>
  );
}
