// منصة مقاولون — the map card on «عرضي على هذا المشروع» (/me/offers/[id]) loads Mapbox's images: the CSP's img-src admits
// Mapbox's API host and nothing wider of Mapbox's (no tile wildcard, no events host, no other scheme).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("img-src admits api.mapbox.com exactly", () => {
  it("one Mapbox source, the API host over https, and the store's prefix still the only one of ours", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    const img = proxy.match(/"(img-src [^"]*)"/)?.[1] ?? "";
    expect(img.split(" ").filter((s) => s.includes("mapbox"))).toEqual(["https://api.mapbox.com"]);
    expect(img.split(" ").filter((s) => s.includes("mokawlon.com"))).toEqual(["https://files.mokawlon.com/public/"]);
    expect(img).not.toMatch(/\*\.mapbox|https:\s|\shttps:$|\s\*\s/);
  });
});
