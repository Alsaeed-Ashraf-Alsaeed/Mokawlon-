// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The property form's five steps, as property_form_page.dart walks them (`_stepTitles`, `_stepHeader`, `_navBar`): a
 * bar of five segments that fills as the steps go by, «الخطوة n من 5 — …», and «السابق» / «التالي» with the send on the
 * last step. On the web the panels slide along the reading direction (the site's page transition: forward arrives from
 * the left in this right-to-left site, back from the right) and fade, on transform and opacity only, and not at all for
 * a visitor who asked for reduced motion.
 *
 * Every panel stays mounted, the ones not shown `hidden`: what is typed in one step lives while another is shown, and a
 * map in a hidden panel is told to measure itself again when its panel comes back (Mapbox watches the window).
 */
import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { DELIBERATE, EASE, MEDIUM, PAGE_TRAVEL, RTL_SIGN, SLOW } from "@/lib/motion";

/** `_stepTitles`, word for word. */
export const STEP_TITLES = ["النوع والعرض", "الموقع", "المواصفات", "السعر والصور", "الترخيص والإرسال"] as const;
export const LAST_STEP = STEP_TITLES.length - 1;

/** `_stepHeader`'s line. */
export const stepLine = (step: number) => `الخطوة ${step + 1} من ${STEP_TITLES.length} — ${STEP_TITLES[step]}`;

const bezier = (p: readonly number[]) => `cubic-bezier(${p.join(", ")})`;

/** The bar of five and the line under it; a segment fills from the reading side (scaleX, never width). */
export function StepProgress({ step }: { step: number }) {
  return (
    <div className="sticky top-[calc(var(--header-h)+0.5rem)] z-30 -mx-1 rounded-2xl border border-line/60 bg-surface/80 px-4 pb-3 pt-4 backdrop-blur-md supports-[backdrop-filter]:bg-surface/65">
      <div className="flex gap-1.5" aria-hidden="true">
        {STEP_TITLES.map((t, i) => (
          <span key={t} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-line">
            <span
              className="absolute inset-0 origin-right rounded-full bg-gradient-to-l from-accent to-accent/70 transition-transform ease-emphasized"
              style={{ transform: `scaleX(${i <= step ? 1 : 0})`, transitionDuration: `${SLOW}ms` }}
            />
          </span>
        ))}
      </div>
      <h2 className="mt-3 text-sm font-bold text-ink-muted" aria-live="polite">
        {stepLine(step)}
      </h2>
    </div>
  );
}

/**
 * One step's panel. Shown, it slides in from the side the visitor is travelling towards; hidden, it keeps everything in
 * it mounted.
 */
export function StepPanel({ index, step, travel, children }: { index: number; step: number; travel: 1 | -1; children: ReactNode }) {
  const active = index === step;
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const shownBefore = useRef(active);
  useEffect(() => {
    const was = shownBefore.current;
    shownBefore.current = active;
    if (!active || was) return;
    const el = ref.current;
    // A map drawn while its panel was hidden measured nothing: Mapbox resizes on the window's word.
    const frame = window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    if (el && !reduce && typeof el.animate === "function") {
      const from = PAGE_TRAVEL * (travel === 1 ? -RTL_SIGN : RTL_SIGN);
      el.animate(
        [{ transform: `translateX(${from}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
        { duration: travel === 1 ? SLOW : MEDIUM, easing: bezier(travel === 1 ? EASE.emphasized : EASE.enter) },
      );
    }
    return () => window.cancelAnimationFrame(frame);
  }, [active, travel, reduce]);
  return (
    <section ref={ref} hidden={!active} aria-label={STEP_TITLES[index]} className="card mt-4 p-6 sm:p-7">
      {children}
    </section>
  );
}

/**
 * `_navBar`: «السابق» from the second step, «التالي» until the last, and there the send, which turns into a spinner
 * while it goes. Sticky at the foot of the screen, glassy over the form behind it.
 */
export function StepNav({ step, busy, sendLabel, onBack, onNext }: {
  step: number; busy: boolean; sendLabel: string; onBack: () => void; onNext: () => void;
}) {
  const last = step === LAST_STEP;
  return (
    <div className="sticky bottom-0 z-10 -mx-1 mt-5 flex gap-3 rounded-2xl border border-line/60 bg-surface/80 p-3 backdrop-blur-md supports-[backdrop-filter]:bg-surface/65">
      {step > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className="btn flex-1 border border-line bg-surface text-ink-muted transition-[transform,scale,color,border-color] duration-fast hover:border-accent/50 hover:text-accent active:scale-[0.97] disabled:opacity-60"
        >
          السابق
        </button>
      )}
      {last ? (
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="btn btn-primary relative flex-[2] overflow-hidden transition-[transform,scale,box-shadow] duration-fast active:scale-[0.98] disabled:opacity-80"
        >
          <span className="inline-flex items-center gap-2">
            {busy && (
              <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            )}
            {sendLabel}
          </span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onNext}
          className="btn btn-primary group flex-[2] transition-[transform,scale,box-shadow] duration-fast active:scale-[0.98] disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-2">
            التالي
            <span
              aria-hidden="true"
              className="inline-block transition-transform ease-pop group-hover:-translate-x-1"
              style={{ transitionDuration: `${DELIBERATE / 2}ms` }}
            >
              ←
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
