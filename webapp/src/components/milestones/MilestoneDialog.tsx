// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE MILESTONES' MODAL SURFACE: what the add and edit sheet, the reason sheet and the asks-first questions open in. The app opens
 * them as a bottom sheet over the page (showModalBottomSheet, showDialog); the site opens a bottom sheet on a phone's width and a
 * centred panel from `sm` up, both with a soft spring (transform and opacity only), a blurred ground, Escape and the ground to
 * close, the focus held inside while open and given back to what opened it.
 *
 * Reduced motion: the panel fades, it does not travel (`useReducedMotion`). Nothing is drawn on the server: a sheet opens on a
 * visitor's tap, so it is mounted in the browser only (`createPortal` to the body, after the first effect).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, SLOW, seconds } from "@/lib/motion";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab and Shift+Tab stay inside `box`. */
function keepTabInside(e: React.KeyboardEvent<HTMLElement>, box: HTMLElement | null) {
  if (e.key !== "Tab" || !box) return;
  const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (items.length === 0) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/** True once mounted in the browser: a portal needs the document. */
function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/** Narrower than `sm` (640px): the panel is a bottom sheet that rises from the edge. Read when the panel opens. */
const narrow = (): boolean => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;

/** A popover open inside the panel: the sheet's month (CalendarPopover), in the top layer until its exit has played. */
export const OPEN_POPOVER = "[popover]:popover-open";

/** What `popoverOwner` reads of the panel (the panel element in the browser, a stand-in in a test). */
export interface PanelLike {
  querySelector(selector: string): { id: string } | null;
  querySelectorAll(selector: string): ArrayLike<{ getAttribute(name: string): string | null }>;
}

/**
 * A press on the ground while a popover inside the panel is open (a month over «من» or «إلى») is that popover's: it closes the
 * month, and the dialog stays with what was typed, as the app's date picker's barrier closes the picker and never the sheet
 * under it. Read when the press starts, while the popover is still in the top layer. The answer is where focus goes back once
 * the month is gone: the control that opened it (`aria-controls` names the popover), else the panel; null when no popover is
 * open, and then the ground closes the dialog.
 */
export function popoverOwner(panel: PanelLike | null): unknown {
  const open = panel?.querySelector(OPEN_POPOVER);
  if (!panel || !open) return null;
  return Array.from(panel.querySelectorAll("[aria-controls]")).find((o) => open.id !== "" && o.getAttribute("aria-controls") === open.id) ?? panel;
}

export interface MilestoneDialogProps {
  /** Shown while true; it springs in when this turns true and out when it turns false. */
  open: boolean;
  /** Escape, a tap on the ground, or the panel's own way out. */
  onClose: () => void;
  /** The heading's id: the dialog's name. */
  labelledBy: string;
  /** `alert` for a question that must be answered (the asks first): role="alertdialog". */
  role?: "dialog" | "alertdialog";
  /** The widest the panel grows from `sm` up. */
  size?: "md" | "sm";
  children: ReactNode;
}

/** The modal surface. Its children are mounted while it is open (and through its exit), so a sheet's typed values start fresh
 *  each time it opens. */
export function MilestoneDialog({ open, onClose, labelledBy, role = "dialog", size = "md", children }: MilestoneDialogProps) {
  const mounted = useMounted();
  const reduced = useReducedMotion() ?? false;
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** The press on the ground that an open month takes: where focus goes back (`popoverOwner`), or null when it closes. */
  const keptBy = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  // Waits for the panel as well as `open`: a dialog mounted already open (the milestones page keys its sheet by the opening, so
  // every opening mounts one) draws nothing until `mounted`, and the focus can only move in once the panel is there.
  useEffect(() => {
    if (!open || !mounted) return;
    opener.current = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    // The first field, or the panel itself: never the page behind.
    const focus = requestAnimationFrame(() => {
      const box = panel.current;
      const first = box?.querySelector<HTMLElement>("[data-autofocus]") ?? box;
      first?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(focus);
      root.style.overflow = before;
      const back = opener.current;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open, mounted]);

  if (!mounted) return null;
  // Read as the panel is drawn (in the browser only: nothing is drawn before the first effect), so a first opening on a phone
  // rises from the edge too.
  const travel = reduced ? {} : narrow() ? { y: "100%" } : { y: 24, scale: 0.96 };
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="milestone-dialog"
          className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6"
          initial={{ opacity: 1 }}
          exit={{ opacity: 1 }}
        >
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-[rgba(16,40,27,0.42)] backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(reduced ? FAST : MEDIUM), ease: EASE.enter }}
            onPointerDown={() => { keptBy.current = popoverOwner(panel.current) as HTMLElement | null; }}
            onClick={() => {
              const back = keptBy.current;
              keptBy.current = null;
              if (back) back.focus({ preventScroll: true });
              else close.current();
            }}
          />
          <motion.div
            ref={panel}
            role={role}
            aria-modal="true"
            aria-labelledby={labelledBy}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.stopPropagation(); close.current(); }
              else keepTabInside(e, panel.current);
            }}
            className={[
              "relative w-full overflow-y-auto overscroll-contain bg-surface outline-none",
              "max-h-[92dvh] rounded-t-[28px] pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-float)]",
              "sm:max-h-[min(88dvh,52rem)] sm:rounded-[var(--radius-panel)] sm:pb-0",
              size === "sm" ? "sm:max-w-md" : "sm:max-w-xl",
            ].join(" ")}
            initial={{ opacity: 0, ...travel }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, ...travel, transition: { duration: seconds(reduced ? FAST : MEDIUM), ease: EASE.exit } }}
            transition={reduced
              ? { duration: seconds(FAST) }
              : { type: "spring", duration: seconds(SLOW), bounce: 0.18, opacity: { duration: seconds(MEDIUM), ease: EASE.enter } }}
          >
            {/* The handle a bottom sheet shows on a phone. */}
            <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-ink/15 sm:hidden" />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** A heading id for a dialog, stable across renders. */
export const useDialogId = (): string => `milestone-dialog-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
