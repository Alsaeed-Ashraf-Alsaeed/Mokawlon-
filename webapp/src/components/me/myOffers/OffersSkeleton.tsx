// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What «عروضي» shows while its offers are on the way, shaped like what is coming — the bar of nine chips, the line under
 * it and the order, then cards with a pill, a title, a price and its terms — at the same measure and in the same grid,
 * so nothing moves when the page lands. A shimmer sweeps it (the stylesheet's `.shimmer`, still under reduced motion).
 * Pure markup.
 */

/** The chips' widths, in their order: «الكل» to «مغلق», as their words and counts make them. */
const CHIP_WIDTHS = ["w-16", "w-14", "w-28", "w-28", "w-20", "w-16", "w-16", "w-14", "w-14"];

export function OffersSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div aria-busy="true" aria-label="جاري التحميل" data-offers-skeleton="">
      <div className="rounded-[1.35rem] border border-white/70 bg-white/70 p-1.5 shadow-[0_1px_2px_rgba(16,40,27,0.05),0_10px_30px_rgba(16,40,27,0.08)]">
        <div className="flex gap-1.5 overflow-hidden px-0.5 py-0.5">
          {CHIP_WIDTHS.map((w, i) => (
            <span key={i} className={`shimmer h-9 shrink-0 rounded-full opacity-60 ${w}`} style={{ animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="shimmer h-3.5 w-60 max-w-[60%] rounded-full opacity-40" />
        <span className="shimmer h-8 w-24 rounded-full opacity-40" />
      </div>
      <ul className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        {Array.from({ length: cards }, (_, i) => (
          <li key={i} className="rounded-[var(--radius-card)] border border-card-edge bg-card p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <span className="shimmer h-6 w-20 rounded-full opacity-50" style={{ animationDelay: `${i * 90}ms` }} />
              <span className="shimmer size-6 rounded-full opacity-30" />
            </div>
            <span className="shimmer mt-4 block h-4 w-4/5 rounded-full opacity-45" />
            <span className="shimmer mt-2 block h-4 w-3/5 rounded-full opacity-45" />
            <span className="shimmer mt-2.5 block h-3 w-24 rounded-full opacity-30" />
            <div className="my-4 h-px bg-divider" />
            <span className="shimmer block h-6 w-36 rounded-lg opacity-55" />
            <div className="mt-3 flex gap-1.5">
              <span className="shimmer h-6 w-28 rounded-full opacity-35" />
              <span className="shimmer h-6 w-20 rounded-full opacity-35" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
