// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, SPRING, seconds, staggerDelay } from "@/lib/motion";
import {
  PROJECT_FAMILIES,
  PROJECT_FAMILY_HINT,
  PROJECT_FAMILY_LABEL,
  type ProjectFamily,
} from "@/lib/generated/projectSchema";
import { TYPE_STEP } from "@/lib/models/requestTypeStep";

/**
 * The pieces of the project form's first step (the app's request_form_page.dart, 572830dd): «ابحث عن الخدمة», the six
 * family tiles with what is inside each, and the choice cards — a service, or a contract's scope — each a name with the
 * line under it. Drawn by RequestForm; the words are TYPE_STEP's and the catalogue's.
 *
 * The look is the site's own (BRIEF «A fantastic 2026 website»): the tiles' green fill slides from the tile left to the
 * tile picked (a shared layout, spring), a card's dot grows in, the cards of a family come in staggered — transform and
 * opacity only, and none of it when the visitor asks for reduced motion.
 */

/** A question's label and, under it, its hint (the app's `_label(text, hint)`). */
export function StepLabel({ label, hint, className = "" }: { label: string; hint?: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-sm font-bold text-ink-muted">{label}</p>
      {hint && <p className="mt-0.5 text-sm leading-relaxed text-ink-faint">{hint}</p>}
    </div>
  );
}

/** «ابحث عن الخدمة»: every offered service of every family, matched as the app's search matches. An Enter here searches;
 *  it never sends the form round it. */
export function TypeSearch({
  value,
  onChange,
  disabled,
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  disabled: boolean;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-faint"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </svg>
      <input
        type="search"
        enterKeyHint="search"
        aria-label={TYPE_STEP.search}
        placeholder={TYPE_STEP.search}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        className="min-h-12 w-full rounded-2xl border border-line bg-surface ps-11 pe-12 text-sm shadow-soft outline-none transition-[border-color,box-shadow] duration-fast placeholder:text-ink-faint hover:border-accent/50 focus:border-accent focus:shadow-[0_0_0_4px_var(--color-accent-soft)] [&::-webkit-search-cancel-button]:hidden"
      />
      <AnimatePresence initial={false}>
        {value && (
          <motion.button
            key="clear"
            type="button"
            aria-label="مسح البحث"
            disabled={disabled}
            onClick={() => onChange("")}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="absolute end-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-faint transition-colors duration-fast hover:bg-tint hover:text-accent"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The six families, two to a row on a phone as the app draws them, three on a wider screen; each its name and what is
 *  inside it. One is always picked: a tile only changes which services are drawn under it. */
export function FamilyTiles({
  family,
  onPick,
  disabled,
  className = "",
}: {
  family: ProjectFamily;
  onPick: (f: ProjectFamily) => void;
  disabled: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const group = useId();
  return (
    <div role="radiogroup" aria-label="المجال" className={`grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 ${className}`}>
      {PROJECT_FAMILIES.map((f) => {
        const on = f === family;
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            data-family={f}
            onClick={() => onPick(f)}
            className={`group relative isolate flex min-h-11 flex-col items-center justify-center rounded-2xl border px-2 py-3 text-center transition-[border-color,transform,box-shadow] duration-fast active:scale-[0.98] ${
              on ? "border-accent shadow-soft" : "border-line bg-surface hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-soft"
            }`}
          >
            {on && (
              <motion.span
                aria-hidden
                layoutId={`${group}-fill`}
                transition={reduced ? { duration: 0 } : SPRING.snappy}
                className="absolute inset-0 -z-10 rounded-[inherit] bg-accent"
              />
            )}
            <span className={`text-sm font-semibold transition-colors duration-fast ${on ? "text-white" : "text-ink"}`}>
              {PROJECT_FAMILY_LABEL[f]}
            </span>
            <span
              data-hint=""
              className={`mt-1 text-xs leading-relaxed transition-colors duration-fast ${on ? "text-white/85" : "text-ink-faint"}`}
            >
              {PROJECT_FAMILY_HINT[f]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface ChoiceCardItem {
  key: string;
  label: string;
  hint: string;
}

/**
 * One choice of several, each a card with its name and, under it, what it covers (the app's `_typeCard` and the scope's
 * rows): a radio dot that fills when picked, the card tinted. [listKey] names the list drawn (a family, a query): a new
 * one comes in staggered.
 */
export function ChoiceCards({
  items,
  picked,
  onPick,
  disabled,
  label,
  listKey,
  empty,
  columns = true,
}: {
  items: readonly ChoiceCardItem[];
  picked: string;
  onPick: (key: string) => void;
  disabled: boolean;
  label: string;
  listKey: string;
  /** Said in the list's place when it holds nothing. */
  empty?: ReactNode;
  /** Two to a row from `sm` up (the services); one, for a short list (the scopes). */
  columns?: boolean;
}) {
  const reduced = useReducedMotion();
  if (items.length === 0 && empty) {
    return (
      <motion.p
        key={`empty-${listKey}`}
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: seconds(FAST), ease: EASE.enter }}
        className="py-2 text-sm leading-relaxed text-ink-faint"
      >
        {empty}
      </motion.p>
    );
  }
  return (
    <ul role="radiogroup" aria-label={label} key={listKey} className={`grid gap-2 ${columns ? "sm:grid-cols-2" : ""}`}>
      {items.map((item, i) => {
        const on = item.key === picked;
        return (
          <motion.li
            key={item.key}
            className="flex"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter, delay: reduced ? 0 : seconds(staggerDelay(i)) }}
          >
            <button
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              data-choice={item.key}
              onClick={() => onPick(item.key)}
              className={`flex min-h-11 w-full items-start gap-3 rounded-2xl border px-4 py-3 text-start transition-[border-color,background-color,transform,box-shadow] duration-fast active:scale-[0.99] ${
                on ? "border-accent bg-tint shadow-soft" : "border-line bg-surface hover:border-accent/50 hover:shadow-soft"
              }`}
            >
              <span
                aria-hidden
                className={`mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-2 transition-colors duration-fast ${
                  on ? "border-accent" : "border-ink-faint/60"
                }`}
              >
                <span
                  className={`size-2 rounded-full bg-accent transition-transform duration-fast ease-pop ${
                    on ? "scale-100" : "scale-0"
                  }`}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{item.label}</span>
                <span data-hint="" className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
                  {item.hint}
                </span>
              </span>
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}
