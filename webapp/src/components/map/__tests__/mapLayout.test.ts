// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { BOARD_CORNERS, PICKER_CORNERS, dragSlop, sheetAt, sheetRests, toggledRest } from "@/components/map/mapLayout";

/**
 * What these maps have to be held to is a browser's: where Mapbox's furniture
 * sits, where the sheet comes to rest, how far a press may move. The figures
 * below were MEASURED, in Chromium and WebKit on production builds, on 18 and 19
 * October 2026, and are written out by hand and not computed: a test that took
 * its expected values from the function would pass whatever the function did.
 * The boxes are the DOM's own sizes. The rests are where the sheet stood, which
 * is sheetRests' own output read back through the component, so they hold the
 * arithmetic to what it did when it was measured and not to the property it
 * serves; the case with the credit opened is the one where the corner, not the
 * zoom stack, decides. Two figures were not measured, and say so. Every style
 * block of the two components is held by value and in full; nothing else under
 * src spells `mapboxgl-`, Mapbox's class prefix, the two classes the blocks'
 * rules are scoped to, or the board's custom properties (`--pm-`); and what the
 * rules read off the page, those two classes, the drag's attribute and the two
 * offsets, is held on the elements that carry it. A rule that reaches the
 * controls without naming them, a universal selector say, or that names them
 * another way, an escape or a substring of a class, is beyond a reader of text.
 * The harness that took the figures is outside the repository
 * (.git/mokawlon-2a/map1), because this suite has no browser; it is the check
 * for the cascade, and the one to run before a deploy.
 */

const src = (file: string) => readFileSync(join(process.cwd(), "src/components/map", file), "utf8");
const board = src("PropertiesMap.tsx");
const picker = src("LocationPicker.tsx");

const STYLE_BLOCK = /<style jsx global>\{`([\s\S]*?)`\}<\/style>/g;

/**
 * Every style block a component renders, comments removed. A `<style` tag
 * written any other way fails the test rather than going unread, and so does
 * an at-rule: the reader reads flat rules only.
 */
function styleBlocks(source: string): string[] {
  const blocks = [...source.matchAll(STYLE_BLOCK)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, ""));
  const tags = source.match(/<style\b/g)?.length ?? 0;
  if (tags !== blocks.length) throw new Error(`${tags} <style> tags and ${blocks.length} read`);
  if (blocks.some((css) => css.includes("@"))) throw new Error("an at-rule in a style block, which this reader cannot read");
  return blocks;
}

/** A component's source with its style blocks taken out. */
const outsideStyle = (source: string) => source.replace(STYLE_BLOCK, "");

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Every declaration a component's style blocks make, one per selector, as `selector { property: value }`: the listing cards' own rules left out. */
function declarations(source: string): string[] {
  const out: string[] = [];
  for (const [, selectors, body] of styleBlocks(source).join("\n").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(",").map(squash)) {
      if (selector.startsWith(".pm-card")) continue;
      for (const declaration of body.split(";").map(squash).filter(Boolean)) {
        const colon = declaration.indexOf(":");
        out.push(`${selector} { ${squash(declaration.slice(0, colon))}: ${squash(declaration.slice(colon + 1))} }`);
      }
    }
  }
  return out.sort();
}

describe("the property map's sheet rests", () => {
  // `box` is the DOM's own sizes at that viewport, as the component reads them; `rests` is where the sheet stood:
  // opened at the middle rest, then the toggle to the highest, then to the lowest.
  const MEASURED = [
    { at: "360x800", box: { sheet: 576, grip: 60, board: 702, barBottom: 146, zoom: 106, corner: 73 }, rests: [126, 265, 516] },
    { at: "1440x800", box: { sheet: 576, grip: 60, board: 702, barBottom: 54, zoom: 106, corner: 73 }, rests: [34, 265, 516] },
    { at: "390x844", box: { sheet: 608, grip: 60, board: 746, barBottom: 146, zoom: 106, corner: 73 }, rests: [114, 280, 548] },
    // Tall enough that the highest rest reaches the top: the raw figure is -29.
    { at: "768x1024", box: { sheet: 737, grip: 60, board: 926, barBottom: 54, zoom: 106, corner: 73 }, rests: [0, 339, 677] },
    // The credit opened with five links: it wraps under its cap, and the corner is taller than the zoom stack.
    { at: "360x800, the credit opened", box: { sheet: 576, grip: 60, board: 702, barBottom: 146, zoom: 106, corner: 113 }, rests: [133, 265, 516] },
  ];

  it.each(MEASURED)("at $at", ({ box, rests }) => {
    expect(sheetRests(box)).toEqual(rests);
  });

  it("at 320x568, where the bar takes four rows, leaves the highest rest below the middle one: two rests, not three", () => {
    // Measured: opened at 194, the toggle goes to 349 and back to 194, and a drag stops at 194. The middle rest, 188,
    // is above that and is the arithmetic's: the browser never shows it.
    const rests = sheetRests({ sheet: 409, grip: 60, board: 510, barBottom: 189, zoom: 106, corner: 73 });
    expect(rests).toEqual([194, 188, 349]);
    expect(rests[0]).toBeGreaterThan(rests[1]);
  });

  it("never lets the highest rest fall below the lowest", () => {
    // A bar taller than the board has room for: the sheet keeps its grip and has one rest. Not measured.
    expect(sheetRests({ sheet: 300, grip: 60, board: 320, barBottom: 400, zoom: 106, corner: 73 })).toEqual([240, 138, 240]);
  });
});

describe("where the sheet stands", () => {
  // The rests at 360x800 with the credit closed and with it opened, as measured above.
  const CLOSED: [number, number, number] = [126, 265, 516];
  const OPENED: [number, number, number] = [133, 265, 516];

  it("moves with its rest when the rests move: the credit opened, then closed again", () => {
    // Only clamped, it stayed at 133 when the credit closed, between rests, and the toggle nudged it up 7px instead of
    // lowering it.
    expect(sheetAt(OPENED, 0, 126)).toBe(133);
    expect(sheetAt(CLOSED, 0, 133)).toBe(126);
    expect(sheetAt(OPENED, 2, 516)).toBe(516);
  });

  it("keeps a held sheet where the press has it, inside its travel", () => {
    expect(sheetAt(CLOSED, null, 300)).toBe(300);
    expect(sheetAt(CLOSED, null, 90)).toBe(126);
    expect(sheetAt(CLOSED, null, 600)).toBe(516);
  });

  it("stands the middle rest at the highest at 320x568, where it falls above it", () => {
    // Measured: opened at 194.
    expect(sheetAt([194, 188, 349], 1, 0)).toBe(194);
  });
});

describe("the header's toggle", () => {
  it("lowers the sheet from the highest rest and raises it from the others", () => {
    expect(toggledRest([126, 265, 516], 0)).toBe(2);
    expect(toggledRest([126, 265, 516], 1)).toBe(0);
    expect(toggledRest([126, 265, 516], 2)).toBe(0);
  });

  it("raises a sheet held between rests", () => {
    expect(toggledRest([126, 265, 516], null)).toBe(0);
  });

  it("takes the middle rest at 320x568 for the highest, so the first press lowers the sheet", () => {
    // Measured: opened at 194, the toggle goes to 349.
    expect(toggledRest([194, 188, 349], 1)).toBe(2);
  });
});

describe("how far a press may move before it is a drag", () => {
  it("is 4px for a mouse, and 12px for a pen or a pointer the browser cannot name", () => {
    expect(dragSlop("mouse")).toBe(4);
    expect(dragSlop("pen")).toBe(12);
    expect(dragSlop("")).toBe(12);
  });

  it("leaves a finger's tap to the browser", () => {
    // Measured with Chromium's touch emulation: the browser sends a click for a tap that moved 12 or 15px and none at
    // 20. The code before MAP-1 toggled on every one; an allowance of 12px lost the taps at 12 and 15.
    expect(dragSlop("touch")).toBeNull();
  });
});

describe("the sheet's motion", () => {
  it("is the pair the style block defines, on the sheet as on the corners", () => {
    // With the pair gone both transitions compute to 0s and the sheet jumps; the corner still keeps up with it, so a
    // probe that reads one against the other sees nothing. The pair and the corners' reads of it are in the style
    // block's declarations, held below; this is the sheet's own read.
    expect(board).toContain('transition: dragging ? "none" : "transform var(--pm-ms) var(--pm-ease)"');
  });
});

describe("where Mapbox's furniture sits", () => {
  it("puts the property map's zoom control on the right, away from the bar's buttons at the left, and its credit and wordmark at the bottom left", () => {
    expect(BOARD_CORNERS).toEqual({ zoom: "top-right", credit: "bottom-left", logo: "bottom-left" });
  });

  it("puts all of the picker's on the right, away from its own two controls at the left", () => {
    expect(PICKER_CORNERS).toEqual({ zoom: "top-right", credit: "bottom-right", logo: "bottom-right" });
  });

  describe("and the components read it from those tables and from nowhere else", () => {
    it("pass Mapbox no corner of their own", () => {
      // A corner spelled out in a script is one the tables above do not hold.
      expect(board).not.toMatch(/["'`](top|bottom)-(left|right)["'`]/);
      expect(picker).not.toMatch(/["'`](top|bottom)-(left|right)["'`]/);
    });

    it("place the zoom control, the credit and the wordmark by them", () => {
      expect(board).toMatch(/addControl\(new gl\.NavigationControl\(\{[^}]*\}\), BOARD_CORNERS\.zoom\)/);
      expect(board).toMatch(/addControl\(new gl\.AttributionControl\(\{[^}]*\}\), BOARD_CORNERS\.credit\)/);
      expect(board).toContain("logoPosition: BOARD_CORNERS.logo,");
      expect(picker).toMatch(/addControl\(new gl\.NavigationControl\(\{[^}]*\}\), PICKER_CORNERS\.zoom\)/);
      expect(picker).toMatch(/addControl\(new gl\.AttributionControl\(\{[^}]*\}\), PICKER_CORNERS\.credit\)/);
      expect(picker).toContain("logoPosition: PICKER_CORNERS.logo,");
    });

    it("make exactly these declarations in their style blocks, on the corners the tables name", () => {
      // CSS names a corner as a class, which no table can reach, so the style blocks are read here, and in full: a
      // value written another way, a rule scoped to a state, or a later rule overriding one changes this list. The zoom
      // stack sits below the bar; the bottom corners, the credit's and the wordmark's among them, ride the sheet with
      // its motion and with none while it is dragged; each credit is capped on its own corner.
      const at = (corner: string, state = "") => `.pm-board${state} .mapboxgl-ctrl-${corner}`;
      const bottom = ["bottom-left", "bottom-right"];
      expect(bottom).toEqual(expect.arrayContaining([BOARD_CORNERS.credit, BOARD_CORNERS.logo]));
      expect(declarations(board)).toEqual(
        [
          ".pm-board { --pm-ms: 150ms }",
          ".pm-board { --pm-ease: cubic-bezier(0.4, 0, 0.2, 1) }",
          `${at(BOARD_CORNERS.zoom)} { top: var(--pm-top, 0px) }`,
          ".pm-board .mapboxgl-canvas-container { --pm-top: initial }",
          ".pm-board .mapboxgl-canvas-container { --pm-lift: initial }",
          ".pm-board .mapboxgl-canvas-container { isolation: isolate }",
          ...bottom.flatMap((corner) => [
            `${at(corner)} { transform: translateY(calc(-1 * var(--pm-lift, 0px))) }`,
            `${at(corner)} { transition: transform var(--pm-ms) var(--pm-ease) }`,
            `${at(corner, "[data-dragging]")} { transition: none }`,
          ]),
          `${at(BOARD_CORNERS.credit)} { max-width: calc(100% - 4.5rem) }`,
        ].sort(),
      );
      expect(declarations(picker)).toEqual([`.lp-map .mapboxgl-ctrl-${PICKER_CORNERS.credit} { max-width: calc(100% - 7rem) }`]);
    });

    it("are the only files under src that spell Mapbox's class prefix, the two classes their style blocks are scoped to or the board's custom properties", () => {
      // A rule in another stylesheet, or a class string anywhere, would reach the controls past the blocks held above.
      // This reads spellings: one escaped or cut short is the harness's to see.
      const NAMES = /mapboxgl-|\bpm-board\b|\blp-map\b|--pm-/;
      const root = join(process.cwd(), "src");
      const files = (dir: string): string[] =>
        readdirSync(dir).flatMap((name) => {
          const full = join(dir, name);
          return statSync(full).isDirectory() ? files(full) : [full];
        });
      const naming = files(root)
        .filter((file) => NAMES.test(readFileSync(file, "utf8")))
        .map((file) => relative(root, file))
        .sort();
      expect(naming).toEqual([
        "components/map/LocationPicker.tsx",
        "components/map/PropertiesMap.tsx",
        "components/map/__tests__/mapLayout.test.ts",
        "components/map/mapLayout.ts",
        // Reads Mapbox's own `position: relative` rule on its map class, to hold that nothing of ours is on the element Mapbox is built into
        // that this unlayered rule could beat (round 18, F1): it sets no rule and renders none.
        "lib/__tests__/mapContainers.test.ts",
        // Reads Mapbox's own stylesheet for the corners' z-index, and the board's sheet and lift, to hold that nothing of ours covers
        // the wordmark and the «i» (the app's fixE3): it sets no rule and renders none.
        "lib/__tests__/mapOrnaments.test.ts",
        // The tests' reading of Mapbox's own stylesheet: the wordmark's and the «i»'s sizes and margins, from which the boxes are computed.
        "lib/__tests__/mapboxCss.ts",
      ]);
      // mapLayout.ts names them in its comments only.
      const layoutLines = src("mapLayout.ts").split("\n").filter((line) => NAMES.test(line));
      expect(layoutLines.length).toBeGreaterThan(0);
      expect(layoutLines.filter((line) => !/^\s*(\*|\/\/)/.test(line))).toEqual([]);
    });

    it("name them outside their style blocks only to find the board's corners, and hold what the rules read on the elements that carry it", () => {
      const lines = (source: string, token: string) =>
        outsideStyle(source).split("\n").filter((line) => line.includes(token)).map(squash);
      expect(lines(board, "mapboxgl-")).toEqual([
        "const zoom = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.zoom}`);",
        "const credit = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.credit}`);",
      ]);
      expect(lines(picker, "mapboxgl-")).toEqual([]);
      // The board's root carries the two hooks its rules' selectors name, the class and the drag's attribute; the
      // picker's frame, the parent of the map's own container, carries its class.
      expect(lines(board, "pm-board")).toHaveLength(1);
      expect(board).toMatch(/<div\s+ref=\{root\}\s+data-dragging=\{dragging \|\| undefined\}\s+className="pm-board /);
      expect(lines(picker, "lp-map")).toHaveLength(1);
      // …and the map's own container is two levels in: the frame, then the box that is sized (it changes with the three steps), then the container, which
      // is `h-full w-full` and never changes (mapContainers.test.ts holds why).
      expect(picker).toMatch(/className=\{`lp-map [^`]*`\}\s*>\s*\{\/\*[\s\S]*?\*\/\}\s*<div className=\{`w-full bg-ground \$\{SIZE_CLASS\[size\]\}`\}>\s*<div ref=\{container\} className="h-full w-full" \/>/);
      // The two offsets the corners' rules read with var() are written on the map's own element, as lengths, and
      // nowhere else; the sheet reads the motion pair. Not written, a rule takes var()'s fallback; written without
      // a unit, it is invalid and the property resets. Either way the corner stays where it was to be moved from.
      expect(lines(board, "--pm-")).toEqual([
        'style={{ "--pm-top": `${barBottom}px`, "--pm-lift": `${Math.max(0, sheetH - sheetY)}px` } as React.CSSProperties}',
        'transition: dragging ? "none" : "transform var(--pm-ms) var(--pm-ease)",',
      ]);
      expect(board).toMatch(/<div\s+ref=\{container\}\s+style=\{\{ "--pm-top": /);
    });

    it("measure, place and toggle the sheet, and judge a press, through mapLayout's functions", () => {
      expect(board).toContain("sheetRests({");
      expect(board).toContain("sheetAt([full, half, peek], on, y)");
      expect(board).toContain("toggledRest(snaps, rest.current)");
      expect(board).toContain("dragSlop(e.pointerType)");
    });

    it("measure again when the credit's corner changes size", () => {
      // Opened, the credit can grow past the zoom stack (113px with five links at 360 wide), and the highest rest
      // moves with it.
      expect(board).toContain("const credit = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.credit}`);");
      expect(board).toContain("for (const n of [box, el, top, credit]) if (n) ro.observe(n);");
    });
  });
});
