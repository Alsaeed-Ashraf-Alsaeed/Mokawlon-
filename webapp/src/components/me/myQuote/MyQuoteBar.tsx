// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The bar fixed at the bottom of «عرضي على هذا المشروع» (design C; the app's `_editBar`): «تعديل عرضك» — «تقديم عرض
 * سعر» before a quote is filed — and «سحب العرض» beside it while the quote can still be taken back, three parts to two.
 * Glass over the page as it scrolls under it; each button is its own component, and the page decides which it offers
 * (`barDoors`). Drawn only when it offers something.
 */
import type { ReactNode } from "react";

export function MyQuoteBar({ apply, withdraw }: { apply: ReactNode; withdraw: ReactNode }) {
  return (
    <div data-bar="" className="sticky bottom-3 z-30 mt-8 sm:bottom-5">
      <div className="rise-in flex items-stretch gap-2.5 rounded-[22px] border border-white/60 bg-white/70 p-2.5 shadow-float ring-1 ring-black/[0.04] backdrop-blur-xl backdrop-saturate-150 supports-[not(backdrop-filter:blur(1px))]:bg-white/95">
        {apply && <div className="min-w-0 flex-[3]">{apply}</div>}
        {/* «سحب العرض» sizes itself (two parts), and draws nothing once it has nothing to offer or to say. */}
        {withdraw}
      </div>
    </div>
  );
}
