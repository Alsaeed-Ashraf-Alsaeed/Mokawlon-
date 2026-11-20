// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, SLOW, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";
import { MAP_WORDS } from "@/lib/models/boardWords";
import type { PropertyPin } from "@/lib/data/propertyPins";
import { CloseIcon, ZoomInIcon } from "@/components/boards/icons";
import { TAP_BAND } from "@/components/boards/tapBand";
import { PinRow } from "./PinRow";

/**
 * The listings under a tap, as a sheet (the app's `_showSheet`): a dot with no card opens its own listing
 * («إعلان في هذا الموقع»), a cluster the listings it holds («N إعلانات في هذه المنطقة»), with «تكبير» to bring the camera
 * onto them. Rendered while open, under the caller's `<AnimatePresence>`; Esc and the dimmed map close it.
 */
export function MapListSheet({
  pins,
  cluster,
  onClose,
  onZoom,
  onOpen,
}: {
  pins: PropertyPin[];
  /** A cluster's listings: the title counts them, and «تكبير» is offered. */
  cluster: boolean;
  onClose: () => void;
  onZoom: () => void;
  onOpen: (pin: PropertyPin) => void;
}) {
  const mounted = useHydrated();
  const reduced = useReducedMotion() ?? false;
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  if (!mounted) return null;
  return createPortal(
    <MotionConfig reducedMotion="user">
      <motion.div
        aria-hidden="true"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: seconds(FAST) }}
        className="fixed inset-0 z-[80] bg-deep/35"
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={cluster ? MAP_WORDS.cluster(pins.length) : MAP_WORDS.onePin}
        tabIndex={-1}
        initial={reduced ? { opacity: 0 } : { y: "100%" }}
        animate={reduced ? { opacity: 1 } : { y: 0 }}
        exit={reduced ? { opacity: 0 } : { y: "100%", transition: { duration: seconds(MEDIUM), ease: EASE.exit } }}
        transition={reduced ? { duration: seconds(FAST) } : { type: "spring", visualDuration: seconds(SLOW), bounce: 0.14 }}
        className="fixed inset-x-0 bottom-0 z-[81] mx-auto flex max-h-[70dvh] w-full max-w-xl flex-col rounded-t-[28px] bg-surface shadow-float outline-none sm:bottom-6 sm:rounded-[28px]"
      >
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-line sm:hidden" />
        <div className="flex items-center gap-2 px-5 pb-2 pt-3.5">
          <h2 className="flex-1 text-[16px] font-extrabold">
            {cluster ? MAP_WORDS.cluster(pins.length) : MAP_WORDS.onePin}
          </h2>
          {cluster && (
            <button
              type="button"
              onClick={onZoom}
              className={`relative inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold text-accent transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-accent-soft active:scale-95 ${TAP_BAND}`}
            >
              <ZoomInIcon size={17} />
              {MAP_WORDS.zoomIn}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="grid size-9 place-items-center rounded-full text-ink-muted transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-ground active:scale-90 max-sm:size-11"
          >
            <CloseIcon size={17} />
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
          {pins.map((p, i) => (
            <li key={p.id} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
              <PinRow pin={p} onOpen={() => onOpen(p)} />
            </li>
          ))}
        </ul>
      </motion.div>
    </MotionConfig>,
    document.body,
  );
}
