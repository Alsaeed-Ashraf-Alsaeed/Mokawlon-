// منصة مقاولون — دفاتر الأفكار on the new backend (W-4b): the caller's own books, through the door, signed by the
// session's cookies. Every one of them is the caller's under row security; another account's book, or nobody's, is
// 404 to all four.
import { apiRequest, type ApiResult } from "./client";
import type { Ideabook, IdeabookPhotoDraft, IdeabookSummary } from "../../../../backend/core/src/ideabooks.ts";

export type { Ideabook, IdeabookPhoto, IdeabookPhotoDraft, IdeabookSummary } from "../../../../backend/core/src/ideabooks.ts";

/** N1 (GET /me/ideabooks): the shelf, most recently touched first; asked with a picture, each book says whether it
 *  holds it (`holds`). */
export function readMyIdeabooks(image?: string, fetcher?: typeof fetch): Promise<ApiResult<{ items: IdeabookSummary[] }>> {
  const q = image === undefined ? "" : `?image=${encodeURIComponent(image)}`;
  return apiRequest("GET", `/me/ideabooks${q}`, undefined, fetcher);
}

/** N2 (GET /me/ideabooks/:id): one book with its photos in order; 404 when it is not mine. */
export function readIdeabook(id: string, fetcher?: typeof fetch): Promise<ApiResult<Ideabook>> {
  return apiRequest("GET", `/me/ideabooks/${encodeURIComponent(id)}`, undefined, fetcher);
}

/** N3 (PUT /me/ideabooks/:id): create or replace, the photos whole in the order sent. A picture already in the book
 *  keeps its row (0336): a field left out keeps its stored value. 422 `shelf_full` (reason `twenty`); 409 `conflict`
 *  (reason `duplicate_photo` or `unknown_subject`); 404 for somebody else's id. */
export function putIdeabook(id: string, title: string, items: IdeabookPhotoDraft[], fetcher?: typeof fetch): Promise<ApiResult<Ideabook>> {
  return apiRequest("PUT", `/me/ideabooks/${encodeURIComponent(id)}`, { title, items }, fetcher);
}

/** N4 (DELETE /me/ideabooks/:id): the book and its photos; 404 when it is not mine. */
export function deleteIdeabook(id: string, fetcher?: typeof fetch): Promise<ApiResult<null>> {
  return apiRequest("DELETE", `/me/ideabooks/${encodeURIComponent(id)}`, undefined, fetcher);
}
