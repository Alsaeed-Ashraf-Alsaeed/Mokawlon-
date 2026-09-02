"use client";

/**
 * Uploading an image from the browser.
 *
 * The phone app compresses with `flutter_image_compress` and writes through
 * `putFile`. Neither exists here: `putFile` takes a `dart:io` File, and the web
 * has a `Blob`. So the shape of the pipeline is the same — downscale, re-encode,
 * upload, hand back a download URL — but every step is the browser's own.
 *
 * ## Where things go
 *
 * `storage.rules` allows exactly two prefixes and denies everything else:
 *
 *   images/{objectId}                        public read, image/* only
 *   verificationDocs/{phone}/{objectId}      signed-in read, image/* only
 *
 * A path outside those is refused, so both are named here rather than composed
 * at call sites.
 *
 * ## What is stored
 *
 * A URL string, written into a field some other feature owns — `imageUrl` on a
 * user, `imagesUrl` (singular field, plural name) on a listing, `images[]` on a
 * request. There is no per-photo document and no stored width, height or byte
 * size anywhere, so nothing downstream can know an image's dimensions without
 * loading it.
 */
import {
  getDownloadURL,
  ref,
  uploadBytes,
  type UploadMetadata,
} from "firebase/storage";
import { storage } from "@/lib/firebase/client";

/** The rules accept `image/*` only, so anything else fails at the bucket. */
export const ACCEPTED = "image/jpeg,image/png,image/webp,image/gif";

/**
 * The longest edge kept on upload.
 *
 * Matches what the app's ladder tops out at. Full-resolution phone photos are
 * 3–8 MB and no surface in this product renders one larger than this, so the
 * bytes would be paid for on every view and never used.
 */
const MAX_EDGE = 1600;
const QUALITY = 0.82;

export interface UploadResult {
  /** The download URL to persist. */
  url: string;
  /** The storage path, for `verificationRequests.documentPath`, which stores a
   *  path rather than a URL so the document stays behind the rules. */
  path: string;
}

/**
 * Downscale and re-encode, unless the file is a GIF.
 *
 * A GIF is passed through untouched: drawing one to a canvas keeps the first
 * frame and silently throws the animation away, which is worse than sending the
 * original bytes.
 */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;

  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file; // Undecodable here; let the bucket judge it.

  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > MAX_EDGE ? MAX_EDGE / longest : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", QUALITY),
  );
  // Re-encoding can make a small PNG bigger. Keep whichever is smaller.
  return blob && blob.size < file.size ? blob : file;
}

/**
 * A collision-resistant object id.
 *
 * `crypto.randomUUID` rather than a timestamp: two uploads in the same
 * millisecond from different devices would otherwise overwrite each other, and
 * the loser's document would point at the winner's photo.
 */
const objectId = (ext: string) => `${crypto.randomUUID()}.${ext}`;

const extFor = (type: string) =>
  type === "image/png" ? "png" : type === "image/webp" ? "webp" : type === "image/gif" ? "gif" : "jpg";

async function put(path: string, blob: Blob, contentType: string): Promise<UploadResult> {
  const metadata: UploadMetadata = {
    contentType,
    // A year: these objects are immutable — a new upload gets a new id rather
    // than replacing one — so there is nothing to revalidate.
    cacheControl: "public, max-age=31536000, immutable",
  };
  const r = ref(storage, path);
  await uploadBytes(r, blob, metadata);
  return { url: await getDownloadURL(r), path };
}

/** A public image: profile photo, listing, request photo, chat attachment. */
export async function uploadPublicImage(file: File): Promise<UploadResult> {
  const blob = await prepare(file);
  const type = blob.type || file.type || "image/jpeg";
  return put(`images/${objectId(extFor(type))}`, blob, type);
}

/**
 * A verification document.
 *
 * Goes under `verificationDocs/{phone}/`, which only a signed-in caller may
 * read — these are commercial registration papers, and the whole point of the
 * separate prefix is that they are not world-readable the way `images/` is.
 *
 * The caller stores the returned **path**, not the URL: a download URL carries
 * a token that bypasses the rule entirely, which is exactly what the app avoids
 * by persisting `documentPath`.
 */
export async function uploadVerificationDoc(
  file: File,
  phone: string,
): Promise<UploadResult> {
  const blob = await prepare(file);
  const type = blob.type || file.type || "image/jpeg";
  return put(`verificationDocs/${phone}/${objectId(extFor(type))}`, blob, type);
}
