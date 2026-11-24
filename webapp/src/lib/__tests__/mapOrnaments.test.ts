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
 *  - the landing page's film: Mapbox's wordmark and credit are at the TOP LEFT (`FILM_CORNERS`), the one corner nothing of ours is in
 *    (its card is at the bottom left, its caption at the right), nothing in it has a z-index, and its map's own element makes no layer;
 *  - the saved location's PICTURE: Mapbox's wordmark and attribution are IN the image, at its foot, so nothing of ours is laid
 *    over its foot (its chips are at the top, as the app's) and the picture is asked for at its box's own proportions, so
 *    `object-cover` crops none of its corners (as saved_location_map.dart's `LayoutBuilder` does);
 *
 * Nothing here makes a request: markup rendered to a string, and sources read.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { FILM_CORNERS, PICKER_CORNERS } from "@/components/map/mapLayout";
import { PropertyFlyover } from "@/components/properties/PropertyFlyover";
import { STATIC_MAP_BOX, staticMapSize } from "@/lib/maps";
import { ornaments, overlap, type Box } from "./mapboxCss";
import { findMapSources, siteMapSources } from "./mapSources";
import { compiled } from "./tailwindCompile";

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
/** A class without its breakpoint or state prefix: `sm:bottom-3` is `bottom-3` from sm up, and must not slip past a filter that reads the bare class.
 *  The prefixes end at a colon OUTSIDE brackets: a colon inside `[...]` is the arbitrary value's or the arbitrary property's own (`[background:red]`,
 *  `bg-[url(data:image/png)]`), and cutting there read `red]` and `image/png)]`, which no filter refuses (the review of round 17, R2-L1: N9). */
const bare = (c: string) => {
  let depth = 0;
  let cut = 0;
  for (let i = 0; i < c.length; i++) {
    if (c[i] === "[" || c[i] === "(") depth++;
    else if (c[i] === "]" || c[i] === ")") depth--;
    else if (c[i] === ":" && depth === 0) cut = i + 1;
  }
  return c.slice(cut);
};
/** A class that sizes a box (a height, a width, a cap, an aspect ratio), whatever its prefix. */
const SIZING = /^(h|min-h|max-h|w|min-w|max-w|size|aspect)-/;

/** The declarations of every rule in the Mapbox stylesheet that names `selector` (a bare selector among a rule's list). */
function mapboxRule(selector: string): string {
  return MAPBOX_CSS.split("}")
    .map((rule) => rule.split("{"))
    .filter(([selectors, body]) => body !== undefined && selectors.split(",").some((s) => s.trim() === selector))
    .map(([, body]) => body)
    .join(";");
}

/** The radius, in px, a compiled `border-radius` has: a length, or a theme variable (`var(--radius-xl)`) the same CSS defines (the theme's rem is 16 px). The
 *  rule is found by its selector with Tailwind's escapes taken out (`.rounded-\[48px\]` is `.rounded-[48px]`). */
function radiusPx(css: string, utility: string): number {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim().replaceAll("\\", "") === `.${utility}`);
  expect(rule, `${utility}: its rule in the compiled stylesheet`).toBeDefined();
  const value = /border-radius:\s*([^;]+);/.exec(rule![2])?.[1]?.trim();
  expect(value, `${utility}: its border-radius`).toBeDefined();
  const variable = /^var\((--[\w-]+)\)$/.exec(value!)?.[1];
  const resolved = variable ? new RegExp(`${variable}:\\s*([^;]+);`).exec(css)?.[1]?.trim() : value;
  expect(resolved, `${utility}: the value of ${value}`).toBeDefined();
  const m = /^([\d.]+)(px|rem)$/.exec(resolved!);
  expect(m, `${utility}: a length in px or rem, not ${resolved}`).not.toBeNull();
  return Math.round(Number(m![1]) * (m![2] === "rem" ? 16 : 1));
}

describe("Mapbox's own corners paint above anything of ours that has no z-index", () => {
  it("both bottom corners (where the wordmark and the «i» stand on every map) are position:absolute at z-index 2", () => {
    for (const corner of [".mapboxgl-ctrl-bottom-left", ".mapboxgl-ctrl-bottom-right"]) {
      const rule = mapboxRule(corner);
      expect(rule, corner).toContain("position:absolute");
      expect(rule, corner).toContain("z-index:2");
    }
  });

  it("the site builds its maps in four files, and each is covered below (a fifth must be added here), however it names what it got from the loader", () => {
    const { builders, loaders } = siteMapSources(SRC);
    expect(builders).toEqual([
      "components/map/LocationPicker.tsx",
      "components/map/PropertiesMap.tsx",
      "components/map/SavedLocationMap.tsx",
      "components/properties/PropertyFlyover.tsx",
    ]);
    // And no other file takes Mapbox GL in at run time: the loader's own, and these four.
    expect(loaders).toEqual([...builders, "lib/mapbox/gl.ts"].sort());
  });

  it("CONTROL: the finder sees a map built through `new lib.Map(`, through a name taken out of the loader, and through a plain import; not one that a comment mentions", () => {
    const found = findMapSources({
      "a/ViaLib.tsx": 'import { loadMapboxGL } from "@/lib/mapbox/gl";\nconst lib = await loadMapboxGL();\nconst m = new lib.Map({ container: box.current });',
      "a/Destructured.tsx": 'const { Map: GL } = await loadMapboxGL();\nnew GL({ container: el.current });',
      "a/Plain.tsx": 'import mapboxgl from "mapbox-gl";\nnew mapboxgl.Map({ container: node.current });',
      "a/Dynamic.tsx": 'const gl = (await import("mapbox-gl")).default;\nnew gl.Map({ container: ref.current });',
      "a/Comment.tsx": "// build it with new gl.Map({ container: x.current }) and loadMapboxGL(), as the board does\n/* new lib.Map({ container: y.current }) */\nexport const nothing = 1;",
      "a/TypeOnly.tsx": 'import type { Map } from "mapbox-gl";\nexport type M = Map;',
    });
    expect(found.builders).toEqual(["a/Destructured.tsx", "a/Dynamic.tsx", "a/Plain.tsx", "a/ViaLib.tsx"]);
    expect(found.loaders).toEqual(["a/Destructured.tsx", "a/Dynamic.tsx", "a/Plain.tsx", "a/ViaLib.tsx"]);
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
      const own = /<div class="(w-full bg-ground [^"]*)"><div class="h-full w-full">/.exec(overTheMap(draw(full)));
      expect(own, "the map's own container, in its sized box").not.toBeNull();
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

  // L3 of the review of batch MP (its K10: `bg-white/60` on the loading cover, a z-[6] scrim over the z-2 corners while pins load). The
  // layers with a z-index are listed, and each is held to its role: a layer that is over the map's foot needs a lift, and one that
  // is over the whole map must paint nothing of its own.
  it("the z-indexed layers outside the style block are these four, and each has its role", () => {
    expect(outside.match(/(?<![\w-])-?z-[\w[\]]+/g)).toEqual(["z-[5]", "z-10", "z-[6]", "z-[6]"]);
    const layers = [...outside.matchAll(/className="([^"]*(?<![\w-])z-[\w[\]]+[^"]*)"/g)].map((m) => m[1].split(/\s+/).filter(Boolean));
    expect(layers).toHaveLength(4);
    const [bar, sheet, loading, failed] = layers;
    // The bar: along the TOP, over nothing at the foot, drawing nothing of its own (its children are the glass buttons). Its classes are EXACTLY
    // these, so nothing that paints can join them, whatever it is called (`ring-2`, `outline-2`, `inset-shadow-*`, `[background:…]`): a list of
    // the painting classes to refuse would have to know every name Tailwind has (the review of round 18, LATER-1).
    expect([...bar].sort()).toEqual(["absolute", "flex", "flex-col", "gap-2", "inset-x-3", "pointer-events-none", "sm:inset-x-5", "top-3", "z-[5]"]);
    // The sheet: along the foot, above Mapbox's corners (10 over 2), which is why they are lifted by its visible height.
    expect(sheet).toEqual(expect.arrayContaining(["absolute", "bottom-0", "z-10"]));
    // The two covers (pins loading, pins failed): the whole map, pressed through, painting NOTHING: only the card and the spinner chip they centre
    // draw, and anything of a cover's own that paints (a background, a blur, a shadow, an inset shadow, a ring, an outline) would lie over the
    // corners. Each is held to its EXACT classes; the failed cover is the loading one with the room its card keeps from the edges.
    const COVER = ["absolute", "grid", "inset-0", "place-items-center", "pointer-events-none", "z-[6]"];
    expect([...loading].sort(), "the loading cover").toEqual(COVER);
    expect([...failed].sort(), "the failed cover").toEqual([...COVER, "px-6"].sort());
  });

  // The cards on the map carry z-indexes (the one last opened 3, inline; the one under a pointer or with focus 4, MapCardStyles), above
  // Mapbox's corners (2), and Mapbox puts a marker in the map's canvas container. Unless that container is a stacking context of its own, a
  // card the camera has put over the wordmark or the «i» paints over it. The app's cards are annotations the SDK draws under its ornaments.
  it("the cards' own z-indexes rank only against each other: the canvas container is a stacking context of its own", () => {
    expect(board).toContain('if (id === selected.current) node.style.zIndex = "3";');
    expect(site("components/map/MapCardStyles.tsx")).toMatch(/\.pm-pin:hover,\s*\.pm-pin:focus-within \{\s*z-index: 4;\s*\}/);
    expect(mapboxRule(".mapboxgl-marker")).toContain("position:absolute");
    // The rule, in the board's style block (held in full by mapLayout.test.ts): the container isolates.
    expect(board).toMatch(/\.pm-board \.mapboxgl-canvas-container \{[^}]*\bisolation: isolate;[^}]*\}/);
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
    // The box that fills the holder, and in it the element Mapbox is built into, `h-full w-full` (mapContainers.test.ts holds why it carries nothing else).
    expect(frame).toContain('<div className="absolute inset-0">\n        <div ref={frame} className="h-full w-full" />\n      </div>');
    expect(frame).toContain('{!ready && <div aria-hidden="true" className="absolute inset-0 bg-[#E8EFE9]" />}');
    expect(frame.match(/<div/g)).toHaveLength(4);
    expect(frame).toContain("aria-busy={!ready}");
  });

  it("neither has a z- class or sits on the foot", () => {
    expect(classTokens(frame.replace(/className="/g, ' class="')).filter((c) => Z_CLASS.test(c) || /^bottom-/.test(c))).toEqual([]);
  });
});

describe("the landing page's film: Mapbox's wordmark and credit are at the TOP LEFT, where nothing of ours is, and its map makes no layer of its own", () => {
  const film = site("components/properties/PropertyFlyover.tsx");
  const markup = renderToStaticMarkup(createElement(PropertyFlyover));

  it("no class and no rule of its own sets a z-index", () => {
    expect(film.match(/(^|[\s"'`:])-?z-[\w[\]]+/g)).toBeNull();
    expect(film).not.toMatch(/z-index/);
  });

  // The review of batch MP, L4 (the lead's decision, 24 Nov 2026): at the bottom left, where they were, the wordmark and the «i» were
  // drawn across the listing card (end-3 is the LEFT on this RTL page). They paint on top, so nothing is covered, but it is the card
  // that looked broken. Mapbox GL's own options move them to the top-left corner, which no element of the film is in at any width.
  it("the options: both at the top left, from one table, with no corner spelled in the film; the map is not interactive", () => {
    expect(FILM_CORNERS).toEqual({ credit: "top-left", logo: "top-left" });
    expect(film).toContain("logoPosition: FILM_CORNERS.logo,");
    expect(film).toContain("m.addControl(new gl.AttributionControl({ compact: true }), FILM_CORNERS.credit);");
    expect(film).not.toMatch(/["'`](top|bottom)-(left|right)["'`]/);
    expect(film).toContain("interactive: false,");
    expect(film).toContain("attributionControl: false,");
  });

  /**
   * The corners the film's own elements are anchored in at a width, on this RTL page (`start` is the right, `end` the left).
   *
   * An element's edges are read the way Tailwind lays them: `inset-N` sets all four, `inset-x-N` the two sides, `inset-y-N` top and bottom, and
   * `top-`, `bottom-`, `start-`, `end-`, `left-`, `right-` one each, written after the shorthands whatever their order in the class string; the
   * width's own (`sm:`) classes win over the base ones. An element anchored to both edges of an axis spans it, and is in both of that axis's
   * corners. A layer anchored to all four edges at `0` (`inset-0`) is the frame's own fill (the poster, the map, the vignette, the dimmer): it is
   * under the corner furniture and in no corner of its own, so it is left out; anything else anchored at all four is in all four corners.
   */
  function occupied(bp: "base" | "sm"): string[] {
    const corners = new Set<string>();
    const SIDES = ["top", "bottom", "start", "end", "left", "right"] as const;
    for (const [, classes] of markup.matchAll(/<[a-z0-9]+ [^>]*?class="([^"]*)"/g)) {
      const tokens = classes.split(/\s+/).filter(Boolean);
      if (!tokens.includes("absolute")) continue;
      const set = new Map<string, string>();
      // The width's own classes win over the base ones, whatever their order in the string: the media rule is written after.
      for (const pass of bp === "sm" ? ["", "sm:"] : [""]) {
        const own = tokens.flatMap((t) => (pass ? (t.startsWith(pass) ? [t.slice(pass.length)] : []) : t.includes(":") ? [] : [t]));
        // The shorthands first, then the single edges: Tailwind writes `inset` before `inset-x` and `inset-y`, and those before `top` and the rest.
        for (const rule of [/^(inset)-(.+)$/, /^(inset-x)-(.+)$/, /^(inset-y)-(.+)$/, /^(top|bottom|start|end|left|right)-(.+)$/]) {
          for (const t of own) {
            const m = rule.exec(t);
            if (!m) continue;
            const sides = m[1] === "inset" ? SIDES : m[1] === "inset-x" ? (["start", "end", "left", "right"] as const) : m[1] === "inset-y" ? (["top", "bottom"] as const) : [m[1] as (typeof SIDES)[number]];
            for (const side of sides) set.set(side, m[2]);
          }
        }
      }
      // A fraction (`left-1/2`), `full` or `auto` is a placement inside something, not a corner.
      const at = (edge: string) => (/^(\d+(\.\d+)?|\[.+\])$/.test(set.get(edge) ?? "") ? edge : null);
      const vs = ["top", "bottom"].filter(at);
      const hs = [at("start") && "right", at("end") && "left", at("left") && "left", at("right") && "right"].filter(Boolean);
      const fill = ["top", "bottom", "start", "end"].every((e) => set.get(e) === "0") || ["top", "bottom", "left", "right"].every((e) => set.get(e) === "0");
      if (fill) continue;
      for (const v of vs) for (const h of hs) corners.add(`${v}-${h}`);
    }
    return [...corners].sort();
  }

  it("what is anchored in a corner: the card at the bottom right on a phone and the bottom left from sm, the caption at the top right on a phone and the bottom right from sm; the top left is free at both", () => {
    expect(occupied("base")).toEqual(["bottom-right", "top-right"]);
    expect(occupied("sm")).toEqual(["bottom-left", "bottom-right"]);
    for (const bp of ["base", "sm"] as const) expect(occupied(bp), bp).not.toContain(FILM_CORNERS.logo);
    expect(FILM_CORNERS.credit).toBe(FILM_CORNERS.logo);
  });

  // F3 (the lead's look in a real browser, round 18): the corner table above says nothing of SIZE, and a card that is anchored at the bottom still reaches up
  // into the top-left corner where the frame is short. At 375 and 390 the frame is only 316x158 and 331x166 and the card at the bottom left met the «i» by 22x14px
  // and 22x7px. Mapbox paints over it, so the «i» was pressable, but the app's rule (fixE3) is that nothing of ours lies under or over the wordmark and the «i».
  // So the corner is MEASURED: the boxes of the wordmark and the «i» are computed from Mapbox's own stylesheet (mapboxCss.ts), the card's from its classes
  // (the side it is anchored to, and the widest it can be: its cap), and the card is taken at the tallest it has been measured (97px), and must meet neither.
  // The frame is the viewport less 59px (316 at 375, 331 at 390, as measured) and `aspect-[2/1]` tall.
  describe("the listing card meets neither the wordmark nor the «i»", () => {
    const CARD_HEIGHT = 97;
    const cardClasses = (/class="(pf-card [^"]*)"/.exec(markup)?.[1] ?? "").split(/\s+/).filter(Boolean);
    /** The card's box in a frame, from the classes it has at that width: where it is anchored (`start` is the right, `end` the left, on this RTL page), and
     *  the widest it can be (its cap, `max-w-[15rem]` or `max-w-[min(15rem,calc(100%-7.5rem))]`, as a content-sized box at its widest). */
    function cardBox(classes: string[], frame: { w: number; h: number }, bp: "base" | "sm", height = CARD_HEIGHT): Box {
      const own = new Map<string, string>();
      for (const pass of bp === "sm" ? ["", "sm:"] : [""]) {
        for (const c of classes) {
          const t = pass ? (c.startsWith(pass) ? c.slice(pass.length) : "") : c.includes(":") ? "" : c;
          const m = /^(bottom|start|end|max-w)-(.+)$/.exec(t);
          if (m) own.set(m[1], m[2]);
        }
      }
      const unit = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? Number(v) * 4 : NaN);
      const cap = own.get("max-w") ?? "";
      const capPx = /^\[(\d+(?:\.\d+)?)rem\]$/.test(cap)
        ? Number(/^\[(\d+(?:\.\d+)?)rem\]$/.exec(cap)![1]) * 16
        : (() => {
            const m = /^\[min\((\d+(?:\.\d+)?)rem,calc\(100%-(\d+(?:\.\d+)?)rem\)\)\]$/.exec(cap);
            return m ? Math.min(Number(m[1]) * 16, frame.w - Number(m[2]) * 16) : NaN;
          })();
      const inset = unit(own.get("bottom") ?? "");
      const side = unit(own.get("start") ?? "") >= 0 ? ("right" as const) : unit(own.get("end") ?? "") >= 0 ? ("left" as const) : null;
      expect([Number.isFinite(inset), Number.isFinite(capPx), side !== null], `the card's anchor and cap at ${bp}: ${classes.join(" ")}`).toEqual([true, true, true]);
      const edge = side === "right" ? unit(own.get("start")!) : unit(own.get("end")!);
      return { x: side === "right" ? frame.w - edge - capPx : edge, y: frame.h - inset - height, w: capPx, h: height };
    }
    const frameAt = (viewport: number) => ({ w: viewport - 59, h: (viewport - 59) / 2 });
    const { topLeft } = ornaments();
    const meets = (card: Box) => [overlap(card, topLeft.wordmark), overlap(card, topLeft.info)];

    it("the frame is `aspect-[2/1]` and as wide as the page lets it (a flow box, no height of its own), which is what the heights below are taken from", () => {
      const frame = (/<div class="(pf [^"]*)"/.exec(markup)?.[1] ?? "").split(/\s+/).filter(Boolean);
      expect(frame).toEqual(expect.arrayContaining(["aspect-[2/1]", "w-full"]));
      expect(frame.map(bare).filter((c) => /^(h|min-h|max-h|size)-/.test(c)), "a height of its own").toEqual([]);
    });

    it("the boxes: the wordmark 88x23 at (6,10) and the «i» 24x24 at (10,39), read from Mapbox's stylesheet", () => {
      expect(topLeft.wordmark).toEqual({ x: 6, y: 10, w: 88, h: 23 });
      expect(topLeft.info).toEqual({ x: 10, y: 39, w: 24, h: 24 });
    });

    it("CONTROL: the card as it was (bottom left, 15rem) meets the «i» by 22x14px at 375 and 22x7px at 390, the lead's measures; it did not at 1440", () => {
      const old = ["bottom-3", "end-3", "max-w-[15rem]", "sm:bottom-6", "sm:end-6"];
      expect(overlap(cardBox(old, frameAt(375), "base"), topLeft.info)).toEqual({ w: 22, h: 14 });
      const at390 = overlap(cardBox(old, frameAt(390), "base"), topLeft.info);
      expect([at390.w, Math.round(at390.h)]).toEqual([22, 7]);
      expect(meets(cardBox(old, { w: 1000, h: 500 }, "sm"))).toEqual([{ w: 0, h: 0 }, { w: 0, h: 0 }]);
    });

    it("on a phone the card meets neither at 375 and 390 (the measured widths), 360 and 320, at its widest and tallest", () => {
      for (const viewport of [375, 390, 360, 320]) {
        const box = cardBox(cardClasses, frameAt(viewport), "base");
        expect(meets(box), `${viewport}px: ${JSON.stringify(box)}`).toEqual([{ w: 0, h: 0 }, { w: 0, h: 0 }]);
        // Clear by HORIZONTAL room, whatever its height: its left edge is right of the wordmark's right edge.
        expect(box.x, `${viewport}px`).toBeGreaterThan(topLeft.wordmark.x + topLeft.wordmark.w);
      }
    });

    it("from sm it is at the bottom left and meets neither, even twice as tall as it was measured", () => {
      for (const viewport of [640, 768, 1024, 1440]) {
        const frame = { w: Math.min(viewport - 59, 1100), h: Math.min(viewport - 59, 1100) / 2 };
        for (const height of [CARD_HEIGHT, CARD_HEIGHT * 2]) {
          expect(meets(cardBox(cardClasses, frame, "sm", height)), `${viewport}px, ${height}px tall`).toEqual([{ w: 0, h: 0 }, { w: 0, h: 0 }]);
        }
      }
    });

    // The caption (the review of round 18, LATER-R2-2): after F3 the card is at the right on a phone, under the caption's end of the top edge. At 320 the frame is
    // 261x130 and the card (96px) leaves 23px above it: the caption (28px at the top edge, 162px wide in the last stage, measured in Chrome) lay over the card's title
    // by 139x19 and under the wordmark by 8.5x21 (BASE: 66x19, and the same 8.5x21). Shortening it cannot clear the card, which is as far right as it is, so it is not
    // drawn below 360px (`max-[360px]:hidden`); from 360 the frame is tall enough for both and wide enough for the caption beside the wordmark, as measured.
    describe("the caption", () => {
      const caption = { w: 163, h: 28.5 };
      const captionClasses = (/<p class="(absolute [^"]*bg-black\/45[^"]*)"/.exec(markup)?.[1] ?? "").split(/\s+/).filter(Boolean);
      const hiddenBelow = Number(/^max-\[(\d+)px\]:hidden$/.exec(captionClasses.find((c) => /^max-\[\d+px\]:hidden$/.test(c)) ?? "")?.[1]);
      /** The caption's box at the top end of the frame (`start-3 top-3`, so the right, on this RTL page), at its widest. */
      const captionBox = (frame: { w: number; h: number }): Box => ({ x: frame.w - 12 - caption.w, y: 12, ...caption });

      it("below a width it is not drawn: the class says which, and the stylesheet makes it `display: none` under exactly that width", async () => {
        expect(hiddenBelow).toBe(360);
        const css = await compiled([`max-[${hiddenBelow}px]:hidden`]);
        expect(css).toMatch(new RegExp(`@media \\(width < ${hiddenBelow}px\\)\\s*\\{[^}]*display:\\s*none`));
      });

      it("CONTROL: drawn at 320 it would lie over the card's title (139x19 as measured) and under the wordmark (8px of 8.5)", () => {
        const frame = frameAt(320);
        const card = cardBox(cardClasses, frame, "base");
        const over = overlap(captionBox(frame), card);
        expect([Math.round(over.w), Math.round(over.h)]).toEqual([141, 19]);
        expect(Math.round(overlap(captionBox(frame), topLeft.wordmark).w)).toBe(8);
      });

      it("where it is drawn (360 and up) it meets neither the wordmark nor the «i» nor the card; where it is not (below 360) there is nothing to meet", () => {
        for (const viewport of [320, 340, 359, 360, 375, 390, 414, 430, 600]) {
          const frame = frameAt(viewport);
          const drawn = viewport >= hiddenBelow;
          expect(drawn, `${viewport}px: drawn`).toBe(viewport >= 360);
          if (!drawn) continue;
          const box = captionBox(frame);
          const card = cardBox(cardClasses, frame, "base");
          expect([overlap(box, topLeft.wordmark), overlap(box, topLeft.info), overlap(box, card)], `${viewport}px`).toEqual([{ w: 0, h: 0 }, { w: 0, h: 0 }, { w: 0, h: 0 }]);
        }
      });

      it("from sm it is on the bottom row at the right and the card at the left: apart, and the hiding rule is far below that width", () => {
        expect(captionClasses).toEqual(expect.arrayContaining(["sm:bottom-6", "sm:start-6", "sm:top-auto"]));
        expect(hiddenBelow).toBeLessThan(640);
      });
  });
    });

  // The wordmark and the «i» are now at the frame's top-left corner, a few pixels from its arc, and the frame clips to it (`overflow-hidden`). The review of round 17
  // (R2-L2) sampled the emblem's disk against the arc: nothing is cut up to a radius of 40 px, the faint outline is first nicked at 44 and the fill at 46 (48 cuts 1.2 px
  // of the fill and 2.7 of the outline). The frame is `rounded-panel`, 24 px. Its radius is held under the largest one the probe proved clear, whichever class gives it.
  it("the frame has ONE rounded class, with no breakpoint or state, and the stylesheet makes it at most 40 px: the arc never nicks the wordmark or the «i» (N10)", async () => {
    const frame = (/<div class="(pf [^"]*)"/.exec(markup)?.[1] ?? "").split(/\s+/).filter(Boolean);
    expect(frame, "the film's frame").toEqual(expect.arrayContaining(["relative", "isolate", "overflow-hidden"]));
    const rounded = frame.filter((c) => /(^|:)-?rounded/.test(c) || /(^|:)\[border-radius:/.test(c));
    expect(rounded).toHaveLength(1);
    expect(rounded[0], "a radius said at one width only").not.toContain(":");
    const px = radiusPx(await compiled(rounded), rounded[0]);
    expect(px).toBeGreaterThan(0);
    expect(px).toBeLessThanOrEqual(40);
    // The value is the site's own, read from the compiled stylesheet, so a theme that makes `rounded-panel` bigger shows here as well.
  });

  // Two more ways to a bigger arc than `rounded-*` (the review of round 18, LATER-2): an arbitrary property on the frame that is not called `border-radius`
  // (`[border-top-left-radius:48px]` is the wordmark's own corner), and a rule of the film's own `<style>` for the frame, which is unlayered and so beats any
  // utility. The frame carries no arbitrary property and no inline style, and the film's CSS has no rule whose subject is the frame.
  it("the frame has no arbitrary property and no inline style, and the film's own stylesheet has no rule for it (the arc is `rounded-panel` alone)", () => {
    const tag = /<div class="(pf [^"]*)"([^>]*)>/.exec(markup);
    expect(tag, "the film's frame").not.toBeNull();
    expect(tag![1].split(/\s+/).filter((c) => bare(c).startsWith("[")), "an arbitrary property on the frame").toEqual([]);
    // After its classes the frame has the one attribute it has always had; a `style` could say any radius.
    expect(tag![2].trim()).toBe('aria-hidden="true"');
    const css = /<style>([\s\S]*?)<\/style>/.exec(markup)?.[1];
    expect(css, "the film's own <style>").toBeDefined();
    // Every rule's selectors (a rule's prelude is what stands before its `{`); a selector is for the frame when `.pf` ends it, with or without a
    // state or an attribute chained on (`.pf`, `.pf:hover`, `div.pf.x`), as `.pf-poster` and `.pf .x` are not.
    const preludes = [...css!.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(","));
    expect(preludes.length, "the stylesheet's rules, read").toBeGreaterThan(10);
    expect(preludes.map((p) => p.trim()).filter((p) => /(^|[\s>+~])[\w-]*(\.[\w-]+)*\.pf(?![\w-])[^\s>+~]*$/.test(p)), "a rule for the frame").toEqual([]);
    // CONTROL: the reading does see the frame's own class where a rule names it, and does not take the film's other `pf-` classes for it.
    const subject = (p: string) => /(^|[\s>+~])[\w-]*(\.[\w-]+)*\.pf(?![\w-])[^\s>+~]*$/.test(p);
    expect(["  .pf", ".pf:hover", "div.pf.x", ".x > .pf", ".pf::after"].map(subject)).toEqual([true, true, true, true, true]);
    expect([".pf-poster", ".pf .x", ".pf-world", ".x .pf-pin", "@media (min-width: 640px)"].map(subject)).toEqual([false, false, false, false, false]);
  });

  // L2 of the review: what keeps Mapbox's corners (z-index 2, inside the frame) above the vignette, the dimmer and the card, which come
  // after the map in the frame, is that the map's own element is NOT a stacking context: one would hold the corners inside it at its own
  // level and every later sibling would paint over them. The film is the one map whose element animates its opacity, so its resting
  // opacity is held to exactly 100 once the map has drawn (and 0 before, which hides the map and its corners until it has).
  it("the map's own element makes no layer of its own: no z-index and no stacking-context class, and its opacity is exactly 100 once drawn", () => {
    // The box that makes the film's map: it fades, it fills the frame, and the element Mapbox is built into is inside it and carries `h-full w-full` alone.
    const own = /className=\{`([^`]*)`\}\s*>\s*\{\/\*[\s\S]*?\*\/\}\s*<div ref=\{canvas\} className="h-full w-full" \/>/.exec(film);
    expect(own, "the map's element, in its box").not.toBeNull();
    const [, template] = own!;
    const ternary = /\$\{\s*([^}]*?)\s*\}/.exec(template);
    expect(ternary?.[1]).toBe('mapReady ? "opacity-100" : "opacity-0"');
    const fixed = template.replace(/\$\{[^}]*\}/, "").split(/\s+/).filter(Boolean);
    expect(fixed).toEqual(["absolute", "inset-0", "transition-opacity", "duration-[1200ms]"]);
    expect(fixed.filter((c) => Z_CLASS.test(c) || OWN_LEVEL.test(c))).toEqual([]);
    // As drawn on the server (not yet ready): the same classes and `opacity-0`, which only hides it.
    const drawn = /<div class="(absolute inset-0 transition-opacity duration-\[1200ms\][^"]*)"/.exec(markup);
    expect(drawn?.[1].split(/\s+/).filter((c) => c !== "opacity-0" && (Z_CLASS.test(c) || OWN_LEVEL.test(c)))).toEqual([]);
  });
});

describe("the saved location's picture: its chips are at the TOP, nothing of ours is laid over its foot (the app's)", () => {
  const chips = (title: string | null) =>
    renderToStaticMarkup(createElement(SavedLocationMap, { lat: 24.8075, lng: 46.6355, mapsUrl: "https://maps.example/x", title }));

  it("the maps chip is at the top, at the end, and the title chip at the top, at the start; nothing is bottom-anchored or has a z-index", () => {
    const html = chips("الموقع المطلوب");
    const chip = /<span class="([^"]*)">(?:<svg[\s\S]*?<\/svg>)?عرض الخريطة<\/span>/.exec(html);
    expect(chip, "the maps chip").not.toBeNull();
    expect(chip![1].split(/\s+/)).toEqual(expect.arrayContaining(["absolute", "top-3", "end-3"]));
    const title = /<span data-saved-location-title="true" class="([^"]*)">/.exec(html);
    expect(title, "the title chip").not.toBeNull();
    expect(title![1].split(/\s+/)).toEqual(expect.arrayContaining(["absolute", "top-3", "start-3"]));
    // Read bare, so `sm:bottom-3` (the chip back on the wordmark from 640 px up) does not pass for a class that is not `bottom-`.
    expect(classTokens(html).map(bare).filter((c) => /^bottom-/.test(c) || Z_CLASS.test(c))).toEqual([]);
    // And neither chip says anything about where it is at one width only: no class of either has a breakpoint or a state in front.
    for (const [name, found] of [["the maps chip", chip], ["the title chip", title]] as const) {
      expect(found![1].split(/\s+/).filter((c) => c.includes(":")), name).toEqual([]);
    }
  });

  it("the app's: the title at the top-start and «عرض الخريطة» at the top-end of the picture, under the comment that says why", () => {
    const d = dart("ui/widgets/properties/saved_location_map.dart");
    expect(d).toContain("          if (title != null)\n            PositionedDirectional(\n              top: 8.h,\n              start: 8.w,");
    expect(d).toContain(
      "          // At the TOP: the picture's own wordmark and attribution are on its bottom edge and nothing of ours covers them.\n" +
        "          if (live)\n            PositionedDirectional(\n              top: 8.h,\n              end: 8.w,",
    );
  });
});

describe("the saved location's picture is asked for at its box's own proportions, so `cover` crops none of its corners", () => {
  const html = renderToStaticMarkup(createElement(SavedLocationMap, { lat: 24.8075, lng: 46.6355, mapsUrl: "https://maps.example/x" }));
  const img = /<img([^>]*)>/.exec(html)![1];
  const attr = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(img)?.[1] ?? "";

  it("the request, the image's own width and height and the CSS box (`aspect-[W/H] w-full`) are one proportion: the box's", () => {
    const src = attr("src").replaceAll("&amp;", "&");
    const [, w, h] = /\/(\d+)x(\d+)@2x/.exec(src) ?? [];
    expect([Number(w), Number(h)]).toEqual([staticMapSize(STATIC_MAP_BOX).width, staticMapSize(STATIC_MAP_BOX).height]);
    expect([Number(attr("width")), Number(attr("height"))]).toEqual([STATIC_MAP_BOX.width, STATIC_MAP_BOX.height]);
    const classes = attr("class").split(/\s+/).filter(Boolean);
    expect(classes).toContain(`aspect-[${STATIC_MAP_BOX.width}/${STATIC_MAP_BOX.height}]`);
    expect(classes).toEqual(expect.arrayContaining(["w-full", "object-cover"]));
    // The picture's own classes say nothing at one width only (no breakpoint, no state), and what sizes it is the one aspect class and
    // `w-full`: not a second aspect (`sm:aspect-[2/1]` would make `cover` crop the corners, with the wordmark and the attribution, from
    // 640 px up), not a height, a cap or another width.
    expect(classes.filter((c) => c.includes(":"))).toEqual([]);
    expect(classes.map(bare).filter((c) => SIZING.test(c)).sort()).toEqual([`aspect-[${STATIC_MAP_BOX.width}/${STATIC_MAP_BOX.height}]`, "w-full"]);
  });

  // The FRAME is the picture's box: `overflow-hidden` cuts the picture to it, so a height on the frame cuts the picture's foot, where
  // Mapbox's wordmark and attribution are, at every width the frame is taller than that height. Read off the rendered frame itself, for the
  // link and for the button (no maps link), with a caller's margin as the callers give it.
  for (const [what, mapsUrl] of [["the link", "https://maps.example/x"], ["the button (no maps link)", ""]] as const) {
    it(`${what}: the frame's own classes size nothing (no height, cap, width but its own full width, aspect) and have no breakpoint or state`, () => {
      const out = renderToStaticMarkup(createElement(SavedLocationMap, { lat: 24.8075, lng: 46.6355, mapsUrl, className: "mt-3" }));
      const found = /data-saved-location="true"[^>]*? class="([^"]*)"/.exec(out);
      expect(found, "the rendered frame").not.toBeNull();
      const frame = found![1].split(/\s+/).filter(Boolean);
      expect(frame).toEqual(expect.arrayContaining(["relative", "overflow-hidden", "mt-3"]));
      expect(frame.map(bare).filter((c) => SIZING.test(c) && c !== "w-full"), "a class that sizes the frame").toEqual([]);
      // `lift` and the others are the frame's look; a breakpoint or state on any class of it other than the card's own hover is a size
      // or a place said at one width only.
      expect(frame.filter((c) => c.includes(":")), "a class of the frame with a breakpoint or a state").toEqual([]);
    });
  }

  it("the box's own size is inside the app's clamps (200 to 640 wide, 100 to 640 high), so the request is the box, not a clamped version of it", () => {
    expect(staticMapSize(STATIC_MAP_BOX)).toEqual({ width: STATIC_MAP_BOX.width, height: STATIC_MAP_BOX.height });
  });

  it("no caller sizes the picture's frame: they pass a margin or nothing", () => {
    const files = [
      "app/properties/[id]/page.tsx",
      "components/admin/PropertyQueueApi.tsx",
      "components/admin/QueueAdvertView.tsx",
      "components/me/myQuote/SiteCard.tsx",
    ];
    for (const f of files) {
      const text = site(f);
      const uses = [...text.matchAll(/<SavedLocationMap\b[\s\S]*?\/>/g)].map((m) => m[0]);
      expect(uses.length, f).toBeGreaterThan(0);
      for (const use of uses) {
        const given = /className="([^"]*)"/.exec(use)?.[1] ?? "";
        expect(given.split(/\s+/).filter((c) => c && !/^m[tb]-\d+$/.test(c)), `${f}: ${given}`).toEqual([]);
      }
    }
  });
});

describe("the saved picture's frame has the app's corner, 12 px, so its rounded edge does not cut Mapbox's wordmark or attribution out of the image's corners", () => {
  // Mapbox draws its wordmark at the picture's bottom-left and its attribution at the bottom-right, inside the image, a few pixels from
  // the edges. The frame clips the picture to its own rounded corner (`overflow-hidden`): at 24 px (`rounded-panel`) that edge cuts a
  // band of about 11 px at 3 px above the foot, at 12 px (the app's `12.r`) about 4 px (the Opus review of batch MP, L5, by geometry).
  const DART_RADIUS = /child: ClipRRect\(\n\s+borderRadius: BorderRadius\.circular\((\d+)\.r\),/;

  it("the app clips the picture to 12.r", () => {
    const d = dart("ui/widgets/properties/saved_location_map.dart");
    expect(d).toContain("      child: ClipRRect(\n        borderRadius: BorderRadius.circular(12.r),\n        child: Stack(children: <Widget>[");
    expect(DART_RADIUS.exec(d)?.[1]).toBe("12");
  });

  for (const [what, mapsUrl] of [["link", "https://maps.example/x"], ["button", ""]] as const) {
    it(`the frame (${what}) has one rounded class, \`rounded-xl\`, and the site's stylesheet makes it the app's 12 px`, async () => {
      const out = renderToStaticMarkup(createElement(SavedLocationMap, { lat: 24.8075, lng: 46.6355, mapsUrl }));
      const frame = (/data-saved-location="true"[^>]*? class="([^"]*)"/.exec(out)?.[1] ?? "").split(/\s+/);
      expect(frame.filter((c) => /(^|:)rounded/.test(c))).toEqual(["rounded-xl"]);
      // The value is the site's own: its globals.css compiled with Tailwind (no network; the theme's rem is 16 px, the root has no font-size).
      const css = await compiled(["rounded-xl"]);
      expect(css).toMatch(/\.rounded-xl \{\s*border-radius: var\(--radius-xl\);\s*\}/);
      const rem = /--radius-xl:\s*([\d.]+)rem;/.exec(css)?.[1];
      expect(rem, "the theme's xl radius, in rem").toBeDefined();
      expect(Math.round(Number(rem) * 16)).toBe(Number(DART_RADIUS.exec(dart("ui/widgets/properties/saved_location_map.dart"))?.[1]));
    });
  }
});
