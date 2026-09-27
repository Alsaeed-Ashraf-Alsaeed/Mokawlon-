// منصة مقاولون — a gallery as one ordered list of uploads and kept addresses (H4i, 0302).
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A draft names its photographs one of two ways: `uploadIds` — uploads only, as every create and
// every edit sent until H4i — or `photos`, one ordered list whose entries are an upload or a KEPT
// address: a photograph the migration carried over with no upload behind it, which the row still
// holds. The route admits exactly one of the two, and so does `photoList`. This module turns either
// into the one list, and says which door the list needs: `*_photos_set` (uuid[]) when it keeps
// nothing — so every path that existed before H4i reaches the door it always did — and
// `*_photos_put` (jsonb, 0302) when it keeps something.

export type DraftPhoto = { uploadId: string } | { keep: string };

/**
 * The draft's photographs as one ordered list, whichever way it named them.
 *
 * EXACTLY ONE WAY, OR IT THROWS. The route's schema already refuses both and neither with a 400;
 * this says it again to a caller that has no route in front of it — the website's server code calls
 * core directly. Both would leave one list silently ignored, and NEITHER would read as an empty
 * gallery, which a replace then SAVES: a wipe of every photograph that nobody asked for. Before H4i
 * the field was required by its type, so the same caller could not compile; a loud refusal is the
 * nearest runtime equivalent.
 */
export function photoList(draft: { uploadIds?: string[]; photos?: DraftPhoto[] }): DraftPhoto[] {
  const byUploads = draft.uploadIds !== undefined, byList = draft.photos !== undefined;
  if (byUploads === byList) throw new Error('a draft names its gallery exactly one way: uploads, or the ordered list');
  return byList ? (draft.photos as DraftPhoto[]) : (draft.uploadIds as string[]).map((uploadId) => ({ uploadId }));
}

export const keeps = (list: DraftPhoto[]): boolean => list.some((p) => 'keep' in p);

/**
 * Whether the list names one photograph twice: an upload by any spelling of its id — the database
 * compares uuids, so capitals are the same upload, and the route's `uniqueItems` compares strings
 * and cannot see it — or one kept address twice. Refused by name, never collapsed: a client that
 * sends a photograph twice meant to send it once. Asked HERE, before either door, because the doors
 * disagree: `*_photos_put` (0302) and the projects' `request_photos_set` (0254) refuse a repeat,
 * and the three boards' `*_photos_set` (0239, 0246, 0251) would store the photograph twice.
 */
export function repeatsAPhoto(list: DraftPhoto[]): boolean {
  const seen = new Set(list.map((p) => ('keep' in p ? `keep:${p.keep}` : `upload:${p.uploadId.toLowerCase()}`)));
  return seen.size !== list.length;
}

/** The uploads alone, for `*_photos_set` — only ever called on a list that keeps nothing. */
export function uploadIdsOf(list: DraftPhoto[]): string[] {
  return list.map((p) => {
    if ('keep' in p) throw new Error('uploadIdsOf on a list that keeps an address; that list goes to *_photos_put');
    return p.uploadId;
  });
}

/** The list as `*_photos_put` takes it: [{"upload": id} | {"keep": address}], in order. */
export function putJson(list: DraftPhoto[]): string {
  return JSON.stringify(list.map((p) => ('keep' in p ? { keep: p.keep } : { upload: p.uploadId })));
}

/**
 * The refusals only `*_photos_put` can give, by name: a kept address the row does not hold as an
 * address-only photograph (`photo_gone`), an uploaded photograph's address sent as a keep
 * (`photo_has_upload`) — each told to the customer as "reopen the form" — and one photograph twice.
 */
export type KeepRefusal = 'photo_gone' | 'photo_has_upload' | 'duplicate_photo';
export const KEEP_REFUSALS: readonly KeepRefusal[] = ['photo_gone', 'photo_has_upload', 'duplicate_photo'];
export const isKeepRefusal = (o: unknown): o is KeepRefusal => KEEP_REFUSALS.includes(o as KeepRefusal);
