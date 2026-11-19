// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The home's projects strip, the app's «المشاريع المعروضة» (`mobile-app/lib/ui/widgets/home/home_feed.dart`, its
 * `AskedServicesCarousel` in asked_services_carousel.dart, its «الكل» in section_header.dart): the board's projects, on
 * the home, to whoever is shown the board. The words are the Dart's, held to it by homeProjects.test.ts.
 *
 *  - WHO: `if (_seesBoard)`, the app's `seesProjectsBoard` (projects_board.dart): a guest and a contractor, never a
 *    customer, nor a signed-in account whose profile has not arrived yet (`seesBoardFromAnswer` below);
 *  - WHICH, HOW MANY, IN WHAT ORDER: the open board's first page, `RequestsApi.pageSize` (15) in the server's order
 *    (D1 `listRequests`, newest first), as the app's cold start reads it (`paginateAllAskedServices(reset: true)`);
 *  - WHERE: after the properties and the sponsored row, before the market and the rated contractors;
 *  - THE TITLE: «المشاريع المعروضة». The app's «مشاريع تناسب تخصصاتك» names a feed a contractor narrowed to their trades
 *    on the requests tab («تناسب خدماتي»); the site has no such narrowing, so its strip is never narrowed and never
 *    says so;
 *  - «الكل» opens the board (`AskedServicesPage`: /requests);
 *  - EMPTY: «لا توجد مشاريع معروضة حاليا», and «أنشر طلبك» for whoever is not a contractor (`onCreateRequest:
 *    _isContractor ? null : …`), a guest here, sent to sign in and then the project form (`_openAskService`).
 */
import type { ApiResult } from "@/lib/api/client";

export const HOME_PROJECTS = {
  title: "المشاريع المعروضة",
  subtitle: "طلبات منشورة في انتظار عروض الأسعار",
  seeAll: "الكل",
  empty: "لا توجد مشاريع معروضة حاليا",
  post: "أنشر طلبك",
} as const;

/** How many the strip shows: the app's one board page (`RequestsApi.pageSize`). */
export const HOME_PROJECTS_LIMIT = 15;

/** Where «الكل» goes: the board (the app's AskedServicesPage). */
export const HOME_PROJECTS_BOARD = "/requests";

/** Where «أنشر طلبك» goes: the project form, which sends a guest to sign in first (the app's `_requireSignIn`). */
export const HOME_PROJECTS_POST = "/me/requests/new";

/**
 * Whether a signed-in visitor is shown the board, from their own account's answer (B1, GET /me): the app's
 * `user != null && !user.wasCustomer`, where me_api.dart reads `wasCustomer` as `role == 'customer'`. A refusal, a
 * failure or no account is `user == null`: not shown. A guest is not asked (`guest ||`): the caller draws the strip.
 */
export function seesBoardFromAnswer(r: ApiResult<unknown>): boolean {
  if (!r.ok || r.status !== 200) return false;
  const me = r.data as { role?: unknown } | null;
  return me !== null && typeof me === "object" && me.role !== "customer";
}
