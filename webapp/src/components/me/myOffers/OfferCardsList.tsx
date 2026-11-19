// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عروضي»'s cards in one list that is not paged (a Firebase build's fifty newest), laid out as a grid that moves: each
 * card an `OfferRow` — it glides to its new place, fades and shrinks out when it leaves while the rest close up, and
 * rises in a beat after the one before. The cards themselves are drawn on the server and handed in as they are. Under
 * reduced motion nothing travels (MotionConfig, and the stylesheet's `.rise-in` rule). `dim` softens the list while the
 * next one is on its way, so a tap is seen at once.
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE, FAST, seconds } from "@/lib/motion";
import { OFFER_GRID, OfferRow } from "./OfferRow";

export function OfferCardsList({ items, dim = false }: { items: { key: string; card: React.ReactNode }[]; dim?: boolean }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.ul
        data-offer-list=""
        aria-busy={dim || undefined}
        animate={{ opacity: dim ? 0.55 : 1 }}
        transition={{ duration: seconds(FAST), ease: EASE.enter }}
        className={OFFER_GRID}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item, i) => (
            <OfferRow key={item.key} index={i}>
              {item.card}
            </OfferRow>
          ))}
        </AnimatePresence>
      </motion.ul>
    </MotionConfig>
  );
}
