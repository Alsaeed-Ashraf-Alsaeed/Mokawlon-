"use client";

import { motion, useReducedMotion } from "motion/react";
import { EASE, MEDIUM, seconds, staggerDelay } from "@/lib/motion";

/**
 * Reveals its children as they scroll into view.
 *
 * Under reduced motion it renders from a *visible* resting state rather than
 * from `opacity: 0`. The Flutter app's rule is that reduced motion degrades to a
 * static frame and never to nothing, and the web has a second reason: a viewer
 * whose observer never fires must still be able to read the page.
 *
 * `once` is deliberate. Content that re-animates every time it scrolls past is a
 * distraction in a directory people are scanning.
 */
export function Reveal({
  children,
  index = 0,
  className,
  y = 12,
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
  y?: number;
}) {
  const reduced = useReducedMotion();

  if (reduced) return <div className={className}>{children}</div>;

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{
        duration: seconds(MEDIUM),
        ease: EASE.enter,
        delay: seconds(staggerDelay(index)),
      }}
    >
      {children}
    </motion.div>
  );
}
