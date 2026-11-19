// منصة مقاولون — the inbox on the new backend (W-2y): one notification marked read (K4), by its id, signed by the
// session's cookies. Somebody else's id, or nobody's, is answered 204 like one's own: the door's WHERE makes it a
// no-op (notification-routes.ts), so this cannot learn whether an id exists.
import { apiRequest, type ApiResult } from "./client";

/** POST /notifications/:id/read (K4): 204 whatever the id names, 401 for nobody signed in. */
export function markNotificationRead(id: string, fetcher?: typeof fetch): Promise<ApiResult<null>> {
  return apiRequest<null>("POST", `/notifications/${encodeURIComponent(id)}/read`, {}, fetcher);
}

/** POST /notifications/read-all (K5): every one of the visitor's marked read; answers how many it marked. */
export function markAllNotificationsRead(fetcher?: typeof fetch): Promise<ApiResult<{ marked: number }>> {
  return apiRequest<{ marked: number }>("POST", "/notifications/read-all", {}, fetcher);
}

/** DELETE /notifications/:id (K6): 204 whatever the id names, as K4 — the door's WHERE keeps it the visitor's own. */
export function deleteNotification(id: string, fetcher?: typeof fetch): Promise<ApiResult<null>> {
  return apiRequest<null>("DELETE", `/notifications/${encodeURIComponent(id)}`, undefined, fetcher);
}

/** Past the browser's HTTP cache: the count is read again to be current (dealTasks.ts's `fresh`). */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/**
 * GET /notifications/unread (K2): the bell's count, less the types muted in this browser (`muted=`, the wire names
 * comma-joined, as the app's `recount` sends them; none, no parameter). Signed, or not sent at all: a guest has no count.
 */
export function readUnreadBadge(muted: readonly string[], fetcher: typeof fetch = fresh): Promise<ApiResult<unknown>> {
  const query = muted.length > 0 ? `?muted=${encodeURIComponent(muted.join(","))}` : "";
  return apiRequest<unknown>("GET", `/notifications/unread${query}`, undefined, fetcher, { signedOnly: true });
}
