// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FAST, seconds } from "@/lib/motion";
import { TILE_WORDS } from "@/lib/models/ratings";

/**
 * A rating box's button face (review_widgets.dart's SendsFromBox.sendingFace): its label at rest, and «جارٍ الإرسال…» while the
 * send is out — the words, which say what is happening, with a small turning ring beside them. Each face slides in as the other
 * slides out (transform and opacity; a fade alone under reduced motion, where the ring stands still). What a taken send becomes
 * is the box's own: its thanks, behind a ✓ (SentMark).
 */
export function SendFace({ sending, children }: { sending: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={sending ? "sending" : "idle"}
        data-send-face={sending ? "sending" : "idle"}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
        transition={{ duration: seconds(FAST) }}
        className="inline-flex items-center justify-center gap-2"
      >
        {sending && (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="motion-safe:animate-spin">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".3" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        )}
        {sending ? TILE_WORDS.sending : children}
      </motion.span>
    </AnimatePresence>
  );
}

/** The ✓ a taken send leaves in front of the box's thanks: it pops in (globals.css's `enter-scale`, stilled by its
 *  reduced-motion rule). Decoration only; the thanks beside it is what is read out. */
export function SentMark() {
  return (
    <span
      aria-hidden="true"
      style={{ animation: "enter-scale var(--duration-slow) var(--ease-pop) both" }}
      className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-soft"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
