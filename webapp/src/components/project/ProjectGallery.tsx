// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * The top of a project's page in design F (the app's `_hero`): the project's photos one at a time, crossfading as the
 * reader moves through them — by swipe, by the arrows, by the arrow keys — darkened at the foot where the page writes
 * its words (`children`, drawn on the server). A project with no photo of either kind draws the same words on the
 * app's green, so it never opens on an empty frame (the owner, 18 Nov 2026).
 *
 * A tap on the photo opens it at full size (PhotoViewer: the app's `SitePhotoViewer.open(context, urls: photos,
 * initialIndex: i)`); a swipe moves through them and opens nothing.
 *
 * Only the photo on show is in the page, through Next's image sizes for the width it is drawn at; the first is the
 * page's largest paint and is fetched first. Transform and opacity only; with reduced motion, a cut. Named for the
 * lead to swap in worker V's primitives at integration.
 */
import { useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, SLOW, seconds } from "@/lib/motion";
import { photoCount } from "@/lib/models/projectPage";
import { PhotoViewer, swipeStep } from "./PhotoViewer";

/** The tap that opens the photo at full size: a press that did not travel (a swipe opens nothing). */
export const isTap = (dx: number): boolean => Math.abs(dx) <= 8;

const ROUND =
  "pointer-events-auto grid size-11 place-items-center rounded-full bg-white/85 text-ink shadow-soft backdrop-blur-md transition-transform duration-fast hover:scale-105 active:scale-95";

export function ProjectGallery({ photos, alt, children }: { photos: string[]; alt: string; children: React.ReactNode }) {
  const [at, setAt] = useState(0);
  const [from, setFrom] = useState<number | null>(null);
  // The photo open at full size; null while none is.
  const [viewing, setViewing] = useState<number | null>(null);
  // Whether the press that ends in a click travelled: a swipe's click opens nothing.
  const swiped = useRef(false);
  const reduce = useReducedMotion();
  const n = photos.length;
  if (n === 0) {
    return (
      <div data-project-top="green" className="relative isolate overflow-hidden rounded-3xl bg-accent px-5 pb-6 pt-16 text-white shadow-lift sm:px-8 sm:pb-8">
        <div aria-hidden className="absolute -end-24 -top-24 size-72 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="absolute -bottom-28 -start-16 size-64 rounded-full bg-black/10 blur-2xl" />
        <div className="relative">{children}</div>
      </div>
    );
  }
  const i = Math.min(at, n - 1);
  // Right to left: the next photo lies to the left, so a finger moving right brings it, as the app's PageView does.
  const go = (step: number) => setAt((k) => (Math.min(k, n - 1) + step + n) % n);
  return (
    <div
      data-project-top="photos"
      className="relative isolate aspect-[4/3] touch-pan-y select-none overflow-hidden rounded-3xl bg-tint shadow-lift sm:aspect-[16/9]"
      onPointerDown={(e) => setFrom(e.clientX)}
      onPointerUp={(e) => {
        if (from === null) return;
        const dx = e.clientX - from;
        setFrom(null);
        swiped.current = !isTap(dx);
        const step = swipeStep(dx);
        if (n > 1 && step !== 0) go(step);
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
          <button
            type="button"
            data-photo-open
            aria-label="عرض الصورة"
            className="absolute inset-0 cursor-zoom-in"
            onClick={() => {
              if (swiped.current) return;
              setViewing(i);
            }}
          >
            <Image
              src={photos[i]}
              alt={alt}
              fill
              priority={i === 0}
              sizes="(min-width: 1280px) 1200px, 100vw"
              className="object-cover"
              draggable={false}
            />
          </button>
        </motion.div>
      </AnimatePresence>
      <PhotoViewer photos={photos} alt={alt} start={viewing} onClose={() => setViewing(null)} />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent from-30% to-black/80" />
      {n > 1 && (
        <>
          {/* On a phone the arrows sit together in the top corner, clear of the words over the photo's lower half and of
              the owner's actions in the other corner; from sm, at the middle of each side. */}
          <div className="pointer-events-none absolute start-3 top-3 flex gap-2 sm:inset-x-3 sm:top-1/2 sm:-translate-y-1/2 sm:justify-between">
            <button type="button" aria-label="الصورة السابقة" className={ROUND} onClick={() => go(-1)}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
                <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button type="button" aria-label="الصورة التالية" className={ROUND} onClick={() => go(1)}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
                <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-4 flex items-center justify-center gap-1.5" aria-hidden>
            {photos.map((p, k) => (
              <span
                key={`${p}:${k}`}
                className={`h-1.5 rounded-full bg-white transition-[width,opacity] duration-medium ${k === i ? "w-5 opacity-100" : "w-1.5 opacity-60"}`}
              />
            ))}
          </div>
          {/* At the page's end corner (left, in Arabic), clear of the price written at the start: the number alone reads
              left to right, never the box, whose `end` a `dir="ltr"` turned to the right, under the price. */}
          <span
            data-photo-count
            className="absolute bottom-4 end-4 rounded-full bg-black/45 px-3 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-sm"
          >
            <bdi dir="ltr">{photoCount(i, n)}</bdi>
          </span>
        </>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 px-5 pb-5 pt-16 text-white sm:px-8 sm:pb-7">{children}</div>
    </div>
  );
}
