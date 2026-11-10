// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInView } from "motion/react";
import { DELIBERATE } from "@/lib/motion";

/**
 * Counts a figure up once it scrolls into view.
 *
 * The app's build-cost estimator did the same when a result appeared — the
 * numbers counted up from 0 rather than snapping in — until the owner removed it
 * (10 Nov 2026).
 *
 * ## Why the reduced-motion check is a store and not a hook call
 *
 * `useReducedMotion()` returns `false` on the server and the real preference on
 * the client, so a reduced-motion visitor got one figure in the server HTML and
 * another on the first client render: a hydration text mismatch, and React
 * discards the server markup for that subtree. Reading the media query through
 * `useSyncExternalStore` with an explicit server snapshot makes both renders
 * agree, then swaps on the client — the same shape the settings panel uses.
 *
 * ## Why the real number is what gets rendered, and only then animated
 *
 * `shown` used to start at 0, which meant the **server-rendered HTML said
 * zero**: the landing page told every crawler the directory had 0 contractors,
 * on a strip that exists — and pays for a Firestore `count()` aggregation every
 * revalidate — precisely to say how big it is. Now `null` means "not animating",
 * the true figure renders on the server and through hydration, and the count-up
 * only takes over from 0 for an element that was **off screen when the page
 * loaded**. That is the case the animation was written for; an element already
 * in the first viewport has been read, and resetting it to zero a frame after
 * hydration would be a glitch rather than an entrance.
 *
 * Driven by rAF rather than a spring: the value is an integer people read, and
 * a spring that overshoots would briefly show a count higher than the real one.
 * Fine for a decorative bar, wrong for "2,512 contractors".
 */

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

export function CountUp({
  value,
  duration = DELIBERATE,
  className,
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });

  // The server always reports "no preference", so the first client render
  // matches it and the value only changes on a subsequent render.
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );

  /** null = show the real figure. A number = the animation owns the display. */
  const [shown, setShown] = useState<number | null>(null);
  const armed = useRef(false);

  // Runs after the first paint, so the true figure has already been shown.
  // Arming only an off-screen element means the drop to 0 is never visible.
  useEffect(() => {
    if (reduced) return;
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) return;
    armed.current = true;
    setShown(0);
  }, [reduced]);

  useEffect(() => {
    if (reduced || !inView || !armed.current) return;

    let raf = 0;
    let start: number | null = null;
    const step = (t: number) => {
      start ??= t;
      const p = Math.min(1, (t - start) / duration);
      // easeOutCubic — the app's `enter` curve, for things arriving on screen.
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, value, duration, reduced]);

  // Reduced motion, the server, and every element already on screen all show
  // the real figure — which is also what a screen reader announces.
  const display = reduced || shown === null ? value : shown;

  return (
    <span ref={ref} className={className}>
      {display.toLocaleString("en-US")}
    </span>
  );
}
