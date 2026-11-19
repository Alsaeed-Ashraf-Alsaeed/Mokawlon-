// منصة مقاولون — the site's 2026 layer (19 Nov 2026; the owner, first-hand: «you have to focus on really modern ui with
// animations», and «the looks the site should look as a modern site with animations»). Held on WHAT THE BUILD MAKES of
// globals.css, as WRAP-SET and ONE-LINE are: the app's tokens keep their values, the shared component classes sit under
// the utilities so the class an author writes beside them applies, every scroll-driven reveal is behind its feature
// guard and the reader's motion preference, glass has a solid surface where the browser cannot blur, and reduced
// motion stills everything this layer moves.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DELIBERATE, EASE, FAST, MEDIUM, SLOW, SPRING } from "@/lib/motion";

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const globals = () => webapp("src/app/globals.css");

const built = async (candidates: string[], css = globals()) => {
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

/** Every style rule with the at-rules around it, comments dropped, at any depth of nesting (as ONE-LINE walks it). */
function walk(css: string): Array<{ sel: string; body: string; at: string[] }> {
  const out: Array<{ sel: string; body: string; at: string[] }> = [];
  const open: string[] = [];
  let text = "";
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (ch === "{") {
      open.push(text.slice(text.lastIndexOf(";") + 1).trim());
      text = "";
    } else if (ch === "}") {
      const prelude = open.pop() ?? "";
      if (!prelude.startsWith("@")) out.push({ sel: prelude.replace(/\s+/g, " "), body: text, at: open.filter((p) => p.startsWith("@")) });
      text = "";
    } else text += ch;
  }
  return out;
}

const layerOf = (r: { at: string[] }) => r.at.find((a) => a.startsWith("@layer"))?.replace(/\s+/g, " ") ?? "none";

describe("the app's tokens keep their values (the 2026 layer only adds)", () => {
  it("brand colours, radii and the motion vocabulary are the app's, and the CSS durations are motion.ts's", () => {
    const css = globals();
    for (const token of [
      "--color-tint: #bbdec0;", "--color-accent: #306543;", "--color-brand-splash: #0d854d;", "--color-line: #e0e0e0;",
      "--radius-card: 16px;", "--ease-enter: cubic-bezier(0.215, 0.61, 0.355, 1);", "--ease-emphasized: cubic-bezier(0.2, 0, 0, 1);",
      "--stagger-step: 55ms;", "--stagger-max: 6;",
    ]) expect(css, token).toContain(token);
    expect(css).toContain(`--duration-fast: ${FAST}ms;`);
    expect(css).toContain(`--duration-medium: ${MEDIUM}ms;`);
    expect(css).toContain(`--duration-slow: ${SLOW}ms;`);
    expect(css).toContain(`--duration-deliberate: ${DELIBERATE}ms;`);
    expect(css).toContain(`--ease-glide: cubic-bezier(${EASE.glide.join(", ")});`);
  });

  it("three springs, each a real spring, settling rather than oscillating for a panel", () => {
    expect(Object.keys(SPRING)).toEqual(["sheet", "snappy", "soft"]);
    for (const s of Object.values(SPRING)) expect(s.type).toBe("spring");
    // Damping ratio ζ = c / (2√(km)): a sheet near critical (no visible wobble), the soft one under it (one overshoot).
    const zeta = (s: { stiffness: number; damping: number; mass?: number }) => s.damping / (2 * Math.sqrt(s.stiffness * (s.mass ?? 1)));
    expect(zeta(SPRING.sheet)).toBeGreaterThan(0.9);
    expect(zeta(SPRING.snappy)).toBeGreaterThan(0.8);
    expect(zeta(SPRING.soft)).toBeLessThan(0.75);
  });
});

describe("a utility written beside a shared class applies (the classes sit in @layer components)", () => {
  it(".btn, .panel, .card and the 2026 surfaces are in the components layer, under the utility beside them", async () => {
    const css = await built(["px-4", "shadow-lift", "bg-tint", "hidden"]);
    const rules = walk(css);
    for (const sel of [".btn", ".btn-primary", ".panel", ".card", ".lift", ".glass", ".glass-deep", ".skeleton", ".text-gradient", ".spotlight", ".aurora"]) {
      const own = rules.filter((r) => r.sel === sel);
      expect(own.length, sel).toBeGreaterThan(0);
      expect(own.map(layerOf), sel).toEqual(own.map(() => "@layer components"));
    }
    for (const sel of [".px-4", ".shadow-lift", ".bg-tint", ".hidden"]) {
      expect(rules.filter((r) => r.sel === sel).map(layerOf), sel).toContain("@layer utilities");
    }
    // The order the layers are declared in is what makes utilities win.
    expect(css).toMatch(/@layer theme, base, components, utilities;/);
  });

  it("CONTROL: the same walk finds a shared class left outside a layer", async () => {
    const planted = await built([], `${globals()}\n.btn {\n  padding-inline: 1.6rem;\n}\n`);
    expect(walk(planted).filter((r) => r.sel === ".btn" && layerOf(r) === "none")).toHaveLength(1);
  });

  // Tailwind builds `duration-*` from --transition-duration-*, not from the site's --duration-*: until these were
  // mapped, duration-fast/medium/slow (written across the site) compiled to nothing and ran at the 150ms default.
  it("the named durations are real utilities, each pointing at its motion token", async () => {
    const names = ["fast", "medium", "slow", "deliberate", "shimmer"];
    const css = await built(names.map((n) => `duration-${n}`));
    const rules = walk(css);
    for (const n of names) {
      const bodies = rules.filter((r) => r.sel === `.duration-${n}`).map((r) => r.body.replace(/\s+/g, " "));
      expect(bodies, n).toHaveLength(1);
      expect(bodies[0], n).toMatch(new RegExp(`(^|;)\\s*transition-duration: var\\(--duration-${n}\\);`));
    }
    // ...and the tokens they point at are still emitted, at motion.ts's values.
    expect(css).toMatch(new RegExp(`--duration-fast: ${FAST}ms;[\\s\\S]*--duration-medium: ${MEDIUM}ms;[\\s\\S]*--duration-slow: ${SLOW}ms;`));
    // CONTROL: a name the theme does not carry still compiles to no rule, so the walk tells the two apart.
    expect(walk(await built(["duration-nope"])).filter((r) => r.sel === ".duration-nope")).toEqual([]);
  });
});

describe("motion only where it is supported and wanted", () => {
  it("every scroll-driven animation is inside @supports (animation-timeline: view()) and prefers-reduced-motion: no-preference", async () => {
    const rules = walk(await built([])).filter((r) => /animation-timeline/.test(r.body));
    expect(rules.map((r) => r.sel)).toEqual(expect.arrayContaining([".in-view", ".in-view-fade", ".in-view-start", ".reveal-stagger > *", ".parallax", ".scroll-progress"]));
    for (const r of rules) {
      expect(r.at.some((a) => /@supports\s*\(animation-timeline:\s*view\(\)\)/.test(a)), r.sel).toBe(true);
      expect(r.at.some((a) => /prefers-reduced-motion:\s*no-preference/.test(a)), r.sel).toBe(true);
    }
  });

  it("reduced motion stills the staggers, the sheen, the strip, the pointer effects and the view transitions", async () => {
    const reduced = walk(await built([])).filter((r) => r.at.some((a) => /prefers-reduced-motion:\s*reduce/.test(a)));
    const stilled = (sel: string) => reduced.some((r) => r.sel.split(",").map((s) => s.trim()).includes(sel) && /animation:\s*none|transform:\s*none|animation-duration:\s*0s/.test(r.body));
    for (const sel of [".stagger-in > *", ".skeleton::after", ".marquee-track", ".tilt", ".magnetic", "::view-transition-old(*)", "::view-transition-new(*)", ".aurora::before"]) {
      expect(stilled(sel), sel).toBe(true);
    }
  });

  it("glass is a solid surface where the browser cannot blur, and blurs only behind @supports", async () => {
    const rules = walk(await built([]));
    const base = rules.filter((r) => r.sel.split(",").map((s) => s.trim()).includes(".glass") && r.at.every((a) => !a.startsWith("@supports") && !a.startsWith("@media")));
    expect(base.some((r) => /background:\s*var\(--color-glass-strong\)/.test(r.body))).toBe(true);
    expect(base.some((r) => /backdrop-filter/.test(r.body))).toBe(false);
    const blurred = rules.filter((r) => r.sel === ".glass" && /backdrop-filter:\s*blur/.test(r.body));
    expect(blurred.length).toBeGreaterThan(0);
    for (const r of blurred) expect(r.at.some((a) => a.startsWith("@supports")), r.sel).toBe(true);
  });

  it("a route change fades the page left behind, holds the header above it, and does not cross-fade the document", async () => {
    const rules = walk(await built([]));
    const body = (sel: string) => rules.find((r) => r.sel === sel)?.body.replace(/\s+/g, " ").trim();
    expect(body("::view-transition-old(.page-exit)")).toBe("animation: page-exit var(--duration-medium) var(--ease-exit) both;");
    expect(body("::view-transition-old(root)")).toBe("display: none;");
    expect(body("::view-transition-group(site-header)")).toMatch(/z-index: 100;/);
    // Named only while a transition runs: a name held for good would make the header a backdrop root.
    expect(rules.filter((r) => /view-transition-name/.test(r.body)).map((r) => r.sel)).toEqual([":root:active-view-transition .site-header"]);
  });
});
