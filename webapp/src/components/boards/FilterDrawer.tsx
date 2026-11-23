// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion, useDragControls, useReducedMotion, type PanInfo } from "motion/react";
import { EASE, FAST, MEDIUM, RTL_SIGN, SLOW, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";
import { BOARD_DRAWER } from "@/lib/models/boardWords";

/**
 * The boards' one drawer of filters and orders — the shell both boards fill (the app's `showBoardFiltersSheet` and
 * `showMarketFiltersSheet`: a draft, applied whole by «عرض النتائج», changing nothing when closed any other way).
 *
 * ## Two shapes, one drawer
 *
 * A desktop gets a panel on the reading-start side — the right, in Arabic — sliding in on a spring, the board still in
 * view beside it. A phone gets the app's own shape: a sheet from the bottom, nearly the screen's height, that follows a
 * finger pulled down on its grip and closes past a throw or a third of the way (or springs back short of it). Both:
 * a dimmed page behind that closes the drawer, Esc closes it (or the view open inside it first), Tab stays inside, the
 * page behind does not scroll, and focus goes back to the button that opened it.
 *
 * ## Motion
 *
 * Transform and opacity only, on the compositor. Under `prefers-reduced-motion` the drawer fades in place, nothing
 * travels, and it is not draggable; `MotionConfig reducedMotion="user"` turns the layout animations inside it off too.
 *
 * Portalled to <body>: the site header's `backdrop-filter` makes it the containing block of anything fixed inside it,
 * which is how its own menu once opened as a sliver (SiteHeader.tsx).
 */
const PHONE = "(max-width: 639.98px)";

function subscribe(onChange: () => void): () => void {
  const mql = window.matchMedia(PHONE);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

const usePhone = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Rendered only while open: the caller wraps it in `<AnimatePresence>` (`{open && <…Sheet key=… />}`), and the
 * presence reaches through the portal, so closing plays the drawer out before it unmounts — and each opening is a new
 * mount, a new draft.
 */
export function FilterDrawer(props: {
  onClose: () => void;
  canClear: boolean;
  onClear: () => void;
  applyCount: number;
  applyDisabled: boolean;
  onApply: () => void;
  /** A view drawn over the drawer's body — the place picker — or nothing. */
  overlay?: React.ReactNode;
  /** Esc while the drawer is open: true when the view inside handled it (it closed), and the drawer stays. */
  onEscape?: () => boolean;
  /** Another sheet's own words for the title, «مسح الكل» and the apply button (the boards' are {@link BOARD_DRAWER}'s). */
  words?: { title: string; clearAll: string; apply: string };
  /** Whether the apply button carries the count of what it applies (the boards do; the moderators' queue sheet does not). */
  showCount?: boolean;
  /** A line drawn beside the buttons, outside the scrolling fields, where a refusal is seen without scrolling to it. */
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  const mounted = useHydrated();
  return mounted
    ? createPortal(
        <MotionConfig reducedMotion="user">
          <Panel {...props} />
        </MotionConfig>,
        document.body,
      )
    : null;
}

function Panel({
  onClose,
  canClear,
  onClear,
  applyCount,
  applyDisabled,
  onApply,
  overlay,
  onEscape,
  words = { title: BOARD_DRAWER.title, clearAll: BOARD_DRAWER.clearAll, apply: BOARD_DRAWER.showResults },
  showCount = true,
  notice,
  children,
}: Parameters<typeof FilterDrawer>[0]) {
  const phone = usePhone();
  const reduced = useReducedMotion() ?? false;
  const drag = useDragControls();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const escape = useRef(onEscape);
  const close = useRef(onClose);
  useEffect(() => {
    escape.current = onEscape;
    close.current = onClose;
  });

  // The page behind stays where it was: no scroll, and no jump where its scrollbar was.
  useEffect(() => {
    const body = document.body;
    const before = { overflow: body.style.overflow, paddingInlineEnd: body.style.paddingInlineEnd };
    const bar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (bar > 0) body.style.paddingInlineEnd = `${bar}px`;
    return () => {
      body.style.overflow = before.overflow;
      body.style.paddingInlineEnd = before.paddingInlineEnd;
    };
  }, []);

  // Focus in on open, back to the opener on close; Esc closes the innermost thing open.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current;
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (escape.current?.()) return;
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  /** Tab and Shift+Tab go round the drawer's own controls, never out to the page under it. */
  function trap(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && at <= 0) {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (!e.shiftKey && at === items.length - 1) {
      e.preventDefault();
      items[0].focus();
    }
  }

  function dragged(_: unknown, info: PanInfo) {
    const travel = panel.current?.offsetHeight ?? 600;
    if (info.offset.y > travel / 3 || info.velocity.y > 650) onClose();
  }

  const enter = reduced
    ? { opacity: 1 }
    : phone
      ? { y: 0 }
      : { x: 0 };
  const away = reduced
    ? { opacity: 0 }
    : phone
      ? { y: "100%" }
      : { x: `${100 * RTL_SIGN}%` };

  return (
    <>
      <motion.div
        key="scrim"
        aria-hidden="true"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
        className="fixed inset-0 z-[80] bg-deep/45 backdrop-blur-[3px]"
      />
      <motion.div
        key="panel"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trap}
        initial={away}
        animate={enter}
        exit={{ ...away, transition: { duration: seconds(MEDIUM), ease: EASE.exit } }}
        transition={reduced ? { duration: seconds(FAST) } : { type: "spring", visualDuration: seconds(SLOW), bounce: 0.16 }}
        drag={phone && !reduced ? "y" : false}
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.9 }}
        onDragEnd={dragged}
        className={`fixed z-[81] flex flex-col bg-surface shadow-float outline-none ${
          phone
            ? "inset-x-0 bottom-0 h-[92dvh] rounded-t-[28px]"
            : "inset-y-0 start-0 w-[min(30rem,94vw)] rounded-e-[28px] border-e border-line/60"
        }`}
      >
        {/* The header doubles as the sheet's grip on a phone: a finger pressed anywhere on it can pull the sheet
            down, while the body below scrolls as a list. */}
        <div
          onPointerDown={(e) => {
            // The close and «مسح الكل» buttons stay buttons: a press on them never starts the sheet's drag.
            if (phone && !reduced && !(e.target as HTMLElement).closest("button")) drag.start(e);
          }}
          className={`shrink-0 border-b border-line/70 ${phone ? "touch-none cursor-grab active:cursor-grabbing" : ""}`}
        >
          {phone && <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-line" />}
          <div className="flex items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3.5">
            <button
              type="button"
              onClick={onClose}
              aria-label={BOARD_DRAWER.close}
              title={BOARD_DRAWER.close}
              data-autofocus=""
              className="grid size-10 shrink-0 place-items-center rounded-full max-sm:size-11 text-ink-muted transition-[background-color,color,transform,scale] duration-(--duration-fast) hover:bg-ground hover:text-ink active:scale-90"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            <h2 id={titleId} className="flex-1 text-center text-[16px] font-extrabold tracking-tight">
              {words.title}
            </h2>
            <button
              type="button"
              onClick={onClear}
              disabled={!canClear}
              className="shrink-0 rounded-full px-3.5 py-2 max-sm:min-h-11 text-[13px] font-bold text-accent transition-[background-color,opacity,transform,scale] duration-(--duration-fast) enabled:hover:bg-accent-soft enabled:active:scale-95 disabled:text-ink-faint"
            >
              {words.clearAll}
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          {/* `layoutScroll`: the sliding highlights and the blocks that move measure themselves inside this scroll. */}
          <motion.div layoutScroll className="h-full overflow-y-auto overscroll-contain px-4 pb-10 pt-5 sm:px-6">
            {children}
          </motion.div>
          <AnimatePresence>{overlay}</AnimatePresence>
        </div>

        <div className="shrink-0 border-t border-line/70 bg-surface/90 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-6">
          <AnimatePresence initial={false}>{notice}</AnimatePresence>
          <ApplyButton count={showCount ? applyCount : 0} label={words.apply} disabled={applyDisabled} onApply={onApply} />
        </div>
      </motion.div>
    </>
  );
}

/** «عرض النتائج», with the count of what will be applied riding beside it and popping as it changes. */
function ApplyButton({ count, label, disabled, onApply }: { count: number; label: string; disabled: boolean; onApply: () => void }) {
  return (
    <button
      type="button"
      onClick={onApply}
      disabled={disabled}
      className="group relative flex h-13 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl bg-accent text-[15px] font-bold text-white shadow-lift transition-[transform,translate,scale,background-color,box-shadow] duration-(--duration-fast) enabled:hover:bg-accent-strong enabled:active:scale-[0.98] disabled:bg-line disabled:text-ink-faint disabled:shadow-none"
    >
      {/* A sheen across the button on hover: a gradient moved by transform, nothing repainted under it. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -start-1/2 w-1/2 -skew-x-12 bg-linear-to-l from-transparent via-white/25 to-transparent opacity-0 transition-[transform,translate,scale,opacity] duration-(--duration-slow) group-hover:translate-x-[-260%] group-hover:opacity-100 group-disabled:hidden"
      />
      {label}
      <AnimatePresence mode="popLayout" initial={false}>
        {count > 0 && (
          <motion.span
            key={count}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ duration: seconds(FAST), ease: EASE.pop }}
            className={`grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-[12px] font-extrabold tabular-nums ${
              disabled ? "text-ink-faint" : "text-accent"
            }`}
          >
            {count}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
