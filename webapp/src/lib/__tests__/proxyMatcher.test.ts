// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The middleware matcher, tested as the regular expression Next compiles it to.
 *
 * It is a string in `config`, so nothing type-checks it and nothing exercised
 * it — and a change to it is invisible until a page quietly stops going through
 * the middleware. That is exactly what happened: the exclusion was written as
 * "any path with a file extension", and every id in this product is a timestamp
 * ending in microseconds, so `/requests/2026-09-04 09:15:22.418000` and all 624
 * legacy `/marketplace/{phone}__{date}` links were skipped. They lost the CSP,
 * and the legacy links lost their 301 and began serving «غير موجود» with a 200.
 *
 * Read out of the source rather than restated here, so editing the matcher
 * without editing this breaks the build.
 */
const pattern = (() => {
  const src = readFileSync(join(process.cwd(), "src", "proxy.ts"), "utf8");
  // The matcher Next actually compiles: the one string literal inside
  // `matcher: [ ... ]`. Read rather than restated, so editing it without
  // editing this breaks here.
  const m = src.match(/matcher:\s*\[\s*"((?:[^"\\]|\\.)*)"/);
  expect(m, "matcher literal not found in proxy.ts").toBeTruthy();
  const literal = JSON.parse(`"${m![1]}"`) as string;
  expect(literal.startsWith("/((?!")).toBe(true);
  return new RegExp(`^${literal}$`);
})();

const runs = (path: string) => pattern.test(path);

describe("the middleware matcher", () => {
  it("runs on the pages whose ids end in microseconds", () => {
    // The regression. Both of these are documents, not assets.
    expect(runs("/requests/2026-09-04 09:15:22.418000")).toBe(true);
    expect(runs("/marketplace/+966558956933__2025-02-11 15:47:38.936")).toBe(true);
    expect(runs("/me/requests/2026-09-04 09:15:22.418000")).toBe(true);
  });

  it("runs on ordinary pages", () => {
    for (const p of ["/", "/marketplace", "/marketplace/7dfb2103eba6e64a0639",
                     "/properties", "/me/goods", "/admin/listings", "/request-quote"]) {
      expect(runs(p), p).toBe(true);
    }
  });

  it("skips the things that are not documents", () => {
    for (const p of ["/_next/static/chunks/main.js", "/favicon.ico", "/robots.txt",
                     "/sitemap.xml", "/brand/icon_logo.png", "/fonts/x.woff2",
                     "/a.css", "/b.json", "/c.svg"]) {
      expect(runs(p), p).toBe(false);
    }
  });

  it("treats an unlisted ending as a document, not an asset", () => {
    // The whole point of an allow-list: a new dotted id is covered by default.
    expect(runs("/requests/2026-01-01 00:00:00.123456")).toBe(true);
    expect(runs("/something/v1.2.3")).toBe(true);
  });
});

/** Every literal in `matcher: [ ... ]`, read the same way: the line above reads the first. */
const patterns = (() => {
  const src = readFileSync(join(process.cwd(), "src", "proxy.ts"), "utf8");
  const block = src.match(/matcher:\s*\[([\s\S]*?)\n\s*\],/);
  expect(block, "matcher block not found in proxy.ts").toBeTruthy();
  return [...block![1].matchAll(/^\s*"((?:[^"\\]|\\.)*)",?$/gm)].map((m) => new RegExp(`^${JSON.parse(`"${m[1]}"`) as string}$`));
})();
const runsAny = (path: string) => patterns.some((r) => r.test(path));

describe("a path carrying a NUL (B-NUL-SITE)", () => {
  it("runs the proxy whatever it ends in, so its door answers it and not the page", () => {
    // `/ads/a%00b.png` was skipped as an asset and reached the advert's page, which answered 500 (measured).
    for (const p of ["/ads/a%00b.png", "/contractor/a%00b.svg", "/marketplace/a%00b.json", "/x/%00.css", "/a%00"]) {
      expect(runsAny(p), p).toBe(true);
    }
  });

  // This file reads each literal as a regex over the path as written. Which form Next tests them against is measured on a
  // build, not modelled here: `/ads/a%00b.png` and `/ads/x%2500y.png` both run the proxy, `/ads/x%25y.png` does not
  // (rev11, FEATURE REVIEW 9). So no claim about `%2500` is made here; the door's own reading is proxyNul.test.ts's.
  it("adds nothing else: the first entry and the second, and an asset without a NUL is still skipped", () => {
    expect(patterns).toHaveLength(2);
    for (const p of ["/_next/static/chunks/main.js", "/favicon.ico", "/brand/icon_logo.png", "/fonts/x.woff2"]) {
      expect(runsAny(p), p).toBe(false);
    }
  });
});
