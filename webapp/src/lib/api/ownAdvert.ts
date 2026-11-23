// منصة مقاولون — asking the new backend whether what a page shows is the signed-in visitor's own (PRE-2,
// `@/lib/models/ownAdvert`): an advert's owner-only read, or the visitor's own account, signed or not at all.
//
// Past the browser's HTTP cache: the read names no cache policy, and one answer kept would follow a sign-out, so the
// next account signed in on the same browser would be told another's advert is its own.
//
// One read per page view, however many places on the page hide something from its owner (a contractor's own profile
// hides four, PRE-2c): asks that overlap share the read in flight, and it is forgotten the moment it answers, so the
// next view, or the next sign-in, asks afresh. Nothing answered is kept.
import { apiRequest, type ApiResult } from "./client";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

const asking = new Map<string, Promise<ApiResult<unknown>>>();

/** GET /me/listings/:id, /me/properties/:id or /me/ads/:id — 200 for the visitor's own advert, 404 for anybody else's
 *  — or GET /me, the visitor's account, for a profile. Nothing is sent once the browser no longer holds the sign-in's
 *  mark (`signedOnly`). */
export function askIfMine(o: Owned, fetcher: typeof fetch = fresh): Promise<ApiResult<unknown>> {
  const path = ownerReadPath(o);
  const pending = asking.get(path);
  if (pending) return pending;
  const read = apiRequest("GET", path, undefined, fetcher, { signedOnly: true }).finally(() => asking.delete(path));
  asking.set(path, read);
  return read;
}

/**
 * The visitor's own account id (B1, GET /me), or null when nothing says it (nobody signed in, a refusal, no network): what a
 * list of contractor cards compares each card's account with, to leave the heart off the visitor's own (the app's
 * `viewerIsContractor`). The same read as a profile's `askIfMine`, by the same path, so a page that holds both asks once.
 */
export async function askMyAccountId(fetcher: typeof fetch = fresh): Promise<string | null> {
  const r = await askIfMine({ accountId: "" }, fetcher);
  const id = r.ok && r.status === 200 ? (r.data as { id?: unknown } | null)?.id : null;
  return typeof id === "string" && id !== "" ? id : null;
}
