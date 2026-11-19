// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عقاراتي»'s sheets (the app's showModalBottomSheet and its confirm dialog): a panel that springs up from the foot of a
 * phone's screen, or settles in the middle of a wide one, over a dimmed page. Escape and the backdrop close it, focus
 * moves into it and back to where it was. Transform and opacity only, and none of it for a visitor who asked for
 * reduced motion. NafathSheet springs the same way.
 */
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MEDIUM, seconds } from "@/lib/motion";

const SPRING = { type: "spring", stiffness: 380, damping: 34, mass: 0.9 } as const;
const noSubscription = () => () => {};

export function PropertySheet({ open, onClose, label, labelledBy, locked = false, children }: {
  open: boolean;
  onClose: () => void;
  /** The dialog's name when no heading inside names it. */
  label?: string;
  /** The id of the heading inside that names it. */
  labelledBy?: string;
  /** While a write is on its way: neither Escape nor the backdrop closes it. */
  locked?: boolean;
  children: ReactNode;
}) {
  // A portal has nowhere to go in the server's HTML: drawn once the page is the browser's.
  const client = useSyncExternalStore(noSubscription, () => true, () => false);
  const reduce = useReducedMotion() ?? false;
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <Panel key="sheet" reduce={reduce} onClose={onClose} label={label} labelledBy={labelledBy} locked={locked}>
          {children}
        </Panel>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Panel({ reduce, onClose, label, labelledBy, locked, children }: {
  reduce: boolean; onClose: () => void; label?: string; labelledBy?: string; locked: boolean; children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const shut = useRef(onClose);
  const held = useRef(locked);
  useEffect(() => { shut.current = onClose; held.current = locked; }, [onClose, locked]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !held.current) shut.current(); };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6" dir="rtl">
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0 : seconds(MEDIUM) }}
        onClick={() => { if (!held.current) shut.current(); }}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line/70 bg-surface p-5 pb-7 shadow-2xl outline-none sm:rounded-3xl"
        initial={reduce ? { opacity: 0 } : { y: "100%", opacity: 0.6 }}
        animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: "100%", opacity: 0.6 }}
        transition={reduce ? { duration: 0 } : SPRING}
      >
        <span aria-hidden="true" className="mx-auto mb-4 block h-1.5 w-12 rounded-full bg-line sm:hidden" />
        {children}
      </motion.div>
    </div>
  );
}

/**
 * A short line that rises in at the foot of the screen and leaves by itself (the app's showDoneToast and
 * showAlertToast), read out to a screen reader as it comes.
 */
export function PropertyToast({ message, tone, onGone }: { message: string | null; tone: "done" | "alert"; onGone: () => void }) {
  const client = useSyncExternalStore(noSubscription, () => true, () => false);
  const reduce = useReducedMotion() ?? false;
  const gone = useRef(onGone);
  useEffect(() => { gone.current = onGone; }, [onGone]);
  useEffect(() => {
    if (message === null) return;
    const t = window.setTimeout(() => gone.current(), 4000);
    return () => window.clearTimeout(t);
  }, [message]);
  if (!client) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4" aria-live={tone === "alert" ? "assertive" : "polite"}>
      <AnimatePresence>
        {message !== null && (
          <motion.p
            key={message}
            role={tone === "alert" ? "alert" : "status"}
            className={`pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed text-white shadow-2xl ${
              tone === "done" ? "bg-accent" : "bg-red-700"
            }`}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30 }}
          >
            {message}
          </motion.p>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
