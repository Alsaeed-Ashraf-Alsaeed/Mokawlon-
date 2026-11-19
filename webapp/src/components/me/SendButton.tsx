// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PHOTOS_UPLOADING } from "@/lib/uploadWait";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

/** What the send is doing, in the order it can happen. */
export type SendPhase = "idle" | "uploading" | "busy" | "done";

/** The phase from the form's state: a sent form stays sent, a save in flight outranks a photo (none uploads then). */
export function sendPhase({ sent, busy, uploading }: { sent: boolean; busy: boolean; uploading: boolean }): SendPhase {
  return sent ? "done" : busy ? "busy" : uploading ? "uploading" : "idle";
}

/**
 * A form's send that morphs with what it is doing: its own label; «جارٍ رفع الصور…» under a turning ring while a
 * photo is still on its way (the app's 931ad3dd — still a button, so a tap says why it waits); a spinner and the busy
 * label while the save is out; a ✓ drawing itself once the save is in, while the page moves on. Each state slides in
 * over the last (transform and opacity), the ✓'s stroke draws; under reduced motion each simply replaces the last.
 *
 * The area's own until worker V's shared morphing button is integrated (BRIEF: duplicates are swapped at integration).
 */
export function SendButton({
  phase,
  label,
  busyLabel,
  className = "",
}: {
  phase: SendPhase;
  label: string;
  busyLabel: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 10 };
  const leave = reduced ? { opacity: 0 } : { opacity: 0, y: -10 };
  return (
    <button
      type="submit"
      // Never disabled for a photo on its way: the tap is what says «انتظر…». Disabled while the save is out, and
      // once it is in — a second send would be a second project.
      disabled={phase === "busy" || phase === "done"}
      aria-busy={phase === "busy" || phase === "uploading"}
      data-phase={phase}
      className={`btn btn-primary relative min-w-44 overflow-hidden px-6 py-3 transition-[transform,opacity] duration-fast active:scale-[0.98] disabled:active:scale-100 ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={phase}
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          exit={leave}
          transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
          className="inline-flex items-center justify-center gap-2"
        >
          {phase === "uploading" && <Ring />}
          {phase === "busy" && (
            <span aria-hidden="true" className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {phase === "done" ? (
            <>
              <Check reduced={!!reduced} />
              <span className="sr-only">{label}</span>
            </>
          ) : (
            <span aria-live="polite">{phase === "uploading" ? PHOTOS_UPLOADING : phase === "busy" ? busyLabel : label}</span>
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** The photo's ring, small: an arc on a faint track, turned by transform alone (stopped by the reduced-motion rule). */
function Ring() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-4 animate-spin [animation-duration:1.1s]">
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="14 48" />
    </svg>
  );
}

/** The ✓, its stroke drawn once (a 20px path: no layout, nothing else repaints). */
function Check({ reduced }: { reduced: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <motion.path
        d="M5 12.5l4.5 4.5L19 7.5"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: seconds(MEDIUM + FAST), ease: EASE.enter, delay: reduced ? 0 : seconds(FAST) }}
      />
    </svg>
  );
}
