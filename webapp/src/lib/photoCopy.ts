// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A photograph the customer holds by its ADDRESS alone, made theirs: the site half of the app's photo_copy.dart
// (3947bb6e). «اطلب هذا» carries an idea's photograph (or a book's) into «انشر مشروعك» by its address, and a new project
// keeps a photograph only by an upload of the customer's own, so at a create the browser fetches it and sends it
// through the same upload a picked photograph takes (re-encoded at the three sizes, `engine.upload`). The owner chose
// it, 15 Nov 2026 («do a»): the app uploads a copy at publish. The fetch is the browser's, as the app's is the phone's:
// it needs the photo host to answer the site's origin (CORS); a host that does not is a copy that fails, which keeps
// the photograph and names its gallery, as any failed copy does.

/** The most a copy fetches (kPhotoCopyMaxBytes): a body past this is not one of ours, and is not read to find out. */
export const PHOTO_COPY_MAX_BYTES = 25 * 1024 * 1024;
/** How long a copy's fetch may take, body and all (the Dart's `timeout`). */
export const PHOTO_COPY_TIMEOUT_MS = 30_000;
/** What a copy that cannot fetch an image throws: the code every photo path reads as «not uploaded». */
export const PHOTO_NOT_COPIED = "photo_not_uploaded";

const refused = () => new Error(PHOTO_NOT_COPIED);

/** The body, or null once it runs past `max` (read no further) or breaks off. */
async function readCapped(answer: Response, max: number): Promise<Uint8Array | null> {
  try {
    const reader = answer.body?.getReader();
    if (!reader) {
      const all = new Uint8Array(await answer.arrayBuffer());
      return all.byteLength > max ? null : all;
    }
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        void reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Fetches `url` as copyPhotoByAddress does: an http or https address with a host, else refused before a byte; then a
 * 200, a body that is not empty and at most {@link PHOTO_COPY_MAX_BYTES}, and a content type that is an image's or
 * none. The file is named as the Dart names it (png, webp, else jpg) and typed by that name. Throws
 * {@link PHOTO_NOT_COPIED} for any refusal, a network failure and a timeout alike.
 */
export async function fetchPhotoForCopy(
  url: string,
  { fetcher = fetch, timeoutMs = PHOTO_COPY_TIMEOUT_MS }: { fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<File> {
  let address: URL;
  try {
    address = new URL(url.trim());
  } catch {
    throw refused();
  }
  if ((address.protocol !== "https:" && address.protocol !== "http:") || !address.hostname) throw refused();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    let answer: Response;
    try {
      // No cookie of the site's goes to a photo host, and nothing cached without the host's answer to this origin.
      answer = await fetcher(address.href, { mode: "cors", credentials: "omit", cache: "no-store", signal: abort.signal });
    } catch {
      throw refused();
    }
    const type = (answer.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const declared = Number(answer.headers.get("content-length") ?? "");
    if (answer.status !== 200 || (type !== "" && !type.startsWith("image/")) || declared > PHOTO_COPY_MAX_BYTES) {
      void answer.body?.cancel().catch(() => {});
      throw refused();
    }
    const bytes = await readCapped(answer, PHOTO_COPY_MAX_BYTES);
    if (!bytes || bytes.byteLength === 0) throw refused();
    const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
    const typed = extension === "jpg" ? "image/jpeg" : `image/${extension}`;
    return new File([bytes as BlobPart], `copy.${extension}`, { type: typed });
  } finally {
    clearTimeout(timer);
  }
}

/** A photograph as the form holds it: its address, and the upload behind it (none for one held by its address alone). */
export interface HeldPhoto {
  url: string;
  uploadId: string | null;
}

export type CopyGallery = "sitePhotos" | "inspiration";

/** Whether a photograph has an upload of the customer's behind it. */
const sent = (p: HeldPhoto) => typeof p.uploadId === "string" && p.uploadId !== "";

/**
 * The form's _copyUnsent: each photograph of either gallery held by its address alone replaced by its copy (`copy`),
 * one after another in the galleries' order; one that fails is kept as it was, and its gallery named in `uncopied`.
 */
export async function copyUnsent(
  galleries: Record<CopyGallery, readonly HeldPhoto[]>,
  copy: (url: string) => Promise<HeldPhoto>,
): Promise<Record<CopyGallery, HeldPhoto[]> & { uncopied: Set<CopyGallery> }> {
  const uncopied = new Set<CopyGallery>();
  async function copied(photos: readonly HeldPhoto[], gallery: CopyGallery): Promise<HeldPhoto[]> {
    const out: HeldPhoto[] = [];
    for (const p of photos) {
      if (sent(p)) {
        out.push(p);
        continue;
      }
      try {
        out.push(await copy(p.url));
      } catch {
        out.push(p);
        uncopied.add(gallery);
      }
    }
    return out;
  }
  const sitePhotos = await copied(galleries.sitePhotos, "sitePhotos");
  const inspiration = await copied(galleries.inspiration, "inspiration");
  return { sitePhotos, inspiration, uncopied };
}
