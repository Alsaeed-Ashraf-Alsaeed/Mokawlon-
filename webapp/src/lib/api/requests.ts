// منصة مقاولون — the customer's writes and reads of their own projects on the new backend (W-2k), as the app's API build
// sends them (mobile-app/lib/data/api/requests_writes.dart, requests_owner.dart): a new project, its edit (W-2m), and
// the newest of their own for the composer's warning.
import { apiGet, apiPost, apiRequest, type ApiResult } from "./client";

/** What D3 answers for a new project: born pending. */
export interface PublishedRequest {
  id: string;
  slug: string;
  status: string;
}

/** POST /requests (D3): a new project, born pending, from the draft the composer's engine made (`DRAFT_BODY`). */
export function postRequest(body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<PublishedRequest>> {
  return apiPost<PublishedRequest>("/requests", body, fetcher);
}

/** PATCH /requests/:id (D4): the customer's edit, the project as it now stands. It KEEPS its status — contractors may
 *  have priced it — and answers that status unchanged. */
export function patchRequest(id: string, body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<{ id: string; status: string }>> {
  return apiRequest<{ id: string; status: string }>("PATCH", `/requests/${encodeURIComponent(id)}`, body, fetcher);
}

/** POST /requests/:id/status (D5): an open project closed, or a closed one reopened — nothing else (not_toggleable). */
export function setRequestStatus(id: string, open: boolean, fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiPost<{ status: string }>(`/requests/${encodeURIComponent(id)}/status`, { status: open ? "open" : "closed" }, fetcher);
}

/** DELETE /requests/:id (D7): the project taken down for good, answered 204; the row stays for the contractors who
 *  priced it, and both galleries are let go. */
export function withdrawRequest(id: string, fetcher?: typeof fetch): Promise<ApiResult<null>> {
  return apiRequest<null>("DELETE", `/requests/${encodeURIComponent(id)}`, undefined, fetcher);
}

/** One of the customer's own projects as D9 answers it: the two fields the composer's warning reads. */
export interface MyRequestRow {
  status: string;
  details: string;
}

/** GET /me/requests?limit= (D9): the customer's newest projects, in every state. */
export function myRequests(limit: number, fetcher?: typeof fetch): Promise<ApiResult<{ items: MyRequestRow[] }>> {
  return apiGet<{ items: MyRequestRow[] }>(`/me/requests?limit=${limit}`, fetcher);
}
