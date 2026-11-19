// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useRef, type ReactNode } from "react";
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
            className="relative w-full max-w-md rounded-[28px] bg-surface p-6 shadow-overlay outline-none sm:p-7"
          >
            <div className="flex items-start gap-3">
              {tone === "danger" && (
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-700">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 9v4M12 17h.01" />
                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                  </svg>
                </span>
              )}
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-h3 font-bold text-ink">
                  {title}
                </h2>
                {description && (
                  <p id={descId} className="mt-2 leading-relaxed text-ink-muted">
                    {description}
                  </p>
                )}
              </div>
              {role === "dialog" && <CloseButton onClick={onClose} />}
            </div>
            {children && <div className="mt-5">{children}</div>}
            {actions && <div className="mt-7 flex flex-wrap items-center gap-2.5">{actions}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
