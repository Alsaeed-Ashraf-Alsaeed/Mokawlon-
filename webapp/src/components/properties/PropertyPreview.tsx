"use client";

// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PropertyCard } from "@/components/PropertyCard";
import type { PropertyCardView } from "@/lib/models/propertyCard";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { PREVIEW_WORDS } from "./previewCard";

/** How long the draft rests before the preview follows it: a word typed is one cross-fade, not one per key. */
export const PREVIEW_SETTLE_MS = 350;

/**
 * Only the first card rises in, with the board's own entrance (PropertyCard's `rise-in`, when the last step opens); a card
 * that replaces it only cross-fades. Hoisted once, unlayered, so it outranks the global rule it narrows.
 */
const PREVIEW_CSS = `.mk-preview [data-swap] .rise-in { animation: none; }`;

/**
 * «معاينة الإعلان — هكذا سيظهر إعلانك في قسم العقارات» (property_form_page.dart's `_preview()`): the board's own card of
 * the draft, as the app wraps it in IgnorePointer — here `inert`, so it is neither followed nor focused. As the draft
 * changes and settles, the new card cross-fades over the old (opacity only; at once under reduced motion).
 */
export function PropertyPreview({ card, labelClass }: { card: PropertyCardView; labelClass: string }) {
  const reduce = useReducedMotion() ?? false;
  const key = JSON.stringify(card);
  const [shown, setShown] = useState({ key, card, version: 0 });
  useEffect(() => {
    if (key === shown.key) return;
    const next = { key, card };
    const timer = window.setTimeout(() => setShown((was) => ({ ...next, version: was.version + 1 })), PREVIEW_SETTLE_MS);
    return () => window.clearTimeout(timer);
    // `key` is `card` written out: the effect follows it alone, so a render drawing the same card keeps the timer running.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, shown.key]);

  return (
    <div data-preview className="mk-preview mt-6">
      <style href="mk-property-preview" precedence="default">
        {PREVIEW_CSS}
      </style>
      <p className={labelClass}>
        {PREVIEW_WORDS.title}{" "}
        <span className="font-normal text-ink-faint">— {PREVIEW_WORDS.hint}</span>
      </p>
      <div inert className="mt-2 grid max-w-sm select-none [&>*]:[grid-area:1/1]">
        <AnimatePresence initial={false}>
          <motion.ul
            key={shown.version}
            data-swap={shown.version > 0 ? "" : undefined}
            className="list-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : seconds(MEDIUM), ease: EASE.enter }}
          >
            <PropertyCard property={shown.card} />
          </motion.ul>
        </AnimatePresence>
      </div>
    </div>
  );
}
