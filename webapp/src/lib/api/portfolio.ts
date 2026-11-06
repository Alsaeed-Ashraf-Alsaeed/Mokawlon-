// منصة مقاولون — a contractor's own past work on the new backend (B4/B5; backend/api/src/me-routes.ts), as the app's
// PortfolioApi sends it (mobile-app/lib/data/api/portfolio_api.dart; owner, 3 Nov: the portfolio is on the API, and the
// site owes it). A project is up to ten pictures in order (PORTFOLIO-GALLERY, 0365), each an upload of the caller's own
// (U1/U2, `./uploads`), never an address; the
// database copies the trades and the city from the account (0237), so nothing else of the contractor is sent.
import { apiRequest, type ApiResult } from "./client";

/** B4 takes ten pictures for one project, as the database does (0237's cap, 0365). */
export const PROJECT_PHOTOS_MAX = 10;

/** B4: ONE project from its uploaded pictures, the cover first, with its name and its details. */
export function addProject(
  p: { uploadIds: string[]; title: string; note: string },
  fetcher?: typeof fetch,
): Promise<ApiResult<unknown>> {
  return apiRequest("POST", "/me/portfolio", { uploadIds: p.uploadIds, title: p.title, note: p.note }, fetcher);
}

/** B5. A project already gone (404, `not_found`) is what was asked for, and is not an error: the app's remove says so too. */
export async function removeProject(id: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  const done = await apiRequest("DELETE", `/me/portfolio/${encodeURIComponent(id)}`, undefined, fetcher);
  return !done.ok && done.error.code === "not_found" ? { ok: true, status: done.status, data: null } : done;
}
