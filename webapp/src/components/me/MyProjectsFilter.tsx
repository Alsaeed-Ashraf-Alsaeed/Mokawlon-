// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  MY_PROJECTS_FILTERS, NO_SEARCH_RESULTS, SEARCH_CLEAR, SEARCH_HINT, filterMatches, projectMatchesQuery,
  type MyProjectsFilter as Filter,
} from "@/lib/models/myProject";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { TAP_BAND } from "@/components/tapBand";

/**
 * «مشاريعي»'s filters and search, the app's (`_filterChips` with «الكل» for one's own posts, its default, and
 * `_searchField`, «ابحث في المشاريع المحمّلة»): over the page already drawn, so neither reads anything. The cards are the
 * server's; each says whether it is open and what it is searched by (`data-open`, `data-search`), and this hides the ones
 * that do not match rather than drawing them again.
 */
export function MyProjectsFilter({ children }: { children: React.ReactNode }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [none, setNone] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const cards = list.current?.querySelectorAll<HTMLElement>("[data-project]") ?? [];
    let shown = 0;
    cards.forEach((card) => {
      const keep = filterMatches(filter, card.dataset.open === "1") && projectMatchesQuery(card.dataset.search ?? "", query);
      card.hidden = !keep;
      if (keep) shown += 1;
    });
    setNone(cards.length > 0 && shown === 0);
  }, [filter, query, children]);

  return (
    <div>
      <div className="sticky top-[calc(var(--header-h)+0.5rem)] z-20 mb-5 flex flex-col gap-3 rounded-2xl border border-line/60 bg-surface/80 p-2 shadow-sm backdrop-blur-md sm:flex-row sm:items-center">
        {/* Each filter answers a 44px finger with its 31.5px pill unchanged (TAP_BAND, 6.25px past each edge). The row
            scrolls sideways, and a scrolling box clips what leaves it and scrolls what overflows it, so the row holds the
            bands in 8px of its own above and below the pills, and gives those 16px back (-my-2): the bar keeps its height. */}
        <div role="radiogroup" aria-label="تصفية المشاريع" className="-my-2 flex shrink-0 gap-1 overflow-x-auto py-2">
          {MY_PROJECTS_FILTERS.map((f) => {
            const on = f.value === filter;
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFilter(f.value)}
                className={`${TAP_BAND} rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors duration-fast ${on ? "text-white" : "text-ink-muted hover:text-ink"}`}
              >
                {on && (
                  <motion.span
                    layoutId={reduced ? undefined : "myProjectsFilter"}
                    transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
                    className="absolute inset-0 -z-10 rounded-full bg-accent"
                  />
                )}
                {f.label}
              </button>
            );
          })}
        </div>
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">{SEARCH_HINT}</span>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute start-3 text-accent">
            <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={SEARCH_HINT}
            className="w-full rounded-xl border border-line bg-card py-2 ps-9 pe-9 text-[13px] text-ink outline-none max-sm:min-h-11 transition-[border-color,box-shadow] duration-fast placeholder:text-ink-faint focus:border-accent/50 focus:shadow-[0_0_0_3px_rgba(48,101,67,0.12)] [&::-webkit-search-cancel-button]:hidden"
          />
          {/* «مسح البحث» keeps its 24px circle and answers a 44px finger: a band 10px past each edge, inside the search box's
              44px on a phone. The button is placed already (`absolute`), so the band is laid out against it; `relative` too
              would undo that placement (Tailwind writes `relative` after `absolute`). */}
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={SEARCH_CLEAR}
              title={SEARCH_CLEAR}
              className="absolute end-2 grid size-6 place-items-center rounded-full text-ink-faint before:absolute before:-inset-2.5 before:content-[''] transition-colors duration-fast hover:bg-ground hover:text-ink"
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          )}
        </label>
      </div>
      <div ref={list}>{children}</div>
      {none && (
        <p role="status" className="rounded-panel border border-dashed border-line px-6 py-10 text-center text-ink-muted">
          {NO_SEARCH_RESULTS}
        </p>
      )}
    </div>
  );
}
