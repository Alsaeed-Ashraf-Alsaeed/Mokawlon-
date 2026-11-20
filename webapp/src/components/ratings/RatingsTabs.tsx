// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { LayoutGroup, MotionConfig, motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { MEDIUM, seconds } from "@/lib/motion";

export interface RatingsTab {
  /** `all`, or the kind's wire name. */
  key: string;
  label: string;
  /** Where the tab goes; unused when the tabs are buttons (`onSelect`). */
  href?: string;
}

/** Which ends of a row that scrolls hide a tab: «start», «end», both, or none when the row fits. */
export type TabEdges = "none" | "start" | "end" | "both";

/**
 * The ends of the row that hide a tab, from where it is scrolled to. The page is right to left, so `scrollLeft` runs from 0
 * at the start (the right) to -(scrollWidth - clientWidth) at the end (the left); a pixel either way is rounding, not a tab.
 */
export function tabEdges(scrollLeft: number, scrollWidth: number, clientWidth: number): TabEdges {
  const hidden = scrollWidth - clientWidth;
  if (hidden <= 1) return "none";
  const gone = Math.abs(scrollLeft);
  const start = gone > 1;
  const end = gone < hidden - 1;
  return start && end ? "both" : start ? "start" : end ? "end" : "none";
}

/** Each tab answers a 44px finger on a phone (the pill grows to it; BRIEF's look pass, A15, 20 Nov 2026): at 390 the tabs stood
 *  32px tall. From `sm` up a pointer is precise and the row keeps its 32px. */
export const TAB_FLOOR = "max-sm:min-h-11";

const FADE = "2.5rem";
/** A fade over each end that hides a tab, so a row past the edge reads as one that scrolls (V10's note: at 390 «السلع (0)»
 *  stood 77px past the edge, cut, with nothing to say more lay there). Right to left: the start is the right edge. */
export const TAB_FADES: Record<TabEdges, string | undefined> = {
  none: undefined,
  start: `linear-gradient(to left, transparent, #000 ${FADE})`,
  end: `linear-gradient(to right, transparent, #000 ${FADE})`,
  both: `linear-gradient(to right, transparent, #000 ${FADE}, #000 calc(100% - ${FADE}), transparent)`,
};

/**
 * «الكل (N)» and one tab per kind, each with its count (ratings_page.dart's _Tabs): real links (`?kind=`), so a reader with no
 * script and a crawler follow them, and the page reads the chosen kind on the server. The pill slides to the tab pressed at once,
 * before the page answers, and stays where the address says once it has. A profile's three lists (`?list=`) draw the same tabs
 * under their own `ariaLabel` and `group`, so two rows of tabs on one page never share a pill. Given `onSelect`, the tabs are
 * buttons that say which is pressed and go nowhere: a page drawn once for every visitor (the contractor's) switches its lists in
 * the browser, where an address would have to be read on the server.
 */
export function RatingsTabs({
  tabs, selected, ariaLabel = "أنواع التقييمات", group = "ratings-tabs", onSelect,
}: { tabs: RatingsTab[]; selected: string; ariaLabel?: string; group?: string; onSelect?: (key: string) => void }) {
  const [shown, setShown] = useState(selected);
  useEffect(() => setShown(selected), [selected]);
  const scroller = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState<TabEdges>("none");
  const reduce = useReducedMotion();
  // Where the row is scrolled to, read when it scrolls and when it changes size: the fades follow it.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const read = () => setEdges(tabEdges(box.scrollLeft, box.scrollWidth, box.clientWidth));
    read();
    box.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(box);
    return () => {
      box.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, []);
  // The chosen tab in view, clear of the fade: a kind chosen by the address («السلع» at 390) opened scrolled out of sight.
  // The row scrolls, never the page.
  useEffect(() => {
    const box = scroller.current;
    const tab = box?.querySelector<HTMLElement>(`[data-tab="${shown}"]`);
    if (!box || !tab) return;
    const t = tab.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const clear = 40;
    const by = t.left < b.left + clear ? t.left - b.left - clear : t.right > b.right - clear ? t.right - b.right + clear : 0;
    if (by) box.scrollBy({ left: by, behavior: reduce ? "auto" : "smooth" });
  }, [shown, reduce]);
  const rowBox = "-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]";
  const fade = TAB_FADES[edges];
  const rowStyle = fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined;
  // A 44px floor on a phone (TAB_FLOOR), and a press on every tab: the colour and the shrink both play.
  const look = (on: boolean) =>
    `relative flex items-center whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold ${TAB_FLOOR} transition-[color,scale] duration-fast active:scale-95 ${
      on ? "text-white" : "text-ink-muted hover:text-ink"
    }`;
  const row = (
    <ul className="inline-flex gap-1 rounded-full border border-card-edge bg-card/80 p-1 shadow-soft backdrop-blur">
      {tabs.map((t) => {
        const on = t.key === shown;
        return (
          <li key={t.key} className="relative">
            {on && (
              <motion.span
                layoutId="ratings-tab-pill"
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-accent shadow-soft"
                transition={{ type: "spring", visualDuration: seconds(MEDIUM), bounce: 0.2 }}
              />
            )}
            {onSelect ? (
              <button
                type="button"
                aria-pressed={t.key === selected}
                data-tab={t.key}
                onClick={() => {
                  setShown(t.key);
                  onSelect(t.key);
                }}
                className={look(on)}
              >
                {t.label}
              </button>
            ) : (
              <Link
                href={t.href ?? ""}
                scroll={false}
                spinner={false}
                aria-current={t.key === selected ? "page" : undefined}
                data-tab={t.key}
                onClick={() => setShown(t.key)}
                className={look(on)}
              >
                {t.label}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        {onSelect ? (
          <div ref={scroller as React.RefObject<HTMLDivElement>} role="group" aria-label={ariaLabel} data-edges={edges} className={rowBox} style={rowStyle}>
            {row}
          </div>
        ) : (
          <nav ref={scroller} aria-label={ariaLabel} data-edges={edges} className={rowBox} style={rowStyle}>
            {row}
          </nav>
        )}
      </LayoutGroup>
    </MotionConfig>
  );
}
