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
