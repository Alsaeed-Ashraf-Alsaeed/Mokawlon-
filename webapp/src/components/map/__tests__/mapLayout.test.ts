// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BOARD_CORNERS, PICKER_CORNERS, dragSlop, sheetRests } from "@/components/map/mapLayout";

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
 * zoom stack, decides. Two figures were not measured, and say so. The harness
 * that took them is outside the repository (.git/mokawlon-2a/map1), because
 * this suite has no browser; it is the check to run before a deploy.
 */

const src = (file: string) => readFileSync(join(process.cwd(), "src/components/map", file), "utf8");
const board = src("PropertiesMap.tsx");
const picker = src("LocationPicker.tsx");

/** A component's style block, comments removed. */
function styleBlock(source: string): string {
  const block = source.match(/<style jsx global>\{`([\s\S]*?)`\}<\/style>/);
  if (!block) throw new Error("no style block");
  return block[1].replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Every Mapbox corner named by a rule of the style block whose declarations match. */
function cornersStyled(source: string, declaration: RegExp): string[] {
  return [...styleBlock(source).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => declaration.test(body))
    .flatMap(([, selector]) => [...selector.matchAll(/\.mapboxgl-ctrl-((?:top|bottom)-(?:left|right))/g)].map((m) => m[1]))
    .sort();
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
  it("is defined once, and moves the sheet and Mapbox's corners alike", () => {
    // With the pair gone both transitions compute to 0s and the sheet jumps; the corner still keeps up with it, so a
    // probe that reads one against the other sees nothing.
    expect(styleBlock(board)).toMatch(/\.pm-board\s*\{\s*--pm-ms:\s*150ms;\s*--pm-ease:\s*cubic-bezier\(0\.4, 0, 0\.2, 1\);\s*\}/);
    expect(board).toContain('transition: dragging ? "none" : "transform var(--pm-ms) var(--pm-ease)"');
    expect(cornersStyled(board, /transition:\s*transform var\(--pm-ms\) var\(--pm-ease\)/)).toEqual(cornersStyled(board, /var\(--pm-lift/));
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

    it("style by class the corners the tables name", () => {
      // CSS names a corner as a class, which no table can reach, so the style blocks are read here. The zoom stack's
      // offset and the credits' caps are on their own corners; the lift is on every corner at the bottom that has
      // furniture, and stops with the drag where the lift is.
      expect(cornersStyled(board, /top:\s*var\(--pm-top/)).toEqual([BOARD_CORNERS.zoom]);
      expect(cornersStyled(board, /max-width/)).toEqual([BOARD_CORNERS.credit]);
      expect(cornersStyled(board, /var\(--pm-lift/)).toEqual(expect.arrayContaining([BOARD_CORNERS.credit, BOARD_CORNERS.logo]));
      expect(cornersStyled(board, /transition:\s*none/)).toEqual(cornersStyled(board, /var\(--pm-lift/));
      expect(cornersStyled(picker, /max-width/)).toEqual([PICKER_CORNERS.credit]);
    });

    it("measure the sheet's rests, and a press, through the same two functions", () => {
      expect(board).toContain("sheetRests({");
      expect(board).toContain("dragSlop(e.pointerType)");
    });

    it("measure again when the credit's corner changes size", () => {
      // Opened, the credit grows past the zoom stack (113px with five links), and the highest rest moves with it.
      expect(board).toContain("const credit = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.credit}`);");
      expect(board).toContain("for (const n of [box, el, top, credit]) if (n) ro.observe(n);");
    });
  });
});
