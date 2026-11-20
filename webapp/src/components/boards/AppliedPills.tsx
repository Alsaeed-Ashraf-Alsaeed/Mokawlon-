// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { FILTER_BAR } from "@/lib/models/boardWords";
import { CloseIcon, TuneIcon } from "./icons";
import { TAP_BAND } from "./tapBand";

/**
 * «الفلاتر» with the count of what narrows or orders the board — the one door to the drawer, on the list and on the
 * map alike — and the pills of what is applied (the app's `BoardFiltersButton` and `BoardAppliedTags`).
 *
 * A pill's label opens the drawer; its «×» lifts that one filter alone. «مسح الكل» ends the row once two or more are
 * applied. Nothing at all when nothing is applied. The map draws them solid, over its streets ([onMap]).
 *
 * The pills pop in and out and the rest slide over to close the gap (layout animations: transforms, on the
 * compositor); under `prefers-reduced-motion` they simply appear and go.
 */
export function FiltersButton({
  active,
  onClick,
  open,
  onMap = false,
  compact = false,
}: {
  active: number;
  onClick: () => void;
  open: boolean;
  onMap?: boolean;
  compact?: boolean;
}) {
  const on = active > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={on ? FILTER_BAR.filtersOn(active) : undefined}
      className={`group relative inline-flex shrink-0 items-center gap-2 rounded-full border font-bold ${TAP_BAND} transition-[background-color,border-color,color,transform,scale,box-shadow] duration-(--duration-fast) active:scale-95 ${
        compact ? "h-9 px-3.5 text-[13px]" : "h-11 px-4.5 text-[14px]"
      } ${
        onMap
          ? `bg-white text-accent shadow-lift ${on ? "border-accent" : "border-line"}`
          : on
            ? "border-accent bg-accent-soft text-accent"
            : "border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
      }`}
    >
      <span className="text-accent transition-transform duration-(--duration-medium) group-hover:rotate-90">
        <TuneIcon size={compact ? 16 : 18} />
      </span>
      {FILTER_BAR.filters}
      <AnimatePresence mode="popLayout" initial={false}>
        {on && (
          <motion.span
            key={active}
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.3, opacity: 0 }}
            transition={{ duration: seconds(FAST), ease: EASE.pop }}
            className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-extrabold tabular-nums text-white"
          >
            {active}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export interface PillTag {
  id: string;
  label: string;
}

export function AppliedPills({
  tags,
  onOpen,
  onRemove,
  onClearAll,
  onMap = false,
}: {
  tags: PillTag[];
  onOpen: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onMap?: boolean;
}) {
  const face = onMap
    ? "border-accent/40 bg-white shadow-lift"
    : "border-accent/35 bg-accent-soft/80";
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <motion.ul
          layout
          layoutScroll={onMap}
          className={`flex min-w-0 items-center gap-2 ${
            onMap ? "overflow-x-auto py-2 [scrollbar-width:none]" : "flex-wrap gap-y-3.5"
          }`}
        >
          <AnimatePresence initial={false} mode="popLayout">
            {tags.map((tag) => (
              <motion.li
                key={tag.id}
                layout
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.7, transition: { duration: seconds(FAST), ease: EASE.exit } }}
                transition={{ type: "spring", visualDuration: seconds(MEDIUM), bounce: 0.28 }}
                className={`flex shrink-0 items-center rounded-full border text-accent ${face}`}
              >
                <button
                  type="button"
                  onClick={onOpen}
                  className={`relative max-w-[16rem] rounded-full py-1.5 ps-3.5 pe-1 text-[12.5px] font-semibold ${TAP_BAND}`}
                >
                  <span className="block truncate">{tag.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(tag.id)}
                  aria-label={`مسح ${tag.label}`}
                  className={`relative me-1 grid size-7 place-items-center rounded-full ${TAP_BAND} transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-white active:scale-90`}
                >
                  <CloseIcon size={14} />
                </button>
              </motion.li>
            ))}
            {tags.length > 1 && (
              <motion.li
                key="clear-all"
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: seconds(FAST) } }}
                className="shrink-0"
              >
                <button
                  type="button"
                  onClick={onClearAll}
                  className={`relative rounded-full px-3 py-1.5 text-[12.5px] font-bold text-accent ${TAP_BAND} transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-accent-soft active:scale-95 ${
                    onMap ? `border ${face}` : ""
                  }`}
                >
                  {FILTER_BAR.clearAll}
                </button>
              </motion.li>
            )}
          </AnimatePresence>
        </motion.ul>
      </LayoutGroup>
    </MotionConfig>
  );
}
