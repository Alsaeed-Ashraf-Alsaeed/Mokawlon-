// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useAnimate, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, SPRING, seconds } from "@/lib/motion";
import { useMediaQuery, WIDE } from "@/components/ui/useMedia";
import type { PhotoChange, ProfileDraft } from "./profileEngine";

/** The fields of «ملفي» a save sends as they stand (the engine's draft without the account, the photo's change and the role):
 *  what the form is compared with to know whether anything is unsaved. A field the save gains is one this must compare. */
export type SavedFields = Omit<ProfileDraft, "phone" | "photo" | "contractor">;

/** Whether the form differs from what was last saved (or read), field by field. The trades in the order chosen: the save
 *  sends them in that order (apiProfileEngine), so a new order is a change. */
export function fieldsChanged(now: SavedFields, saved: SavedFields): boolean {
  return (
    now.name !== saved.name ||
    now.location !== saved.location ||
    now.aboutMe !== saved.aboutMe ||
    now.hourlyRate !== saved.hourlyRate ||
    now.isAvailable !== saved.isAvailable ||
    now.imageUrl !== saved.imageUrl ||
    now.services.length !== saved.services.length ||
    now.services.some((s, i) => s !== saved.services[i])
  );
}

/** Whether a change is unsaved: a field, or a photo picked or removed that no save has sent yet. */
export function formUnsaved(now: SavedFields, saved: SavedFields, photo: PhotoChange["kind"]): boolean {
  return fieldsChanged(now, saved) || photo !== "kept";
}

/**
 * Whether the save rises to the foot of a phone's screen: while the form holds a change not yet saved (a field, or a photo
 * picked or removed), while a save is out, and for the moment after one lands, so its «تم الحفظ» is read where the button
 * was pressed before the bar goes back into the page.
 */
export function saveLifted({ unsaved, busy, holding }: { unsaved: boolean; busy: boolean; holding: boolean }): boolean {
  return unsaved || busy || holding;
}

/** Whether «تم الحفظ» is said: after a save landed, and only while the form still shows what it saved. A change made after it (a
 *  field typed, a photo picked or removed) is not saved, and the bar that rises for it must not say it is (A15, seen in a real
 *  browser at 390, 20 Nov 2026: the stuck bar rose for a new change still saying «تم الحفظ»). */
export function savedShown({ saved, unsaved }: { saved: boolean; unsaved: boolean }): boolean {
  return saved && !unsaved;
}

/** The bar's face: in its place in the page («rest»), stuck to the foot of the screen in glass («up»), or sliding off it («away»). */
export type SaveBarFace = "rest" | "up" | "away";

/** Only a phone's bar sticks (`wide` is Tailwind's `sm` and up), and only while its own place is below the screen. */
export function saveBarFace({ lifted, below, wide, leaving }: { lifted: boolean; below: boolean; wide: boolean; leaving: boolean }): SaveBarFace {
  if (wide) return "rest";
  if (leaving) return "away";
  return lifted && below ? "up" : "rest";
}

/** Where a stuck bar stands: clear of the foot of the screen, and of the phone's own bar (the home indicator) when it has one. */
export const SAVE_BAR_STICKS = "max-sm:sticky max-sm:bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]";

/**
 * «ملفي»'s save, kept in reach on a phone (the lead's call on A-NEXT 27, 19 Nov 2026): the page runs to some 4,800px at
 * 390 under a hundred trades, and the save stood under all of them. While the form holds a change not yet saved, the bar —
 * whatever the editor puts in it: the refusal's line, «تم الحفظ», the save button, each as it was — sticks to the foot of
 * the screen, an island of V's glass (GlassBar's, turned to the bottom edge) that rises in on the spring for sheets and,
 * once the change is saved and its «تم الحفظ» read, slides off and goes back to its place under the form. Scrolled down to
 * its place it lies flat in the page, as GlassBar does at rest. On a wider screen it never sticks.
 *
 * Whether its place is below the screen is read by an IntersectionObserver on a one-pixel marker under it, as GlassBar
 * reads its own: nothing runs per frame. Only transform and opacity move; under reduced motion the rise and the slide are a
 * fade of {@link FAST} (motion.ts's rule for every spring), and globals.css stills the glass's own fade.
 *
 * The bar and its marker are children of the form's column, whose gap (`gap-5`) the marker takes back.
 */
export function ProfileSaveBar({ lifted, children }: { lifted: boolean; children: ReactNode }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();
  const wide = useMediaQuery(WIDE);
  const [below, setBelow] = useState(false);
  // Sliding off the foot of the screen after a save, stuck until it is gone; rising into it as a change is made.
  const [leaving, setLeaving] = useState(false);
  const [entering, setEntering] = useState(false);
  // A change of `lifted` while the bar's place is below a phone's screen is seen: it arrives or leaves there.
  const [was, setWas] = useState(lifted);
  if (was !== lifted) {
    setWas(lifted);
    const seen = below && !wide;
    setLeaving(!lifted && seen);
    setEntering(lifted && seen);
  }

  useEffect(() => {
    const el = marker.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setBelow(!entry.isIntersecting && entry.boundingClientRect.top > (entry.rootBounds?.bottom ?? window.innerHeight)),
      { rootMargin: "0px 0px -20px 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Before the page is painted: an arrival's first frame is its own, never the bar whole for a frame before it rises.
  useLayoutEffect(() => {
    const el = scope.current;
    if (!el || (!leaving && !entering)) return;
    const travel = el.offsetHeight + 48;
    if (entering) el.style.opacity = "0";
    const run = leaving
      ? animate(el, reduce ? { opacity: 0 } : { y: travel, opacity: 0 }, { duration: seconds(reduce ? FAST : MEDIUM), ease: [...EASE.exit] })
      : animate(el, reduce ? { opacity: [0, 1] } : { y: [travel, 0], opacity: [0, 1] }, reduce ? { duration: seconds(FAST) } : SPRING.sheet);
    let live = true;
    run.then(() => {
      if (!live) return;
      if (leaving) setLeaving(false);
      else setEntering(false);
    });
    return () => {
      live = false;
      run.stop();
    };
  }, [leaving, entering, reduce, animate, scope]);

  // Gone from the foot of the screen and back in its place: what the slide left on it is taken off before the page is
  // painted, so the bar there is whole (an arrival starts from its own first frame instead).
  useLayoutEffect(() => {
    const el = scope.current;
    if (!el || leaving || entering) return;
    el.style.transform = "";
    el.style.opacity = "";
  }, [leaving, entering, scope]);

  const face = saveBarFace({ lifted, below, wide, leaving });
  return (
    <>
      <div
        ref={scope}
        data-save-bar={face}
        className={`relative z-30 ${lifted || leaving ? SAVE_BAR_STICKS : ""} ${leaving ? "pointer-events-none" : ""}`}
      >
        <span
          aria-hidden="true"
          className={`glass pointer-events-none absolute -inset-x-2 -inset-y-2.5 rounded-[var(--radius-island)] transition-[opacity,scale] duration-medium ease-[var(--ease-glide)] sm:hidden ${
            face === "rest" ? "scale-[0.985] opacity-0" : "scale-100 opacity-100"
          }`}
        />
        <div className="relative flex flex-col gap-3">{children}</div>
      </div>
      <span ref={marker} aria-hidden="true" className="-mt-5 block h-px" />
    </>
  );
}
