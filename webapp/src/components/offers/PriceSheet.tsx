// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The frame a price talk's sheet opens in (the app's showModalBottomSheet, capped at 90% of the screen): on a phone a
 * sheet that springs up from the bottom and drags down by its handle to close, on a wide screen a dialog in the middle of
 * the page. Escape and the backdrop close it — unless `onClose` is withheld while a round is in flight, as the sheet
 * withholds it — Tab stays inside it, the page under it holds still, and the focus goes back to whatever opened it. The
 * dialog takes the focus, not a field: a phone's keyboard would jump up over the sheet before it was read.
 *
 * Drawn through a portal on <body>: the answers sit inside an offer's card, and a card with a transform (its entrance) or
 * a backdrop filter would otherwise hold a fixed sheet inside its own box. Motion through motion/react under
 * `MotionConfig reducedMotion="user"`: a visitor who asked for less motion gets the fades and none of the travel;
 * transform and opacity only.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion, useDragControls, type PanInfo } from "motion/react";
import { EASE, MEDIUM, SLOW, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";

/** The sheet's travel: a spring over the vocabulary's SLOW, with a little give at the end. */
const SPRING = { type: "spring", duration: seconds(SLOW), bounce: 0.18 } as const;
const FADE = { duration: seconds(MEDIUM), ease: EASE.enter } as const;

const WIDE = "(min-width: 768px)";
const subscribeWide = (onChange: () => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(WIDE);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
};
const wideNow = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches;

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Tab and Shift+Tab kept inside `panel`, which is `aria-modal`: past the last control to the first and back. */
function keepTabInside(e: React.KeyboardEvent<HTMLDivElement>, panel: HTMLElement | null) {
  if (e.key !== "Tab" || !panel) return;
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (items.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const at = document.activeElement;
  if (e.shiftKey && (at === first || at === panel)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}

export function PriceSheet({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  /** Closes the sheet; withheld (undefined) while its round is in flight, so neither Escape nor the backdrop loses it. */
  onClose?: () => void;
  /** The id of the sheet's title, which names the dialog. */
  labelledBy: string;
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  const panel = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const wide = useSyncExternalStore(subscribeWide, wideNow, () => false);

  // Open: the page under it holds still, the dialog takes the focus, and closing gives the focus back to the opener.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      root.style.overflow = was;
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose?.();
      return;
    }
    keepTabInside(e, panel.current);
  }

  function onDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.y > 120 || info.velocity.y > 700) onClose?.();
  }

  if (!hydrated) return null;
  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <div key="price-sheet" dir="rtl" className="fixed inset-0 z-[100] flex items-end justify-center md:items-center md:p-6">
            <motion.div
              aria-hidden="true"
              className="absolute inset-0 bg-[#0b1f14]/45 backdrop-blur-[3px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE}
              onClick={() => onClose?.()}
            />
            <motion.div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              tabIndex={-1}
              onKeyDown={onKeyDown}
              initial={wide ? { opacity: 0, y: 28, scale: 0.97 } : { y: "100%" }}
              animate={wide ? { opacity: 1, y: 0, scale: 1 } : { y: 0 }}
              exit={wide ? { opacity: 0, y: 18, scale: 0.98, transition: FADE } : { y: "100%", transition: { duration: seconds(MEDIUM), ease: EASE.exit } }}
              transition={SPRING}
              drag={wide ? false : "y"}
              dragControls={drag}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.7 }}
              onDragEnd={onDragEnd}
              className="relative flex max-h-[90dvh] w-full flex-col overflow-y-auto overscroll-contain rounded-t-[28px] bg-[#f4f7f5] text-ink shadow-[var(--shadow-float)] outline-none md:max-h-[86dvh] md:max-w-lg md:rounded-[28px]"
            >
              {/* The handle: a phone drags the sheet down by it. */}
              <div className="sticky top-0 z-20 flex h-0 justify-center md:hidden">
                <div className="cursor-grab px-10 pb-3 pt-2" onPointerDown={(e) => drag.start(e)} style={{ touchAction: "none" }}>
                  <span className="block h-1.5 w-11 rounded-full bg-black/15" />
                </div>
              </div>
              {children}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body,
  );
}
