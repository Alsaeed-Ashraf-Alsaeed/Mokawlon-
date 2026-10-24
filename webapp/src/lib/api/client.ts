// منصة مقاولون — the browser's door to the new backend: every request a page makes goes through `apiRequest`,
// one exchange (`./wire`) and, when the API did not take the access token, one refresh and one more.
//
// The access token, `mk_at`, lives fifteen minutes and the browser drops it then, while the mark that draws the
// signed-in widgets, `mk_in`, lasts as long as the sign-in (`@/lib/auth/signedInMark`). Nothing on a public page
// renewed the token, so past those fifteen minutes the save toggle and the offer form were refused and drew nothing,
// and the view counter asked with no token at all (the W-2x review's F1 and F2), as did a form on a /me page left open
// that long. The app refreshes once and asks again (ApiClient's `_exchange`, mobile-app/lib/data/api/api_client.dart),
// on the codes `REFRESH_FIRST` holds; so does this door. A request refused because the session is over
// (`SESSION_OVER`) takes the same road: the refresh is refused, the sign-in ends in place, and the request goes again.
import { REFRESH_FIRST, SESSION_OVER, refresh } from "./auth";
import { sendOnce, type ApiResult, type Method } from "./wire";

export type { ApiError, ApiResult } from "./wire";

/**
 * Sends `method` to `/api/v1${path}` (`sendOnce`: no answer is `network`, an answer that is not the envelope
 * `internal`, a GET through the browser's HTTP cache). A 401 whose code is in REFRESH_FIRST — the token lapsed, one
 * the API cannot verify, or none sent — is asked once more after one `refresh`, which every request refused meanwhile
 * shares. After a refresh that renewed the token the second request is signed. After one the API refused, which
 * cleared the sign-in's cookies, it goes as a guest, as the app asks an optional sign-in again: a route that takes
 * guests answers one, and a route that needs a sign-in refuses it again, and that refusal stands. A refresh that got
 * no answer is this request's failure. Never more than once: the second answer stands, whatever it is.
 *
 * A 401 in SESSION_OVER — the sign-in was ended elsewhere while this tab's token still lives — is the same road: the
 * refresh the API refuses for an ended session ends it here too (the app's _sessionOver, the W-2z review's F1). Until
 * then such a refusal left the page drawing a sign-in that was over, until the token lapsed.
 */
export async function apiRequest<T>(
  method: Method, path: string, body?: unknown, fetcher: typeof fetch = fetch,
): Promise<ApiResult<T>> {
  const first = await sendOnce<T>(method, path, body, fetcher);
  if (first.ok || first.status !== 401) return first;
  const code = first.error.code;
  if (!(REFRESH_FIRST as readonly string[]).includes(code) && !(SESSION_OVER as readonly string[]).includes(code)) return first;
  const renewed = await refresh(fetcher);
  if (!renewed.ok && renewed.status !== 401) return renewed;
  return sendOnce<T>(method, path, body, fetcher);
}

/** POSTs `body` to `/api/v1${path}` (`apiRequest`). */
export function apiPost<T>(path: string, body: unknown = {}, fetcher: typeof fetch = fetch): Promise<ApiResult<T>> {
  return apiRequest<T>("POST", path, body, fetcher);
}

/** GETs `/api/v1${path}` (`apiRequest`): no body, the cookies as for any call. */
export function apiGet<T>(path: string, fetcher: typeof fetch = fetch): Promise<ApiResult<T>> {
  return apiRequest<T>("GET", path, undefined, fetcher);
}
