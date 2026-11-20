// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { MEDIUM, seconds } from "@/lib/motion";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useBoard } from "./BoardScope";
import { TAP_BAND } from "./tapBand";
import { CloseIcon, FilterOffIcon, ListIcon, MapIcon, SearchIcon } from "./icons";

/**
 * The smaller pieces of a board's top: the offer tabs, the search box, the list/map switch, and the way out of an
 * empty answer. Each goes through the board's scope, so the cards below know a new answer is on its way.
 */

const spring = { type: "spring", visualDuration: seconds(MEDIUM), bounce: 0.18 } as const;

/** A plain left click, which the board takes over; anything else (a new tab, a modifier) is the browser's. */
const plainClick = (e: React.MouseEvent) =>
  !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);

/**
 * The offer tabs — the board's primary tab, a page each with its own canonical, so real links a crawler follows —
 * with one underline that slides to the tab chosen. The other filters ride along, as the app's tab keeps them.
 */
export function BoardTabs({ label, tabs }: { label: string; tabs: { key: string; label: string; href: string; active: boolean }[] }) {
  const { navigate } = useBoard();
  const id = useId();
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line/70 pt-6 [scrollbar-width:none]">
      {tabs.map((tab) => (
        <a
          key={tab.key}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          onClick={(e) => {
            if (!plainClick(e)) return;
            e.preventDefault();
            if (!tab.active) navigate(tab.href);
          }}
          className={`relative shrink-0 rounded-t-2xl px-5 py-3 text-[15px] font-semibold transition-colors duration-(--duration-fast) ${
            tab.active ? "text-accent" : "text-ink-muted hover:bg-ground hover:text-ink"
          }`}
        >
          {tab.label}
          {tab.active && (
            <motion.span
              layoutId={`${id}-tab`}
              transition={spring}
              aria-hidden="true"
              className="absolute inset-x-3 -bottom-px h-[3px] rounded-t-full bg-accent"
            />
          )}
        </a>
      ))}
    </nav>
  );
}

/** The board's search box: the words narrow the cards in hand (the app's own narrowing, on the phone). */
export function SearchBox({ placeholder }: { placeholder: string }) {
  const { query, setQuery } = useBoard();
  return (
    <label className="group relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-line bg-surface ps-11 pe-2 transition-[border-color,box-shadow] duration-(--duration-fast) focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10 hover:border-accent/40">
      <span className="pointer-events-none absolute start-4 text-ink-faint transition-colors duration-(--duration-fast) group-focus-within:text-accent">
        <SearchIcon size={18} />
      </span>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        type="search"
        className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {query !== "" && (
        <button
          type="button"
          onClick={() => setQuery("")}
          aria-label="مسح"
          className={`relative grid size-8 shrink-0 place-items-center rounded-full text-ink-muted ${TAP_BAND} transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-ground active:scale-90`}
        >
          <CloseIcon size={15} />
        </button>
      )}
    </label>
  );
}

/** The board's two views, stated rather than hidden: «قائمة» here, «خريطة» a link away (the app's switch). */
export function ViewSwitch({ list, map, mapHref }: { list: string; map: string; mapHref: string }) {
  return (
    <div className="flex shrink-0 items-center rounded-full bg-tint/45 p-1">
      <span
        aria-current="page"
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-bold text-accent shadow-soft"
      >
        <ListIcon size={16} />
        {list}
      </span>
      <Link
        href={mapHref}
        spinner={false}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold text-ink-muted transition-colors duration-(--duration-fast) hover:text-accent"
      >
        <MapIcon size={16} />
        {map}
      </Link>
    </div>
  );
}

/**
 * «مسح الفلاتر والبحث»: the search box emptied and, when something narrows the board, every filter lifted — the
 * order kept (it narrows nothing, and the reader chose it).
 */
export function ClearFiltersAndSearch({ label, clearedHref }: { label: string; clearedHref: string | null }) {
  const { navigate, setQuery } = useBoard();
  return (
    <button
      type="button"
      onClick={() => {
        setQuery("");
        if (clearedHref) navigate(clearedHref);
      }}
      className="btn btn-outline"
    >
      <FilterOffIcon size={18} />
      {label}
    </button>
  );
}

/** The empty answer: the app's words for why, and its way out when the filters or the search are why. */
export function BoardEmpty({
  emptyTab,
  noMatch,
  clearLabel,
  narrows,
  clearedHref,
  action,
}: {
  emptyTab: string;
  noMatch: string;
  clearLabel: string;
  /** Whether a filter narrows the board (the order alone does not). */
  narrows: boolean;
  clearedHref: string;
  action?: React.ReactNode;
}) {
  const { query } = useBoard();
  const filtered = narrows || query.trim() !== "";
  return (
    <div className="rise-in mx-auto flex max-w-lg flex-col items-center rounded-panel border border-dashed border-line px-6 py-14 text-center">
      <span aria-hidden="true" className="grid size-16 place-items-center rounded-3xl bg-accent-soft text-accent">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M9 21v-6h6v6" />
        </svg>
      </span>
      <p className="mt-5 text-[17px] font-bold leading-relaxed text-ink">{filtered ? noMatch : emptyTab}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {filtered && <ClearFiltersAndSearch label={clearLabel} clearedHref={narrows ? clearedHref : null} />}
        {!filtered && action}
      </div>
    </div>
  );
}
