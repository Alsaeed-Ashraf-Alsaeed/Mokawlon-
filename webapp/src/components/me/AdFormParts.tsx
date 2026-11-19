// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { AdCard } from "@/components/AdCard";
import { TiltCard } from "@/components/ui/TiltCard";
import { AD_COVER, AD_INTRO } from "@/lib/models/adFormWords";
import type { AdCardView } from "@/lib/models/adCard";
import { DELIBERATE, EASE, FAST, MEDIUM, SPRING, seconds } from "@/lib/motion";
import { safeImageUrl } from "@/lib/safe";

/**
 * The sponsored-ad form's own pieces, from `sponsored_ad_form_page.dart`: the intro box (`_intro`), the banner a
 * refused send says why in (`_errorBanner` + `_say`), the live preview (`_preview`) and the cover picker
 * (`_coverPicker`). Each keeps its hooks to itself, so AdForm stays a form that runs as a plain function in its tests.
 */

/** `_intro()`: what a sponsored ad is, and that every one is reviewed first — above the first field. */
export function AdIntro() {
  return (
    <div className="rise-in flex items-start gap-3.5 rounded-[var(--radius-panel)] border border-warning/40 bg-warning/5 p-5 [--i:0]">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-2xl bg-warning/10 text-warning">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="animate-float-y">
          <path d="M3 11l18-5v12L3 14v-3z" />
          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block font-bold text-warning">{AD_INTRO.title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-warning">{AD_INTRO.body}</span>
      </span>
    </div>
  );
}

/**
 * `_errorBanner` at the top of the form, under the intro, and `_say`: every refused send brings it into view — said off
 * screen, under the visitor's pointer at the foot of the form, the press read as nothing happening. `said` counts the
 * refusals, so the same sentence said again still scrolls, and nudges once. Transform and opacity only; under reduced
 * motion it simply appears, and the scroll jumps.
 */
export function AdErrorBanner({ message, said }: { message: string | null; said: number }) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!message || !el) return;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    if (reduced || said <= 1) return;
    animate(el, { x: [0, -6, 6, -4, 4, 0] }, { duration: seconds(MEDIUM + FAST), ease: EASE.emphasized });
  }, [message, said, reduced]);
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          key="said"
          ref={box}
          role="alert"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm leading-relaxed text-danger"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7.5v5.5M12 16.5h.01" />
          </svg>
          <span className="min-w-0">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * `_preview()`: the home page's card itself, drawn live from the form — not a lookalike — so the crop, the clamped
 * title and the price are what the strip will show, while there is still time to change the photo. Inert, as the
 * app's AbsorbPointer: nothing on it opens. It leans toward a mouse (TiltCard), re-enters when the cover changes,
 * and a soft ring breathes over it each time the visitor stops typing, so the change is seen where it lands.
 */
export function AdPreview({ card }: { card: AdCardView }) {
  const reduced = useReducedMotion();
  const ring = useRef<HTMLSpanElement>(null);
  const drawn = useRef<string | null>(null);
  const face = [card.title, card.kindLabel, card.price, card.place, card.trades.join("،")].join("|");
  useEffect(() => {
    // The first drawing is not a change; every later one is, once the typing pauses.
    if (drawn.current === null) {
      drawn.current = face;
      return;
    }
    if (drawn.current === face || reduced) return;
    drawn.current = face;
    const pause = window.setTimeout(() => {
      if (ring.current) animate(ring.current, { opacity: [0, 1, 0] }, { duration: seconds(DELIBERATE), ease: "easeOut" });
    }, MEDIUM);
    return () => window.clearTimeout(pause);
  }, [face, reduced]);
  return (
    <TiltCard className="relative w-full max-w-sm rounded-[var(--radius-panel)]" max={4}>
      <ul inert className="grid">
        {/* Keyed by the cover: a new cover is a new card, which rises in with its crop. */}
        <AdCard key={card.coverImage ?? "no-cover"} ad={card} />
      </ul>
      <span
        ref={ring}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[var(--radius-panel)] opacity-0 ring-2 ring-accent/45 shadow-[0_0_0_6px_color-mix(in_srgb,var(--color-accent)_12%,transparent)]"
      />
    </TiltCard>
  );
}

/**
 * `_coverPicker()`: once the ad holds more than one photo, a row of thumbnails under the preview; a press on one makes
 * it the cover, which glides to the front (a spring on transform; none under reduced motion) while the preview above
 * redraws with its crop. The cover is marked «الغلاف» and takes no press; nothing takes one while the form sends.
 */
export function CoverPicker({
  photos,
  disabled,
  onPromote,
}: {
  photos: readonly { url: string }[];
  disabled: boolean;
  onPromote: (index: number) => void;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="mt-5">
      <p id="ad-cover-hint" className="text-xs text-ink-faint">{AD_COVER.hint}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {photos.map((p, i) => {
          const cover = i === 0;
          return (
            <motion.li key={p.url} layout={!reduced} transition={SPRING.snappy} className="shrink-0">
              <button
                type="button"
                disabled={disabled || cover}
                aria-pressed={cover}
                aria-label={AD_COVER.badge}
                aria-describedby="ad-cover-hint"
                onClick={() => onPromote(i)}
                className={`relative block size-14 overflow-hidden rounded-[10px] bg-tint transition-[box-shadow,transform,translate,scale] duration-fast ease-[var(--ease-emphasized)] enabled:hover:-translate-y-0.5 enabled:active:scale-95 disabled:cursor-default ${
                  cover ? "ring-2 ring-accent" : "ring-1 ring-line enabled:hover:ring-accent/50"
                }`}
              >
                <Image src={safeImageUrl(p.url)} alt="" width={112} height={112} className="size-full object-cover" />
                {cover && (
                  <span className="absolute inset-x-0 bottom-0 bg-accent py-px text-center text-[9px] font-bold text-white">
                    {AD_COVER.badge}
                  </span>
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
