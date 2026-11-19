// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

/**
 * The line a waiting form says when its send is tapped while a photo is still uploading («انتظر حتى يكتمل رفع الصور ثم
 * …», `@/lib/uploadWait`). Drawn beside the send, where the tap was: the app says it in the banner at the top of a
 * phone's screen, which is in view there, and the site's forms are one long page whose top is far from its send.
 *
 * It slides in under the button, and each further tap held nudges it once (`taps`), so a second tap on a line already
 * said is still answered. Transform and opacity only; under reduced motion it simply appears.
 */
export function UploadWaitLine({ said, taps, children }: { said: boolean; taps: number; children: string }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {said && (
        <motion.p
          key="wait"
          role="alert"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          className="flex items-center gap-2 rounded-xl border border-accent/30 bg-tint px-4 py-3 text-sm font-medium text-accent"
        >
          <motion.span
            // Keyed by the tap: each held tap plays the nudge again.
            key={taps}
            aria-hidden="true"
            initial={reduced || taps <= 1 ? false : { x: 0 }}
            animate={reduced || taps <= 1 ? undefined : { x: [0, -5, 5, -3, 3, 0] }}
            transition={{ duration: seconds(MEDIUM + FAST), ease: EASE.emphasized }}
            className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </motion.span>
          <span>{children}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}
