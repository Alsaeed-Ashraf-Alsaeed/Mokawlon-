"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { DELIBERATE } from "@/lib/motion";

/**
 * Counts a figure up once it scrolls into view.
 *
 * The Flutter estimator does the same when a result appears — the numbers count
 * up from 0 rather than snapping in. Under reduced motion the final value is
 * rendered immediately, which is also what a screen reader gets, because in
 * that path the element's text is the real number from the first frame.
 *
 * Driven by rAF rather than a spring: the value is an integer people read, and
 * a spring that overshoots would show a count higher than the real one before
 * settling — fine for a decorative bar, wrong for "2,512 contractors".
 */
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
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);

  useEffect(() => {
    // No synchronous setState for the reduced-motion case: it is derived at
    // render instead (see `display` below), which keeps this effect purely
    // about driving the animation.
    if (reduced || !inView) return;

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

  // Reduced motion shows the real figure from the first frame, which is also
  // what a screen reader announces.
  const display = reduced ? value : shown;

  return (
    <span ref={ref} className={className}>
      {display.toLocaleString("en-US")}
    </span>
  );
}
