// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The projects strip's row, the app's carousel (asked_services_carousel.dart: one horizontal `ListView`, every card the
 * same height, each entering after the one before it). Below sm it is the site's `.snap-row` as the home's other strips
 * are (globals.css): one row swiped card by card, the next card peeking. From sm it stays one row rather than becoming a
 * grid, as the app's carousel is one row at every width: fifteen cards in a grid would be a wall of five rows on a
 * property-first home. There the row snaps card by card under a trackpad or a shift-wheel, and two round buttons at its
 * ends page it for a mouse. Tab walks the cards and the browser scrolls the focused one in.
 *
 * Motion is the site's: each card's own `rise-in` (its index), a smooth page under the buttons, and under reduced
 * motion an instant one. Transform and opacity only; the buttons fade out where there is nothing further that way.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

export function ProjectsRail({ label, children }: { label: string; children: React.ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const reduced = !!useReducedMotion();
  // Where the row stands: an RTL row starts at scrollLeft 0 and runs negative towards its end.
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const along = Math.abs(el.scrollLeft);
    setAtStart(along <= 1);
    setAtEnd(along + el.clientWidth >= el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  /** One page along: `1` towards the row's end (the left, in Arabic), `-1` back towards its start. */
  const page = (towards: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    el.scrollBy({ left: -towards * el.clientWidth * 0.85, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      <ul
        ref={row}
        aria-label={label}
        className="snap-row grid gap-6 max-sm:gap-4 sm:-mx-2 sm:auto-cols-[minmax(18.5rem,21rem)] sm:grid-flow-col sm:snap-x sm:snap-mandatory sm:overflow-x-auto sm:overscroll-x-contain sm:px-2 sm:pb-5 sm:pt-1 sm:[scrollbar-width:none] sm:*:snap-start"
        style={{ "--snap-item": "88%" } as React.CSSProperties}
      >
        {children}
      </ul>
      <RailButton side="start" hidden={atStart} label="السابق" onClick={() => page(-1)} />
      <RailButton side="end" hidden={atEnd} label="التالي" onClick={() => page(1)} />
    </div>
  );
}

/** A round glass button over one end of the row, from sm. In RTL the start is the right, and its arrow points right. */
function RailButton({ side, hidden, label, onClick }: { side: "start" | "end"; hidden: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      tabIndex={hidden ? -1 : 0}
      aria-hidden={hidden || undefined}
      onClick={onClick}
      className={`absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-card-edge bg-card/85 text-ink shadow-lift backdrop-blur-md transition-[opacity,transform,translate,scale,color] duration-fast ease-out hover:scale-105 hover:text-accent active:scale-95 sm:grid ${
        side === "start" ? "-start-3" : "-end-3"
      } ${hidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={side === "start" ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
      </svg>
    </button>
  );
}
