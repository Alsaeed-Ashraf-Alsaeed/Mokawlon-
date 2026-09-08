// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, expect } from "vitest";
import { decodeSegment, safeNext } from "@/lib/safe";

/**
 * `safeNext` decides where somebody lands the instant after they have proved
 * they own a phone number, which makes it the highest-trust redirect on the
 * site. The cases below are the ones a prefix check gets wrong, kept as a
 * regression guard rather than a sanity check: the version this replaced tested
 * `startsWith("/") && !startsWith("//")`, which reads `/\evil.com` as a local
 * path while every browser and Next's own router read it as `//evil.com`.
 */
describe("safeNext", () => {
  it("keeps a same-origin path, with its query and hash", () => {
    expect(safeNext("/me/chats")).toBe("/me/chats");
    expect(safeNext("/contractors?city=%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6")).toBe(
      "/contractors?city=%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6",
    );
    expect(safeNext("/me#top")).toBe("/me#top");
  });

  it("refuses everything that resolves off this origin", () => {
    for (const hostile of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com", // the backslash that the prefix check let through
      "\\\\evil.com",
      "/\t/evil.com",
      "https://mokawlon.invalid.evil.com",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      expect(safeNext(hostile), `hostile ${JSON.stringify(hostile)}`).toBe("/me");
    }
  });

  it("falls back rather than throwing on nonsense", () => {
    expect(safeNext("")).toBe("/me");
    expect(safeNext("http://[")).toBe("/me");
  });
});

/**
 * A malformed escape in a URL is a 404, never a 500. `decodeURIComponent`
 * disagrees, and on the three prerendered landing routes that turned
 * `/trades/%` into a server error on a URL that is in the sitemap.
 */
describe("decodeSegment", () => {
  it("decodes what it can", () => {
    expect(decodeSegment("%D9%85%D9%82%D8%A7%D9%88%D9%84")).toBe("مقاول");
    expect(decodeSegment("2026-07-15%2019%3A33%3A53")).toBe("2026-07-15 19:33:53");
  });

  it("returns a malformed escape unchanged instead of throwing", () => {
    for (const bad of ["%", "%zz", "%E0%A4%A", "100%"]) {
      expect(() => decodeSegment(bad)).not.toThrow();
      expect(decodeSegment(bad)).toBe(bad);
    }
  });
});
