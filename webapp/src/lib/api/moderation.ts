// منصة مقاولون — reporting and blocking on the new backend (W-10a), as the app's API build sends them from its
// ModerationMenu: O1, POST /reports (ReportsApi.file), and M2, PUT /me/blocked/:userId (BlockedApi.block), both by the
// API's account id, never a phone; the unblock is M3 (`deleteMyBlock`, lib/api/me.ts). One read serves them: C2, GET
// /contractors/:slug, the maker's id where a page names only the maker's address, as the app's idea_photo_page looks
// it up (lookUpAuthorId).
import { apiGet, apiRequest, type ApiResult } from "./client";

/** O1's body, exactly as the app's ReportsApi sends it: contentKey is never sent. */
export interface ReportBody {
  reportedUserId: string;
  kind: string;
  reason: string;
  details: string;
  contentId: string | null;
  contentKey: null;
  contentSummary: string;
}

/**
 * POST /reports (O1): the report's id. A guest may file (0120); a signed-in caller is the reporter. `signed`: the
 * visitor was drawn signed in, so it goes as them or not at all (`signedOnly`, `./client`), never as a guest's.
 */
export function fileReport(body: ReportBody, signed: boolean, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiRequest<{ id: string }>("POST", "/reports", body, fetcher, { signedOnly: signed });
}

/** PUT /me/blocked/:userId (M2), twice the same as once: 404 for an account that is not there, 409 `self`. */
export function blockAccount(accountId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("PUT", `/me/blocked/${encodeURIComponent(accountId)}`, {}, fetcher);
}

/** O1b's body (REPORT-BY-CONTENT): exactly one of propertyId, listingId, sponsoredAdId, requestId; the reason; the words. */
export type ContentReportBody = Record<string, string> & { reason: string; details: string };

/**
 * POST /reports/by-content (O1b): a report on a property, a listing, a sponsored advert or a request by its id; the
 * server finds whom it names. Signed as `fileReport` goes: as the visitor, or not at all, never as a guest's.
 */
export function fileReportByContent(body: ContentReportBody, signed: boolean, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiRequest<{ id: string }>("POST", "/reports/by-content", body, fetcher, { signedOnly: signed });
}

/** POST /me/blocked/by-content (M2b): block whoever posted the content; the 200 names the account, for M3. */
export function blockByContent(body: Record<string, string>, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiRequest<{ id: string }>("POST", "/me/blocked/by-content", body, fetcher);
}

/** GET /contractors/:slug (C2): the account behind a contractor's address. */
export function contractorAt(slug: string, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiGet<{ id: string }>(`/contractors/${encodeURIComponent(slug)}`, fetcher);
}
