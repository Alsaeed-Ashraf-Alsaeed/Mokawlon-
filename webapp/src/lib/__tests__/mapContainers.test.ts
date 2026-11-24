// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE ELEMENT MAPBOX IS BUILT INTO CARRIES `h-full w-full` AND NOTHING ELSE, AND ITS CLASS NEVER CHANGES (the lead's look in a real browser, round 18 batch L, F1:
 * the saved location's map sheet drew an empty pale box).
 *
 * Mapbox puts its map class on the element it is built into, and `mapbox-gl.css` says `.mapboxgl-map { position: relative; overflow: hidden; … }`. The site
 * imports that stylesheet with a dynamic `import()` (lib/mapbox/gl.ts), so it is UNLAYERED, and an unlayered rule beats every layered one whatever its
 * specificity or its place: Tailwind's utilities are `@layer utilities`, so `.absolute` loses to it. The saved map's element was `absolute inset-0`: it became
 * `position: relative` with nothing giving it a height, so it was 0 px high and the sheet showed no map, no marker, no wordmark and no «i». The film's element
 * had the same classes and worked only because React rewrote its `className` when the map was ready, wiping the class Mapbox had added; the picker's changed
 * with its three sizes and wiped it the same way.
 *
 * The rule, which does not depend on where the stylesheet comes in: the size, the position and any fade are on a box AROUND the element Mapbox is built
 * into, and that element is `h-full w-full`, a string literal that never changes (React leaves a class alone it never rewrites).
 *
 * Held here: the cascade facts, read from the stylesheet and compiled from the site's own CSS; a model of the cascade (the utilities of the element, then
 * Mapbox's unlayered rule over them) that shows the old element at height 0 and the new one filling its box; and each of the four maps' containers, read
 * from its source. Nothing makes a request.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { compiled } from "./tailwindCompile";

const WEB = join(__dirname, "..", "..", "..");
const SRC = join(WEB, "src");
const read = (path: string) => readFileSync(path, "utf8");
const MAPBOX_CSS = read(join(WEB, "node_modules/mapbox-gl/dist/mapbox-gl.css"));

/** The declarations of every rule in a stylesheet whose selector list names exactly `selector`, as property to value. */
function declarationsOf(css: string, selector: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((s) => s.trim().replaceAll("\\", "") === selector)) continue;
    for (const declaration of body.split(";")) {
      const at = declaration.indexOf(":");
      if (at > 0) out.set(declaration.slice(0, at).trim(), declaration.slice(at + 1).trim());
    }
  }
  return out;
}
/** The text of the `@layer name { … }` block, braces matched. */
function layerBlock(css: string, name: string): string {
  const start = css.indexOf(`@layer ${name} {`);
  expect(start, `@layer ${name}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", start) + 1, i);
  }
  throw new Error(`@layer ${name} is not closed`);
}

/**
 * What an element with these classes ends up with, as the cascade decides: the declarations of its classes from the site's `@layer utilities` (the
 * unconditional ones: a class with a breakpoint or a state says something at one width only), then Mapbox's unlayered `.mapboxgl-map` rule over them.
 */
async function endsUpWith(classes: string[]): Promise<Map<string, string>> {
  const utilities = layerBlock(await compiled(classes), "utilities");
  // The block outside any @media: a rule inside `@media (…) { … }` is the width's own.
  const flat = utilities.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const style = new Map<string, string>();
  for (const cls of classes) for (const [property, value] of declarationsOf(flat, `.${cls}`)) style.set(property, value);
  for (const [property, value] of declarationsOf(MAPBOX_CSS, ".mapboxgl-map")) style.set(property, value);
  return style;
}

describe("why: Mapbox's map class is unlayered and says `position: relative`, which no layered utility can beat", () => {
  it("the rule is in the stylesheet, and the stylesheet has no layer of its own", () => {
    const rule = declarationsOf(MAPBOX_CSS, ".mapboxgl-map");
    expect(rule.get("position")).toBe("relative");
    expect(rule.get("overflow")).toBe("hidden");
    expect(MAPBOX_CSS).not.toContain("@layer");
  });

  it("the site imports it with a plain dynamic import, in no layer, and the utilities are in `@layer utilities`", async () => {
    const gl = read(join(SRC, "lib/mapbox/gl.ts"));
    expect(gl).toContain('import("mapbox-gl/dist/mapbox-gl.css"),');
    expect(gl).not.toMatch(/layer\(/);
    const out = await compiled(["absolute", "inset-0", "h-full"]);
    const utilities = layerBlock(out, "utilities");
    for (const cls of ["absolute", "inset-0", "h-full"]) expect(declarationsOf(utilities, `.${cls}`).size, cls).toBeGreaterThan(0);
  });

  it("MODEL: an element sized by `absolute inset-0` ends up relative with no height (0 px: the defect); `h-full w-full` fills its box", async () => {
    const old = await endsUpWith(["absolute", "inset-0"]);
    expect(old.get("position")).toBe("relative");
    expect(old.has("height")).toBe(false);
    // Its offsets are declared and do nothing on a relative element at 0, so the height stays what the content makes it.
    expect(old.has("inset")).toBe(true);
    const now = await endsUpWith(["h-full", "w-full"]);
    expect(now.get("position")).toBe("relative");
    expect([now.get("height"), now.get("width")]).toEqual(["100%", "100%"]);
    // The picker's old element, sized by a height utility on itself, was safe from this one (a height is no declaration of Mapbox's), and it is the
    // positioning that Mapbox's rule overrides.
    const picker = await endsUpWith(["w-full", "bg-ground", "h-[22rem]"]);
    expect(picker.has("height")).toBe(true);
    const fixed = await endsUpWith(["fixed", "inset-0"]);
    expect([fixed.get("position"), fixed.has("height")]).toEqual(["relative", false]);
  });
});

/** The four files that build a map, with the name of the ref each hands Mapbox as its `container`. */
const MAPS = [
  { file: "components/map/LocationPicker.tsx", ref: "container" },
  { file: "components/map/PropertiesMap.tsx", ref: "container" },
  { file: "components/map/SavedLocationMap.tsx", ref: "frame" },
  { file: "components/properties/PropertyFlyover.tsx", ref: "canvas" },
] as const;

describe("each map's container is `h-full w-full`, a literal that never changes, and its size is on the box around it", () => {
  it("the maps are these four (a fifth must be added here)", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === "__tests__" ? [] : files(path);
        return /\.tsx?$/.test(name) ? [path] : [];
      });
    const building = files(SRC).filter((f) => /new\s+(?:gl|mapboxgl)\.Map\(\{/.test(read(f))).map((f) => relative(SRC, f)).sort();
    expect(building).toEqual(MAPS.map((m) => m.file).sort());
  });

  for (const { file, ref } of MAPS) {
    describe(file, () => {
      const source = read(join(SRC, file));
      /** The element carrying the ref Mapbox is handed: its attributes, up to the end of its (self-closing) tag. */
      const tag = new RegExp(`<div\\s+ref=\\{${ref}\\}([\\s\\S]*?)/>`).exec(source)?.[1] ?? "";

      it(`hands Mapbox \`${ref}.current\`, and that element's class is the string literal "h-full w-full"`, () => {
        expect(source, "the container").toMatch(new RegExp(`container: ${ref}\\.current,`));
        expect(tag, `the element with ref={${ref}}`).not.toBe("");
        // A string literal: a template or an expression is a class that can change, and React rewrites what changes.
        expect(tag).toMatch(/\sclassName="h-full w-full"\s*$/m);
        expect(tag.match(/className=/g)).toHaveLength(1);
      });

      it("ends up, under Mapbox's unlayered rule, relative and filling its box: no positioning utility of ours survives to be lost", async () => {
        const classes = /className="([^"]*)"/.exec(tag)![1].split(/\s+/);
        const style = await endsUpWith(classes);
        expect(style.get("position")).toBe("relative");
        expect([style.get("height"), style.get("width")]).toEqual(["100%", "100%"]);
        expect(classes.filter((c) => /^(absolute|fixed|sticky|static|relative|inset|top|bottom|left|right|start|end)(-|$)/.test(c)), "a positioning utility").toEqual([]);
      });
    });
  }

  it("what sizes and places each map is on the box around it: the picker's three sizes, the board's own, the saved map's and the film's fill", () => {
    expect(read(join(SRC, "components/map/LocationPicker.tsx"))).toContain("<div className={`w-full bg-ground ${SIZE_CLASS[size]}`}>\n            <div ref={container} className=\"h-full w-full\" />");
    expect(read(join(SRC, "components/map/SavedLocationMap.tsx"))).toContain('<div className="absolute inset-0">\n        <div ref={frame} className="h-full w-full" />');
    const film = read(join(SRC, "components/properties/PropertyFlyover.tsx"));
    expect(film).toMatch(/className=\{`absolute inset-0 transition-opacity duration-\[1200ms\] \$\{\s*mapReady \? "opacity-100" : "opacity-0"\s*\}`\}\s*>\s*\{\/\*[\s\S]*?\*\/\}\s*<div ref=\{canvas\} className="h-full w-full" \/>/);
    // The board's container is the map's own element in a box that is the board's frame (`pm-board`), sized by what holds it.
    expect(read(join(SRC, "components/map/PropertiesMap.tsx"))).toMatch(/<div\s+ref=\{container\}\s+style=\{\{[\s\S]*?\} as React\.CSSProperties\}\s+className="h-full w-full"\s*\/>/);
  });
});
