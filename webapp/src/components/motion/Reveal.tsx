// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A staggered entrance for a list item, in CSS.
 *
 * ## Why this is not a scroll-triggered motion component any more
 *
 * It was one: `motion.div` with `initial={{ opacity: 0 }}` and `whileInView`.
 * That put `style="opacity:0;transform:translateY(12px)"` into the
 * **server-rendered HTML** — 80 hidden blocks on `/trades`, 18 on a city page,
 * 13 on the home page — and left it there until an IntersectionObserver fired.
 * Every consumer that does not run our JavaScript therefore received a blank
 * page: link previews, reader modes, text-only crawlers, and any visit where
 * the motion chunk failed to load. `/trades` is the hub linking all 81 trade
 * pages and `/contractors/[city]` holds the city×trade grid, so the two worst
 * affected pages were the internal link graph the whole sitemap strategy rests
 * on.
 *
 * `.rise-in` in `globals.css` — which every card in the product already uses —
 * animates the same 12px fade with a capped stagger, needs no JavaScript, no
 * observer and no client bundle, and cannot leave content invisible: a CSS
 * animation runs on paint, and a reader who ignores CSS entirely reads the
 * markup as written. It also drops `motion/react` from the bundle of every page
 * that only wanted a fade.
 *
 * The trade is that items animate on load rather than on scroll-in. That is
 * already how `ContractorCard`, `AdCard`, `GoodCard` and `IdeaTile` behave, so
 * this makes the site consistent rather than making it worse.
 *
 * Reduced motion is handled in the stylesheet — `.rise-in` resolves to a static
 * visible frame under `prefers-reduced-motion: reduce`, which is the app's rule
 * too: degrade to a still frame, never to nothing.
 */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: React.ReactNode;
  /** Position in its list. The stylesheet caps the delay at `--stagger-max`,
   *  so a long list still arrives quickly and no clamp is needed here. */
  index?: number;
  className?: string;
}) {
  return (
    <div
      className={className ? `rise-in ${className}` : "rise-in"}
      style={{ "--i": index } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
