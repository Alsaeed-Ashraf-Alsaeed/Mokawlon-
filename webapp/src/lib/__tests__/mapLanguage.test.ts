// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Pathwalk F06 (23 Nov 2026): «Riyadh» and «King Saud University» in English on the app's pin map, on a page whose every
 * other word is Arabic; the owner: «the whole map thing has to work perfectly». The Standard style reads the local name
 * only when told the language, so EVERY map the site builds says it: a map added tomorrow that forgets is a map of the
 * Kingdom in Latin letters, and nothing renders differently enough to notice in a review. Read from the source: no
 * browser here, and a style option cannot be seen from outside one.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { MAP_LANGUAGE } from "@/lib/maps";

const SRC = join(__dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** Every `new <x>.Map({ … })` of Mapbox GL: its file and the object literal it is given, braces matched. */
function constructions(): { file: string; options: string }[] {
  const out: { file: string; options: string }[] = [];
  for (const path of sources(SRC)) {
    const text = readFileSync(path, "utf8");
    for (const m of text.matchAll(/new\s+(?:gl|mapboxgl)\.Map\(\{/g)) {
      let depth = 1;
      let i = m.index! + m[0].length;
      const start = i;
      while (depth > 0 && i < text.length) {
        if (text[i] === "{") depth++;
        else if (text[i] === "}") depth--;
        i++;
      }
      out.push({ file: relative(SRC, path), options: text.slice(start, i - 1) });
    }
  }
  return out;
}

describe("every map the site builds draws its place names in Arabic", () => {
  const all = constructions();

  it("the site's maps are these four (a fifth must be added here, and say its language)", () => {
    expect(all.map((c) => c.file).sort()).toEqual([
      "components/map/LocationPicker.tsx",
      "components/map/PropertiesMap.tsx",
      "components/map/SavedLocationMap.tsx",
      "components/properties/PropertyFlyover.tsx",
    ]);
  });

  it("each passes the language, and it is Arabic", () => {
    expect(MAP_LANGUAGE).toBe("ar");
    for (const { file, options } of all) {
      const said = /\blanguage:\s*(?:MAP_LANGUAGE|"ar")\s*,/.exec(options);
      expect(said, `${file} builds a map with no language`).not.toBeNull();
    }
  });

  it("the picture of a pin is the one with no Latin labels: satellite, never a street style that ignores `language`", () => {
    for (const path of sources(SRC)) {
      const text = readFileSync(path, "utf8");
      expect(text, relative(SRC, path)).not.toContain("/styles/v1/mapbox/streets-v12/static/");
    }
  });
});
