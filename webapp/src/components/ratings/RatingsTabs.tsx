// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState } from "react";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { MEDIUM, seconds } from "@/lib/motion";

export interface RatingsTab {
  /** `all`, or the kind's wire name. */
  key: string;
  label: string;
  href: string;
}

/**
 * «الكل (N)» and one tab per kind, each with its count (ratings_page.dart's _Tabs): real links (`?kind=`), so a reader with no
 * script and a crawler follow them, and the page reads the chosen kind on the server. The pill slides to the tab pressed at once,
 * before the page answers, and stays where the address says once it has. A profile's three lists (`?list=`) draw the same tabs
 * under their own `ariaLabel` and `group`, so two rows of tabs on one page never share a pill.
 */
export function RatingsTabs({
  tabs, selected, ariaLabel = "أنواع التقييمات", group = "ratings-tabs",
}: { tabs: RatingsTab[]; selected: string; ariaLabel?: string; group?: string }) {
  const [shown, setShown] = useState(selected);
  useEffect(() => setShown(selected), [selected]);
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        <nav aria-label={ariaLabel} className="-mx-1 overflow-x-auto px-1 pb-1">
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
                  <Link
                    href={t.href}
                    scroll={false}
                    spinner={false}
                    aria-current={t.key === selected ? "page" : undefined}
                    data-tab={t.key}
                    onClick={() => setShown(t.key)}
                    className={`relative block whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition-colors duration-fast ${
                      on ? "text-white" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </LayoutGroup>
    </MotionConfig>
  );
}
