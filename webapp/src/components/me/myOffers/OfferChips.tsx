// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «عروضي»'s nine chips, in the app's order and words, each with how many offers it holds (the owner, 16 Nov 2026: «with
 * each filter add the number of the offers there»), «مقبول - جارٍ» — «the most important ones» — with its star. Each chip
 * is a LINK to its own list (`?chip=`, the order kept), so the row works before any script and a chip can be opened in a
 * tab of its own; with the script, a press marks the chip at once and the list follows.
 *
 * The chosen chip is filled by ONE shape that slides from chip to chip (a shared layout id: one thing moving reads as
 * one choice), behind a row that scrolls sideways on a phone and keeps the chosen chip in view. The chips rise in one
 * after another, and each count counts (TweenCount). Reduced motion: the shape jumps, nothing slides (the board's
 * MotionConfig), the counts stand still.
 */
import Link from "next/link";
import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { SLOW, seconds } from "@/lib/motion";
import { OFFER_FILTERS, myOffersHref, type OfferCounts, type OfferFilter, type OfferSort } from "@/lib/models/myOffers";
import { OfferIcon } from "./icons";
import { TweenCount, useCalm } from "./TweenCount";

/** Where a press goes, and what it changes, for the board to mark at once and follow. */
export type GoTo = (event: React.MouseEvent<HTMLAnchorElement>, href: string, next: { filter?: OfferFilter; sort?: OfferSort }) => void;

const SLIDE = { type: "spring", duration: seconds(SLOW), bounce: 0.18 } as const;

export function OfferChips({ active, sort, counts, onGo }: { active: OfferFilter; sort: OfferSort; counts: OfferCounts | null; onGo: GoTo }) {
  const calm = useCalm();
  const row = useRef<HTMLUListElement>(null);
  const chips = useRef(new Map<OfferFilter, HTMLAnchorElement>());
  const placed = useRef(false);

  // The chosen chip in view: at once on arrival (a link to «مغلق» opens with «مغلق» showing), sliding after a press. The
  // row alone scrolls, sideways and by the distance the chip is out (right to left or not): the page is left where it is.
  useEffect(() => {
    const box = row.current?.getBoundingClientRect();
    const chip = chips.current.get(active)?.getBoundingClientRect();
    if (box && chip) {
      const dx = chip.left < box.left ? chip.left - box.left - 12 : chip.right > box.right ? chip.right - box.right + 12 : 0;
      if (dx !== 0) row.current?.scrollBy({ left: dx, behavior: placed.current && !calm ? "smooth" : "auto" });
    }
    placed.current = true;
  }, [active, calm]);

  return (
    <motion.ul
      ref={row}
      layoutScroll
      data-offer-chips=""
      className="flex gap-1.5 overflow-x-auto overscroll-x-contain px-0.5 py-0.5 [scrollbar-width:none] lg:flex-wrap lg:overflow-visible [&::-webkit-scrollbar]:hidden"
    >
      {OFFER_FILTERS.map((f, i) => {
        const selected = f.wire === active;
        const count = counts?.[f.wire];
        const href = myOffersHref(f.wire, sort);
        return (
          <li key={f.wire} className="rise-in shrink-0" style={{ "--i": i } as React.CSSProperties}>
            <Link
              ref={(el) => {
                if (el) chips.current.set(f.wire, el);
                else chips.current.delete(f.wire);
              }}
              href={href}
              prefetch={false}
              scroll={false}
              data-chip={f.wire}
              aria-current={selected ? "true" : undefined}
              onClick={(e) => onGo(e, href, { filter: f.wire })}
              className={`relative isolate inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] max-sm:min-h-11 outline-none transition-[scale,color,background-color,box-shadow] duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-[0.97] ${
                selected ? "font-bold text-white" : "font-semibold text-accent ring-1 ring-inset ring-accent/25 hover:bg-accent-soft hover:ring-accent/45"
              }`}
            >
              {selected && (
                <motion.span
                  layoutId="offers-chip-indicator"
                  transition={SLIDE}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-full bg-[linear-gradient(135deg,var(--color-accent),var(--color-accent-strong))] shadow-[0_2px_4px_rgba(16,40,27,0.14),0_8px_18px_rgba(48,101,67,0.26)]"
                />
              )}
              {f.wire === "accepted" && (
                <OfferIcon name="star" className={`size-3.5 ${selected ? "text-white" : "text-[#E0A100]"}`} />
              )}
              <span>{f.label}</span>
              {count !== undefined && (
                <TweenCount
                  value={count}
                  className={`inline-flex min-w-5 justify-center rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums ${
                    selected ? "bg-white text-accent" : "bg-accent/12 text-accent"
                  }`}
                />
              )}
            </Link>
          </li>
        );
      })}
    </motion.ul>
  );
}
