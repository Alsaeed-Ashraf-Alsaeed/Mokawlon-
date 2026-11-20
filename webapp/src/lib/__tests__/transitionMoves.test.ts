// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// Every move on the site plays (worker V13, from N10's measure in the inbox, 19 Nov 2026). Tailwind v4's `scale-*`, `translate-*` and
// `rotate-*` write the `scale`, `translate` and `rotate` properties, not `transform`. So a class that moves one of them under an
// arbitrary `transition-[…]` that does not name it, or under `transition-colors` / `-opacity` / `-shadow`, lands the move in one
// frame: the press that was to shrink snaps, the card that was to lift jumps. `transition`, `transition-all` and
// `transition-transform` cover all three (v4's `transition-transform` is `transform, translate, scale, rotate`). The inbox's own
// files are scanned too, beside inboxMotion.test.ts (N10): once N10's pass landed, the integrator dropped their exclusion.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(__dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The class units of a file: each className="…", each className={…} whole (its branches and joined arrays included), and each
 *  string or template literal that holds a transition (a class constant). */
function units(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/className=/g)) {
    const i = m.index! + m[0].length;
    if (src[i] === '"') out.push(src.slice(i, src.indexOf('"', i + 1) + 1));
    else if (src[i] === "{") {
      let depth = 0;
      let j = i;
      for (; j < src.length; j++) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}" && --depth === 0) break;
      }
      out.push(src.slice(i, j + 1));
    }
  }
  for (const m of src.matchAll(/"[^"\n]*transition[^"\n]*"|`[^`]*transition[^`]*`/g)) out.push(m[0]);
  return out;
}

const ARBITRARY = /transition-\[([^\]]+)\]/g;
const COVERS_ALL = /(?:^|[\s:"'`])transition(?:-all|-transform)?(?=[\s"'`}]|$)/;
const NAMED = /(?:^|[\s:"'`])transition-(?:colors|opacity|shadow)(?=[\s"'`}]|$)/;
const MOVES = {
  scale: /(?:^|[\s:"'`{(\[,])!?-?scale-/,
  translate: /(?:^|[\s:"'`{(\[,])!?-?translate-/,
  rotate: /(?:^|[\s:"'`{(\[,])!?-?rotate-/,
} as const;

/** What a unit moves that its transition leaves out, or [] when it has no transition of its own or covers what it moves. */
export function unplayedMoves(unit: string): string[] {
  const lists = [...unit.matchAll(ARBITRARY)].map((m) => m[1]);
  if (lists.length === 0 && !NAMED.test(unit)) return [];
  if (COVERS_ALL.test(unit)) return [];
  const named = new Set(lists.flatMap((l) => l.split(",").map((p) => p.trim())));
  if (named.has("all")) return [];
  const body = unit.replace(/transition-\[/g, "transition-X[");
  return Object.entries(MOVES).filter(([prop, re]) => re.test(body) && !named.has(prop)).map(([prop]) => prop);
}

describe("the site's transitions name what they move (worker V13, 19 Nov 2026)", () => {
  const all = sources(SRC)
    .map((path) => relative(SRC, path))
    .flatMap((file) => units(readFileSync(join(SRC, file), "utf8")).map((unit) => ({ file, unit })));

  it("the scan finds the moving classes it holds: more than eighty that move under a transition of their own", () => {
    const moving = all.filter(({ unit }) => {
      const transitioned = ARBITRARY.test(unit) || NAMED.test(unit);
      ARBITRARY.lastIndex = 0;
      return transitioned && Object.values(MOVES).some((re) => re.test(unit.replace(/transition-\[/g, "transition-X[")));
    });
    expect(moving.length).toBeGreaterThan(80);
  });

  it("the rule itself: a press under transform alone is unplayed; named, covered or with no transition of its own it is not", () => {
    expect(unplayedMoves('"transition-[transform,background-color] active:scale-95"')).toEqual(["scale"]);
    expect(unplayedMoves('"transition-colors hover:-translate-y-0.5 group-hover:rotate-90"')).toEqual(["translate", "rotate"]);
    expect(unplayedMoves('"transition-[transform,scale,background-color] active:scale-95"')).toEqual([]);
    expect(unplayedMoves('"transition-transform hover:-translate-y-0.5"')).toEqual([]);
    expect(unplayedMoves('"transition duration-fast active:scale-95"')).toEqual([]);
    expect(unplayedMoves('"lift hover:-translate-y-1"')).toEqual([]);
    expect(unplayedMoves('"transition-[opacity] opacity-0"')).toEqual([]);
  });

  it("every transition on the site names scale, translate and rotate wherever its class moves them", () => {
    const unplayed = all
      .map(({ file, unit }) => ({ file, unit, missing: unplayedMoves(unit) }))
      .filter(({ missing }) => missing.length > 0)
      .map(({ file, unit, missing }) => `${file}: ${missing.join(",")} — ${unit.replace(/\s+/g, " ").slice(0, 140)}`);
    expect(unplayed).toEqual([]);
  });
});

// A transition held in a constant and a move added beside it in the className (worker V14, 20 Nov 2026): the units above judge
// each string alone, so `const face = "… transition-[opacity,transform] …"` with `${face} -translate-y-3` passed while the
// label's lift snapped. Each className that names a constant is judged with the constant's own class list joined to it.
/** Each className={…} that names a constant holding a transition, joined to that constant's value. */
export function joinedUnits(src: string): { name: string; unit: string }[] {
  const out: { name: string; unit: string }[] = [];
  for (const m of src.matchAll(/(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*("[^"\n]*transition[^"\n]*"|`[^`]*transition[^`]*`)/g)) {
    const [, name, value] = m;
    for (const unit of units(src)) {
      if (unit.startsWith("{") && new RegExp(`\\b${name}\\b`).test(unit)) out.push({ name, unit: `${value} ${unit}` });
    }
  }
  return out;
}

describe("a transition held in a constant plays what is added beside it (worker V14, 20 Nov 2026)", () => {
  const joined = sources(SRC)
    .map((path) => relative(SRC, path))
    .flatMap((file) => joinedUnits(readFileSync(join(SRC, file), "utf8")).map((j) => ({ file, ...j })));

  it("the join itself: a move beside a constant that leaves it out is unplayed; named there, it plays", () => {
    const src = 'const face = "transition-[opacity,transform] duration-medium";\n<span className={`${face} ${on ? "" : "-translate-y-3"}`} />';
    expect(joinedUnits(src).map((j) => unplayedMoves(j.unit))).toEqual([["translate"]]);
    expect(joinedUnits(src.replace("[opacity,transform]", "[opacity,transform,translate]")).map((j) => unplayedMoves(j.unit))).toEqual([[]]);
    // The scan finds the site's own: MorphButton's three faces and the header's three burger lines at least.
    expect(joined.filter((j) => j.file === "components/ui/MorphButton.tsx").length).toBeGreaterThanOrEqual(3);
    expect(joined.filter((j) => j.file === "components/SiteHeader.tsx" && j.name === "line")).toHaveLength(3);
  });

  it("none leaves a move unplayed: the two other areas' constants V14 wrote out are fixed (worker V15, 20 Nov 2026)", () => {
    const unplayed = joined
      .map(({ file, name, unit }) => ({ file, name, moves: unplayedMoves(unit) }))
      .filter((u) => u.moves.length > 0)
      .map((u) => `${u.file} ${u.name} ${u.moves.join(",")}`);
    // Written out, never derived: V14 listed components/me/SendButton.tsx's face (translate) and
    // components/offers/PriceTalkSheets.tsx's (scale) here; V15 named the move in each, so none is left.
    expect([...new Set(unplayed)].sort()).toEqual([]);
    // Both faces are still found by the join, so an empty list is not an empty scan.
    expect(joined.filter((j) => j.file === "components/me/SendButton.tsx" && j.name === "face").length).toBeGreaterThanOrEqual(2);
    expect(joined.filter((j) => j.file === "components/offers/PriceTalkSheets.tsx" && j.name === "face").length).toBeGreaterThanOrEqual(3);
  });
});
