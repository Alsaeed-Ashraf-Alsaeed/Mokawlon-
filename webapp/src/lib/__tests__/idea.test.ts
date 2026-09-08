// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { photoIdFor, photoUrlFromId } from "@/lib/models/idea";

/**
 * A gallery photo has no document of its own, so its URL is its id. That makes
 * the encode/decode round trip load-bearing: get it wrong and the detail page
 * cannot find the photo it is named after.
 *
 * It WAS wrong. `/ideas/[id]` decoded `params.id` a second time, and since Next
 * already decodes a route segment, every Firebase Storage URL — which carries
 * its object path percent-encoded as `/o/images%2Ffoo.jpg` — came out with a
 * literal `/` where `%2F` had been. Nothing matched, and the whole gallery's
 * detail view 404'd in production. These cases pin the shapes involved.
 */

/** What Firebase Storage actually hands back: `%2F` inside the path, plus a
 *  query string. Both halves matter — the `%2F` is what a second decode
 *  destroys, and the `?`/`&` are what force the id to be escaped at all. */
const STORAGE_URL =
  "https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com" +
  "/o/images%2Ft2_1788598928462325_533e3b9.webp" +
  "?alt=media&token=e0fab87e-c148-4ad3-9b41-3e8be023f562";

/** An Arabic filename, which Storage percent-encodes as UTF-8 — so the id ends
 *  up with `%25D9%2585`-style triple layers. Taken from a real gallery link. */
const ARABIC_URL =
  "https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com" +
  "/o/images%2F%D9%85%D9%82%D8%A7%D9%88%D9%84-1.jpg" +
  "?alt=media&token=677fc94f-60b7-4522-9cd6-dfa0c9c307c0";

/** What Next hands a page as `params.id`: the segment, decoded exactly once. */
const asRouteParam = (id: string): string => decodeURIComponent(id);

describe("a photo id survives the trip through a URL", () => {
  for (const [name, url] of [
    ["a Storage URL with an encoded path", STORAGE_URL],
    ["an Arabic filename", ARABIC_URL],
    ["a plain URL with nothing to escape", "https://example.com/a.jpg"],
  ] as const) {
    it(`round-trips ${name}`, () => {
      // One encode on the way out, one decode on the way in. This is the whole
      // contract, and it is the router that performs the decode.
      expect(asRouteParam(photoIdFor(url))).toBe(url);
    });
  }

  it("escapes the characters that would otherwise split the path", () => {
    const id = photoIdFor(STORAGE_URL);
    expect(id).not.toContain("/");
    expect(id).not.toContain("?");
    expect(id).not.toContain("&");
    // The `%2F` already in the URL becomes `%252F` — the layer a second decode
    // eats.
    expect(id).toContain("%252F");
  });
});

describe("decoding twice is the bug, and the page must not do it", () => {
  it("mangles an encoded path separator", () => {
    const fromRouter = asRouteParam(photoIdFor(STORAGE_URL));
    expect(fromRouter).toBe(STORAGE_URL); // correct after one decode
    // …and wrong after two: `%2F` collapses into a real slash, so the string no
    // longer equals any `imageUrl` in the gallery and the page 404s.
    expect(photoUrlFromId(fromRouter)).not.toBe(STORAGE_URL);
    expect(photoUrlFromId(fromRouter)).toContain("/o/images/t2_");
  });

  it("is invisible on a URL with nothing left to decode", () => {
    // Why only /ideas broke: a date or a phone has no percent-escape left after
    // the router's decode, so the second one is a no-op and those routes were
    // fine. The bug needed a URL that still contained a `%`.
    const plain = asRouteParam(photoIdFor("https://example.com/a.jpg"));
    expect(photoUrlFromId(plain)).toBe(plain);
  });
});
