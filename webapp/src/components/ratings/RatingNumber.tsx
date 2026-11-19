// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView } from "motion/react";
import { DELIBERATE, EASE, seconds } from "@/lib/motion";

/** Set once the page the server drew has hydrated: a number mounted after it (a visit by link) counts up; one drawn by the
 *  server is never swapped for a zero the reader already saw as the figure (CountUp's rule). */
let pageUp = false;

const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * An average with one decimal («4.8», the app's toStringAsFixed(1)) that counts up from 0.0 when it comes into view. The text is
 * the figure itself on the server, for a reader with no script, and under reduced motion; the count writes the text node
 * directly, so the page does not render sixty times a second.
 */
export function RatingNumber({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [counts] = useState(() => pageUp && !reducedMotion());
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    pageUp = true;
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!counts || !inView || !el) return;
    const run = animate(0, value, {
      duration: seconds(DELIBERATE),
      ease: [...EASE.enter],
      onUpdate: (v) => {
        el.textContent = v.toFixed(1);
      },
    });
    return () => run.stop();
  }, [counts, inView, value]);

  return (
    <span ref={ref} dir="ltr" className={className}>
      {counts ? (0).toFixed(1) : value.toFixed(1)}
    </span>
  );
}
