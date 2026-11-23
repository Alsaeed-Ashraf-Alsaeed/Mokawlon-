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

/** What D4 answers to «عدّل وأعد الإرسال» (0511): the NEW project's id and its status (`pending`, or what it has become on a repeat
 *  of the same call). The old project is deleted: every page that held it opens THIS id. */
export interface ReplacedRequest {
  id: string;
  status: string;
}

/** PATCH /requests/:id (D4, 0511): the customer's edit of a project a moderator refused or took down. It makes a NEW pending project
 *  and deletes the old one in one transaction, and answers the new project's `{ id, status }` — the same id again for a repeat of the
 *  call (a double tap, a retry after a timeout). Any other project is refused `edit_locked`, a hired one `edit_hired`, and a
 *  fifth replacement within the hour `replace_limit` (429: wait, never read again). */
export function patchRequest(id: string, body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<ReplacedRequest>> {
  return apiRequest<ReplacedRequest>("PATCH", `/requests/${encodeURIComponent(id)}`, body, fetcher);
}

/** A read that never comes from the browser's HTTP cache: a copy kept could say a project is still there that was replaced a moment ago (and the
 *  read after a save that got no answer asks exactly that), as the chat's own reads are (`chatTargets.ts`). */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/**
 * GET /me/requests/:id (D10) for ONE question: did the customer replace this project? The id of its replacement when the old
 * address answers 404 naming it (`error.replacedBy`, 0511: said to its owner alone, the LAST project of a chain), else null — the
 * project answered itself, nothing answered, or the read failed. The app's `fetchMineDetail` follows the same field once
 * (requests_owner.dart), so a customer's own old link or notice opens the replacement; a save that got no answer asks it too, to
 * learn whether the replacement went through (APP-FAIL-TIMEOUT). One read, never repeated here.
 */
export async function replacementOfOwn(id: string, fetcher: typeof fetch = fresh): Promise<string | null> {
  const read = await apiGet<unknown>(`/me/requests/${encodeURIComponent(id)}`, fetcher);
  if (read.ok || read.status !== 404) return null;
  const to = read.error.replacedBy;
  return typeof to === "string" && to !== "" && to !== id ? to : null;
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

/** How many of the visitor's own the board's doors ask for: D9's one page, its most (`limit` maximum 50). */
export const OWN_ON_BOARD_LIMIT = 50;

/** GET /me/requests?limit=50 (D9), answered as it comes: the board's one read of which projects are the visitor's
 *  (`ownProjectsFrom` reads it). */
export function myRequestsOnBoard(fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiGet<unknown>(`/me/requests?limit=${OWN_ON_BOARD_LIMIT}`, fetcher);
}
