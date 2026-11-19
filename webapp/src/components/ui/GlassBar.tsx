// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cssLengthPx } from "./cssLength";

/**
 * A sticky bar of glass: a board's filters, a form's actions, a page's tabs.
 *
 * At rest it lies flat on the page. Once it sticks — under the header, or at
 * the top of the window with `top="window"` — its glass fades in behind it: a
 * blurred, lit surface with a shadow, inset from the edges into an island. Only
 * that layer changes (opacity and a slight scale); the bar's own box keeps its
 * height, so the page under it never shifts as it sticks.
 *
 * Whether it is stuck is read by an IntersectionObserver on a one-pixel marker
 * above it, not a scroll listener: the browser says when, and nothing runs per
 * frame. `data-stuck` on the bar carries it, for anything inside that wants to
 * answer too (`group-data-[stuck]:…`).
 */
export function GlassBar({
  children,
  top = "header",
  className = "",
  innerClassName = "",
}: {
  children: ReactNode;
  top?: "header" | "window";
  className?: string;
  innerClassName?: string;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const el = marker.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const root = getComputedStyle(document.documentElement);
    const offset = top === "header" ? cssLengthPx(root.getPropertyValue("--header-h"), parseFloat(root.fontSize) || 16) : 0;
    const io = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < offset + 1),
      { rootMargin: `-${Math.round(offset) + 1}px 0px 0px 0px`, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [top]);

  return (
    <>
      <span ref={marker} aria-hidden="true" className="block h-px" />
      <div
        data-stuck={stuck ? "" : undefined}
        className={`group/bar sticky ${top === "header" ? "top-[var(--header-h)]" : "top-0"} z-30 -mt-px ${className}`}
      >
        <span
          aria-hidden="true"
          className={`glass pointer-events-none absolute -inset-x-2 inset-y-1 rounded-[var(--radius-island)] transition-[opacity,transform] duration-medium ease-[var(--ease-glide)] sm:-inset-x-3 ${
            stuck ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"
          }`}
        />
        <div className={`relative ${innerClassName}`}>{children}</div>
      </div>
    </>
  );
}
