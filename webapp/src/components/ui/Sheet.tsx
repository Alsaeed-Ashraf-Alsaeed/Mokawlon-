// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { MEDIUM, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";
import { sheetMotion, type SheetPlacement } from "./logic";
import { useMediaQuery, WIDE } from "./useMedia";
import { useModal } from "./useModal";

/**
 * A sheet: the panel a choice, a filter set or a form opens in.
 *
 * On a desktop it slides in from the reading-start side (the right, in this
 * document) on the `sheet` spring; on a phone it is a bottom sheet that rises
 * from below, can be dragged down by its handle to close, and never covers more
 * than most of the screen, so the page it belongs to is still there above it.
 * `placement` forces one or the other.
 *
 * It is a modal (`useModal`): the page stops scrolling, focus moves in and stays
 * in, Escape and the scrim close it, and focus returns to what opened it.
 * Portalled to <body>, because a transformed or blurred ancestor (the page's
 * entrance, the glass header) would otherwise be its containing block.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  placement = "auto",
  size = "md",
  id,
  label,
}: {
  open: boolean;
  onClose: () => void;
  /** The sheet's name: its heading, and what a screen reader announces it as. */
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Pinned under the scrolling body: the sheet's actions. */
  footer?: ReactNode;
  placement?: "auto" | SheetPlacement;
  /** The side sheet's width on a desktop. */
  size?: "sm" | "md" | "lg";
  id?: string;
  /** The name to announce when the visible title is not words (a logo): «القائمة». */
  label?: string;
}) {
  const mounted = useHydrated();
  const reduced = !!useReducedMotion();
  const wide = useMediaQuery(WIDE, true);
  const place: SheetPlacement = placement === "auto" ? (wide ? "side" : "bottom") : placement;
  const panel = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const titleId = useId();
  const descId = useId();
  useModal(open, onClose, panel);

  if (!mounted) return null;
  const m = sheetMotion(place, reduced);
  const width = size === "sm" ? "sm:w-[min(24rem,92vw)]" : size === "lg" ? "sm:w-[min(40rem,94vw)]" : "sm:w-[min(30rem,92vw)]";

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="sheet" className="fixed inset-0 z-[75]">
          <motion.div
            aria-hidden="true"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM) }}
            className="absolute inset-0 bg-deep/45 backdrop-blur-[3px]"
          />
          <motion.div
            ref={panel}
            id={id}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            aria-labelledby={label ? undefined : titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            {...m}
            drag={place === "bottom" && !reduced ? "y" : false}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 120 || info.velocity.y > 600) onClose();
            }}
            className={
              place === "bottom"
                ? "absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-surface shadow-overlay outline-none"
                : `absolute inset-y-0 start-0 flex w-[min(30rem,92vw)] ${width} flex-col bg-surface shadow-overlay outline-none`
            }
          >
            {place === "bottom" && (
              <div
                onPointerDown={(e) => drag.start(e)}
                className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-3 active:cursor-grabbing"
                aria-hidden="true"
              >
                <span className="h-1.5 w-11 rounded-full bg-ink/15" />
              </div>
            )}
            <div className={`flex shrink-0 items-start gap-3 border-b border-line/70 px-5 ${place === "bottom" ? "pb-4 pt-1" : "py-5"}`}>
              <div className="min-w-0 flex-1">
                <div id={titleId} role={label ? undefined : "heading"} aria-level={label ? undefined : 2} className="text-h3 font-bold text-ink">
                  {title}
                </div>
                {description && (
                  <p id={descId} className="mt-1 text-sm leading-relaxed text-ink-muted">
                    {description}
                  </p>
                )}
              </div>
              <CloseButton onClick={onClose} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
            {footer && (
              <div className="shrink-0 border-t border-line/70 bg-surface/90 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** The × every modal surface closes with. «إغلاق» is the site's word for it. Drawn 40px; a ring 2px past it (a `before:`)
 *  answers a 44px finger, so the header it sits in keeps its height. */
export function CloseButton({ onClick, label = "إغلاق" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="focus-ring relative grid size-10 shrink-0 place-items-center rounded-full text-ink-muted before:absolute before:-inset-0.5 before:rounded-full before:content-[''] transition-[background-color,color,transform,scale] duration-fast hover:bg-accent-soft hover:text-accent active:scale-95"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}
