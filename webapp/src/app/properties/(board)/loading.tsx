// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { PageSkeleton } from "@/components/PageSkeleton";

/**
 * The board's skeleton, and only the board's. It sits in the `(board)` route group so it
 * wraps `/properties` and `/properties/map` and not `/properties/[id]` or
 * `/properties/city/[city]`: a loading boundary streams the shell, status 200 and all,
 * before the page under it runs, so a `notFound()` there answered 200 with a noindex (a
 * soft 404) and a `permanentRedirect()` answered 200 with the redirect inside the payload,
 * where a crawler does not follow it (PRE-1, measured 1 November 2026). A detail page
 * decides its status before a byte is sent; on a client navigation `AppLink`'s spinner and
 * the progress bar cover the wait. `loadingBoundary.test.ts` holds every `loading.tsx` to
 * this.
 */
export default function Loading() {
  return <PageSkeleton />;
}
