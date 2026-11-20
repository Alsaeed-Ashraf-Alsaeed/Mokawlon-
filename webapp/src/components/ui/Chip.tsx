// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { ReactNode } from "react";

/**
 * A toggle chip: one of several filters that can each be on. Pressed, it fills
 * with the brand green and a ✓ grows in at its reading edge; the label slides
 * over to make room — all transform and opacity, from a fixed width reserved by
 * the ✓'s slot, so the row beside it never reflows. Unpressed, the label leans
 * 4px into that slot, toward the reading start: right in this right-to-left
 * document, left in a left-to-right one. `aria-pressed` says its
 * state; for one choice out of several use `Tabs`.
 */
export function Chip({
  pressed,
  onPressedChange,
  children,
  count,
  disabled,
  className = "",
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  children: ReactNode;
  count?: number;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onPressedChange(!pressed)}
      className={`focus-ring group/chip relative inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-[''] font-semibold transition-[background-color,border-color,color,box-shadow,transform,scale] duration-fast active:scale-[0.97] disabled:opacity-50 ${
        pressed
          ? "border-transparent bg-accent text-white shadow-glow"
          : "border-line bg-surface text-ink-muted hover:border-accent/45 hover:text-accent"
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`grid size-4 place-items-center transition-[opacity,transform,scale] duration-medium ease-[var(--ease-spring)] ${
          pressed ? "scale-100 opacity-100" : "scale-50 opacity-0"
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7" />
        </svg>
      </span>
      <span className={`transition-transform duration-medium ease-[var(--ease-glide)] ${pressed ? "" : "ltr:-translate-x-1 rtl:translate-x-1"}`}>{children}</span>
      {count !== undefined && (
        <span className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums leading-5 ${pressed ? "bg-white/20" : "bg-ink/[0.06]"}`}>
          {count.toLocaleString("en-US")}
        </span>
      )}
    </button>
  );
}
