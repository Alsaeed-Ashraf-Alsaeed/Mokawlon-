// منصة مقاولون — the browser's door to the new backend: same-origin /api/v1, JSON in and out, and the
// API's one error envelope, `{ error: { code, ... } }` (`backend/api/src/auth-routes.ts`, `fail`).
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
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiError };

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Sends `method` to `/api/v1${path}`, with `body` as JSON unless it is a GET or a DELETE. A request that never got an
 * answer is `network`; an answer that is not the envelope (an HTML error page from a proxy, a body that is
 * not JSON) is `internal`, never a code guessed from its status. A GET goes through the browser's HTTP
 * cache, which the catalogues' cache-control and etag are for.
 */
export async function apiRequest<T>(
  method: Method, path: string, body?: unknown, fetcher: typeof fetch = fetch,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetcher(`/api/v1${path}`, method === "GET" || method === "DELETE"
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

/** POSTs `body` to `/api/v1${path}` (`apiRequest`). */
export function apiPost<T>(path: string, body: unknown = {}, fetcher: typeof fetch = fetch): Promise<ApiResult<T>> {
  return apiRequest<T>("POST", path, body, fetcher);
}

/** GETs `/api/v1${path}` (`apiRequest`): no body, the cookies as for any call. */
export function apiGet<T>(path: string, fetcher: typeof fetch = fetch): Promise<ApiResult<T>> {
  return apiRequest<T>("GET", path, undefined, fetcher);
}
