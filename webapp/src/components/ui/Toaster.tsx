// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FAST, SPRING, seconds } from "@/lib/motion";
import { SBC_SEAL_CLEARANCE } from "@/lib/sbcSeal";
import { toasts, toastsServer, type ToastTone } from "./toastStore";
import { focusOrphaned, isToastKey, toastKeyTarget } from "./logic";

/**
 * Where `toast()` appears: mounted once, in the root layout.
 *
 * Bottom of the window on a phone, raised clear of the Saudi Business Center's
 * seal in the bottom-left corner (`SBC_SEAL_CLEARANCE`); the reading-start
 * corner (bottom right) on a desktop, away from it. The deep glass at 90%, not
 * the glass's own 60%: a toast floats over a white page, where 60% of the deep
 * green is a grey that white text reads on at 4.3:1. Each toast springs up on
 * `SPRING.soft` and the stack makes room by layout (a transform), or fades
 * under reduced motion. A polite live region announces each; a refusal is
 * `role="alert"`. A toast can be closed, and leaves on its own.
 *
 * An action («تراجع») is a real button, reached by Tab or by Alt+T (the newest
 * toast's action, or its close when it has none), and Escape closes the toast
 * focus is in. A toast holds still while the pointer is on it or focus is in it.
 * Focus in a toast that leaves goes back to where it came from (or to the page's
 * main), never to the document's body.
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
  const region = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const latest = useRef(items);

  const returnFocus = () => {
    const to = back.current;
    back.current = null;
    if (to?.isConnected) to.focus({ preventScroll: true });
    if (!to?.isConnected || document.activeElement !== to) document.getElementById("main")?.focus({ preventScroll: true });
  };

  // Focus left inside a toast that has gone (its action ran, it was closed) is given back before the node unmounts.
  useEffect(() => {
    latest.current = items;
    const at = document.activeElement?.closest?.("[data-toast]");
    if (at && region.current?.contains(at) && focusOrphaned(at.getAttribute("data-toast"), items)) returnFocus();
  }, [items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isToastKey(e)) return;
      const target = toastKeyTarget(latest.current);
      const to = target && region.current?.querySelector<HTMLElement>(`[data-toast="${target.id}"] [data-toast-${target.part}]`);
      if (!to) return;
      e.preventDefault();
      const from = document.activeElement as HTMLElement | null;
      if (from && !region.current?.contains(from)) back.current = from;
      to.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      ref={region}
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
            data-toast={t.id}
            onPointerEnter={() => toasts.hold(t.id)}
            onPointerLeave={() => toasts.release(t.id)}
            onFocus={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              const from = e.relatedTarget as HTMLElement | null;
              if (from && !region.current?.contains(from)) back.current = from;
              toasts.hold(t.id);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) toasts.release(t.id);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              toasts.dismiss(t.id);
            }}
            className="glass-deep pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-deep/90 py-3 pe-2 ps-3.5 text-sm font-semibold"
          >
            <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ${TONE[t.tone].ring}`}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                {TONE[t.tone].icon}
              </svg>
            </span>
            <span className="min-w-0 flex-1 leading-relaxed">{t.message}</span>
            {t.action && (
              <button
                type="button"
                data-toast-action=""
                aria-keyshortcuts="Alt+T"
                onClick={() => toasts.act(t.id)}
                className="focus-ring shrink-0 rounded-full px-3 py-1.5 font-bold text-tint transition-[background-color,color,transform] duration-fast hover:bg-white/10 hover:text-white active:scale-[0.96]"
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              data-toast-close=""
              onClick={() => toasts.dismiss(t.id)}
              aria-label="إغلاق"
              className="focus-ring grid size-8 shrink-0 place-items-center rounded-full text-white/60 transition-colors duration-fast hover:bg-white/10 hover:text-white"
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
