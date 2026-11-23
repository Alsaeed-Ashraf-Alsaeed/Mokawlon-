// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AnimatePresence } from "motion/react";
import {
  activeCount, boardHref, boardTags, clearedBoard, type BoardFilters,
} from "@/lib/models/boardFilters";
import { PROPERTY_BOARD } from "@/lib/models/boardWords";
import { useBoard } from "@/components/boards/BoardScope";
import { AppliedPills, FiltersButton } from "@/components/boards/AppliedPills";
import { SearchBox } from "@/components/boards/BoardBits";
import { PropertyFiltersSheet } from "./PropertyFiltersSheet";

/**
 * The property board's bar (owner, 17 Nov 2026): the search box and, beside it, «الفلاتر» with the count of what
 * narrows or orders the board, so nothing applied is ever out of sight; and under them a pill for each filter
 * applied. «الفلاتر» and a pill's label open the one drawer (`PropertyFiltersSheet`); a pill's «×» lifts that one
 * filter, «مسح الكل» every one but the offer — each ONE navigation and one board read.
 *
 * [base] is the view the filters apply to. The list/map switch is not here: it sits in the board's top row at every
 * width, above the offer chips, as the app's (a153f1b03). The map draws its own bar over the streets and opens the
 * same drawer.
 */
export function PropertyFilters({
  filters,
  base = "/properties",
}: {
  filters: BoardFilters;
  base?: string;
}) {
  const { navigate } = useBoard();
  const [open, setOpen] = useState(false);
  const tags = boardTags(filters);
  const go = (next: BoardFilters) => navigate(boardHref(base, next));

  return (
    <div className="w-full">
      <div className="flex items-center gap-2.5">
        <SearchBox placeholder={PROPERTY_BOARD.search} />
        <FiltersButton active={activeCount(filters)} open={open} onClick={() => setOpen(true)} />
      </div>
      <div className="flex items-start gap-3 [&:has(li)]:mt-3">
        <div className="min-w-0 flex-1">
          <AppliedPills
            tags={tags}
            onOpen={() => setOpen(true)}
            onRemove={(id) => {
              const tag = tags.find((t) => t.id === id);
              if (tag) go(tag.without);
            }}
            onClearAll={() => go(clearedBoard(filters))}
          />
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <PropertyFiltersSheet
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
