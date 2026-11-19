// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// Every move on the site plays (worker V13, from N10's measure in the inbox, 19 Nov 2026). Tailwind v4's `scale-*`, `translate-*` and
// `rotate-*` write the `scale`, `translate` and `rotate` properties, not `transform`. So a class that moves one of them under an
// arbitrary `transition-[…]` that does not name it, or under `transition-colors` / `-opacity` / `-shadow`, lands the move in one
// frame: the press that was to shrink snaps, the card that was to lift jumps. `transition`, `transition-all` and
// `transition-transform` cover all three (v4's `transition-transform` is `transform, translate, scale, rotate`). The inbox's own
// files are held by inboxMotion.test.ts (N10), which they are left to.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(__dirname, "..", "..");
/** N10's files: inboxMotion.test.ts holds their transitions. */
const LEFT_TO_N = /^(components\/me\/NotificationList\.tsx|components\/me\/notifications\/|app\/me\/notifications\/)/;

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
    .filter((file) => !LEFT_TO_N.test(file))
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
