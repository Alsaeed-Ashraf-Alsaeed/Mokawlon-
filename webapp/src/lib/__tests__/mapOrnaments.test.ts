// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * MAPBOX'S WORDMARK AND ITS «i» ARE NEVER COVERED, ON EVERY MAP THE SITE DRAWS (the app's fixE3, mobile-app/lib/ui/widgets/
 * properties/map_ornaments.dart, 23 Nov 2026; Mapbox's terms require both on screen and pressable; the owner's pathwalk on the
 * Android emulator found the pin map's foot hint laid over the wordmark and covering the «i» entirely).
 *
 * The app puts its map in a platform view, which everything of ours is painted over, so it LIFTS the ornaments above whatever
 * lies along the map's foot. On the site Mapbox's controls are DOM elements, and what decides whether anything of ours covers
 * them is the paint order: Mapbox's corner containers are `position:absolute; z-index:2` (read below from the installed
 * mapbox-gl.css), so anything of ours that has NO z-index paints under them wherever the two meet, and anything with a z-index
 * of 2 or more can paint over them. The rule held here, for each map the site draws:
 *
 *  - the pin picker: the foot hint pill and the grow/shrink pair have no z- class (the owner kept the pill under Mapbox's own
 *    controls, with no lift), and the pair is at the corner opposite Mapbox's;
 *  - the board's map: the in-view sheet DOES have a z-index (10), so it is the one thing that would cover the controls, and they
 *    are lifted above it by its visible height (`--pm-lift`, written by mapLayout.test.ts's style-block pins), as the app does;
 *  - the saved location's map in its sheet: nothing of ours is over it but a loading cover that goes when the map has loaded;
 *  - the landing page's film: nothing in it has a z-index (its card paints under the controls);
 *
 * Nothing here makes a request: markup rendered to a string, and sources read.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
// A state's first value, swapped for one render: the picker at full screen.
const seed = vi.hoisted(() => ({ swap: new Map<unknown, unknown>() }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: (first: unknown) => react.useState(seed.swap.has(first) ? seed.swap.get(first) : first) };
});

import { LocationPicker } from "@/components/map/LocationPicker";
import { PICKER_CORNERS } from "@/components/map/mapLayout";

const WEB = join(__dirname, "..", "..", "..");
const SRC = join(WEB, "src");
const REPO = join(WEB, "..");
const read = (path: string) => readFileSync(path, "utf8");
const MAPBOX_CSS = read(join(WEB, "node_modules/mapbox-gl/dist/mapbox-gl.css"));
const site = (path: string) => read(join(SRC, path));
const dart = (path: string) => read(join(REPO, "mobile-app/lib", path));

/** A z- class, with or without a variant in front of it: `z-10`, `z-[5]`, `sm:z-50`, `-z-10`. */
const Z_CLASS = /(^|:)-?z-/;
/** What makes an element a stacking context of its own without a z-index: it would hold Mapbox's corners (inside it) at its own level. */
const OWN_LEVEL = /(^|:)(isolate|transform|filter|blur-|backdrop-|opacity-|translate-|scale-|rotate-|skew-|will-change-|mix-blend-|perspective-|contain-)/;

const classTokens = (markup: string) => [...markup.matchAll(/ class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean);

/** The declarations of every rule in the Mapbox stylesheet that names `selector` (a bare selector among a rule's list). */
function mapboxRule(selector: string): string {
  return MAPBOX_CSS.split("}")
    .map((rule) => rule.split("{"))
    .filter(([selectors, body]) => body !== undefined && selectors.split(",").some((s) => s.trim() === selector))
    .map(([, body]) => body)
    .join(";");
}

describe("Mapbox's own corners paint above anything of ours that has no z-index", () => {
  it("both bottom corners (where the wordmark and the «i» stand on every map) are position:absolute at z-index 2", () => {
    for (const corner of [".mapboxgl-ctrl-bottom-left", ".mapboxgl-ctrl-bottom-right"]) {
      const rule = mapboxRule(corner);
      expect(rule, corner).toContain("position:absolute");
      expect(rule, corner).toContain("z-index:2");
    }
  });

  it("the site builds its maps in four files, and each is covered below (a fifth must be added here)", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === "__tests__" ? [] : files(path);
        return /\.tsx?$/.test(name) ? [path] : [];
      });
    const building = files(SRC).filter((f) => /new\s+(?:gl|mapboxgl)\.Map\(\{/.test(read(f))).map((f) => relative(SRC, f)).sort();
    expect(building).toEqual([
      "components/map/LocationPicker.tsx",
      "components/map/PropertiesMap.tsx",
      "components/map/SavedLocationMap.tsx",
      "components/properties/PropertyFlyover.tsx",
    ]);
  });
});

describe("the pin picker: nothing over the map has a z-index, and the grow/shrink pair is at the other corner", () => {
  seed.swap.clear();
  const draw = (full: boolean) => {
    seed.swap.clear();
    if (full) seed.swap.set("regular", "full");
    try {
      return renderToStaticMarkup(createElement(LocationPicker, { lat: 24.7136, lng: 46.6753, onChange: () => {}, onClear: () => {} }));
    } finally {
      seed.swap.clear();
    }
  };
  /** From the map's frame on: the map, its loading cover, the hint pill, «موقعي الحالي» and the pair (the frame is the last thing before them). */
  const overTheMap = (markup: string) => {
    const at = markup.indexOf('class="lp-map');
    expect(at, "the map's frame is drawn").toBeGreaterThan(-1);
    return markup.slice(at);
  };

  for (const full of [false, true]) {
    it(`${full ? "full screen" : "inline"}: no element from the map's frame on carries a z- class`, () => {
      expect(classTokens(overTheMap(draw(full))).filter((c) => Z_CLASS.test(c))).toEqual([]);
    });

    it(`${full ? "full screen" : "inline"}: the element Mapbox builds its corners into makes no stacking context of its own`, () => {
      // A stacking context there would hold the corners (z-index 2) inside it at ITS level, and the pill, a later sibling,
      // would paint over the whole of it.
      const own = /<div class="(w-full bg-ground [^"]*)"/.exec(overTheMap(draw(full)));
      expect(own, "the map's own container").not.toBeNull();
      expect(own![1].split(/\s+/).filter((c) => Z_CLASS.test(c) || OWN_LEVEL.test(c))).toEqual([]);
    });
  }

  it("the grow/shrink pair is at the foot's END (the left, on this RTL page) and Mapbox's wordmark and credit are at the RIGHT", () => {
    const pair = /<div class="([^"]*\bbottom-3\b[^"]*)"/.exec(overTheMap(draw(false)));
    expect(pair, "the pair").not.toBeNull();
    const tokens = pair![1].split(/\s+/);
    expect(tokens).toContain("end-3");
    expect(site("app/layout.tsx")).toContain('<html lang="ar" dir="rtl">');
    // Mapbox's corner names are physical (a left-to-right page's): `bottom-right` is the right-hand side here.
    expect([PICKER_CORNERS.logo, PICKER_CORNERS.credit]).toEqual(["bottom-right", "bottom-right"]);
  });
});

describe("the board's map: the sheet covers the foot, so the controls are lifted above it", () => {
  const board = site("components/map/PropertiesMap.tsx");
  const styleBlock = /<style jsx global>\{`[\s\S]*?`\}<\/style>/g;
  const outside = board.replace(styleBlock, "");

  it("the sheet is the one thing laid along the foot: a single bottom- offset outside the style block, `bottom-0`, on the sheet", () => {
    const offsets = [...outside.matchAll(/(?<![\w-])(bottom-[^\s"'`}]+)/g)].map((m) => m[1]).filter((c) => !/^bottom-(left|right)$/.test(c));
    expect(offsets).toEqual(["bottom-0"]);
    expect(outside).toContain('className="absolute inset-x-0 bottom-0 z-10 mx-auto flex h-[72svh] ');
  });

  it("the sheet's z-index (10) is above Mapbox's corners (2), which is why they are lifted by its visible height and not left under it", () => {
    expect(mapboxRule(".mapboxgl-ctrl-bottom-left")).toContain("z-index:2");
    expect(outside).toMatch(/className="absolute inset-x-0 bottom-0 z-10 /);
    // The lift is what stands between the controls and the sheet: both bottom corners translate up by it, with the sheet's motion.
    expect(board).toContain('"--pm-lift": `${Math.max(0, sheetH - sheetY)}px`');
    expect(board.match(/transform: translateY\(calc\(-1 \* var\(--pm-lift, 0px\)\)\);/g)).toHaveLength(1);
    expect(board).toContain(".pm-board .mapboxgl-ctrl-bottom-left,\n        .pm-board .mapboxgl-ctrl-bottom-right {");
  });

  it("the filters sheet and the tapped pins' sheet are modals over the whole map, as the app's bottom sheets are: they have a scrim, and close", () => {
    const tapped = site("components/map/MapListSheet.tsx");
    expect(tapped).toContain('role="dialog"');
    expect(tapped).toContain('aria-modal="true"');
    expect(tapped).toContain('className="fixed inset-0 z-[80] bg-deep/35"');
  });
});

describe("the saved location's map in its sheet: nothing of ours is over it but the loading cover", () => {
  const source = site("components/map/SavedLocationMap.tsx");
  const map = source.slice(source.indexOf("function ReadOnlyPinMap"));
  const frame = map.slice(map.lastIndexOf("return ("));

  it("its box holds Mapbox's own element and a cover that is drawn only until the map has loaded", () => {
    expect(frame).toContain('<div ref={frame} className="absolute inset-0" />');
    expect(frame).toContain('{!ready && <div aria-hidden="true" className="absolute inset-0 bg-[#E8EFE9]" />}');
    expect(frame.match(/<div/g)).toHaveLength(3);
    expect(frame).toContain("aria-busy={!ready}");
  });

  it("neither has a z- class or sits on the foot", () => {
    expect(classTokens(frame.replace(/className="/g, ' class="')).filter((c) => Z_CLASS.test(c) || /^bottom-/.test(c))).toEqual([]);
  });
});

describe("the landing page's film: nothing in it has a z-index, so its card paints under Mapbox's controls", () => {
  const film = site("components/properties/PropertyFlyover.tsx");

  it("no class and no rule of its own sets a z-index", () => {
    expect(film.match(/(^|[\s"'`:])-?z-[\w[\]]+/g)).toBeNull();
    expect(film).not.toMatch(/z-index/);
  });

  it("its map is not interactive and its attribution is in the corner the card is not stacked over", () => {
    expect(film).toContain("interactive: false,");
    expect(film).toContain('m.addControl(new gl.AttributionControl({ compact: true }), "bottom-left");');
  });
});
