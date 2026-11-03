// منصة مقاولون — inviting a contractor to quote, on the new backend (W-8l): the customer's open projects from D9 and the
// invitation itself (W-8i, 0345), as the app's API build sends it from InviteToBidSheet. Signed, by the API's own ids:
// the customer is the caller, known to the API from the session, and the contractor's notice is the server's copy.
import { apiGet, apiPost, type ApiResult } from "./client";

/** One of the customer's open projects as D9 answers it: what a row of the sheet draws. */
export interface OpenProject {
  id: string;
  details: string;
  budgetMin: number;
  budgetMax: number;
}

/** GET /me/requests?status=open (D9): the customer's open projects, newest first — the only ones the sheet offers. Fifty
 *  is D9's page, and the sheet offers the first: D9 pages since MINE-CURSOR, but the app's sheet offers the page
 *  «طلباتي» already holds and has no «more» of its own, so a sheet that paged would be a screen the app does not have. */
export function myOpenProjects(fetcher?: typeof fetch): Promise<ApiResult<{ items: OpenProject[] }>> {
  return apiGet<{ items: OpenProject[] }>("/me/requests?status=open&limit=50", fetcher);
}

/** POST /requests/:id/invitations {contractorId} — `invited: false` when this customer had already invited them to it. */
export function inviteToBid(requestId: string, contractorId: string, fetcher?: typeof fetch): Promise<ApiResult<{ invited: boolean }>> {
  return apiPost<{ invited: boolean }>(`/requests/${encodeURIComponent(requestId)}/invitations`, { contractorId }, fetcher);
}
