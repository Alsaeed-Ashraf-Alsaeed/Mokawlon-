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
