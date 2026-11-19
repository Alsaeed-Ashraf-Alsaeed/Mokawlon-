// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The line from one step of «مسار عرضك» down to the next (the app draws it as the step's start border), and the
 * progress it carries: every segment before the step where the offer stands now fills with the brand's green, one after
 * the other, so the path draws itself down to the current step. Transform only (scaleY from the top); under reduced
 * motion the fill is there at once (`MotionConfig reducedMotion="user"`). Without JavaScript the track is drawn and the
 * fill is not: decoration, never content.
 */
import { MotionConfig, motion } from "motion/react";
import { EASE, MEDIUM, STAGGER, seconds } from "@/lib/motion";

/** How long one segment takes to fill, and the pause before the first: the path reads as one stroke. */
const FILL = MEDIUM + 60;
const FIRST = 180;

export function JourneySegment({ index, filled }: { index: number; filled: boolean }) {
  return (
    <span aria-hidden="true" className="absolute inset-y-0 start-[17px] w-[2px] overflow-hidden rounded-full bg-black/10">
      {filled && (
        <MotionConfig reducedMotion="user">
          <motion.span
            className="absolute inset-0 origin-top rounded-full bg-gradient-to-b from-accent to-[color-mix(in_srgb,var(--color-accent)_70%,var(--color-tint))]"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: seconds(FILL), delay: seconds(FIRST + index * (FILL - STAGGER)), ease: EASE.enter }}
          />
        </MotionConfig>
      )}
    </span>
  );
}
