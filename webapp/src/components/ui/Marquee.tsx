// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactNode } from "react";

/**
 * A strip that drifts toward the trailing edge, forever: trades, cities, the
 * names a page wants to show more of than fit. Pure markup and CSS (the
 * `.marquee-*` classes): the list is drawn twice and the track travels half its
 * width, so the seam is never seen; a pointer or keyboard focus on it pauses it.
 *
 * The second copy is `aria-hidden` and `inert`, so a screen reader hears each
 * item once and Tab never visits a duplicate link. Under reduced motion it does
 * not move at all: the strip becomes a row that scrolls by hand, the copy gone.
 * `seconds` is the time for one full pass — longer for a longer list, so the
 * speed a reader sees stays about the same.
 */
export function Marquee({
  items,
  label,
  seconds = 40,
  reverse = false,
  className = "",
  gap = "gap-3",
}: {
  items: ReactNode[];
  /** What the strip is, for a screen reader: «التخصصات». */
  label: string;
  seconds?: number;
  reverse?: boolean;
  className?: string;
  gap?: string;
}) {
  const row = (hidden: boolean) => (
    <ul
      className={`flex shrink-0 items-center ${gap} pe-3`}
      aria-hidden={hidden ? true : undefined}
      inert={hidden ? true : undefined}
      data-copy={hidden ? "" : undefined}
    >
      {items.map((item, i) => (
        <li key={i} className="shrink-0">
          {item}
        </li>
      ))}
    </ul>
  );
  return (
    <div role="region" aria-label={label} className={`marquee-mask overflow-hidden ${className}`}>
      <div className="marquee-track" data-reverse={reverse ? "" : undefined} style={{ animationDuration: `${seconds}s` }}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
