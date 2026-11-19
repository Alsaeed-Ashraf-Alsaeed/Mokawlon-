// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A chip's count that counts. Entered by a navigation inside the site, the figure counts up from 0 to the server's; when
 * it changes while shown — an offer withdrawn, a read on return — it counts from the old figure to the new. Never on a
 * page's first load from the server: that HTML already says the true figure, and dropping it to 0 a moment after it was
 * read would be a glitch, not an entrance (the reason CountUp gives). Which first render this is comes from
 * useSyncExternalStore's two snapshots: the server's during hydration, the browser's on a mount of its own.
 *
 * Driven by rAF on the app's `enter` curve (easeOutCubic), never a spring: a count people read must not overshoot.
 * Reduced motion shows the figure as it is. A screen reader reads the real figure, never one counting.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DELIBERATE, MEDIUM } from "@/lib/motion";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void): () => void {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Whether the visitor asked for less motion; false on the server and through hydration, so both renders agree. */
export function useCalm(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(QUERY).matches, () => false);
}

const noop = () => () => {};

/** True on a render the browser makes of its own; false on the server and during hydration. */
function useOwnMount(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

export function TweenCount({ value, className }: { value: number; className?: string }) {
  const calm = useCalm();
  const own = useOwnMount();
  const [shown, setShown] = useState(() => (own && !calm ? 0 : value));
  /** The figure on screen now, so a change mid-count counts on from where the eye is. */
  const live = useRef(shown);

  useEffect(() => {
    const start = live.current;
    if (start === value) return;
    if (calm) {
      live.current = value;
      setShown(value);
      return;
    }
    // From nothing, the slower entrance; between two figures, the quicker step.
    const duration = start === 0 ? DELIBERATE : MEDIUM + 140;
    let raf = 0;
    let t0: number | null = null;
    const step = (t: number) => {
      t0 ??= t;
      const p = Math.min(1, (t - t0) / duration);
      const now = Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      live.current = now;
      setShown(now);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, calm]);

  return (
    <span className={className}>
      <span className="sr-only">{value.toLocaleString("en-US")}</span>
      <span aria-hidden="true">{shown.toLocaleString("en-US")}</span>
    </span>
  );
}
