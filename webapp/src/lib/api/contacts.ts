// منصة مقاولون — a contact's notice on the new backend (W-8k): C9 tells a contractor «تواصل جديد» when the visitor opens a
// call or a WhatsApp to them (W-8i, 0344), as the app's API build sends it from the contractor's page. Signed, by the
// API's own id: the caller is the actor, known to the API from the session, and the copy is the server's.
import { apiRequest, type ApiResult } from "./client";

/** POST /contractors/:id/contacted (C9), 204 whatever happened — written, told already today, or nobody to tell. */
export function contractorContacted(accountId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("POST", `/contractors/${encodeURIComponent(accountId)}/contacted`, {}, fetcher);
}
