// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AnimatePresence } from "motion/react";
import {
  clearedMarket, marketActiveCount, marketHref, marketTags, type MarketFilters as Filters,
} from "@/lib/models/marketFilters";
import { MARKET_BOARD } from "@/lib/models/boardWords";
import { useBoard } from "@/components/boards/BoardScope";
import { AppliedPills, FiltersButton } from "@/components/boards/AppliedPills";
import { SearchBox } from "@/components/boards/BoardBits";
import { MarketFiltersSheet } from "./MarketFiltersSheet";

/**
 * The goods board's bar (96270aa8): the search box («ابحث بالاسم أو الماركة أو الصنف…», narrowing the cards in hand)
 * and «الفلاتر» with its count; under them a pill for each filter applied (place, category, condition, time, order,
 * price, quantity, brand, delivery), its «×» lifting that one alone, «مسح الكل» from two. Each change is ONE navigation
 * and one H1 read.
 */
export function MarketFilters({ filters }: { filters: Filters }) {
  const { navigate } = useBoard();
  const [open, setOpen] = useState(false);
  const tags = marketTags(filters);
  const go = (next: Filters) => navigate(marketHref("/marketplace", next));

  return (
    <div className="w-full">
      <div className="flex items-center gap-2.5">
        <SearchBox placeholder={MARKET_BOARD.search} />
        <FiltersButton active={marketActiveCount(filters)} open={open} onClick={() => setOpen(true)} />
      </div>
      <div className="[&:has(li)]:mt-3">
        <AppliedPills
          tags={tags}
          onOpen={() => setOpen(true)}
          onRemove={(id) => {
            const tag = tags.find((t) => t.id === id);
            if (tag) go(tag.without);
          }}
          onClearAll={() => go(clearedMarket(filters))}
        />
      </div>

      <AnimatePresence>
        {open && (
          <MarketFiltersSheet
            key="filters"
            initial={filters}
            onClose={() => setOpen(false)}
            onApply={(next) => {
              setOpen(false);
              go(next);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
