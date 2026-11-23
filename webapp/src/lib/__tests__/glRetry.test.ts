// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * `loadMapboxGL` and a download that fails (review round 2, R2, 23 Nov 2026): the loader kept the rejected promise, so one
 * dropped chunk on a mobile network was the answer for every later caller on the page and a retry could never succeed. A
 * failed load is now forgotten: the next caller asks again. Nothing here fetches anything: `mapbox-gl` and its stylesheet
 * are stand-ins, the first of which throws once, as a failed dynamic import does.
 *
 * WHAT THIS COVERS IS `gl.ts` ALONE. It does not show that the shipped site can retry a download: `vi.doMock` re-imports the
 * module, and the real runtime does not. The site builds with Turbopack (`next build`, Next 16.3.4), and its chunk loader
 * (`node_modules/next/dist/bundle-analyzer/_next/static/chunks/turbopack-0_jd6_0ca14du.js`, sliced and run verbatim by the
 * Opus review of round 3, R2-T) never fetches a failed chunk again: the second `import()` is handed the SAME rejected promise
 * and no new `<script>` is made. So `SavedLocationMap` does not retry: one failed download ends the map for the page and the
 * picture becomes the maps link (savedLocationMapPress.test.ts, with a loader that rejects every time). The reset kept here is
 * harmless, and right under a bundler that does fetch again.
 */
import { describe, expect, it, vi } from "vitest";

describe("loadMapboxGL after a failed download", () => {
  it("rejects once, and the NEXT call asks again and resolves (the rejection is not kept)", async () => {
    vi.resetModules();
    vi.doMock("mapbox-gl/dist/mapbox-gl.css", () => ({}));
    vi.doMock("mapbox-gl", () => {
      throw new Error("ChunkLoadError");
    });
    const { loadMapboxGL } = await import("@/lib/mapbox/gl");
    await expect(loadMapboxGL()).rejects.toThrow();
    const gl = { getRTLTextPluginStatus: () => "loaded", accessToken: "" };
    vi.doMock("mapbox-gl", () => ({ default: gl }));
    await expect(loadMapboxGL(), "the page was left with the first failure").resolves.toBe(gl);
  });

  it("a load that succeeded is kept: one download for every caller", async () => {
    vi.resetModules();
    const gl = { getRTLTextPluginStatus: () => "loaded", accessToken: "" };
    vi.doMock("mapbox-gl/dist/mapbox-gl.css", () => ({}));
    vi.doMock("mapbox-gl", () => ({ default: gl }));
    const { loadMapboxGL } = await import("@/lib/mapbox/gl");
    const first = loadMapboxGL();
    expect(loadMapboxGL()).toBe(first);
    await expect(first).resolves.toBe(gl);
    expect(loadMapboxGL()).toBe(first);
  });
});
