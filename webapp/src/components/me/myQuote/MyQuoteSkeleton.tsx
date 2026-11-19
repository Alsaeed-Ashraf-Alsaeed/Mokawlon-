// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «عرضي على هذا المشروع» while its read is on the way, shaped like the page that replaces it: the project's card, the
 * path with its dots and its line, the offer as sent, and the bar at the bottom — so nothing moves when the page lands.
 * Pure markup; the shimmer stops under reduced motion (globals.css).
 */
export function MyQuoteSkeleton() {
  return (
    <div aria-busy="true" aria-label="جاري التحميل" className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex items-center gap-4 rounded-panel border border-card-edge bg-card p-4 shadow-soft">
        <div className="shimmer size-16 shrink-0 rounded-2xl sm:size-[72px]" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="shimmer h-4 w-3/5 rounded-full" />
          <div className="shimmer h-3 w-2/5 rounded-full opacity-70" />
          <div className="shimmer h-3 w-1/2 rounded-full opacity-70" />
        </div>
      </div>

      <div className="rounded-panel border border-card-edge bg-card p-6 shadow-soft">
        <div className="flex items-center gap-2.5">
          <div className="shimmer size-9 rounded-xl" />
          <div className="shimmer h-4 w-28 rounded-full" />
          <div className="shimmer ms-auto h-6 w-24 rounded-full opacity-70" />
        </div>
        <div className="mt-5 flex flex-col gap-6">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3">
              <div className="shimmer size-9 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-2 pt-1">
                <div className="shimmer h-3.5 w-1/2 rounded-full" />
                <div className="shimmer h-3 w-3/4 rounded-full opacity-70" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-panel border border-card-edge bg-card p-6 shadow-soft">
        <div className="flex items-center gap-2.5">
          <div className="shimmer size-9 rounded-xl" />
          <div className="shimmer h-4 w-36 rounded-full" />
        </div>
        <div className="mt-5 flex flex-col gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex justify-between gap-4">
              <div className="shimmer h-3 w-20 rounded-full opacity-70" />
              <div className="shimmer h-3 w-24 rounded-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex gap-2.5 rounded-[22px] border border-card-edge bg-card/80 p-2.5 shadow-soft">
        <div className="shimmer h-12 flex-[3] rounded-2xl" />
        <div className="shimmer h-12 flex-[2] rounded-2xl opacity-70" />
      </div>
    </div>
  );
}
