// منصة مقاولون — the commission pledge stays out of the site (owner, 24 Oct 2026; the app's P-3).
//
// «معاهدة مقاولون» had every contractor in the app swear by God to pay a commission: once per device after signing in,
// and again after each market listing. The owner removed it from the app; the site never had it, and its spec now says
// not to port it (webapp/spec/shell.md §6.4). A copy brought in — ported from the spec's history, or from the app's —
// is red here, as the app's own guard is (mobile-app/test/no_commission_pledge_test.dart). It matches the stems the
// app's guard matches since P-14 — عاهد (the covenant: «معاهدة», and the verse's «إذا عاهدتم»), أتعهد (the
// undertaking), أقسم (the oath) — so each of the six strings the dialog showed is caught alone: its title, its verse,
// both undertakings, its checkbox and its reminder to accept «قسم المعاهدة». Not the bare «عهد»: the site already
// shows it («ولي العهد», the terms of use's «تتعهد»). A pledge written in other words would pass. Its first form
// matched the title and the first oath's opening only, and missed three (the review of the oath docs' O2).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const SRC = join(__dirname, "..", "..");

/** Every line of the site's own text files, its tests left out, that `pattern` matches, as `path:line`. */
function linesMatching(pattern: RegExp): string[] {
  const found: string[] = [];
  for (const path of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
    if (!/\.(ts|tsx|css)$/.test(path) || path.includes("__tests__")) continue;
    readFileSync(join(SRC, path), "utf8").split("\n").forEach((line, i) => {
      if (pattern.test(line)) found.push(`${path}:${i + 1}`);
    });
  }
  return found;
}

describe("the commission pledge", () => {
  it("no page asks a contractor to swear it", () => {
    // The control: the same scan finds a sentence the site shows, so an empty scan, or one that misreads Arabic,
    // cannot pass.
    expect(linesMatching(/تسجيل الدخول/), "an empty scan would prove nothing").not.toEqual([]);
    // Each of its six strings, by their stems.
    expect(linesMatching(/عاهد|أتعهد|أقسم/)).toEqual([]);
  });
});
