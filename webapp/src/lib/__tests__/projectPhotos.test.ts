// منصة مقاولون — the count of a project's pictures, in words (REVIEW-GAL F5).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projectPhotosLabel } from "@/lib/projectPhotos";

const SRC = join(__dirname, "..", "..");

describe("projectPhotosLabel", () => {
  it("is the dual for two, the plural for three to ten, and nothing for one", () => {
    expect([0, 1, 2, 3, 10].map(projectPhotosLabel)).toEqual(["", "", "صورتان", "3 صور", "10 صور"]);
  });

  it("is the one phrase the editor and the public contractor page draw", () => {
    // The public pages' tile is WorkTile: the profile's shelf and the list of every work (B2) both draw it.
    for (const file of ["components/me/PortfolioEditor.tsx", "components/WorkTile.tsx"]) {
      const text = readFileSync(join(SRC, file), "utf8");
      expect(text, file).toContain('from "@/lib/projectPhotos"');
      // No count spelled out beside it (the cap's sentence names the cap, not a project's count).
      expect(text, file).not.toMatch(/photoCount\} صور|\$\{n\} صور/);
    }
  });
});
