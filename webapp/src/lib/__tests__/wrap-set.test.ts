// WRAP-SET (rev11's FR19 weak point 4): every surface that draws a poster's words breaks a long unbroken run to its
// box. The rule is the page's, set once on <body> and inherited, so a card, a detail page or a queue written next
// week needs no class of its own to keep a pasted link inside the screen.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");

// WHAT THE BUILD MAKES OF THE STYLESHEET, NOT ITS SPELLING (as CARD-WRAP): Tailwind's compiler over the app's own
// globals.css, built with the candidates given (none, unless a test asks).
const built = async (candidates: string[] = [], css = webapp("src/app/globals.css")) => {
  const { compile } = await import("tailwindcss");
  const tailwind = join(SRC, "..", "node_modules", "tailwindcss", "index.css");
  const compiler = await compile(css, {
    base: join(SRC, "app"),
    loadStylesheet: async (id: string, base: string) => {
      const path = id === "tailwindcss" ? tailwind : join(base, id);
      return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
    },
  });
  return compiler.build(candidates).replace(/\s+/g, " ");
};

// Every rule as [selector, body], comments dropped, at any depth of @layer / @media nesting.
const rules = (css: string): Array<[string, string]> =>
  [...css.replace(/\/\*.*?\*\//g, "").matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
const wrapOf = (body: string) => [...body.matchAll(/(?:^|;)\s*overflow-wrap\s*:\s*([^;]+)/g)].map((m) => m[1].trim());
// A selector that reaches every element, or <body> and <html> themselves: where a rule would undo the page's.
const broad = (sel: string) => sel.split(",").some((s) => /^(\*|::?[a-z-]+|\*::?[a-z-]+|:where\(\*\)|html|body|:root|:host)$/.test(s.trim()));

describe("a poster's long run breaks to its box everywhere (WRAP-SET)", () => {
  // anywhere, not break-word: under break-word a flex or grid item keeps its run's width as its least. The walk
  // (harness/wrap): break-word left the ad and listing pages 330px and 802px wider than a 390 screen, anywhere left 0
  // of 32 visits overflowing, with 0 ordinary words broken mid-word in both.
  it("the built stylesheet draws <body> with overflow-wrap: anywhere, and its last word on <body> is that", async () => {
    const onBody = rules(await built()).filter(([sel]) => sel.split(",").some((s) => s.trim() === "body"));
    const said = onBody.flatMap(([, b]) => wrapOf(b));
    expect(said.length, "a body rule sets overflow-wrap").toBeGreaterThan(0);
    expect(said.at(-1)).toBe("anywhere");
  });

  it("nothing broad undoes it: no rule on every element, <html> or a pseudo-element sets overflow-wrap or word-break other than the body's", async () => {
    const css = await built();
    const undo = rules(css).filter(([sel, b]) => broad(sel) && !/^body$/.test(sel) && /(?:^|;)\s*(overflow-wrap|word-wrap|word-break)\s*:/.test(b));
    expect(undo).toEqual([]);
    // CONTROL: the same check sees a rule that would undo it.
    const planted = await built([], webapp("src/app/globals.css") + "\n* { overflow-wrap: normal; }\n");
    expect(rules(planted).filter(([sel, b]) => broad(sel) && /overflow-wrap/.test(b) && !/^body$/.test(sel)).length).toBe(1);
  });
});
