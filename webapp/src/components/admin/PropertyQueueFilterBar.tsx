// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckIcon, CloseIcon, SearchIcon, SortIcon, TuneIcon } from "@/components/boards/icons";
import { EASE, FAST, SLOW, seconds } from "@/lib/motion";
import {
  PROPERTY_QUEUE_SORTS, QUEUE_FILTER_COPY as COPY, QUEUE_SORT_LABEL, Q_MAX, narrows, sheetCount, type PropertyQueueFilter,
  type PropertyQueueSort,
} from "@/lib/models/propertyQueueFilter";

/**
 * The bar over «قيد المراجعة» (the app's PropertyQueueFilterBar): the search box, «تصفية» with the count of the sheet's
 * narrowings, the sort menu, and «مسح التصفية» while anything narrows. It holds no question of its own: `filter` is the
 * page's, `text` is what the box holds, and every change goes back through onSearch, onFilters, onSort and onClear. The
 * search is asked when it is submitted (Enter, or «×» which clears it), never on a keystroke — one read per intent.
 */
export function PropertyQueueFilterBar({
  filter,
  text,
  onText,
  onSearch,
  onFilters,
  onSort,
  onClear,
  opening = false,
}: {
  filter: PropertyQueueFilter;
  text: string;
  onText: (text: string) => void;
  onSearch: (text: string) => void;
  onFilters: () => void;
  onSort: (sort: PropertyQueueSort) => void;
  onClear: () => void;
  /** The places catalogue the sheet maps its place by is being read: the button waits, once. */
  opening?: boolean;
}) {
  const count = sheetCount(filter);
  return (
    <div data-queue-bar="" className="mb-5 flex flex-col gap-2.5">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(text);
        }}
        className="group relative flex h-12 min-w-0 items-center rounded-full border border-line bg-surface ps-11 pe-2 transition-[border-color,box-shadow] duration-(--duration-fast) focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10 hover:border-accent/40"
      >
        <span className="pointer-events-none absolute start-4 text-ink-faint transition-colors duration-(--duration-fast) group-focus-within:text-accent">
          <SearchIcon size={19} />
        </span>
        <input
          data-queue-search=""
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={Q_MAX}
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={COPY.searchHint}
          aria-label={COPY.searchHint}
          className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-faint [&::-webkit-search-cancel-button]:hidden"
        />
        <AnimatePresence initial={false}>
          {text !== "" && (
            <motion.button
              key="clear-search"
              type="button"
              data-queue-search-clear=""
              title={COPY.searchClear}
              aria-label={COPY.searchClear}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ duration: seconds(FAST), ease: EASE.pop }}
              onClick={() => {
                onText("");
                onSearch("");
              }}
              className="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-ground active:scale-90"
            >
              <CloseIcon size={16} />
            </motion.button>
          )}
        </AnimatePresence>
      </form>

      {/* `relative`: on a phone the sort menu is placed against this row (see SortMenu), so it can never leave it. */}
      <div data-queue-actions="" className="relative flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-queue-filters=""
          aria-haspopup="dialog"
          aria-busy={opening || undefined}
          onClick={onFilters}
          className={`group inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4.5 text-[13.5px] font-bold transition-[background-color,border-color,color,transform,scale] duration-(--duration-fast) active:scale-95 ${
            count > 0
              ? "border-accent bg-accent-soft text-accent"
              : "border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
          }`}
        >
          <span className="text-accent transition-transform duration-(--duration-medium) group-hover:rotate-90">
            {opening ? (
              <span aria-hidden="true" className="block size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
            ) : (
              <TuneIcon size={18} />
            )}
          </span>
          <span>{count > 0 ? `${COPY.filters} (${count})` : COPY.filters}</span>
        </button>

        <SortMenu sort={filter.sort} onSort={onSort} />

        <AnimatePresence initial={false}>
          {narrows(filter) && (
            <motion.button
              key="clear"
              type="button"
              data-queue-clear=""
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: seconds(FAST), ease: EASE.enter }}
              onClick={onClear}
              className="ms-auto inline-flex h-11 items-center rounded-full px-3.5 text-[13px] font-bold text-accent transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-accent-soft active:scale-95"
            >
              {COPY.clear}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * «ترتيب: الأقدم أولاً» and the nine orders (the app's `PopupMenuButton`): the one in force marked, a pick asks at once,
 * Escape or a press outside closes it and asks nothing. The button says the order's name, as the app's does.
 *
 * WHERE THE MENU SITS (round 16 Q's review, LATER 8): the menu is 18rem wide, and the button it opens from starts well in from the
 * row's start edge (after «تصفية»), so a menu hung from the button's own start edge reached about 40 px past the other edge of a
 * 375 px screen. Below `sm` the menu is therefore placed against the ROW (`data-queue-actions`, which is `relative`): its start
 * edge is the row's start edge, and its width is `min(18rem, 100%)` of the row, so it is never wider than the row nor outside
 * it, on any phone, in either direction (logical `start-0`, no left or right). Its top is left `auto`, which is the place it
 * would have had in the button's own flow: directly under the button, whichever line of the row the button is on. From `sm` the
 * row has the room: the page's gutter there is `sm:px-8` (Container), so the narrowest row is 640 less 64 = 576 px, and the button
 * starts under 200 px in («تصفية (n)» and the gap are about 130), so 200 + the menu's 18rem = 288 is 488 of 576. The menu then hangs
 * from the button itself (`sm:relative` on the wrapper) at `sm:w-72`.
 */
function SortMenu({ sort, onSort }: { sort: PropertyQueueSort; onSort: (sort: PropertyQueueSort) => void }) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="min-w-0 sm:relative">
      <button
        type="button"
        data-queue-sort=""
        title={COPY.sort}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-accent transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-accent-soft active:scale-95"
      >
        <SortIcon size={18} />
        <span className="truncate">{`${COPY.sort}: ${QUEUE_SORT_LABEL[sort]}`}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={COPY.sort}
            className="absolute start-0 z-30 mt-[0.4rem] w-[min(18rem,100%)] sm:w-72 origin-top-right rounded-2xl border border-white/60 bg-surface/95 p-1.5 shadow-[var(--shadow-float)] backdrop-blur-md"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            transition={reduced ? { duration: seconds(FAST) } : { type: "spring", duration: seconds(SLOW), bounce: 0.2 }}
          >
            {PROPERTY_QUEUE_SORTS.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={s === sort}
                data-queue-sort-option={s}
                onClick={() => {
                  setOpen(false);
                  onSort(s);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[13.5px] transition-colors duration-(--duration-fast) hover:bg-accent-soft/70 ${
                  s === sort ? "font-bold text-accent" : "text-ink"
                }`}
              >
                <span className="grid size-5 shrink-0 place-items-center text-accent">{s === sort && <CheckIcon size={16} />}</span>
                {QUEUE_SORT_LABEL[s]}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
