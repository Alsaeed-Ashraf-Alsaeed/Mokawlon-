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
 * below were MEASURED, in Chromium and WebKit on production builds, on 18
 * October 2026, and are written out by hand and not computed: a test that took
 * its expected values from the function would pass whatever the function did.
 * The harness that took them is outside the repository (.git/mokawlon-2a/map1),
 * because this suite has no browser; it is the check to run before a deploy.
 */

describe("the property map's sheet rests", () => {
  // `box` is the DOM's own sizes at that viewport, as the component reads them; `rests` is where the sheet stood:
  // opened at the middle rest, then the toggle to the highest, then to the lowest.
  const MEASURED = [
    { at: "360x800", box: { sheet: 576, grip: 60, board: 702, barBottom: 146, zoom: 106, corner: 73 }, rests: [126, 265, 516] },
    { at: "1440x800", box: { sheet: 576, grip: 60, board: 702, barBottom: 54, zoom: 106, corner: 73 }, rests: [34, 265, 516] },
    { at: "390x844", box: { sheet: 608, grip: 60, board: 746, barBottom: 146, zoom: 106, corner: 73 }, rests: [114, 280, 548] },
    // Tall enough that the highest rest reaches the top: the raw figure is -29.
    { at: "768x1024", box: { sheet: 737, grip: 60, board: 926, barBottom: 54, zoom: 106, corner: 73 }, rests: [0, 339, 677] },
  ];

  it.each(MEASURED)("at $at", ({ box, rests }) => {
    expect(sheetRests(box)).toEqual(rests);
  });

  it("at 320x568, where the bar takes four rows, leaves the highest rest below the middle one: two rests, not three", () => {
    // Measured: opened at 194, the toggle goes to 349 and back to 194, and a drag stops at 194. The middle rest, 188, is above that.
    const rests = sheetRests({ sheet: 409, grip: 60, board: 510, barBottom: 189, zoom: 106, corner: 73 });
    expect(rests).toEqual([194, 188, 349]);
    expect(rests[0]).toBeGreaterThan(rests[1]);
  });

  it("never lets the highest rest fall below the lowest", () => {
    // A bar taller than the board has room for: the sheet keeps its grip and has one rest.
    expect(sheetRests({ sheet: 300, grip: 60, board: 320, barBottom: 400, zoom: 106, corner: 73 })).toEqual([240, 138, 240]);
  });
});

describe("how far a press may move before it is a drag", () => {
  it("is 4px for a mouse and 12px for a finger or a pen", () => {
    expect(dragSlop("mouse")).toBe(4);
    expect(dragSlop("touch")).toBe(12);
    expect(dragSlop("pen")).toBe(12);
  });

  it("lets a tap that drifted 10px count as a tap", () => {
    // Measured with real touch events in Chromium: a tap that moved up to 10px still arrives as a click.
    expect(dragSlop("touch")).toBeGreaterThan(10);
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
    const src = (file: string) => readFileSync(join(process.cwd(), "src/components/map", file), "utf8");
    const board = src("PropertiesMap.tsx");
    const picker = src("LocationPicker.tsx");

    it("name no corner of their own", () => {
      // A corner spelled out in a component is one the tables above do not hold.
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

    it("measure the sheet's rests, and a press, through the same two functions", () => {
      expect(board).toContain("sheetRests({");
      expect(board).toContain("dragSlop(e.pointerType)");
    });
  });
});
