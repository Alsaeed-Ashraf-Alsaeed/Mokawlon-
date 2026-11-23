// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * `loadMapboxGL` and a download that fails (review round 2, R2, 23 Nov 2026): the loader kept the rejected promise, so one
 * dropped chunk on a mobile network was the answer for every later caller on the page and a retry could never succeed. A
 * failed load is now forgotten: the next caller asks again. Nothing here fetches anything: `mapbox-gl` and its stylesheet
 * are stand-ins, the first of which throws once, as a failed dynamic import does.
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
