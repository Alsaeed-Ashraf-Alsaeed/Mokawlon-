// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A sum the sheet works out, counting from the old figure to the new one when it changes: the total and the days of a
 * staged bid, as milestones are added, removed and edited. The first figure is drawn as it is (no count from zero on
 * open), a reader who asked for less motion sees each figure at once, and a screen reader hears the figure, never the
 * numbers on the way. Whole numbers only, rounded as the app's formatAmount rounds them, so the count never shows a
 * figure the sum never was past its end.
 */
import { useEffect, useRef, useState } from "react";
import { animate } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function RollingNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);

  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    if (reducedMotion()) {
      at.current = value;
      setShown(value);
      return;
    }
    const run = animate(from, value, {
      duration: seconds(MEDIUM),
      ease: EASE.enter,
      onUpdate: (v) => {
        at.current = v;
        setShown(v);
      },
    });
    return () => run.stop();
  }, [value]);

  return (
    <span className={className}>
      <span aria-hidden="true" className="tabular-nums">{format(Math.round(shown))}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
