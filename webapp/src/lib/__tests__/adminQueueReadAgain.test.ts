// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// rev11's QB-a and QB-b (FEATURE REVIEW 7), from its pin. Back after a CLIENT navigation off a list (the breadcrumb, the
// site's header and footer: 59 on each, counted) restores the copy of the page Next's router keeps; anchors close the
// exits they name and no others. And a re-read of the page arrives as new `initial` props, which a half that seeded its
// rows once drops: a request sent again stayed undecidable while the page said it had reloaded. So each half adopts a
// new read, reads the page again after a decision lands, and decides nothing until that read is drawn.
// The set is every admin half on the new backend that holds the page's list in state, enumerated from the tree: a half
// added later joins it, and the CONTROL says which it found.
const ADMIN = join(__dirname, "..", "..", "components", "admin");
const halves = readdirSync(ADMIN)
  .filter((f) => f.endsWith("Api.tsx"))
  .filter((f) => readFileSync(join(ADMIN, f), "utf8").includes("useState(initial)"))
  .sort();

describe("an admin half adopts a new read of its page, and reads it again after a decision (rev11's QB-a, QB-b)", () => {
  it("CONTROL: the set, enumerated from the tree", () => {
    expect(halves).toEqual([
      "AdQueueApi.tsx", "ComplaintQueueApi.tsx", "ListingQueueApi.tsx", "ProjectQueueApi.tsx", "PropertyQueueApi.tsx",
      "ReportQueueApi.tsx", "VerificationQueueApi.tsx",
    ]);
  });
  for (const f of halves) {
    it(f, () => {
      const src = readFileSync(join(ADMIN, f), "utf8");
      // QB-b: a new read is drawn, not dropped by state seeded once.
      expect(src, `${f}: adopts a new read`).toMatch(/if \(read !== initial\) \{\s*setRead\(initial\);\s*setRows\(initial\);\s*\}/);
      // QB-a: the page read again inside a transition, so the half knows when the new read is drawn.
      expect(src, `${f}: reads again in a transition`).toContain("const readAgain = () => startReading(() => router.refresh());");
      expect(src).toContain("const held = busy !== null || reading;");
      const at = src.indexOf("async function decide(");
      expect(at, `${f}: has a decide()`).toBeGreaterThan(-1);
      const decide = src.slice(at, src.indexOf("} finally {", at));
      expect(decide.trimStart().split("\n")[1].trim(), `${f}: decide() waits for the read`).toBe("if (held) return;");
      const lastSet = decide.lastIndexOf("setRows(");
      expect(lastSet, `${f}: decide() takes the row out`).toBeGreaterThan(-1);
      const again = decide.indexOf("readAgain();", lastSet);
      expect(again, `${f}: decide() reads the page again after the row`).toBeGreaterThan(-1);
      // On a decision: either in the decision's own path, or under a condition that names it.
      const line = decide.slice(decide.lastIndexOf("\n", again) + 1, decide.indexOf("\n", again)).trim();
      expect(line, `${f}: the read again runs on a decision`).toMatch(/^readAgain\(\);$|^if \(out\.kind === "decided"[^)]*\) readAgain\(\);$/);
      // Every button that decides is held while the new read is on its way.
      const presses = [...src.matchAll(/onClick=\{\(\) => decide\(/g)].map((m) => src.slice(src.lastIndexOf("<button", m.index), m.index));
      expect(presses.length, `${f}: its decision buttons`).toBeGreaterThanOrEqual(2);
      for (const b of presses) expect(b, `${f}: a decision button is held`).toMatch(/disabled=\{held[ }]/);
      // Every branch of decide() that redraws a row reads the page again before it returns, a refusal's included (the
      // complaints half's `closed`, rev11's observation on CLOSED-DECIDE): a redraw the router's copy never had is
      // undone by Back, which draws that copy, buttons live.
      const sets = [...decide.matchAll(/setRows\(/g)].map((m) => m.index);
      expect(sets.length, `${f}: decide() redraws`).toBeGreaterThan(0);
      for (const at of sets) {
        const ret = decide.indexOf("return;", at);
        const until = ret === -1 ? decide.length : ret;
        const branch = decide.slice(at, until);
        expect(branch, `${f}: the redraw at ${decide.slice(at, at + 60)}… reads again before it returns`).toContain("readAgain();");
      }
    });
  }
});
