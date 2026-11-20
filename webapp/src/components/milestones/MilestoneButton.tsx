// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A milestone step's button, which says what its step is doing: its words, then a spinner while the step is out, then a ✓ once
 * it landed — morphing in place, the words kept underneath so the button never changes width (transform and opacity only). The
 * app's FilledButton, OutlinedButton and TextButton on the milestones page and in the sheets, in the site's pill shape; red where
 * the app's are red (kMilestoneRed). While any step is out every button waits (`disabled`), as the app's `_busy` holds them.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import type { MilestoneActionTone } from "@/lib/models/projectMilestones";

/** What the button's step is doing: nothing yet, out, or landed. */
export type StepPhase = "idle" | "busy" | "done";

/** The app's red (kMilestoneRed), its amber that waits on the reader (kMilestoneAmberInk, kMilestoneAmberGround), and the
 *  done green of the page's dots. */
export const MILESTONE_RED = "#c62828";
export const MILESTONE_AMBER_INK = "#9a5b00";
export const MILESTONE_AMBER_GROUND = "#fff3d6";
export const MILESTONE_GREEN = "#2e7d32";

const TONES: Record<MilestoneActionTone, string> = {
  filled: "bg-accent text-white shadow-[0_1px_2px_rgba(16,40,27,0.18),0_8px_20px_rgba(48,101,67,0.22)] hover:bg-accent-strong",
  danger: "bg-[#c62828] text-white shadow-[0_1px_2px_rgba(16,40,27,0.18),0_8px_20px_rgba(198,40,40,0.22)] hover:bg-[#b71c1c]",
  outlined: "border-[1.5px] border-accent/45 text-accent hover:border-accent hover:bg-accent-soft",
  text: "text-accent hover:bg-accent-soft",
  dangerText: "text-[#c62828] hover:bg-[#c62828]/[0.07]",
};

export interface MilestoneButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  label: string;
  tone: MilestoneActionTone;
  phase?: StepPhase;
  /** A small mark before the words (the app's edit pencil). */
  icon?: ReactNode;
  /** Full width (a sheet's send). */
  block?: boolean;
  size?: "md" | "lg";
}

/** The spinner and the ✓, drawn in currentColor. */
function Spinner() {
  return (
    <svg viewBox="0 0 24 24" className="size-[1.15em] animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
function Check({ reduced }: { reduced: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[1.2em]" aria-hidden="true">
      <motion.path
        d="M5 12.5l4.2 4.2L19 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: reduced ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
      />
    </svg>
  );
}

export function MilestoneButton({
  label, tone, phase = "idle", icon, block = false, size = "md", className, disabled, type = "button", ...rest
}: MilestoneButtonProps) {
  const reduced = useReducedMotion() ?? false;
  const working = phase !== "idle";
  return (
    <button
      type={type}
      disabled={disabled || working}
      aria-busy={phase === "busy" || undefined}
      className={[
        "relative inline-flex max-w-full select-none items-center justify-center gap-1.5 rounded-full font-bold leading-tight",
        "transition-[transform,scale,background-color,border-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-emphasized)]",
        "active:scale-[0.97] disabled:cursor-not-allowed",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        size === "lg" ? "min-h-12 px-6 text-[0.95rem]" : "min-h-11 sm:min-h-10 px-4 text-sm",
        block ? "w-full" : "",
        TONES[tone],
        // Waiting on another step: faded, the words still readable. Its own step: full strength, its mark moving.
        disabled && !working ? "opacity-45 shadow-none" : "",
        className ?? "",
      ].join(" ")}
      // The whole label on hover, where a narrow card cuts it (a caller's own title wins).
      title={label}
      {...rest}
    >
      {/* One line, cut at its end where the pill cannot hold it (V13's audit: a long «قيّم …» with a company's full name wrapped
          inside the pill in RateInChat's 270px card); its words stay whole for a screen reader, and in the title. */}
      <span className={`inline-flex max-w-full items-center gap-1.5 transition-opacity duration-[var(--duration-fast)] ${working ? "opacity-0" : "opacity-100"}`}>
        {icon}
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <AnimatePresence initial={false}>
        {working && (
          <motion.span
            key={phase}
            className="absolute inset-0 grid place-items-center"
            initial={{ opacity: 0, scale: reduced ? 1 : 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: reduced ? 1 : 0.6 }}
            transition={{ duration: seconds(FAST), ease: EASE.pop }}
          >
            {phase === "busy" ? <Spinner /> : <Check reduced={reduced} />}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

/** The app's edit pencil (Icons.edit_outlined), small, before «تعديل». */
export function PencilMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
