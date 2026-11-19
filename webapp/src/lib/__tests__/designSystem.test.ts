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
    for (const sel of [".btn", ".btn-primary", ".field", ".panel", ".card", ".lift", ".glass", ".glass-deep", ".skeleton", ".text-gradient", ".spotlight", ".aurora"]) {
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

// The site's fields write their look inline (ComplaintTracker, the forms of every area: `w-full rounded-xl border
// border-line bg-surface px-3.5 py-3 … hover:border-accent/50 focus:border-accent`). The admin's elevate forms wrote
// `input`, a class no CSS ever defined, so their code box drew bare. `.field` is that inline look as one class.
describe("one field look: the site's inline field as one class, and no dead class on the forms that write it", () => {
  const INLINE = ["w-full", "rounded-xl", "border-line", "bg-surface", "px-3.5", "py-3"];
  const esc = (c: string) => c.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);
  const decls = (body: string) => body.split(";").map((d) => d.replace(/\s+/g, " ").trim()).filter(Boolean);

  it("each declaration is what the utility a field writes inline compiles to; hover, focus and invalid on its border", async () => {
    const css = await built([...INLINE, "border"]);
    const rules = walk(css);
    const field = rules.filter((r) => r.sel === ".field");
    expect(field).toHaveLength(1);
    const own = decls(field[0].body);
    for (const u of INLINE) {
      const body = rules.filter((r) => r.sel === `.${esc(u)}`);
      expect(body, u).toHaveLength(1);
      for (const d of decls(body[0].body)) expect(own, `${u}: ${d}`).toContain(d);
    }
    // `border` is 1px of the default style; the class writes the style itself.
    expect(own).toEqual(expect.arrayContaining(["border-width: 1px", "border-style: solid"]));
    // A state's whole rule, its nested @supports included: the build lays a literal fallback before the color-mix.
    const whole = (sel: string) => {
      expect(rules.filter((x) => x.sel === sel), sel).toHaveLength(1);
      const at = css.indexOf(`${sel} {`);
      let depth = 0;
      for (let i = css.indexOf("{", at); i < css.length; i++) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}" && --depth === 0) return decls(css.slice(css.indexOf("{", at) + 1, i).replace(/[{}]/g, ";"));
      }
      return [];
    };
    expect(rules.find((x) => x.sel === ".field:hover")!.at.map((a) => a.replace(/\s+/g, " "))).toContain("@media (hover: hover)");
    expect(whole(".field:hover")).toContain("border-color: color-mix(in srgb, var(--color-accent) 50%, transparent)");
    expect(whole(".field:focus")).toContain("border-color: var(--color-accent)");
    expect(whole('.field[aria-invalid="true"]')).toEqual(["border-color: var(--color-danger)"]);
    // Nothing on it moves: colour and a halo only, never a size.
    expect(own.find((d) => d.startsWith("transition"))).not.toMatch(/padding|width|height|transform/);
  });

  it("every class the admin's elevate forms write is a rule, the code box writes `.field`, and `input` is none", async () => {
    for (const file of ["src/components/admin/ElevateForm.tsx", "src/components/admin/ElevateFormApi.tsx"]) {
      const source = webapp(file);
      const tokens = [...new Set([...source.matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)))];
      expect(tokens, file).toContain("field");
      const rules = walk(await built(tokens));
      const dead = tokens.filter((t) => !rules.some((r) => r.sel.split(/\s*,\s*/).includes(`.${esc(t)}`)));
      expect(dead, file).toEqual([]);
      expect(source, file).toMatch(/className="field text-center text-2xl tracking-\[0\.5em\]"/);
    }
    // CONTROL: the class the forms wrote before is no rule, so the walk tells a dead class from a live one.
    expect(walk(await built(["input"])).filter((r) => r.sel.split(/\s*,\s*/).includes(".input"))).toEqual([]);
  });
});

// WCAG's relative luminance and contrast, and a colour laid over white at an alpha (the fallback's srgb mix).
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg: string, alpha: number, bg = "#ffffff") =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, "0")).join("");

// text-danger, text-warning, text-ink-soft and their /opacity grounds were written across the site (the nafath mock,
// the identity panel and notice, the admin's elevate forms, the account menu's dot, a complaint's page) with no token
// behind them: each compiled to no rule, so an error printed in the body colour and the dot on «حسابي» never drew.
describe("the state colours are real, readable, and re-pointed on the deep ground", () => {
  const STATES = ["text-danger", "text-warning", "text-ink-soft", "bg-danger", "bg-danger/10", "bg-danger/5", "border-danger/30", "border-warning/60", "bg-warning/5", "border-warning/40"];

  // A rule's whole block, nested at-rules included: an /opacity class carries its token inside a nested @supports.
  const block = (css: string, sel: string) => {
    const at = css.indexOf(`${sel} {`);
    if (at < 0) return "";
    let depth = 0;
    for (let i = css.indexOf("{", at); i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}" && --depth === 0) return css.slice(at, i + 1);
    }
    return "";
  };

  it("every class the site writes is a rule that reads its token, so a surface that re-points the token is obeyed", async () => {
    const css = await built(STATES);
    for (const c of STATES) {
      const rule = block(css, `.${c.replace("/", "\\/")}`);
      expect(rule, c).not.toBe("");
      expect(rule, c).toContain(`var(--color-${c.replace(/^(text|bg|border)-/, "").replace(/\/\d+$/, "")})`);
    }
    // CONTROL: a state the theme does not carry still compiles to no rule, so the walk tells the two apart.
    expect(walk(await built(["text-peril"])).filter((r) => r.sel === ".text-peril")).toEqual([]);
  });

  it("on the light page: the app's red and orange at a shade that reads, and ink-soft is ink-muted by reference", async () => {
    const root = walk(await built(STATES)).filter((r) => r.sel.startsWith(":root")).map((r) => r.body.replace(/\s+/g, " ")).join(" ");
    expect(root).toContain("--color-danger: #c62828;");
    expect(root).toContain("--color-warning: #b45309;");
    expect(root).toContain("--color-ink-soft: var(--color-ink-muted);");
    // 4.5:1 for body text on white and on the grounds the site lays under it (danger/10 and /5, warning/5).
    for (const [fg, alphas] of [["#c62828", [1, 0.1, 0.05]], ["#b45309", [1, 0.05]]] as const) {
      for (const a of alphas) expect(contrast(fg, a === 1 ? "#ffffff" : over(fg, a)), `${fg} on ${a === 1 ? "white" : `its ${a * 100}% ground`}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("on the deep ground (the site's only dark: one scheme, color-scheme light): one rule over the three deep surfaces, light shades that read on the deep green", async () => {
    const css = await built(STATES);
    expect(css).not.toMatch(/prefers-color-scheme/);
    const deep = walk(css).filter((r) => /(^|;)\s*--color-danger:/.test(r.body) && !r.sel.startsWith(":root"));
    expect(deep.map((r) => r.sel)).toEqual([".mesh-deep, .band-deep, .glass-deep"]);
    const body = deep[0].body.replace(/\s+/g, " ");
    expect(body).toMatch(/--color-danger: #ef9a9a; --color-warning: #ffcc80; --color-ink-soft: rgb\(255 255 255 \/ 0\.7\);/);
    const ground = /--color-deep: (#[0-9a-f]{6});/.exec(globals())![1];
    for (const fg of ["#ef9a9a", "#ffcc80"]) expect(contrast(fg, ground), fg).toBeGreaterThanOrEqual(4.5);
  });
});

// Native controls (V11, 19 Nov): the forms' twenty checkboxes and radios drew in the browser's blue («متاح لاستقبال أعمال
// جديدة» on /me/profile), since no rule named an accent. One inherited declaration on <html> gives them the brand's green.
describe("native controls take the brand's accent", () => {
  it("<html> sets accent-color to the accent token, which is the app's green and holds a white check at 4.5:1", async () => {
    const html = walk(await built([])).filter((r) => r.sel === "html").map((r) => r.body.replace(/\s+/g, " ")).join(" ");
    expect(html).toContain("accent-color: var(--color-accent);");
    expect(html).toContain("color-scheme: light;");
    const accent = /--color-accent: (#[0-9a-f]{6});/.exec(globals())![1];
    expect(accent).toBe("#306543");
    expect(contrast("#ffffff", accent)).toBeGreaterThanOrEqual(4.5);
    // CONTROL: no other rule names an accent-color, so the one on <html> is what every control inherits.
    expect(walk(await built([])).filter((r) => /accent-color/.test(r.body)).map((r) => r.sel)).toEqual(["html"]);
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

  it("a card's photo morphs to its page (Morph, V12): above the page it leaves, under the header, with the page's entrance, filling its box", async () => {
    const rules = walk(await built([]));
    const decls = (sel: string) => Object.fromEntries((rules.find((r) => r.sel === sel)?.body ?? "").split(";").map((d) => d.split(":").map((x) => x.trim())).filter((d) => d[0]));
    const group = decls("::view-transition-group(.morph)");
    expect(group).toEqual({ "z-index": "50", overflow: "clip", "border-radius": "var(--radius-hero)", "animation-duration": "var(--duration-slow)", "animation-timing-function": "var(--ease-emphasized)" });
    // Between the page it leaves (no z-index: the stack's floor) and the header held above everything.
    const header = Number(decls("::view-transition-group(site-header)")["z-index"]);
    expect(Number(group["z-index"])).toBeLessThan(header);
    // The arriving page's entrance lasts as long, on the same curve family's emphasized ease.
    expect(rules.find((r) => r.sel === ".page-enter")?.body).toMatch(/animation: page-enter var\(--duration-slow\)/);
    expect(decls("::view-transition-old(.morph), ::view-transition-new(.morph)")).toEqual({ "block-size": "100%", "object-fit": "cover" });
    // Nothing of the morph's moves but what the browser's group moves: no keyframes, no filter, no delay of its own.
    expect(rules.filter((r) => /\.morph\)/.test(r.sel)).map((r) => r.body).join("")).not.toMatch(/animation-name|animation:|filter|delay/);
    // Reduced motion: every view transition's group and both its images, the morph's among them, at no duration.
    const still = rules.filter((r) => r.at.some((a) => /prefers-reduced-motion: reduce/.test(a)) && /::view-transition-group\(\*\)/.test(r.sel));
    expect(still.map((r) => r.sel.split(",").map((x) => x.trim()))).toEqual([["::view-transition-group(*)", "::view-transition-old(*)", "::view-transition-new(*)"]]);
    expect(still[0].body).toMatch(/animation-duration: 0s !important/);
  });
});

describe("the footer's folds (SiteFooter; worker V12): a row on a phone, the open column from sm where ::details-content is", () => {
  const flat = (body: string) => body.replace(/\s+/g, " ").trim();
  it("at rest the summary is a row and the heading is not drawn; from sm, behind the guard, the reverse, and the content shown", async () => {
    const rules = walk(await built(["sm:flex"]));
    const fold = rules.filter((r) => /^\.footer-fold/.test(r.sel));
    const atRest = fold.filter((r) => r.at.length === 1);
    expect(atRest.map(layerOf)).toEqual(atRest.map(() => "@layer components"));
    expect(atRest.find((r) => r.sel === ".footer-fold-summary")?.body).toMatch(/display: flex;[\s\S]*list-style: none;|list-style: none;[\s\S]*display: flex;/);
    expect(atRest.find((r) => r.sel === ".footer-fold-summary::-webkit-details-marker")?.body).toMatch(/display: none/);
    expect(flat(atRest.find((r) => r.sel === ".footer-fold-title")?.body ?? "")).toBe("display: none;");
    // From sm: the media query is the one `sm:` compiles to, so the fold opens where the markup's sm: classes turn.
    const sm = rules.find((r) => r.sel === ".sm\\:flex")!.at.find((a) => a.startsWith("@media"));
    const wide = fold.filter((r) => r.at.length > 1);
    expect(wide.map((r) => r.at)).toEqual(wide.map(() => ["@layer components", "@supports selector(::details-content)", sm]));
    expect(wide.map((r) => `${r.sel} { ${flat(r.body)} }`)).toEqual([
      ".footer-fold-summary { display: none; }",
      ".footer-fold-title { display: flex; }",
      ".footer-fold::details-content { content-visibility: visible; }",
    ]);
  });

  it("opening moves opacity and transform only", async () => {
    const css = await built([]);
    const open = walk(css).find((r) => r.sel === ".footer-fold[open] > :not(summary)");
    expect(flat(open?.body ?? "")).toBe("animation: fold-open var(--duration-medium) var(--ease-enter) both;");
    const frames = css.slice(css.indexOf("@keyframes fold-open"), css.indexOf("}\n}", css.indexOf("@keyframes fold-open")));
    expect([...frames.matchAll(/([a-z-]+):/g)].map((m) => m[1]).sort()).toEqual(["opacity", "transform"]);
  });
});
