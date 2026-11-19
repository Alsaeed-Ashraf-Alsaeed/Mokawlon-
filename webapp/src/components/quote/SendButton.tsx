// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «إرسال العرض», which shrinks to a circle with a spinner while the offer goes and turns into a ✓ once it went, with
 * «تم إرسال عرضك» under it (969f2cee; the owner, 15 Nov 2026: «the button should animate when pressed, collapse to a
 * circle load, then a true icon appears with your request is sent»). The width closes in from both sides onto the
 * middle as a layout animation — a transform, so nothing on the page is laid out again on the way — and the label is
 * swapped for the spinner and the spinner for the ✓ with a spring; under reduced motion (the frame's MotionConfig) the
 * states change at once. A refused write opens it back up: the caller puts the phase back to `idle`.
 */
import { AnimatePresence, motion } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { SHEET } from "./quoteSheetModel";
import { QuoteIcon } from "./quoteIcons";

/** Where the send stands: not pressed (or refused), on its way, gone. */
export type SendPhase = "idle" | "sending" | "sent";

const MORPH = { type: "spring", duration: seconds(MEDIUM + 80), bounce: 0.2 } as const;
const POP = { type: "spring", duration: seconds(MEDIUM), bounce: 0.45 } as const;

export function SendButton({ phase, onPress, label = SHEET.send }: { phase: SendPhase; onPress: () => void; label?: string }) {
  const round = phase !== "idle";
  return (
    <div className="flex flex-col items-center">
      <motion.button
        type="button"
        layout
        transition={MORPH}
        onClick={round ? undefined : onPress}
        disabled={round}
        aria-busy={phase === "sending"}
        aria-label={phase === "sent" ? SHEET.sent : label}
        data-phase={phase}
        whileHover={round ? undefined : { y: -1.5 }}
        whileTap={round ? undefined : { scale: 0.97 }}
        style={{ borderRadius: round ? 26 : 16 }}
        className={`relative flex h-[52px] items-center justify-center overflow-hidden bg-[linear-gradient(135deg,var(--color-accent),var(--color-accent-strong))] text-white shadow-[0_2px_4px_rgba(16,40,27,0.16),0_10px_26px_rgba(48,101,67,0.28)] outline-none focus-visible:ring-4 focus-visible:ring-accent/30 disabled:cursor-default ${
          round ? "w-[52px]" : "w-full"
        } ${phase === "sent" ? "shadow-[0_0_0_6px_rgba(48,101,67,0.14),0_14px_30px_rgba(48,101,67,0.38)]" : ""}`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {phase === "sent" ? (
            <motion.span key="sent" layout initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={POP} className="flex">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: seconds(MEDIUM), ease: EASE.enter, delay: 0.06 }} />
              </svg>
            </motion.span>
          ) : phase === "sending" ? (
            <motion.span key="sending" layout initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={POP} className="flex">
              <svg viewBox="0 0 24 24" className="h-[22px] w-[22px] motion-safe:animate-spin" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity={0.3} strokeWidth={2.6} />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
              </svg>
            </motion.span>
          ) : (
            <motion.span
              key="send"
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
              className="flex items-center gap-2 whitespace-nowrap text-[15px] font-bold"
            >
              {label}
              <QuoteIcon name="send" className="h-[18px] w-[18px] -scale-x-100" strokeWidth={2} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
      {/* Under the ✓, once the offer went: what the circle means, in words. */}
      <div aria-live="polite" className="min-h-0">
        <AnimatePresence initial={false}>
          {phase === "sent" && (
            <motion.p
              key="sent-words"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
              className="pt-2 text-center text-sm font-bold text-accent"
            >
              {SHEET.sent}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
