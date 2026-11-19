// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FAST, SPRING, seconds } from "@/lib/motion";
import { SBC_SEAL_CLEARANCE } from "@/lib/sbcSeal";
import { toasts, toastsServer, type ToastTone } from "./toastStore";

/**
 * Where `toast()` appears: mounted once, in the root layout.
 *
 * Bottom of the window on a phone, raised clear of the Saudi Business Center's
 * seal in the bottom-left corner (`SBC_SEAL_CLEARANCE`); the reading-start
 * corner (bottom right) on a desktop, away from it. Each toast springs up on
 * `SPRING.soft` and the stack makes room by layout (a transform), or fades
 * under reduced motion. A polite live region announces each; a refusal is
 * `role="alert"`. A toast can be closed, and leaves on its own.
 */
const TONE: Record<ToastTone, { ring: string; icon: React.ReactNode }> = {
  success: {
    ring: "bg-accent text-white",
    icon: <path d="m5 12.5 4.5 4.5L19 7" />,
  },
  info: {
    ring: "bg-white/15 text-white",
    icon: (
      <>
        <path d="M12 11v5" />
        <path d="M12 8h.01" />
      </>
    ),
  },
  error: {
    ring: "bg-red-500/90 text-white",
    icon: (
      <>
        <path d="M12 8v5" />
        <path d="M12 16.5h.01" />
      </>
    ),
  },
};

export function Toaster() {
  const items = useSyncExternalStore(toasts.subscribe, toasts.snapshot, toastsServer);
  const reduced = useReducedMotion();
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex flex-col items-center gap-2.5 px-4 sm:items-start sm:px-6 sm:!pb-6"
      style={{ paddingBottom: SBC_SEAL_CLEARANCE }}
    >
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout={!reduced}
            role={t.tone === "error" ? "alert" : "status"}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            transition={reduced ? { duration: seconds(FAST) } : SPRING.soft}
            className="glass-deep pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl py-3 pe-2 ps-3.5 text-sm font-semibold"
          >
            <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ${TONE[t.tone].ring}`}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                {TONE[t.tone].icon}
              </svg>
            </span>
            <span className="min-w-0 flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => toasts.dismiss(t.id)}
              aria-label="إغلاق"
              className="grid size-8 shrink-0 place-items-center rounded-full text-white/60 transition-colors duration-fast hover:bg-white/10 hover:text-white"
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
