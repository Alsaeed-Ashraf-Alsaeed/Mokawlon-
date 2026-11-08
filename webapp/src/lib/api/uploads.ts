// منصة مقاولون — a public photo to the new backend's store, as the app's UploadsApi.uploadPhoto sends one, and a
// contractor's private verification document as its uploadVerificationDocument does
// (mobile-app/lib/data/api/uploads_api.dart; W-2d): U1 signs a PUT per size for keys the database chose
// (backend/api/src/me-routes.ts), the browser sends each size straight to the store, and U2 reports what the store
// has and the address the photo is served at. The bytes never pass through the API.
//
// Each refusal reads by the app's code: `daily_limit`, which on U1 and U2 is the uploads' own cap, as
// `upload_daily_limit` (the table's `daily_limit` is the sign-in code's); a store that refuses a PUT, or a completion
// that names no address, as `upload_failed`; a PUT that never got an answer as `network`.
import { apiPost, type ApiError, type ApiResult } from "./client";

/** A photo the store has, checked: the id the write routes take, and the address it is served at. */
export interface UploadedPhoto {
  id: string;
  url: string;
}

/** A photo's bytes: the full size and, together or not at all, its two smaller sizes, all in `contentType`. */
export interface PhotoBytes {
  contentType: string;
  full: Blob;
  rungs?: { medium: Blob; small: Blob };
}

/** One signed PUT, as U1 answers it (and Q6a, `./complaints`). */
export interface SignedPut {
  url?: unknown;
  headers?: unknown;
  /** How long the signature lives: a PUT still unanswered then cannot be one the store takes (rev11's SI-b). */
  expiresInSeconds?: unknown;
}

const labelled = (e: ApiError): ApiError => (e.code === "daily_limit" ? { ...e, code: "upload_daily_limit" } : e);
const refused = (code: string): ApiResult<never> => ({ ok: false, status: 0, error: { code } });

/** U1, a PUT per size, U2: the photo's id and address, or the refusal that stopped it. */
export async function uploadPhoto(photo: PhotoBytes, fetcher: typeof fetch = fetch): Promise<ApiResult<UploadedPhoto>> {
  const signed = await apiPost<{ id?: unknown; upload?: SignedPut; rungs?: { medium?: SignedPut; small?: SignedPut } }>("/uploads/sign", {
    kind: "public_image",
    contentType: photo.contentType,
    bytes: photo.full.size,
    ...(photo.rungs ? { rungs: { medium: photo.rungs.medium.size, small: photo.rungs.small.size } } : {}),
  }, fetcher);
  if (!signed.ok) return { ...signed, error: labelled(signed.error) };
  const id = typeof signed.data.id === "string" ? signed.data.id : "";
  if (!id) return refused("upload_failed");
  const puts: Array<[SignedPut | undefined, Blob]> = [[signed.data.upload, photo.full]];
  if (photo.rungs) {
    const r = signed.data.rungs;
    if (!r?.medium || !r?.small) return refused("upload_failed");
    puts.push([r.medium, photo.rungs.medium], [r.small, photo.rungs.small]);
  }
  const sent = await Promise.all(puts.map(([put, bytes]) => putTo(put, photo.contentType, bytes, fetcher)));
  const failed = sent.find((code) => code !== null);
  if (failed) return refused(failed);
  const done = await apiPost<{ done?: unknown; url?: unknown }>(`/uploads/${id}/complete`, {}, fetcher);
  if (!done.ok) return { ...done, error: labelled(done.error) };
  if (done.data.done !== true || typeof done.data.url !== "string" || !done.data.url) return refused("upload_failed");
  return { ok: true, status: done.status, data: { id, url: done.data.url } };
}

/** A private document's bytes: one size, as `fullOnlyPhoto` makes it. */
export interface DocumentBytes {
  contentType: string;
  full: Blob;
}

/**
 * A contractor's verification document (V1), as the app's UploadsApi.uploadVerificationDocument sends it (its
 * `_private`; VERIFY-API): the private `verification_doc` kind, one size and no smaller ones (U1 refuses rungs for it),
 * and U2's `done` with no address, since a private object is served only where it was signed. Answers the upload id P1
 * names, or the refusal that stopped it, each read by the app's code as `uploadPhoto`'s are.
 */
export function uploadVerificationDocument(doc: DocumentBytes, fetcher: typeof fetch = fetch): Promise<ApiResult<{ id: string }>> {
  return uploadPrivate("verification_doc", doc, fetcher);
}

/**
 * A photograph for a message (J5, CHAT-PHOTOS; 0364): the private `chat_image` kind, one size (`fullOnlyPhoto`), sent
 * as the verification document is. Answers the upload id J5 takes; the picture is then read only through the API's own
 * address for the message, which signs a GET for its two parties.
 */
export function uploadChatPhoto(photo: DocumentBytes, fetcher: typeof fetch = fetch): Promise<ApiResult<{ id: string }>> {
  return uploadPrivate("chat_image", photo, fetcher);
}

/**
 * A milestone's evidence photograph (E5; the app's UploadsApi.uploadEvidence): the private `stage_evidence` kind, one
 * size, sent as the chat's photograph is. Answers the upload id E5 attaches; the picture is then read only through the
 * schedule's own address, which signs a GET for its two parties.
 */
export function uploadStageEvidence(photo: DocumentBytes, fetcher: typeof fetch = fetch): Promise<ApiResult<{ id: string }>> {
  return uploadPrivate("stage_evidence", photo, fetcher);
}

async function uploadPrivate(
  kind: "verification_doc" | "chat_image" | "stage_evidence", doc: DocumentBytes, fetcher: typeof fetch,
): Promise<ApiResult<{ id: string }>> {
  const signed = await apiPost<{ id?: unknown; upload?: SignedPut }>("/uploads/sign", {
    kind,
    contentType: doc.contentType,
    bytes: doc.full.size,
  }, fetcher);
  if (!signed.ok) return { ...signed, error: labelled(signed.error) };
  const id = typeof signed.data.id === "string" ? signed.data.id : "";
  if (!id) return refused("upload_failed");
  const failed = await putTo(signed.data.upload, doc.contentType, doc.full, fetcher);
  if (failed) return refused(failed);
  const done = await apiPost<{ done?: unknown }>(`/uploads/${id}/complete`, {}, fetcher);
  if (!done.ok) return { ...done, error: labelled(done.error) };
  if (done.data.done !== true) return refused("upload_failed");
  return { ok: true, status: done.status, data: { id } };
}

/**
 * One signed PUT, straight to the store, with the headers the signature fixed: null when the store took it, else the
 * code to read. No cookies: the store is another origin, and the signature is the whole of the permission.
 */
export async function putTo(put: SignedPut | undefined, contentType: string, bytes: Blob, fetcher: typeof fetch): Promise<string | null> {
  if (!put || typeof put.url !== "string") return "upload_failed";
  let url: URL;
  try {
    url = new URL(put.url);
  } catch {
    return "upload_failed";
  }
  const headers: Record<string, string> = {};
  if (put.headers && typeof put.headers === "object") {
    for (const [k, v] of Object.entries(put.headers as Record<string, unknown>)) headers[k.toLowerCase()] = String(v);
  }
  headers["content-type"] ??= contentType;
  // The browser sets the length from the body, and a script may not name it.
  delete headers["content-length"];
  // Bounded by the signature's own life (rev11's SI-b): a PUT nobody answered by then is given up, and the page says
  // so, where it waited for ever with its input disabled.
  const life = typeof put.expiresInSeconds === "number" && put.expiresInSeconds > 0 ? put.expiresInSeconds : null;
  let res: Response;
  try {
    res = await fetcher(url.toString(), {
      method: "PUT", headers, body: bytes, credentials: "omit",
      ...(life !== null ? { signal: AbortSignal.timeout(life * 1000) } : {}),
    });
  } catch {
    return "network";
  }
  return res.ok ? null : "upload_failed";
}
