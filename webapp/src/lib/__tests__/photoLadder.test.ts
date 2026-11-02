// منصة مقاولون — the photo ladder (W-2d, `../photoLadder`): the app's three sizes, read from the Dart that defines
// them, each fitted inside both of its edges and never upscaled; WebP where the canvas writes it and JPEG for every size
// where it does not; and the refusals: a GIF, a file the browser cannot decode, a full size past U1's ceiling. The
// canvas is stood in here, and the browser run draws through a real one.
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LADDER, MAX_BYTES, fullOnlyPhoto, ladderPhoto, scaleFor } from "../photoLadder";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
afterEach(() => vi.unstubAllGlobals());

describe("the app's ladder", () => {
  it("each size is ImageVariants' own: its two edges and its quality, read from the Dart", () => {
    const dart = repo("mobile-app/lib/data/images/image_variants.dart");
    const variant = (name: string) => {
      const m = new RegExp(`static const ImageVariant ${name} = ImageVariant\\(([\\s\\S]*?)\\);`).exec(dart);
      expect(m, name).toBeTruthy();
      const num = (field: string) => Number(new RegExp(`${field}: (\\d+)`).exec(m![1])?.[1]);
      return { name, shortEdge: num("shortEdge"), longEdge: num("longEdge"), quality: num("quality") / 100 };
    };
    expect(LADDER).toEqual([variant("full"), variant("medium"), variant("small")]);
  });

  it("U1's ceiling is the API's, read from its route", () => {
    const routes = repo("backend/api/src/me-routes.ts");
    expect(routes).toContain(`bytes: { type: 'integer', minimum: 1, maximum: ${MAX_BYTES} }`);
  });

  it("a size fits inside both of its edges, a panorama by its long one, and nothing is drawn larger than it was", () => {
    const [full, medium, small] = LADDER;
    expect(scaleFor(4000, 3000, full)).toBeCloseTo(1280 / 3000);
    expect(scaleFor(3000, 4000, full)).toBeCloseTo(1280 / 3000);
    expect(scaleFor(4000, 1000, full)).toBeCloseTo(1920 / 4000);
    expect(scaleFor(800, 600, full)).toBe(1);
    expect(scaleFor(800, 600, medium)).toBeCloseTo(480 / 600);
    expect(scaleFor(800, 600, small)).toBeCloseTo(240 / 600);
  });
});

/** A canvas that writes `writes` (or PNG for any other type, as a browser that cannot write it does), sized `bytes`. */
function canvas(writes: string[], bytes = (rung: number) => 100 - rung) {
  const drawn: Array<{ width: number; height: number; type: string; quality: number }> = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })));
  vi.stubGlobal("document", {
    createElement: () => {
      const c = {
        width: 0, height: 0,
        getContext: () => ({ drawImage: vi.fn(), imageSmoothingQuality: "low" }),
        toBlob: (done: (b: Blob) => void, type: string, quality: number) => {
          drawn.push({ width: c.width, height: c.height, type, quality });
          const written = writes.includes(type) ? type : "image/png";
          done(new Blob([new Uint8Array(bytes(drawn.length - 1))], { type: written }));
        },
      };
      return c;
    },
  });
  return drawn;
}

describe("ladderPhoto", () => {
  it("writes the three sizes in WebP where the canvas can, each fitted to its rung, at its quality", async () => {
    const drawn = canvas(["image/webp", "image/jpeg"]);
    const r = await ladderPhoto(new Blob(["x"], { type: "image/jpeg" }));
    expect(r).toMatchObject({ ok: true, contentType: "image/webp" });
    expect(drawn).toEqual([
      { width: 1707, height: 1280, type: "image/webp", quality: 0.82 },
      { width: 640, height: 480, type: "image/webp", quality: 0.8 },
      { width: 320, height: 240, type: "image/webp", quality: 0.78 },
    ]);
  });

  it("where the canvas cannot write WebP, every size is JPEG", async () => {
    const drawn = canvas(["image/jpeg"]);
    const r = await ladderPhoto(new Blob(["x"], { type: "image/png" }));
    expect(r).toMatchObject({ ok: true, contentType: "image/jpeg" });
    if (!r.ok) throw new Error("refused");
    expect([r.full.type, r.rungs.medium.type, r.rungs.small.type]).toEqual(["image/jpeg", "image/jpeg", "image/jpeg"]);
    expect(drawn.map((d) => d.type)).toEqual(["image/webp", "image/jpeg", "image/jpeg", "image/jpeg"]);
  });

  it("refuses a GIF without drawing it, a file the browser cannot decode, a canvas that writes neither, and a full size past the ceiling", async () => {
    let drawn = canvas(["image/webp"]);
    expect(await ladderPhoto(new Blob(["GIF89a"], { type: "image/gif" }))).toEqual({ ok: false, code: "unsupported_type" });
    expect(drawn).toEqual([]);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new DOMException("undecodable"); }));
    expect(await ladderPhoto(new Blob(["?"], { type: "image/heic" }))).toEqual({ ok: false, code: "unsupported_type" });
    drawn = canvas([]);
    expect(await ladderPhoto(new Blob(["x"], { type: "image/jpeg" }))).toEqual({ ok: false, code: "unsupported_type" });
    canvas(["image/webp"], (rung) => (rung === 0 ? MAX_BYTES + 1 : 10));
    expect(await ladderPhoto(new Blob(["x"], { type: "image/jpeg" }))).toEqual({ ok: false, code: "upload_too_large" });
  });
});

describe("fullOnlyPhoto (a private document: the full size alone; VERIFY-API)", () => {
  it("writes the full size alone, in WebP where the canvas can and JPEG where it cannot", async () => {
    let drawn = canvas(["image/webp", "image/jpeg"]);
    expect(await fullOnlyPhoto(new Blob(["x"], { type: "image/jpeg" }))).toMatchObject({ ok: true, contentType: "image/webp" });
    expect(drawn).toEqual([{ width: 1707, height: 1280, type: "image/webp", quality: 0.82 }]);
    drawn = canvas(["image/jpeg"]);
    const r = await fullOnlyPhoto(new Blob(["x"], { type: "image/png" }));
    expect(r).toMatchObject({ ok: true, contentType: "image/jpeg" });
    if (!r.ok) throw new Error("refused");
    expect(r.full.type).toBe("image/jpeg");
    expect(r).not.toHaveProperty("rungs");
    expect(drawn.map((d) => d.type)).toEqual(["image/webp", "image/jpeg"]);
  });

  it("refuses as the ladder does: a GIF undrawn, an undecodable file, a canvas that writes neither, past the ceiling", async () => {
    const drawn = canvas(["image/webp"]);
    expect(await fullOnlyPhoto(new Blob(["GIF89a"], { type: "image/gif" }))).toEqual({ ok: false, code: "unsupported_type" });
    expect(drawn).toEqual([]);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new DOMException("undecodable"); }));
    expect(await fullOnlyPhoto(new Blob(["?"], { type: "image/heic" }))).toEqual({ ok: false, code: "unsupported_type" });
    canvas([]);
    expect(await fullOnlyPhoto(new Blob(["x"], { type: "image/jpeg" }))).toEqual({ ok: false, code: "unsupported_type" });
    canvas(["image/webp"], () => MAX_BYTES + 1);
    expect(await fullOnlyPhoto(new Blob(["x"], { type: "image/jpeg" }))).toEqual({ ok: false, code: "upload_too_large" });
    canvas(["image/webp"], () => MAX_BYTES);
    expect(await fullOnlyPhoto(new Blob(["x"], { type: "image/jpeg" }))).toMatchObject({ ok: true });
  });
});
