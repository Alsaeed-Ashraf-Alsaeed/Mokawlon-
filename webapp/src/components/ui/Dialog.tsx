// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MEDIUM, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";
import { dialogMotion } from "./logic";
import { CloseButton } from "./Sheet";
import { useModal } from "./useModal";

/**
 * A dialog: one question, centred, over a dimmed page — a confirmation, a
 * warning before something that cannot be undone, a short form.
 *
 * It grows in from slightly small on the `sheet` spring (a fade under reduced
 * motion), and is a modal (`useModal`): focus in and held, Escape and the scrim
 * close it, focus back to its opener. `role="alertdialog"` is for a question
 * that must be answered; its scrim does not close it, only an answer does.
 *
 * A text longer than the room the screen leaves (the largest text size in a small window, a long question) scrolls inside the
 * dialog: the panel is at most the viewport less the scrim's padding, the title and the answers keep their places, and only
 * the description takes the squeeze (the app's df21c3a70: «قبول» / «إلغاء» stay on the screen under a scrolling question). A
 * body (`children`) taller than what is left scrolls inside the panel too, the answers still under it.
 * A text that scrolls is reached by the keyboard too (a tab stop while it overflows, none while it fits).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  actions,
  role = "dialog",
  tone = "default",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** The answers, last in reading order: the primary action first. */
  actions?: ReactNode;
  role?: "dialog" | "alertdialog";
  /** `danger` marks a question whose yes cannot be undone. */
  tone?: "default" | "danger";
}) {
  const mounted = useHydrated();
  const reduced = !!useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  useModal(open, onClose, panel);
  if (!mounted) return null;
  const m = dialogMotion(reduced);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="dialog" className="fixed inset-0 z-[80] grid place-items-end overflow-y-auto p-4 sm:place-items-center">
          <motion.div
            aria-hidden="true"
            onClick={role === "alertdialog" ? undefined : onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM) }}
            className="fixed inset-0 bg-deep/50 backdrop-blur-[3px]"
          />
          <motion.div
            ref={panel}
            role={role}
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            {...m}
            className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col rounded-[28px] bg-surface p-6 shadow-overlay outline-none sm:p-7"
          >
            <div className="flex min-h-0 items-start gap-3">
              {tone === "danger" && (
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-700">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 9v4M12 17h.01" />
                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                  </svg>
                </span>
              )}
              {/* A column that fills the row (`self-stretch`, over the row's `items-start`) and may shrink (`min-h-0`): without both
                  the description below has no height to scroll inside, and runs on past the panel. */}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col self-stretch">
                <h2 id={titleId} className="shrink-0 text-h3 font-bold text-ink">
                  {title}
                </h2>
                {description && <Description id={descId}>{description}</Description>}
              </div>
              {role === "dialog" && <CloseButton onClick={onClose} />}
            </div>
            {/* A body taller than the room left shrinks and scrolls inside the panel, the answers below it staying where they are.
                The 6px of padding is the room a focus ring needs inside a scroll box (it clips what lies outside it), taken back
                by the -6px margins: the gaps are the 20px (mt-5) and the panel's edges the body had. */}
            {children && (
              <div className="-mx-1.5 -mb-1.5 mt-3.5 min-h-0 overflow-y-auto overscroll-contain px-1.5 py-1.5">{children}</div>
            )}
            {actions && <div className="mt-7 flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** The description: the one part of the dialog that scrolls, and a tab stop only while it has something to scroll to. */
function Description({ id, children }: { id: string; children: ReactNode }) {
  const text = useRef<HTMLParagraphElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = text.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const look = () => setScrolls(el.scrollHeight > el.clientHeight);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [children]);
  return (
    <p
      ref={text}
      id={id}
      tabIndex={scrolls ? 0 : undefined}
      className="focus-ring mt-2 min-h-0 overflow-y-auto overscroll-contain rounded-lg leading-relaxed text-ink-muted"
    >
      {children}
    </p>
  );
}
