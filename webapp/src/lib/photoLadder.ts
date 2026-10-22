// منصة مقاولون — a picked photo as the new backend takes one (W-2d): re-encoded at the app's three sizes
// (mobile-app/lib/data/images/image_variants.dart, ImageVariants; photo_ladder.dart): the full size within 1280 on its
// short edge and 1920 on its long, medium within 480 and 720, small within 240 and 360, never upscaled, at the app's
// qualities; WebP where the browser's canvas writes it and JPEG where it does not, every size in the full size's type.
// With both smaller sizes U1 mints the `t2_` address every list can take its smallest fitting size from (0295).
//
// THE ORIGINAL NEVER GOES, as in the app's API build (mokawlon-c8, H4c-1 F1): what a canvas writes carries nothing the
// camera wrote into the file, the coordinates included, and the server does not read the bytes. So a file the browser
// cannot decode is refused, not sent as picked, and so is a GIF: a canvas keeps its first frame, and the app refuses
// one too (0295 signs WebP, JPEG and PNG). A full size past U1's ceiling, 8 MiB, is refused before anything is signed.

/** One size of the app's ladder: the box it fits within, and the quality it is written at. */
export interface Rung {
  name: "full" | "medium" | "small";
  shortEdge: number;
  longEdge: number;
  quality: number;
}

/** The app's ladder (ImageVariants.full, .medium, .small), largest first; photoLadder.test.ts holds it to the Dart. */
export const LADDER: readonly Rung[] = [
  { name: "full", shortEdge: 1280, longEdge: 1920, quality: 0.82 },
  { name: "medium", shortEdge: 480, longEdge: 720, quality: 0.8 },
  { name: "small", shortEdge: 240, longEdge: 360, quality: 0.78 },
];

/** U1's ceiling on one object (me-routes.ts, `bytes` at most 8388608). */
export const MAX_BYTES = 8 * 1024 * 1024;

/** The scale that fits `width` x `height` within a rung's two edges, never above 1. */
export function scaleFor(width: number, height: number, rung: Rung): number {
  return Math.min(1, rung.shortEdge / Math.min(width, height), rung.longEdge / Math.max(width, height));
}

export type Laddered =
  | { ok: true; contentType: "image/webp" | "image/jpeg"; full: Blob; rungs: { medium: Blob; small: Blob } }
  | { ok: false; code: "unsupported_type" | "upload_too_large" };

/** The three sizes of `file`, or the code that refuses it (`./api/messages` has the app's sentence for each). */
export async function ladderPhoto(file: Blob): Promise<Laddered> {
  if (file.type === "image/gif") return { ok: false, code: "unsupported_type" };
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { ok: false, code: "unsupported_type" };
  try {
    // A browser whose canvas cannot write WebP hands back PNG instead; the full size is asked once, then JPEG.
    let contentType: "image/webp" | "image/jpeg" = "image/webp";
    let full = await draw(bitmap, LADDER[0], contentType);
    if (full?.type !== contentType) {
      contentType = "image/jpeg";
      full = await draw(bitmap, LADDER[0], contentType);
    }
    const medium = await draw(bitmap, LADDER[1], contentType);
    const small = await draw(bitmap, LADDER[2], contentType);
    if (full?.type !== contentType || medium?.type !== contentType || small?.type !== contentType) {
      return { ok: false, code: "unsupported_type" };
    }
    if (full.size > MAX_BYTES) return { ok: false, code: "upload_too_large" };
    return { ok: true, contentType, full, rungs: { medium, small } };
  } finally {
    bitmap.close();
  }
}

/** One size, drawn and written; null when the canvas could not be had or wrote nothing. */
async function draw(bitmap: ImageBitmap, rung: Rung, type: string): Promise<Blob | null> {
  const scale = scaleFor(bitmap.width, bitmap.height, rung);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, rung.quality));
}
