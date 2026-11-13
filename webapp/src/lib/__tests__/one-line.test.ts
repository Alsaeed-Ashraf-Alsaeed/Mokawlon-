// ONE LINE STAYS ONE LINE (13 Nov 2026): a class decides how its element's text wraps. globals.css gives paragraphs, list
// items and headings a gentler wrap (`text-wrap: pretty` / `balance`); outside any cascade layer those two rules beat every
// Tailwind utility whatever its specificity, so every <p>, <li> and <h1-3> the site marks `truncate` wrapped onto two to
// four lines instead of ending in an ellipsis: twenty of them, measured in Chromium with the compiled stylesheet
// (m2m3/site-css/probe.mjs: 20 of 20 wrapping before, 0 after; a <div class="truncate"> one line both times). In
// `@layer base` they stay the default and a utility wins. Held on WHAT THE BUILD MAKES of the stylesheet, as WRAP-SET is.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");

// Tailwind's compiler over the site's own globals.css, with the candidates given (as wrap-set.test.ts builds it).
const built = async (candidates: string[], css = webapp("src/app/globals.css")) => {
  const { compile } = await import("tailwindcss");
  const tailwind = join(SRC, "..", "node_modules", "tailwindcss", "index.css");
  const compiler = await compile(css, {
    base: join(SRC, "app"),
    loadStylesheet: async (id: string, base: string) => {
      const path = id === "tailwindcss" ? tailwind : join(base, id);
      return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
    },
  });
  return compiler.build(candidates);
};

/** Every style rule with the @layer blocks around it (none: unlayered), comments dropped, at any depth of nesting. */
function walk(css: string): Array<{ sel: string; body: string; layers: string[] }> {
  const out: Array<{ sel: string; body: string; layers: string[] }> = [];
  const open: string[] = [];
  let text = "";
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (ch === "{") {
      open.push(text.slice(text.lastIndexOf(";") + 1).trim());
      text = "";
    } else if (ch === "}") {
      const prelude = open.pop() ?? "";
      if (!prelude.startsWith("@")) out.push({ sel: prelude.replace(/\s+/g, ""), body: text, layers: open.filter((p) => p.startsWith("@layer")) });
      text = "";
    } else text += ch;
  }
  return out;
}

/** A selector of element names only (`p,li`, `h1,h2,h3`): what no class is needed to reach. */
const elementsOnly = (sel: string) => sel.split(",").every((s) => /^(h[1-6]|p|li|ul|ol|span|div|a|label|dd|dt|td|th|blockquote)$/.test(s));
const setsWrap = (body: string) => /(?:^|;)\s*(text-wrap|text-wrap-mode|white-space)\s*:/.test(body);
const unlayeredWraps = (css: string) => walk(css).filter((r) => elementsOnly(r.sel) && setsWrap(r.body) && r.layers.length === 0);

describe("a class decides how its text wraps (ONE-LINE)", () => {
  it("no element rule outside a layer sets how text wraps: `truncate` keeps a <p>, an <li> or an <h3> on one line", async () => {
    const css = await built(["truncate"]);
    expect(unlayeredWraps(css)).toEqual([]);
    // The defaults are still given, from the base layer, under the utilities.
    const base = walk(css).filter((r) => elementsOnly(r.sel) && setsWrap(r.body) && r.layers.includes("@layer base"));
    expect(base.map((r) => `${r.sel} ${/text-wrap:\s*([a-z]+)/.exec(r.body)?.[1]}`)).toEqual(expect.arrayContaining(["h1,h2,h3 balance", "p,li pretty"]));
    expect(walk(css).some((r) => r.sel === ".truncate" && /white-space:\s*nowrap/.test(r.body) && r.layers.includes("@layer utilities"))).toBe(true);
  });

  it("CONTROL: the same walk finds an element rule left outside a layer", async () => {
    const planted = await built(["truncate"], `${webapp("src/app/globals.css")}\np,\nli {\n  text-wrap: pretty;\n}\n`);
    expect(unlayeredWraps(planted).map((r) => r.sel)).toEqual(["p,li"]);
  });
});
