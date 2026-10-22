// منصة مقاولون — the new backend's store (W-2c): a photo uploaded through the API is served from files.mokawlon.com
// under /public/, and three layers decide whether a page shows it: safeImageUrl (what a page renders), the CSP's
// img-src (what the browser loads) and next/image's remotePatterns (what /_next/image fetches). Each admits that
// origin under that prefix, and none admits more of it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";
import { safeImageUrl, STORE_ORIGIN, STORE_PUBLIC_PATH } from "@/lib/safe";

const PHOTO = "https://files.mokawlon.com/public/images/t2_0f6c2d6e-1b1a-4c55-9a51-3f7d7f5b9c10.webp";
const FALLBACK = "/brand/default.png";
/** Not the store's photos: its signed prefix, what only begins like the prefix, a path that climbs out of it, another
 *  scheme or port, and hosts that only look like the store's. */
const REFUSED = [
  "https://files.mokawlon.com/private/incoming/a.webp",
  "https://files.mokawlon.com/public",
  "https://files.mokawlon.com/public/",
  "https://files.mokawlon.com/publicity/a.webp",
  "https://files.mokawlon.com/public/../private/incoming/a.webp",
  "https://files.mokawlon.com/public/%2e%2e/private/incoming/a.webp",
  "http://files.mokawlon.com/public/images/a.webp",
  "https://files.mokawlon.com:8443/public/images/a.webp",
  "https://files.mokawlon.com.evil.example/public/images/a.webp",
  "https://x.files.mokawlon.com/public/images/a.webp",
  "https://filesmokawlon.com/public/images/a.webp",
];

describe("the new store's photos (W-2c)", () => {
  it("safeImageUrl keeps a store photo under /public/, and refuses the store's other paths and what only looks like it", () => {
    expect(STORE_ORIGIN).toBe("https://files.mokawlon.com");
    expect(STORE_PUBLIC_PATH).toBe("/public/");
    expect(safeImageUrl(PHOTO)).toBe(PHOTO);
    expect(safeImageUrl("https://FILES.mokawlon.com/public/images/a.jpg")).toBe("https://files.mokawlon.com/public/images/a.jpg");
    for (const url of REFUSED) expect(safeImageUrl(url), url).toBe(FALLBACK);
    // Firebase's hosts, as before.
    const firebase = "https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2Fa.jpg?alt=media";
    expect(safeImageUrl(firebase)).toBe(firebase);
  });

  it("the CSP's img-src admits that origin under that prefix, and nothing else of ours", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    const img = proxy.match(/"(img-src [^"]*)"/)?.[1];
    expect(img, "img-src moved in proxy.ts").toBeTruthy();
    expect(img!.split(" ").filter((s) => s.includes("mokawlon.com"))).toEqual([`${STORE_ORIGIN}${STORE_PUBLIC_PATH}`]);
  });

  it("the CSP's connect-src admits the store's signed prefix alone, for a photo's PUT from the browser (W-2d)", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    const connect = proxy.match(/"(connect-src [^"]*)"/)?.[1];
    expect(connect, "connect-src moved in proxy.ts").toBeTruthy();
    expect(connect!.split(" ").filter((s) => s.includes("mokawlon.com"))).toEqual([`${STORE_ORIGIN}/private/`]);
  });

  it("next/image's remotePatterns admit a store photo, as Next itself matches them, and none of what safeImageUrl refuses", async () => {
    const patterns = (await import("../../../next.config")).default(PHASE_PRODUCTION_BUILD).images?.remotePatterns ?? [];
    expect(hasRemoteMatch([], patterns, new URL(PHOTO))).toBe(true);
    for (const url of REFUSED.filter((u) => u.startsWith("https://"))) {
      expect(hasRemoteMatch([], patterns, new URL(url)), url).toBe(false);
    }
  });
});
