// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Pathwalk F28 / F06 (23 Nov 2026), the owner: «the whole map thing has to work perfectly», «anything the user adds to the
 * property has to be displayed — things that have to be seen by the customers». A viewer's property page drew no map: the
 * detail carried no pin. The site half of the app's saved_location_map_test.dart: the pin on the page is a light picture
 * first (no Mapbox GL on first paint) that opens a read-only map in Arabic, and a wanted advert's pin is the district it
 * looks in. Nothing here makes a request: the markup is rendered to a string and Mapbox GL is never loaded.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});

import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { SAVED_LOCATION, mapOpensAt, opensTheMap, savedLocationOf, savedLocationTitle } from "@/lib/models/savedLocation";

const WEB = join(__dirname, "../../");
const REPO = join(WEB, "../../");
const code = (path: string) =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");
const SITE = (p: string) => code(join(WEB, p));
const DART = (p: string) => code(join(REPO, "mobile-app/lib", p));

const html = (props: Partial<Parameters<typeof SavedLocationMap>[0]> = {}) =>
  renderToStaticMarkup(createElement(SavedLocationMap, { lat: 24.8075, lng: 46.6355, mapsUrl: "https://maps.example/x", ...props }));

describe("the picture, then the map", () => {
  it("a pin inside the Kingdom draws the picture, which is the maps link, and «عرض الخريطة»", () => {
    const out = html();
    expect(out).toContain("data-saved-location");
    expect(out).toContain('href="https://maps.example/x"');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain(SAVED_LOCATION.open);
    expect(out).toContain("<img");
  });

  it("the picture is asked for at the box's own size, at street zoom, lazily, and is the satellite one", () => {
    const out = html();
    const src = /<img[^>]*src="([^"]+)"/.exec(out)?.[1]?.replaceAll("&amp;", "&") ?? "";
    expect(src).toContain("/400x170@2x");
    expect(src).not.toContain("640x320");
    expect(src).toContain("/46.6355,24.8075,16,0/");
    expect(src).toContain("/satellite-v9/");
    expect(out).toContain('loading="lazy"');
    expect(out).toContain('width="400"');
    expect(out).toContain('height="170"');
    expect(out).not.toContain("data-saved-location-title");
  });

  it("A WANTED advert (مطلوب): the pin is drawn too, but as the district it looks in (zoom 13) and titled «الموقع المطلوب»", () => {
    const { title, zoom } = savedLocationOf("wanted");
    const out = html({ title, zoom });
    expect(out).toContain("/46.6355,24.8075,13,0/");
    expect(out).toContain("data-saved-location-title");
    expect(out).toContain("الموقع المطلوب");
    expect(savedLocationOf("sale")).toEqual({ title: null, zoom: 16 });
    for (const g of ["rent", "other", null, undefined, ""]) expect(savedLocationOf(g), String(g)).toEqual({ title: null, zoom: 16 });
  });

  it("no pin, half of one, or one outside the Kingdom: nothing", () => {
    for (const [lat, lng] of [[null, null], [24.8, null], [null, 46.6], [undefined, undefined], [30.0444, 31.2357]] as const) {
      expect(html({ lat, lng }), `${lat},${lng}`).toBe("");
    }
  });

  it("with no maps link the picture is a button, still the way in to the map", () => {
    const out = html({ mapsUrl: "" });
    expect(out).toContain("<button");
    expect(out).not.toContain("href=");
    expect(out).toContain(SAVED_LOCATION.open);
  });

  it("the map's heading is «موقع <subject>» unless the caller says what the pin is; the project's is «المشروع»", () => {
    expect(savedLocationTitle("العقار")).toBe("موقع العقار");
    expect(savedLocationTitle("المشروع")).toBe("موقع المشروع");
    expect(savedLocationTitle("العقار", "الموقع المطلوب")).toBe("الموقع المطلوب");
    // The picture's alt names what it is when the caller does not: «موقع المشروع على الخريطة».
    expect(html({ subject: "المشروع" })).toContain('alt="موقع المشروع على الخريطة"');
    expect(html({ alt: "موقع فيلا على الخريطة" })).toContain('alt="موقع فيلا على الخريطة"');
  });

  it("how close the map opens: a street at most, a district for a wanted advert", () => {
    expect(mapOpensAt(16)).toBe(15);
    expect(mapOpensAt(15)).toBe(15);
    expect(mapOpensAt(13)).toBe(13);
  });

  it("a plain click opens the map; a new tab, a window or a device that cannot draw one goes through to the link", () => {
    const click = { defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(opensTheMap(click, true)).toBe(true);
    expect(opensTheMap(click, false)).toBe(false);
    for (const over of [{ button: 1 }, { button: 2 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
      expect(opensTheMap({ ...click, ...over }, true), JSON.stringify(over)).toBe(false);
    }
  });
});

describe("the words and numbers are the app's", () => {
  const dart = DART("ui/widgets/properties/saved_location_map.dart");
  const page = DART("ui/pages/property_page.dart");

  it("the chip, the maps app, the wanted heading and the failure", () => {
    expect(dart).toContain(`Text('${SAVED_LOCATION.open}',`);
    expect(dart).toContain(`child: Text('${SAVED_LOCATION.external}',`);
    expect(page).toContain(`title: wanted ? '${SAVED_LOCATION.wanted}' : null,`);
    expect(dart).toContain(`failureMessage: '${SAVED_LOCATION.failed}'`);
    expect(dart).toContain(`this.subject = '${SAVED_LOCATION.subject}',`);
    expect(dart).toContain("title ?? 'موقع $subject'");
  });

  it("the picture's zoom, the map's, and the picture's box", () => {
    expect(dart).toContain("this.zoom = 16,");
    expect(dart).toContain("pinZoom: zoom < 15 ? zoom : 15,");
    expect(page).toContain("zoom: wanted ? 13 : 16,");
    expect(DART("data/properties/maps_config.dart")).toContain("int width = 400,");
  });

  it("read-only: it draws nothing for no token or a pin outside the Kingdom, and a viewer is never told to place a pin", () => {
    expect(dart).toContain("if (!MapsConfig.configured || !MapsConfig.insideKingdom(lat, lng)) return const SizedBox.shrink();");
    expect(dart).toContain("readOnly: true,");
    const ours = SITE("components/map/SavedLocationMap.tsx");
    expect(ours).not.toContain("اضغط");
    expect(ours).not.toMatch(/\.on\("click"/);
    expect(ours).not.toContain("draggable");
    // Flat and north-up, in Arabic, as the app's.
    for (const w of ["pitch: 0,", "maxPitch: 0,", "dragRotate: false,", "language: MAP_LANGUAGE,", "disableRotation()"]) expect(ours, w).toContain(w);
  });
});

describe("LIGHT ON FIRST PAINT: Mapbox GL is fetched when the reader opens the map, and not before", () => {
  const ours = SITE("components/map/SavedLocationMap.tsx");

  it("the component imports no Mapbox GL at run time; its one way in is the loader, called from the map the sheet holds", () => {
    // `import type` is erased; a value import of the package would put it in the page's bundle.
    expect(ours).not.toMatch(/^import (?!type)[^;]*from "mapbox-gl/m);
    expect(ours).not.toMatch(/import\("mapbox-gl/);
    expect(ours.match(/loadMapboxGL\(\)/g)).toHaveLength(1);
    const reads = ours.indexOf("function ReadOnlyPinMap");
    expect(reads).toBeGreaterThan(0);
    expect(ours.indexOf("loadMapboxGL()")).toBeGreaterThan(reads);
    // And the map is a child of the sheet, which mounts its children only while open.
    expect(ours).toMatch(/<Sheet[\s\S]*?<ReadOnlyPinMap\s[\s\S]*?\/>\s*<\/Sheet>/);
    expect(ours.match(/<ReadOnlyPinMap/g)).toHaveLength(1);
  });

  it("the rendered page holds the picture and a chip, and no map container", () => {
    const out = html();
    expect(out).not.toContain("canvas");
    expect(out).not.toContain("mapboxgl");
    expect(out).not.toContain('role="dialog"');
  });

  it("the property page draws it through this one component, with the wanted advert's title and zoom, and no picture of its own", () => {
    const page = SITE("app/properties/[id]/page.tsx");
    expect(page).toContain("<SavedLocationMap");
    expect(page).toContain("const savedLocation = savedLocationOf(p.offerGroup);");
    expect(page).toContain("title={savedLocation.title}");
    expect(page).toContain("zoom={savedLocation.zoom}");
    expect(page).toContain("mapsUrl={maps}");
    expect(page).not.toContain("<img");
    expect(page).not.toContain("staticMapUrl");
    expect(page).not.toMatch(/from "mapbox-gl/);
  });
});
