// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Spinner } from "@/components/Busy";
import { morphAccepts, morphNext, type MorphEvent, type MorphState } from "./logic";

/**
 * A button that answers in place: its label gives way to a spinner while the
 * action runs, then to a drawn ✓ and its message («تم الحفظ»), and settles back.
 * A refusal shows its own short line in the same place, and the page says why
 * (a toast, a field's error) as it does today.
 *
 * The four faces are stacked in one grid cell, so the button is as wide as the
 * widest of them from the first paint: nothing beside it moves when it morphs.
 * Each face is opacity and transform only. While it is busy or showing ✓ it is
 * `aria-disabled` rather than `disabled`, so keyboard focus stays on it, and a
 * second press is not a second action (`morphAccepts`). A live region says each
 * state once.
 *
 * `showBusyLabel` puts the busy words on the button beside the spinner, as the
 * app's buttons say «جارٍ الإرسال…» or «جارٍ رفع الصور…»; the busy face is in
 * the same cell, so the button is as wide as those words from the first paint
 * and nothing moves when they appear. Without it the face is the spinner alone
 * and the words are only read out.
 */
export function MorphButton({
  state,
  children,
  busyLabel,
  doneLabel,
  errorLabel,
  showBusyLabel = false,
  variant = "primary",
  className = "",
  onClick,
  type = "button",
  disabled,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  state: MorphState;
  /** The label at rest. */
  children: ReactNode;
  /** Read out while busy; the face is the spinner, and these words beside it with `showBusyLabel`. «جارٍ الحفظ…». */
  busyLabel?: string;
  /** Show `busyLabel` on the button beside the spinner, as the app does; by default it is only read out. */
  showBusyLabel?: boolean;
  /** Beside the ✓: «تم الحفظ», «تم الإرسال». */
  doneLabel: string;
  /** In place of the label after a refusal; the label itself when omitted. */
  errorLabel?: string;
  variant?: "primary" | "outline" | "quiet";
}) {
  const live = state === "busy" ? (busyLabel ?? "") : state === "done" ? doneLabel : state === "error" ? (errorLabel ?? "") : "";
  const face = "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,transform,translate,scale] duration-medium ease-[var(--ease-glide)]";
  const off = "pointer-events-none opacity-0";
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      data-state={state}
      aria-disabled={state !== "idle" ? true : undefined}
      aria-busy={state === "busy" ? true : undefined}
      onClick={(e) => {
        if (!morphAccepts(state)) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={`btn btn-${variant} relative overflow-hidden ${state === "done" ? "shadow-glow" : ""} ${className}`}
    >
      <span className="grid">
        <span className={`${face} ${state === "idle" ? "" : `${off} ${state === "error" ? "" : "-translate-y-3"}`}`}>{children}</span>
        <span aria-hidden="true" className={`${face} ${state === "busy" ? "" : `${off} translate-y-3`}`}>
          <Spinner className="size-[1.1em]" />
          {showBusyLabel && busyLabel}
        </span>
        <span aria-hidden="true" className={`${face} ${state === "done" ? "" : `${off} scale-90`}`}>
          {/* Always drawn, so the cell keeps the ✓'s width at rest too; it draws itself in when the face arrives. */}
          <svg className={state === "done" ? "check-draw" : undefined} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12.5 4.5 4.5L19 7" />
          </svg>
          {doneLabel}
        </span>
        {errorLabel && (
          <span aria-hidden="true" className={`${face} ${state === "error" ? "" : off}`}>
            {errorLabel}
          </span>
        )}
      </span>
      <span className="sr-only" aria-live="polite">
        {live}
      </span>
    </button>
  );
}

/** How long the ✓ (or the refusal's line) stays before the label returns. */
export const MORPH_HOLD = 1600;

/**
 * The state for a `MorphButton`, around an async action: `run` starts it only
 * from rest, shows ✓ when it resolves and the refusal when it throws (and
 * rethrows nothing: it answers `false`), then settles after {@link MORPH_HOLD}.
 * A button that unmounts mid-action is left alone.
 */
export function useMorphAction<A extends unknown[]>(
  action: (...args: A) => Promise<unknown>,
  { hold = MORPH_HOLD }: { hold?: number } = {},
) {
  const [state, setState] = useState<MorphState>("idle");
  const current = useRef<MorphState>("idle");
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const send = useCallback((event: MorphEvent) => {
    current.current = morphNext(current.current, event);
    if (alive.current) setState(current.current);
  }, []);

  const run = useCallback(
    async (...args: A): Promise<boolean> => {
      if (!morphAccepts(current.current)) return false;
      send("start");
      let ok = false;
      try {
        await action(...args);
        ok = true;
      } catch {
        ok = false;
      }
      if (!alive.current) return ok;
      send(ok ? "succeed" : "fail");
      timer.current = setTimeout(() => send("settle"), hold);
      return ok;
    },
    [action, hold, send],
  );

  const reset = useCallback(() => send("reset"), [send]);
  return [state, run, reset] as const;
}
