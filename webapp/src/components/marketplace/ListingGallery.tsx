// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * A good's photos, as the app's listing page shows them (`_gallery`): one at a time, the reader moving through them by
 * swipe, by the arrows or by the arrow keys, with «2 / 5» in the corner. A website adds the row of small photos under
 * it, each a way to its photo, the one on show ringed.
 *
 * Only the photo on show is in the page at its full width (Next's image sizes for the column it fills); the row asks
 * for the small size its 80px square needs, never the original. The first photo is the page's largest paint and is
 * fetched first. Transform and opacity only; with reduced motion, a cut. The no-photo case is the page's, not this.
 */
import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, SLOW, seconds } from "@/lib/motion";

const ROUND =
  "grid size-11 place-items-center rounded-full bg-white/85 text-ink shadow-soft backdrop-blur-md transition-transform duration-fast hover:scale-105 active:scale-95";

/** The app's counter, «2 / 5»: the photo on show, of how many. */
export const photoCounter = (at: number, of: number) => `${at + 1} / ${of}`;

export function ListingGallery({ photos, alt }: { photos: string[]; alt: string }) {
  const [at, setAt] = useState(0);
  const [from, setFrom] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const n = photos.length;
  const i = Math.min(at, n - 1);
  // Right to left: the next photo lies to the left, so a finger moving right brings it, as the app's PageView does.
  const go = (step: number) => setAt((k) => (Math.min(k, n - 1) + step + n) % n);

  return (
    <div className="grid gap-3">
      <div
        data-listing-gallery
        className="relative isolate aspect-[4/3] touch-pan-y select-none overflow-hidden rounded-[var(--radius-hero)] bg-tint shadow-overlay"
        onPointerDown={(e) => setFrom(e.clientX)}
        onPointerUp={(e) => {
          if (from === null || n < 2) return;
          const dx = e.clientX - from;
          setFrom(null);
          if (Math.abs(dx) > 40) go(dx > 0 ? 1 : -1);
        }}
        onKeyDown={(e) => {
          if (n < 2) return;
          if (e.key === "ArrowLeft") go(1);
          if (e.key === "ArrowRight") go(-1);
        }}
        tabIndex={n > 1 ? 0 : undefined}
        aria-roledescription={n > 1 ? "carousel" : undefined}
      >
        <AnimatePresence initial={false}>
          <motion.div
            key={i}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : seconds(SLOW), ease: EASE.enter }}
          >
            <Image
              src={photos[i]}
              alt={i === 0 ? alt : ""}
              fill
              priority={i === 0}
              sizes="(min-width: 1024px) 58vw, 100vw"
              className="object-cover"
              draggable={false}
            />
          </motion.div>
        </AnimatePresence>
        {n > 1 && (
          <>
            <div className="pointer-events-none absolute inset-x-3 top-1/2 flex -translate-y-1/2 justify-between">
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
            <span
              data-photo-count
              dir="ltr"
              aria-live="polite"
              className="absolute bottom-4 end-4 rounded-full bg-black/55 px-3 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-sm"
            >
              {photoCounter(i, n)}
            </span>
          </>
        )}
      </div>

      {/* Room on every side for the chosen thumbnail's ring and offset and for a hover's lift, which the row's scroll box
          would otherwise clip; the negative margin keeps the thumbnails on the gallery's edges. */}
      {n > 1 && (
        <ul className="-m-1 flex gap-2.5 overflow-x-auto p-1 pb-2 [scrollbar-width:thin]">
          {photos.map((src, k) => (
            <li key={`${src}:${k}`} className="rise-in shrink-0" style={{ "--i": k } as React.CSSProperties}>
              <button
                type="button"
                aria-label={`الصورة ${photoCounter(k, n)}`}
                aria-current={k === i ? "true" : undefined}
                onClick={() => setAt(k)}
                className={`relative block size-20 overflow-hidden rounded-2xl bg-tint shadow-soft transition-[transform,translate,opacity] duration-fast ease-[var(--ease-emphasized)] hover:-translate-y-0.5 ${
                  k === i ? "opacity-100 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "opacity-70 hover:opacity-100"
                }`}
              >
                <Image src={src} alt="" fill sizes="80px" className="object-cover" draggable={false} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
