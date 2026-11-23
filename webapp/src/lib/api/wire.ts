// منصة مقاولون — one exchange with the new backend from the browser: same-origin /api/v1, JSON in and out, and the
// API's one error envelope, `{ error: { code, ... } }` (`backend/api/src/auth-routes.ts`, `fail`). The door
// (`./client`) asks once more through it after one refresh; sign-in (`./auth`) sends through it directly, because a
// refresh is one of its own requests, and A2, A3 and A5 hold the lock a refresh would wait for.
//
// Same origin, because the API sends no CORS on purpose and keeps a browser's tokens in HttpOnly cookies:
// the browser sends them, and no script here ever holds one. No `X-Mokawlon-Build` header: that header is
// how the API knows the app, which gets its tokens in the body instead (and skips the cross-site check a
// browser's cookies need).

/** A refusal, by the code the API chose — never by status — with what some codes carry. */
export interface ApiError {
  code: string;
  reason?: string;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;
  field?: string;
  /** D10's 404 for a project its customer REPLACED (0511): the id of the customer's own live replacement (the last of a chain), said
   *  to its owner alone — a stranger and a contractor get a plain 404. A page that opens an id and meets it opens that id. */
  replacedBy?: string;
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiError };

export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Sends `method` to `/api/v1${path}` once, with `body` as JSON — never for a GET, and for a DELETE only when it has one:
 * B6 (DELETE /me) takes the deletion code in its body (W-11a), and every other DELETE sends none, with no Content-Type,
 * because the API refuses a JSON Content-Type on an empty body. A request that never
 * got an answer is `network`; an answer that is not the envelope (an HTML error page from a proxy, a body that is
 * not JSON) is `internal`, never a code guessed from its status. A GET goes through the browser's HTTP
 * cache, which the catalogues' cache-control and etag are for.
 */
export async function sendOnce<T>(
  method: Method, path: string, body?: unknown, fetcher: typeof fetch = fetch,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetcher(`/api/v1${path}`, method === "GET" || (method === "DELETE" && body === undefined)
      ? { method, credentials: "same-origin" }
      : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}), credentials: "same-origin" });
  } catch {
    return { ok: false, status: 0, error: { code: "network" } };
  }
  let data: unknown = null;
  if (res.status !== 204) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (res.ok) return { ok: true, status: res.status, data: data as T };
  const error = (data as { error?: Partial<ApiError> } | null)?.error;
  return {
    ok: false,
    status: res.status,
    error: error && typeof error.code === "string" ? (error as ApiError) : { code: "internal" },
  };
}
