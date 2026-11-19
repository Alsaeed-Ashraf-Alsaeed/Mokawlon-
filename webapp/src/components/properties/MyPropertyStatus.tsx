// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * An ad's status on «عقاراتي» (the app's PropertyStatusPill), inked as the app inks it. When a write changes it (a
 * pause, a deal, the FAL renewed) the new word cross-fades over the old one: opacity only, none for reduced motion.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { OwnerInk } from "@/lib/models/property";
import { FAST, seconds } from "@/lib/motion";

export const INK_CLASS: Record<OwnerInk, string> = {
  danger: "bg-red-600/10 text-red-700",
  pending: "bg-amber-500/15 text-amber-800",
  muted: "bg-ink/5 text-ink-muted",
  live: "bg-accent/10 text-accent",
};

export function MyPropertyStatus({ label, ink }: { label: string; ink: OwnerInk }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <span className="relative inline-flex">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={label}
          data-status={label}
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-5 ${INK_CLASS[ink]}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : seconds(FAST) * 1.6 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
