// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «تحقق الآن», and what came back (property_form_page.dart's `_checkRow`, fal_check_card.dart): the status line —
 * «لم يتم التحقق بعد», «جارٍ التحقق لدى الهيئة العامة للعقار…», the ✓ line in green, or the answer in red — beside the
 * button. The button morphs: its label, a spinner while REGA is asked, then a ✓ disc once the check fits, which the app
 * draws as no button at all (a check that fits is not asked again). The ✓ is for the number, type and city it was
 * checked for, so it goes the moment one of them changes — the parent decides `ok`. Transform and opacity only, and
 * still under prefers-reduced-motion.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { REGA_WORDS } from "@/lib/rega";

export function RegaCheckRow({
  name, ok, okText, busy, answer, disabled, onCheck,
}: {
  /** What the row checks, for its test hooks: `adLicence` or `fal`. */
  name: string;
  ok: boolean;
  okText: string;
  busy: boolean;
  answer: string | null;
  disabled: boolean;
  onCheck: () => void;
}) {
  const still = useReducedMotion() === true;
  const swap = still ? { duration: 0 } : { duration: seconds(FAST), ease: EASE.enter };
  const line = { initial: { opacity: 0, y: still ? 0 : 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: swap };
  const state = busy ? "busy" : ok ? "ok" : answer ? "answer" : "unchecked";
  return (
    <div className="mt-2 flex items-center gap-3" data-check={name} data-state={state}>
      <div className="min-w-0 flex-1" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {state === "busy" ? (
            <motion.p key="busy" {...line} className="text-xs leading-relaxed text-ink-muted">{REGA_WORDS.checking}</motion.p>
          ) : state === "ok" ? (
            <motion.p key="ok" {...line} className="flex items-start gap-1.5 text-xs font-semibold leading-relaxed text-emerald-800">
              <Tick className="mt-0.5 size-4 shrink-0" />
              <span>{okText}</span>
            </motion.p>
          ) : state === "answer" ? (
            <motion.p key={`answer:${answer}`} {...line} className="text-xs leading-relaxed text-red-700" role="alert">{answer}</motion.p>
          ) : (
            <motion.p key="unchecked" {...line} className="text-xs leading-relaxed text-ink-faint">{REGA_WORDS.unchecked}</motion.p>
          )}
        </AnimatePresence>
      </div>
      <motion.button
        type="button"
        layout={!still}
        transition={still ? { duration: 0 } : { duration: seconds(MEDIUM), ease: EASE.emphasized }}
        onClick={onCheck}
        disabled={disabled || busy || ok}
        aria-label={ok ? REGA_WORDS.adOk : undefined}
        whileTap={still || ok || busy ? undefined : { scale: 0.96 }}
        className={`relative grid h-10 shrink-0 place-items-center overflow-hidden text-sm font-bold text-white shadow-soft transition-colors duration-200 max-sm:h-11 ${
          ok
            ? "w-10 rounded-full bg-emerald-600 max-sm:w-11"
            : "min-w-28 rounded-xl bg-accent px-4 hover:bg-accent-strong disabled:opacity-80"
        }`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {busy ? (
            <motion.span key="spin" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={swap}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-5 animate-spin" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
                <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </motion.span>
          ) : ok ? (
            <motion.span
              key="tick"
              initial={{ opacity: 0, scale: still ? 1 : 0.4, rotate: still ? 0 : -30 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={still ? { duration: 0 } : { duration: seconds(MEDIUM), ease: EASE.pop }}
            >
              <Tick className="size-5" />
            </motion.span>
          ) : (
            <motion.span key="label" initial={{ opacity: 0, y: still ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={swap}>
              {REGA_WORDS.check}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}

function Tick({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={className} fill="currentColor">
      <path d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.4 0L3.3 9.7a1 1 0 111.4-1.4l3.8 3.8 6.8-6.8a1 1 0 011.4 0z" />
    </svg>
  );
}
