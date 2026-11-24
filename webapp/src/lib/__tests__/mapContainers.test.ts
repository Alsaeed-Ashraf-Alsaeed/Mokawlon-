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
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAPBOX_CSS, declarationsOf } from "./mapboxCss";
import { siteMapSources } from "./mapSources";
import { compiled } from "./tailwindCompile";

const WEB = join(__dirname, "..", "..", "..");
const SRC = join(WEB, "src");
const read = (path: string) => readFileSync(path, "utf8");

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
  it("the maps are these four (a fifth must be added here), found by what every map has and not by the loader's variable name", () => {
    const { builders, loaders } = siteMapSources(SRC);
    expect(builders).toEqual(MAPS.map((m) => m.file).sort());
    expect(loaders).toEqual([...builders, "lib/mapbox/gl.ts"].sort());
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

// The review of round 18, LATER-R2-1: the tests above hold the element Mapbox is built into and the box around it, and not where the HEIGHT comes from. Take the one class
// that gives the box its height off (the saved map's holder `h-[min(60dvh,32rem)]`, or the picker's full-screen size class) and the element is 0 px high again in a real
// browser (350x0 and 364x0), with the whole suite green. Each map's height has a source, and it is held here: the model says it ends with a height, and the source says which.
describe("each map's box has a height of its own, so the element in it is never 0 px high", () => {
  const sourceOf = (file: string) => read(join(SRC, file));

  it("the saved map: its holder carries a height utility, `h-[min(60dvh,32rem)]`, and the element in it fills it", async () => {
    const source = sourceOf("components/map/SavedLocationMap.tsx");
    const map = source.slice(source.indexOf("function ReadOnlyPinMap"));
    const holder = /<div className="([^"]*)" aria-busy=\{!ready\}>/.exec(map.slice(map.lastIndexOf("return (")))?.[1] ?? "";
    expect(holder, "the holder").not.toBe("");
    const classes = holder.split(/\s+/).filter(Boolean);
    expect(classes).toContain("h-[min(60dvh,32rem)]");
    const style = await endsUpWith(classes);
    expect(style.get("position"), "the holder is the positioned box the wrapper fills").toBe("relative");
    expect(style.has("height"), "the holder's height").toBe(true);
    expect(style.get("height")).toContain("60dvh");
  });

  it("the picker: each of its three sizes gives the sized box a height (`h-[…]`, and `h-full` in a flex item at full screen)", async () => {
    const source = sourceOf("components/map/LocationPicker.tsx");
    const table = /const SIZE_CLASS: Record<MapSize, string> = \{([^}]*)\};/.exec(source)?.[1] ?? "";
    const sizes = Object.fromEntries([...table.matchAll(/(\w+):\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
    expect(Object.keys(sizes).sort(), "the picker's sizes").toEqual(["full", "large", "regular"]);
    for (const [size, value] of Object.entries(sizes)) {
      // A height of its own at every width: the unconditional class (a breakpoint's says it at one width only).
      const base = value.split(/\s+/).filter((c) => c && !c.includes(":"));
      const style = await endsUpWith(base);
      expect(style.has("height"), `the ${size} size: "${value}"`).toBe(true);
    }
    expect(sizes.regular).toBe("h-[22rem] sm:h-[26rem]");
    expect(sizes.large).toBe("h-[34rem] sm:h-[40rem]");
    // At full screen the percentage is of the map's frame, a flex item of the fixed, full-screen column: the frame fills what the title row leaves.
    expect(sizes.full).toBe("h-full");
    expect(source).toContain('size === "full" ? "min-h-0 flex-1" : ""');
    expect(source).toContain('? "fixed inset-0 z-50 flex flex-col bg-ground p-3 sm:p-4"');
  });

  it("the film: its frame is `aspect-[2/1]` and as wide as the page lets it, which is a height; the board's frame is the screen under the header", async () => {
    const film = await endsUpWith(["aspect-[2/1]", "w-full"]);
    expect([film.get("aspect-ratio"), film.get("width")]).toEqual(["2/1", "100%"]);
    const board = /className="(pm-board [^"]*)"/.exec(sourceOf("components/map/PropertiesMap.tsx"))?.[1] ?? "";
    expect(board.split(/\s+/)).toEqual(expect.arrayContaining(["relative", "h-[calc(100dvh-var(--header-h))]", "min-h-[30rem]"]));
    expect((await endsUpWith(board.split(/\s+/).filter((c) => c && !c.includes(":")))).has("height"), "the board's frame").toBe(true);
  });
});
