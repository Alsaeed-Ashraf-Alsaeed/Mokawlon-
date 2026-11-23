// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { BoardPageSkeleton } from "@/components/boards/BoardSkeleton";

/**
 * The board's skeleton, and only the board's. It sits in the `(board)` route group so it wraps `/properties` and
 * `/properties/map` (which has its own, `map/loading.tsx`) and not `/properties/[id]` or `/properties/city/[city]`:
 * a loading boundary streams the shell, status 200 and all, before the page under it runs, so a `notFound()` there
 * answered 200 with a noindex (a soft 404) and a `permanentRedirect()` answered 200 with the redirect inside the
 * payload, where a crawler does not follow it (PRE-1, measured 1 November 2026). A detail page decides its status
 * before a byte is sent; on a client navigation `AppLink`'s spinner and the progress bar cover the wait.
 * `loadingBoundary.test.ts` holds every `loading.tsx` to this.
 *
 * Cards shaped like the board's own, in the board's grid, under the board's low top row, its offer chips and the bar
 * (`compact`: no header band since the app's a153f1b03): nothing moves when the real page replaces it.
 */
export default function Loading() {
  return <BoardPageSkeleton look="compact" />;
}
