// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SPRING } from "@/lib/motion";
import { AppLink } from "@/components/nav/AppLink";
import { rovingIndex } from "./logic";

/**
 * A row of tabs — or of filter chips — with one indicator that slides to the
 * chosen item on the `snappy` spring, instead of each item lighting up on its
 * own. One thing moving reads as one choice changing.
 *
 * Two kinds, by what the items carry:
 *
 *  * **buttons** (no `href`): a `tablist`. The chosen tab is the one stop in
 *    the tab order; the arrows move along the row in reading order (ArrowLeft
 *    is "next" in this document, `rovingIndex`), Home and End jump to its ends,
 *    and `onChange` is told.
 *  * **links** (every item has an `href`): a `nav` of links, the chosen one
 *    `aria-current="page"` — a board's filter that lives in the URL, so it
 *    survives a reload and a crawler reads it.
 *
 * The indicator is a shared-layout element: a transform, no layout animation of
 * the row. Under reduced motion it moves without travelling.
 *
 * On a phone each tab is 44px tall at least, for a finger (from sm 36px, the
 * underline's 40px, as drawn), its label kept in the middle by its own flex box.
 */
export interface TabItem<K extends string = string> {
  key: K;
  label: ReactNode;
  /** A small figure beside the label (a filter's count). */
  count?: number;
  href?: string;
  disabled?: boolean;
}

export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
  variant = "pill",
  className = "",
}: {
  items: TabItem<K>[];
  value: K;
  onChange?: (key: K) => void;
  /** What the row chooses between, for a screen reader: «نوع العرض». */
  label: string;
  /** `pill`: a filled capsule on a tinted track. `underline`: a rule under the label. */
  variant?: "pill" | "underline";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const group = useId();
  const refs = useRef<Array<HTMLElement | null>>([]);
  const links = items.length > 0 && items.every((i) => i.href);
  const pill = variant === "pill";

  const onKey = (e: KeyboardEvent<HTMLElement>, index: number) => {
    if (links) return;
    const rtl = (e.currentTarget.closest("[dir]")?.getAttribute("dir") ?? "rtl") === "rtl";
    const to = rovingIndex(index, e.key, items.length, rtl);
    if (to === null) return;
    e.preventDefault();
    refs.current[to]?.focus();
    onChange?.(items[to].key);
  };

  const track = pill
    ? "inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-ground p-1 [scrollbar-width:none] shadow-[inset_0_0_0_1px_rgba(16,40,27,0.06)]"
    : "flex max-w-full gap-1 overflow-x-auto border-b border-line/70 [scrollbar-width:none]";

  const body = items.map((item, i) => {
    const selected = item.key === value;
    const content = (
      <>
        {selected && (
          <motion.span
            layoutId={`tab-indicator-${group}`}
            aria-hidden="true"
            transition={reduced ? { duration: 0 } : SPRING.snappy}
            className={pill ? "absolute inset-0 rounded-full bg-accent shadow-glow" : "absolute inset-x-2 -bottom-px h-[2.5px] rounded-full bg-accent"}
          />
        )}
        <span className="relative z-10 inline-flex items-center gap-1.5">
          {item.label}
          {item.count !== undefined && (
            <span
              className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold tabular-nums leading-5 transition-colors duration-fast ${
                selected ? (pill ? "bg-white/20 text-white" : "bg-accent-soft text-accent") : "bg-ink/[0.06] text-ink-muted"
              }`}
            >
              {item.count.toLocaleString("en-US")}
            </span>
          )}
        </span>
      </>
    );
    const cls = `focus-ring relative inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold max-sm:min-h-11 transition-colors duration-fast disabled:opacity-50 ${
      selected ? (pill ? "text-white" : "text-accent") : "text-ink-muted hover:text-ink"
    } ${pill ? "" : "rounded-b-none pb-3"}`;
    return item.href ? (
      <AppLink
        key={item.key}
        href={item.href}
        spinner={false}
        aria-current={selected ? "page" : undefined}
        className={cls}
      >
        {content}
      </AppLink>
    ) : (
      <button
        key={item.key}
        ref={(el) => {
          refs.current[i] = el;
        }}
        type="button"
        role="tab"
        aria-selected={selected}
        tabIndex={selected ? 0 : -1}
        disabled={item.disabled}
        onClick={() => onChange?.(item.key)}
        onKeyDown={(e) => onKey(e, i)}
        className={cls}
      >
        {content}
      </button>
    );
  });

  return links ? (
    <nav aria-label={label} className={`${track} ${className}`}>
      {body}
    </nav>
  ) : (
    <div role="tablist" aria-label={label} className={`${track} ${className}`}>
      {body}
    </div>
  );
}
