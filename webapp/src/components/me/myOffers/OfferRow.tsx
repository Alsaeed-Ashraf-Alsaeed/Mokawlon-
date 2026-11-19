// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * One row of «عروضي»'s grid: the card, drawn on the server, in an item that moves. When the cards around it change it
 * glides to its new place (a layout animation: transforms only, nothing laid out again on the way); taken out under a
 * list that keeps its leavers (`AnimatePresence`, the first page's), it fades and shrinks out while the rest close up;
 * arriving, it rises in a beat after the row before it (the site's `.rise-in`, a CSS entrance that needs no script and
 * so never leaves a card hidden). The same row for the page the server drew first and for every page the list grows by
 * (the page's `moreOffers`), so a card looks and moves the same wherever it came from. Under reduced motion nothing
 * travels (the board's MotionConfig, and the stylesheet's `.rise-in` rule).
 *
 * `ref` is React 19's prop: `AnimatePresence`'s `popLayout` hands each leaver one, to lift it out of the grid's flow.
 */
import type { Ref } from "react";
import { motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

const GLIDE = { type: "spring", duration: seconds(MEDIUM + 120), bounce: 0.12 } as const;

/** The grid the rows stand in: one column, two from a wide screen on; `relative`, so a leaver lifted out stays in place. */
export const OFFER_GRID = "relative grid grid-cols-1 gap-5 xl:grid-cols-2";

export function OfferRow({ index, children, ref }: { index: number; children: React.ReactNode; ref?: Ref<HTMLLIElement> }) {
  return (
    <motion.li
      ref={ref}
      layout
      exit={{ opacity: 0, scale: 0.96, transition: { duration: seconds(FAST), ease: EASE.exit } }}
      transition={{ layout: GLIDE }}
      data-offer-row=""
      className="min-w-0"
    >
      <div className="rise-in h-full" style={{ "--i": index } as React.CSSProperties}>
        {children}
      </div>
    </motion.li>
  );
}
