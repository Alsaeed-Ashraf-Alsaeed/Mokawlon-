// منصة مقاولون — asking the new backend whether what a page shows is the signed-in visitor's own (PRE-2,
// `@/lib/models/ownAdvert`): an advert's owner-only read, or the visitor's own account, signed or not at all.
//
// Past the browser's HTTP cache: the read names no cache policy, and one answer kept would follow a sign-out, so the
// next account signed in on the same browser would be told another's advert is its own.
import { apiRequest, type ApiResult } from "./client";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/** GET /me/listings/:id, /me/properties/:id or /me/ads/:id — 200 for the visitor's own advert, 404 for anybody else's
 *  — or GET /me, the visitor's account, for a profile. Nothing is sent once the browser no longer holds the sign-in's
 *  mark (`signedOnly`). */
export function askIfMine(o: Owned, fetcher: typeof fetch = fresh): Promise<ApiResult<unknown>> {
  return apiRequest("GET", ownerReadPath(o), undefined, fetcher, { signedOnly: true });
}
