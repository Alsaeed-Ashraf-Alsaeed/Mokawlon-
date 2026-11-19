// منصة مقاولون — area G's forms and pages draw their reds from the site's one danger colour (V's token, the app's red:
// globals.css `--color-danger`, which the deep surfaces re-point), never from Tailwind's own red palette — an error, a
// required star, a step in trouble and the sticky list of problems are the same red as every other error on the site.
// Held on what the build makes of each class, as designSystem.test.ts holds the tokens.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

/** G's files that draw a state colour: the project, goods, ad and portfolio forms, the catalogue question, the picker,
 *  and G's pages. */
const G_FILES = [
  "components/me/RequestForm.tsx", "components/me/ListingForm.tsx", "components/me/AdForm.tsx", "components/me/AdFormParts.tsx",
  "components/me/PortfolioEditor.tsx", "components/catalogue/SpecInput.tsx", "components/ImagePicker.tsx",
  "components/me/SendButton.tsx", "components/me/MeShell.tsx", "components/UploadWaitLine.tsx",
  "components/RequestCard.tsx", "components/requests/CardSaveButton.tsx", "components/requests/RequestLikeThis.tsx",
  "app/me/page.tsx", "app/me/saved/page.tsx", "app/me/requests/page.tsx", "app/me/goods/page.tsx", "app/me/ads/page.tsx",
  "app/requests/(board)/page.tsx",
];

const built = async (candidates: string[]) => {
  const { compile } = await import("tailwindcss");
  const tailwind = join(SRC, "..", "node_modules", "tailwindcss", "index.css");
  const compiler = await compile(site("app/globals.css"), {
    base: join(SRC, "app"),
    loadStylesheet: async (id: string, base: string) => {
      const path = id === "tailwindcss" ? tailwind : join(base, id);
      return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
    },
  });
  return compiler.build(candidates);
};

describe("G's reds are the site's danger red", () => {
  it("no class of Tailwind's red palette in any of G's files", () => {
    for (const file of G_FILES) {
      expect(site(file).match(/\b(?:text|bg|border|ring|outline|fill|stroke|from|via|to|divide|shadow)-red-\d{2,3}\b/g), file).toBeNull();
    }
  });

  it("every danger class they write is a rule that reads the token (so the deep surfaces re-point it)", async () => {
    const written = new Set<string>();
    for (const file of G_FILES) {
      for (const m of site(file).matchAll(/(?<![\w-])(?:text|bg|border)-danger[\w-]*(?:\/\d+)?(?![\w/-])/g)) written.add(m[0]);
    }
    // The forms' own: the error lines, the stars, a step's number and frame, the problems list and its rows.
    for (const c of ["text-danger", "bg-danger", "bg-danger/5", "bg-danger/10", "border-danger/30", "border-danger/80"]) {
      expect(written.has(c), c).toBe(true);
    }
    const css = await built([...written]);
    for (const c of written) {
      const sel = `.${c.replace("/", "\\/")} {`;
      const at = css.indexOf(sel);
      expect(at, c).toBeGreaterThanOrEqual(0);
      expect(css.slice(at, css.indexOf("}", at)), c).toContain("var(--color-danger)");
    }
  });

  it("the sticky list of problems is glass on the page's surface, edged and lettered in the danger red", () => {
    const form = site("components/me/RequestForm.tsx");
    expect(form).toContain(
      'className="sticky top-[calc(var(--header-h)+0.5rem)] z-20 rounded-2xl border border-danger/30 bg-surface/90 px-4 py-3 shadow-soft backdrop-blur-md"',
    );
    expect(form).toContain('<p className="flex items-center gap-2 text-sm font-bold text-danger">');
  });
});
