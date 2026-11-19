// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عروضي»'s cards, laid out as a grid that moves: a card that stays when the chip or the order changes glides to its new
 * place (a layout animation — transforms only, nothing laid out again on the way), a card that leaves fades and shrinks
 * out while the rest close up at once, and a card that arrives rises in, each a beat after the one before (the site's
 * `.rise-in`, a CSS entrance that needs no script and so never leaves a card hidden). The cards themselves are drawn on
 * the server and handed in as they are. Under reduced motion nothing travels (MotionConfig, and the stylesheet's
 * `.rise-in` rule). `dim` softens the list while the next one is on its way, so a tap is seen at once.
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

const GLIDE = { type: "spring", duration: seconds(MEDIUM + 120), bounce: 0.12 } as const;

export function OfferCardsList({ items, dim = false }: { items: { key: string; card: React.ReactNode }[]; dim?: boolean }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.ul
        data-offer-list=""
        aria-busy={dim || undefined}
        animate={{ opacity: dim ? 0.55 : 1 }}
        transition={{ duration: seconds(FAST), ease: EASE.enter }}
        className="grid grid-cols-1 gap-5 xl:grid-cols-2"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item, i) => (
            <motion.li
              key={item.key}
              layout
              exit={{ opacity: 0, scale: 0.96, transition: { duration: seconds(FAST), ease: EASE.exit } }}
              transition={{ layout: GLIDE }}
              className="min-w-0"
            >
              <div className="rise-in h-full" style={{ "--i": i } as React.CSSProperties}>
                {item.card}
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
    </MotionConfig>
  );
}
