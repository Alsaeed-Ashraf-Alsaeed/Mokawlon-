// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { CSSProperties } from "react";
import { Skeleton } from "@/components/ui/Skeleton";

/** How many rows stand in for the first page while it loads: notifications_page.dart's `SkeletonList(count: 7, …)`. */
export const FIRST_PAGE_SKELETONS = 7;

/** The title's and the body's widths, row by row, so the placeholders read as notices of different lengths. */
const WIDTHS = [
  ["w-3/5", "w-4/5"],
  ["w-2/5", "w-3/4"],
  ["w-1/2", "w-2/3"],
] as const;

/**
 * Rows shaped like the inbox's own while they are on their way (the app's SkeletonList stands for its tiles): the row's card,
 * the type's tile at its start, the title, a line of body and the time, rising in the list's stagger. V's Skeleton draws each
 * piece, its sheen still under reduced motion (as `rise-in` is). Pure markup, so a route's skeleton draws it on the server;
 * one `role="status"` says «جارٍ التحميل…» once, as V's SkeletonList does.
 */
export function NoticeSkeletons({ count, className = "" }: { count: number; className?: string }) {
  return (
    <div role="status" className={`flex flex-col gap-3 ${className}`}>
      <span className="sr-only">جارٍ التحميل…</span>
      {Array.from({ length: count }, (_, i) => {
        const [title, body] = WIDTHS[i % WIDTHS.length];
        return (
          <div key={i} aria-hidden="true" data-notice-skeleton="" className="rise-in card flex items-start gap-3 p-5 ps-6" style={{ "--i": i } as CSSProperties}>
            <Skeleton className="mt-0.5 size-10 shrink-0 rounded-[11px]" />
            <span className="flex min-w-0 flex-1 flex-col gap-2.5 pt-1">
              <Skeleton shape="line" className={title} />
              <Skeleton shape="line" className={`h-3 ${body}`} />
              <Skeleton shape="line" className="h-2.5 w-1/4" />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The first page's own loading state (notifications_page.dart: NotificationsLoadingState is `SkeletonList(count: 7,
 * itemHeight: 76.h)`, «shaped like the rows that replace it»), laid out as the list it gives way to, so nothing moves when the
 * rows land: «تحديد الكل كمقروء»'s place at the end of the bar (its icon and words: 163 pixels by 32), the first day's pill,
 * then the seven rows.
 */
export function InboxSkeleton() {
  return (
    <div data-inbox-skeleton="" aria-busy="true">
      <div aria-hidden="true" className="mb-3 flex justify-end">
        <Skeleton shape="pill" className="h-8 w-40" />
      </div>
      <div aria-hidden="true" className="flex justify-center pb-3">
        <Skeleton shape="pill" className="h-6 w-16" />
      </div>
      <NoticeSkeletons count={FIRST_PAGE_SKELETONS} />
    </div>
  );
}
