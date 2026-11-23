// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Cards shaped like the boards' real ones — the 4:3 photo, two lines of title, the scan line, the place, the price
 * row — shimmering while the real ones are on their way: in the boards' `loading.tsx`, and over the old cards while a
 * new set of filters is read (`BoardResults`). The same grid the board lays its cards in, so nothing moves when the
 * cards arrive. CSS only (`.shimmer`), no script, and still under `prefers-reduced-motion`.
 */
export const BOARD_GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

export function CardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <li
      aria-hidden="true"
      className="panel flex flex-col overflow-hidden"
      style={{ animationDelay: `${Math.min(index, 6) * 70}ms` }}
    >
      <div className="shimmer aspect-[4/3] w-full opacity-80" />
      <div className="flex flex-1 flex-col gap-2.5 p-5">
        <div className="shimmer h-4 w-4/5 rounded-full opacity-60" />
        <div className="shimmer h-4 w-3/5 rounded-full opacity-60" />
        <div className="shimmer mt-1 h-3 w-2/3 rounded-full opacity-40" />
        <div className="shimmer h-3 w-1/2 rounded-full opacity-40" />
        <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-4">
          <div className="shimmer h-5 w-28 rounded-full opacity-70" />
          <div className="shimmer h-3 w-10 rounded-full opacity-40" />
        </div>
      </div>
    </li>
  );
}

export function BoardSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul className={BOARD_GRID} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} index={i} />
      ))}
    </ul>
  );
}

/**
 * A board page while it loads, shaped like the page it stands for. `hero` (the goods board): the header band, the
 * underlined tabs, the bar, then the cards. `compact` (the property board since the app's a153f1b03): no header band —
 * the low top row (from sm the trail, then the switch and «أضف عقارك»), the offer chips, the bar with no switch in it,
 * then the cards.
 */
export function BoardPageSkeleton({ tabs = 4, look = "hero" }: { tabs?: number; look?: "hero" | "compact" }) {
  if (look === "compact") {
    return (
      <div aria-busy="true" aria-label="جاري التحميل">
        <div className="mx-auto max-w-wide px-5 pb-20 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3 pt-4 sm:pt-6">
            <div className="hidden flex-1 sm:block">
              <div className="shimmer h-3 w-28 rounded-full opacity-50" />
            </div>
            <div className="shimmer h-8 w-36 rounded-full opacity-40" />
            <div className="shimmer ms-auto h-8 w-28 rounded-full opacity-50 sm:ms-0" />
          </div>
          <div className="mt-2 flex gap-1.5 py-1.5">
            {Array.from({ length: tabs }, (_, i) => (
              <div key={i} className="shimmer h-8 w-16 rounded-full opacity-40" />
            ))}
          </div>
          <div className="flex items-center gap-2.5 border-b border-line/70 py-4">
            <div className="shimmer h-11 flex-1 rounded-full opacity-30" />
            <div className="shimmer h-11 w-28 rounded-full opacity-40" />
          </div>
          <div className="pt-9">
            <BoardSkeleton />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div aria-busy="true" aria-label="جاري التحميل">
      <div className="border-b border-line/60 bg-ground">
        <div className="mx-auto max-w-wide px-5 pb-12 pt-12 sm:px-8 lg:px-10">
          <div className="shimmer h-3 w-24 rounded-full opacity-60" />
          <div className="shimmer mt-5 h-10 w-80 max-w-full rounded-2xl opacity-50" />
          <div className="shimmer mt-4 h-4 w-[34rem] max-w-full rounded-full opacity-35" />
        </div>
      </div>
      <div className="mx-auto max-w-wide px-5 pb-20 sm:px-8 lg:px-10">
        <div className="flex gap-2 border-b border-line/70 pt-6">
          {Array.from({ length: tabs }, (_, i) => (
            <div key={i} className="shimmer mb-3 h-6 w-20 rounded-full opacity-40" />
          ))}
        </div>
        <div className="flex items-center gap-2.5 border-b border-line/70 py-4">
          <div className="shimmer h-11 flex-1 rounded-full opacity-30" />
          <div className="shimmer h-11 w-28 rounded-full opacity-40" />
          <div className="shimmer hidden h-11 w-44 rounded-full opacity-30 sm:block" />
        </div>
        <div className="pt-9">
          <BoardSkeleton />
        </div>
      </div>
    </div>
  );
}
