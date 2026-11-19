// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The contractor's bar on a project's public page (design F's `_quoteBarView`; the owner, 16 Nov 2026: the quote button
 * stays on the screen wherever the reader has scrolled to). The app pins it to the screen's foot; the site pins it under
 * its header as a glass bar (V's GlassBar), which is where a website keeps what must stay in reach.
 *
 * What it holds is the offer form (`children`, the page's own inline OfferForm), which reads the contractor's quote ONCE
 * and draws its standing, or its door, itself. The bar writes only its own words beside it (`barWords`): the budget on a
 * project that takes offers, or the lock line on one that takes none, and nothing while the form says a quote is filed
 * or its read failed. It learns which from what the form tells (`hearStanding`): no read of its own.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { GlassBar } from "@/components/ui/GlassBar";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { PROJECT_PAGE, QUOTE_BAR, barWords, type BarStanding } from "@/lib/models/projectPage";
import { hearStanding, standingKey, standingOf } from "./barStanding";

const NONE = (): BarStanding => "none";

export function ContractorBar({
  at, open, completed, price, children,
}: {
  /** The project's address as the offer form inside is handed it: the key its word is told under. */
  at: { customerPhone: string; serviceDate: string };
  /** The project takes offers. */
  open: boolean;
  completed: boolean;
  /** The budget in words, null where none was stated. */
  price: string | null;
  children?: ReactNode;
}) {
  const key = standingKey(at);
  const standing = useSyncExternalStore(hearStanding, () => standingOf(key), NONE);
  const words = barWords(standing, { open, completed, price });
  const reduce = useReducedMotion();
  const move = reduce ? 0 : 6;

  return (
    <GlassBar innerClassName="py-2">
      <div
        data-contractor-bar={words?.kind ?? standing}
        className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[var(--radius-island)] border border-card-edge bg-card px-4 py-3 shadow-soft transition-[background-color,border-color,box-shadow] duration-medium ease-[var(--ease-glide)] group-data-[stuck]/bar:border-transparent group-data-[stuck]/bar:bg-transparent group-data-[stuck]/bar:shadow-none sm:px-5"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {words && (
            <motion.div
              key={words.kind}
              // Below sm the words take their own row over the button, so a budget is never cut to «من …000».
              className="min-w-0 basis-full sm:basis-0 sm:flex-1"
              initial={{ opacity: 0, y: move }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -move }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.glide }}
            >
              {words.kind === "budget" ? (
                <>
                  <p className="text-xs text-ink-faint">{QUOTE_BAR.budget}</p>
                  <p className={`truncate text-base font-extrabold tabular-nums ${words.price ? "text-accent" : "text-ink-muted"}`}>
                    {words.price ?? PROJECT_PAGE.noBudget}
                  </p>
                </>
              ) : (
                <p className="flex items-center gap-2 text-sm text-ink-muted">
                  <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-ink-faint" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
                  </svg>
                  {words.line}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <div className={words ? "flex w-full shrink-0 justify-end sm:w-auto" : "flex min-w-0 flex-1"}>{children}</div>
      </div>
    </GlassBar>
  );
}
