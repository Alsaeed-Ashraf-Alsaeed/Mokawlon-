// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * A project's photos at full size, over black: the app's SitePhotoViewer (site_photos.dart), opened from the top of the
 * project's page on the photo tapped (`SitePhotoViewer.open(context, urls: photos, initialIndex: i)`). One photo at a
 * time and the whole of it — contained, never cropped: the screen exists so a crack or a junction box can be examined —
 * moved through by swipe, by the arrows and the arrow keys, «2 / 5» at its foot when there are more (position first,
 * read right to left, as the app's is), closed at its top start. A double click looks closer, at the point clicked
 * (the app's InteractiveViewer); a pinch is the browser's own.
 *
 * A modal (V's useModal): the page behind does not scroll, focus is held inside, Escape closes, and focus goes back to
 * the photo. It fades in as the app's route does; transform and opacity only, and a cut under reduced motion. Only the
 * photo on show is fetched, at the screen's width (Next's image sizes): the size the viewer asks for, never past it.
 */
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useModal } from "@/components/ui/useModal";
import { useHydrated } from "@/lib/useHydrated";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

/** The viewer's counter, the app's `'${_index + 1} / ${widget.urls.length}'`. */
export const viewerCount = (at: number, n: number): string => `${at + 1} / ${n}`;

/** Where a swipe goes, right to left: a finger moving right brings the next photo, as the app's PageView does; a short
 *  move is a tap, not a swipe. */
export const swipeStep = (dx: number): -1 | 0 | 1 => (Math.abs(dx) <= 40 ? 0 : dx > 0 ? 1 : -1);

const ROUND =
  "grid size-11 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-transform duration-fast hover:scale-105 active:scale-95";

export function PhotoViewer({ photos, alt, start, onClose }: {
  photos: string[];
  alt: string;
  /** The photo it opens on; null while it is closed. */
  start: number | null;
  onClose: () => void;
}) {
  const mounted = useHydrated();
  const panel = useRef<HTMLDivElement>(null);
  const open = start !== null && photos.length > 0;
  useModal(open, onClose, panel);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && <ViewerFrame key="viewer" panel={panel} photos={photos} alt={alt} start={start} onClose={onClose} />}
    </AnimatePresence>,
    document.body,
  );
}

/** The viewer itself, drawn while it is open (exported for its test). */
export function ViewerFrame({ panel, photos, alt, start, onClose }: {
  panel: React.RefObject<HTMLDivElement | null>;
  photos: string[];
  alt: string;
  start: number;
  onClose: () => void;
}) {
  const n = photos.length;
  const reduce = !!useReducedMotion();
  const [at, setAt] = useState(Math.min(Math.max(start, 0), n - 1));
  const [from, setFrom] = useState<number | null>(null);
  // Looking closer: the point clicked, in the photo's own fractions; null at the whole photo.
  const [closer, setCloser] = useState<{ x: number; y: number } | null>(null);
  const go = (step: number) => {
    setCloser(null);
    setAt((k) => (k + step + n) % n);
  };

  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: seconds(FAST) } }}
      transition={{ duration: reduce ? 0 : seconds(MEDIUM), ease: EASE.enter }}
      className="fixed inset-0 z-[90] touch-pan-y touch-pinch-zoom select-none bg-black outline-none"
      onPointerDown={(e) => setFrom(e.clientX)}
      onPointerUp={(e) => {
        if (from === null) return;
        const step = swipeStep(e.clientX - from);
        setFrom(null);
        if (n > 1 && closer === null && step !== 0) go(step);
      }}
      onKeyDown={(e) => {
        if (n < 2) return;
        if (e.key === "ArrowLeft") go(1);
        if (e.key === "ArrowRight") go(-1);
      }}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={at}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : seconds(MEDIUM), ease: EASE.enter }}
        >
          <motion.div
            className="absolute inset-0"
            onDoubleClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setCloser((c) => (c ? null : { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }));
            }}
            animate={{ scale: closer ? 2 : 1 }}
            style={{ transformOrigin: closer ? `${closer.x * 100}% ${closer.y * 100}%` : "50% 50%" }}
            transition={{ duration: reduce ? 0 : seconds(MEDIUM), ease: EASE.emphasized }}
          >
            {/* Over black: the site gives every image a mint placeholder while it loads (globals.css), which a contained
                photo kept in the bands around it, above and below a landscape photo on a phone. */}
            <Image src={photos[at]} alt={alt} fill sizes="100vw" className="object-contain bg-transparent" draggable={false} />
          </motion.div>
        </motion.div>
      </AnimatePresence>

      {/* Over the photo in its own scrim, so it is found over a bright photo and a dark one alike. */}
      <button type="button" aria-label="إغلاق" onClick={onClose} className={`absolute start-3 top-3 ${ROUND}`}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
        </svg>
      </button>

      {n > 1 && (
        <>
          <div className="pointer-events-none absolute inset-x-3 top-1/2 hidden -translate-y-1/2 justify-between sm:flex">
            <button type="button" aria-label="الصورة السابقة" className={`pointer-events-auto ${ROUND}`} onClick={() => go(-1)}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
                <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button type="button" aria-label="الصورة التالية" className={`pointer-events-auto ${ROUND}`} onClick={() => go(1)}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
                <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <p data-viewer-count className="absolute inset-x-0 bottom-5 flex justify-center">
            <span className="rounded-full bg-black/55 px-3 py-1.5 text-xs tabular-nums text-white">{viewerCount(at, n)}</span>
          </p>
        </>
      )}
    </motion.div>
  );
}
