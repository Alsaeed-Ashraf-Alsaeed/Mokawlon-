// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The map's own skeleton: the whole screen under the site's header, the bar's two rows floating where they will be,
 * and the sheet's grip at the foot — not the list's cards, which the board's `loading.tsx` above would draw here.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="جاري التحميل" className="relative h-[calc(100dvh-var(--header-h))] overflow-hidden bg-[radial-gradient(120%_80%_at_50%_35%,var(--color-accent-soft),var(--color-ground))]">
      <div className="absolute inset-x-3 top-3 flex flex-col gap-2 sm:inset-x-5">
        <div className="flex gap-2">
          <div className="shimmer h-11 w-24 rounded-full opacity-50" />
          <div className="shimmer h-11 flex-1 rounded-full opacity-40 sm:max-w-sm" />
          <div className="shimmer size-11 rounded-full opacity-50" />
          <div className="shimmer size-11 rounded-full opacity-50" />
        </div>
        <div className="shimmer h-9 w-28 rounded-full opacity-50" />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-28 rounded-t-panel border-t border-line bg-surface/90 shadow-float">
        <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-line" />
        <div className="shimmer mx-5 mt-5 h-4 w-48 rounded-full opacity-40" />
      </div>
    </div>
  );
}
