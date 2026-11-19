// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «ترتيب العروض»: the order the list is in, which opens the four (the owner, 16 Nov 2026: «add sorting too and the
 * default should be the latest») — «الأحدث» «الأقدم» «الأعلى سعرًا» «الأقل سعرًا», the chosen one ticked. Each order is
 * a LINK under the same chip (`?sort=`), inside a native disclosure, so the menu opens and works before any script; with
 * it, the panel drops in on a spring, closes on a pick, on a press outside it and on Escape, and the list follows the
 * pick at once. Reduced motion: it appears without travelling (the board's MotionConfig).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { MEDIUM, seconds } from "@/lib/motion";
import { OFFER_SORTS, OFFER_SORT_TOOLTIP, myOffersHref, sortLabel, type OfferFilter, type OfferSort } from "@/lib/models/myOffers";
import { OfferIcon } from "./icons";
import type { GoTo } from "./OfferChips";

const DROP = { type: "spring", duration: seconds(MEDIUM), bounce: 0.22 } as const;

export function OfferSortMenu({ filter, sort, onGo }: { filter: OfferFilter; sort: OfferSort; onGo: GoTo }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const shut = () => {
      if (menu.current) menu.current.open = false;
    };
    const outside = (e: PointerEvent) => {
      if (menu.current && !menu.current.contains(e.target as Node)) shut();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      shut();
      menu.current?.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <details ref={menu} data-offer-sort="" className="relative shrink-0" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary
        title={OFFER_SORT_TOOLTIP}
        aria-label={`${OFFER_SORT_TOOLTIP}: ${sortLabel(sort)}`}
        className="flex cursor-pointer list-none items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] max-sm:min-h-11 font-bold text-accent outline-none transition-colors duration-(--duration-fast) hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent/40 [&::-webkit-details-marker]:hidden"
      >
        <OfferIcon name="sort" className="size-4" />
        {sortLabel(sort)}
      </summary>
      <motion.ul
        key={open ? "open" : "shut"}
        initial={open ? { opacity: 0, y: -6, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={DROP}
        className="absolute end-0 top-full z-30 mt-2 w-52 origin-top-left rounded-2xl border border-line/70 bg-white/90 p-1.5 shadow-float backdrop-blur-md"
      >
        {OFFER_SORTS.map((o) => {
          const chosen = o.wire === sort;
          const href = myOffersHref(filter, o.wire);
          return (
            <li key={o.wire}>
              <Link
                href={href}
                prefetch={false}
                scroll={false}
                data-sort={o.wire}
                aria-current={chosen ? "true" : undefined}
                onClick={(e) => {
                  if (menu.current) menu.current.open = false;
                  onGo(e, href, { sort: o.wire });
                }}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm outline-none max-sm:min-h-11 transition-colors duration-(--duration-fast) hover:bg-accent-soft focus-visible:bg-accent-soft ${
                  chosen ? "font-bold text-accent" : "text-ink"
                }`}
              >
                <OfferIcon name={chosen ? "check" : "sort"} className={`size-4 ${chosen ? "text-accent" : "text-accent/60"}`} />
                {o.label}
              </Link>
            </li>
          );
        })}
      </motion.ul>
    </details>
  );
}
