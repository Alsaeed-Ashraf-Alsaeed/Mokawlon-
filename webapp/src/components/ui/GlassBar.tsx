// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cssLengthPx } from "./cssLength";
import { barSticks } from "./logic";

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
 *
 * A bar taller than a quarter of the window does not stick (`barSticks`): on a
 * phone a board's selects stack into a column, and that column held over the
 * results would hide them. It is measured, not guessed — a ResizeObserver on the
 * bar and the window's own resize — so the same bar sticks on a desktop, where
 * it is one row, and lies in the page on a phone. The server draws it sticky; at
 * the top of the page sticky and in-flow look the same, so nothing moves when
 * the measurement lands.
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
  const bar = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const [sticks, setSticks] = useState(true);

  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => setSticks(barSticks(el.offsetHeight, window.innerHeight));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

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
        ref={bar}
        data-stuck={stuck && sticks ? "" : undefined}
        className={`group/bar ${sticks ? `sticky ${top === "header" ? "top-[var(--header-h)]" : "top-0"}` : "relative"} z-30 -mt-px ${className}`}
      >
        <span
          aria-hidden="true"
          className={`glass pointer-events-none absolute -inset-x-2 inset-y-1 rounded-[var(--radius-island)] transition-[opacity,transform] duration-medium ease-[var(--ease-glide)] sm:-inset-x-3 ${
            stuck && sticks ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"
          }`}
        />
        <div className={`relative ${innerClassName}`}>{children}</div>
      </div>
    </>
  );
}
