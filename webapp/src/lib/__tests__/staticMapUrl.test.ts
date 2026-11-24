// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The picture of a saved pin, held to the app's (maps_config.dart's `staticMapUrl`, 7f82b9df0 and f94a3fb19; pathwalk
 * F06, 23 Nov 2026: «Riyadh», «King Saud University» in English on a page whose every other word is Arabic). Measured
 * against the Static Images API: it ignores `language`, so a street style prints English names. The satellite imagery
 * has no text. And the default size is the box it fills, not 640x320@2x (324 KB in the first viewport).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});

import { MAP_LANGUAGE, STATIC_MAP_BOX, staticMapSize, staticMapUrl } from "@/lib/maps";

/** The Dart without its comment lines: a doc that says «language=ar» is not the code that sends it. */
const DART = readFileSync(join(__dirname, "../../../../mobile-app/lib/data/properties/maps_config.dart"), "utf8")
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("//"))
  .join("\n");

describe("the saved-location picture", () => {
  it("is the satellite style, with no `language` the API would ignore", () => {
    const url = staticMapUrl({ lat: 24.7136, lng: 46.6753 });
    expect(url).toContain("/styles/v1/mapbox/satellite-v9/static/");
    expect(url).not.toContain("streets-v12");
    expect(url).not.toContain("language");
    expect(DART).toContain("/styles/v1/mapbox/satellite-v9/static/");
    expect(DART).not.toContain("language=ar");
  });

  it("is asked for at the box's own size, 400x170@2x, longitude first, at the zoom it is given", () => {
    expect(DART).toContain("int width = 400,");
    expect(DART).toContain("int height = 170,");
    const url = staticMapUrl({ lat: 24.8075, lng: 46.6355 });
    expect(url).toContain("/400x170@2x");
    expect(url).not.toContain("640x320");
    expect(url).toContain("pin-l+2E7D32(46.6355,24.8075)/46.6355,24.8075,15,0/");
    expect(staticMapUrl({ lat: 24.8075, lng: 46.6355, zoom: 16 })).toContain("/46.6355,24.8075,16,0/");
    expect(staticMapUrl({ lat: 24.8075, lng: 46.6355, zoom: 13 })).toContain("/46.6355,24.8075,13,0/");
  });

  it("carries the public token and nothing else in its query", () => {
    expect(new URL(staticMapUrl({ lat: 24.7, lng: 46.7 })).search).toBe("?access_token=pk.test-token-not-real");
  });

  it("draws nothing for no pin, half a pin or one outside the Kingdom", () => {
    for (const [lat, lng] of [[null, null], [24.8, null], [null, 46.6], [undefined, undefined], [30.0444, 31.2357]] as const) {
      expect(staticMapUrl({ lat, lng }), `${lat},${lng}`).toBe("");
    }
  });
});

/** The app's saved-location widget, without its comment lines. */
const PICTURE_DART = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/widgets/properties/saved_location_map.dart"), "utf8")
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("//"))
  .join("\n");

describe("the picture is asked for at its box's own proportions, so `cover` crops none of its corners (the app's fixE3)", () => {
  // Mapbox's own wordmark is IN the picture at its bottom-left and its attribution at its bottom-right: a crop that took a
  // corner would take them (Mapbox's terms). The app asks for the box's width (200 to 640) and height (100 to 640), and 640
  // for a box with no width of its own (a horizontal scroller); the site's box has fixed proportions, `STATIC_MAP_BOX`.
  it("the app's numbers: the clamps, the unbounded width's 640 and the box's height", () => {
    expect(PICTURE_DART).toContain("final double h = height ?? 160.h;");
    expect(PICTURE_DART).toContain("final double w = box.maxWidth.isFinite ? box.maxWidth : 640;");
    expect(PICTURE_DART).toContain("width: w.round().clamp(200, 640),");
    expect(PICTURE_DART).toContain("height: h.round().clamp(100, 640),");
    expect(PICTURE_DART).toContain("fit: BoxFit.cover,");
  });

  it("a box inside the clamps is asked for as it is; one outside them is held to 200 to 640 wide and 100 to 640 high", () => {
    expect(staticMapSize({ width: 400, height: 170 })).toEqual({ width: 400, height: 170 });
    expect(staticMapSize({ width: 200, height: 100 })).toEqual({ width: 200, height: 100 });
    expect(staticMapSize({ width: 640, height: 640 })).toEqual({ width: 640, height: 640 });
    expect(staticMapSize({ width: 199, height: 99 })).toEqual({ width: 200, height: 100 });
    expect(staticMapSize({ width: 641, height: 641 })).toEqual({ width: 640, height: 640 });
    expect(staticMapSize({ width: 5, height: 1 })).toEqual({ width: 200, height: 100 });
    expect(staticMapSize({ width: 5000, height: 5000 })).toEqual({ width: 640, height: 640 });
  });

  it("rounds to whole pixels, as `.round()` does", () => {
    expect(staticMapSize({ width: 399.6, height: 170.4 })).toEqual({ width: 400, height: 170 });
    expect(staticMapSize({ width: 399.4, height: 169.5 })).toEqual({ width: 399, height: 170 });
  });

  it("a box with no width of its own asks for 640 wide, at its own height", () => {
    for (const width of [undefined, null, NaN, Infinity, -Infinity]) {
      expect(staticMapSize({ width, height: 160 }), String(width)).toEqual({ width: 640, height: 160 });
    }
    expect(staticMapSize({ height: 170 })).toEqual({ width: 640, height: 170 });
  });

  it("the site's box is the app's default size (maps_config.dart's 400x170), inside the clamps", () => {
    expect(STATIC_MAP_BOX).toEqual({ width: 400, height: 170 });
    expect(DART).toContain("int width = 400,");
    expect(DART).toContain("int height = 170,");
    expect(staticMapSize(STATIC_MAP_BOX)).toEqual(STATIC_MAP_BOX);
  });
});

describe("the language of every map", () => {
  it("is Arabic, as the app's", () => {
    expect(MAP_LANGUAGE).toBe("ar");
    expect(DART).toContain("static const String language = 'ar';");
  });
});
