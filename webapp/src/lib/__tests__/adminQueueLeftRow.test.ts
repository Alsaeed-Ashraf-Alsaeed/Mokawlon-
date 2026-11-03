// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

// rev11's CDB-a (FEATURE REVIEW 12): a row that left a queue's list with a sentence, a case closed since the page was
// read or a row gone, drew that sentence above the list, 1,811 px off-screen at 1280 and 2,812 px at 390, and the card
// leaving looked like a decision that landed. The sentence now takes the row's place and is scrolled into view
// (components/admin/LeftRow.tsx). LeftRow runs as a function here, its two hooks stood in, so its effect is the one the
// browser runs.
const hooks = vi.hoisted(() => ({ effects: [] as Array<{ run: () => void; deps: unknown[] }>, scrolled: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useRef: () => ({ current: { scrollIntoView: (o: unknown) => hooks.scrolled.push(o) } }),
  useEffect: (run: () => void, deps: unknown[]) => { hooks.effects.push({ run, deps }); },
}));

type El = ReactElement<Record<string, unknown>> & { key: string | null };
const ADMIN = join(__dirname, "..", "..", "components", "admin");

describe("withLeft: the sentence of a row that left, where the row stood", () => {
  it("between the rows at the place it was pressed, clamped to the list, and nothing added when none left", async () => {
    const { withLeft } = await import("@/components/admin/LeftRow");
    const rows = ["a", "b", "c"];
    const keys = (out: unknown[]) => out.map((e) => (typeof e === "string" ? e : (e as El).key));
    expect(keys(withLeft(rows, { at: 1, message: "م" }))).toEqual(["a", "left-row", "b", "c"]);
    expect(keys(withLeft(rows, { at: 0, message: "م" }))).toEqual(["left-row", "a", "b", "c"]);
    // The new read may hold fewer rows than the list it was pressed on: the sentence goes last, never past the end.
    expect(keys(withLeft(rows, { at: 9, message: "م" }))).toEqual(["a", "b", "c", "left-row"]);
    // A row the half could not find (-1) is drawn first rather than lost.
    expect(keys(withLeft(rows, { at: -1, message: "م" }))).toEqual(["left-row", "a", "b", "c"]);
    expect(withLeft(rows, null)).toBe(rows);
  });

  it("a refusal is an alert and a decision that landed a status, each scrolled into view once per sentence", async () => {
    const { withLeft } = await import("@/components/admin/LeftRow");
    for (const [left, role] of [[{ at: 0, message: "أُغلقت" }, "alert"], [{ at: 0, message: "تم", done: true }, "status"]] as const) {
      hooks.effects.length = 0; hooks.scrolled.length = 0;
      const [el] = withLeft([], left) as El[];
      const li = (el.type as (p: unknown) => El)(el.props);
      expect(li.type).toBe("li");
      const p = li.props.children as El;
      expect([p.type, p.props.role, p.props.children]).toEqual(["p", role, left.message]);
      expect(hooks.effects).toHaveLength(1);
      // Keyed on the sentence and its place: the page's new read redraws the list under it and must not pull the view.
      expect(hooks.effects[0].deps).toEqual([left.message, left.at]);
      hooks.effects[0].run();
      expect(hooks.scrolled).toEqual([{ block: "center" }]);
    }
  });
});

// The set: every admin half on the new backend that holds the page's list in state, enumerated from the tree, as
// adminQueueReadAgain.test.ts enumerates it. A half added later joins it, and the CONTROL says which it found.
const halves = readdirSync(ADMIN)
  .filter((f) => f.endsWith("Api.tsx"))
  .filter((f) => readFileSync(join(ADMIN, f), "utf8").includes("useState(initial)"))
  .sort();

describe("every queue half draws a row's sentence where the row was, never above a list that has rows", () => {
  it("CONTROL: the set, enumerated from the tree", () => {
    expect(halves).toEqual([
      "AdQueueApi.tsx", "ComplaintQueueApi.tsx", "ListingQueueApi.tsx", "ProjectQueueApi.tsx", "PropertyQueueApi.tsx",
      "ReportQueueApi.tsx", "VerificationQueueApi.tsx",
    ]);
  });
  for (const f of halves) {
    it(f, () => {
      const src = readFileSync(join(ADMIN, f), "utf8");
      expect(src).toContain('import { withLeft } from "./LeftRow";');
      // The list is drawn through withLeft, with the half's own sentence of a row that left.
      expect(src, `${f}: the list through withLeft`).toMatch(/\{withLeft\(rows\.map\(\([a-z]\) => [({]/);
      expect(src.match(/\), left\)\}\n\s*<\/ul>/g), `${f}: withLeft closes the list`).toHaveLength(1);
      // Every sentence set for a row that left (an empty id) says where the row stood.
      const set = [...src.matchAll(/set(?:Error|Said)\(([\s\S]*?)\);\n/g)].map((m) => m[1]);
      const empties = set.flatMap((s) => [...s.matchAll(/\{ (?:id|caseNumber): ""[^}]*\}/g)].map((m) => m[0]));
      expect(empties.length, `${f}: a row that leaves with a sentence`).toBeGreaterThan(0);
      for (const e of empties) expect(e, `${f}: ${e}`).toMatch(/, at(?:: rows\.findIndex\(\(x\) => x\.(?:id|accountId|caseNumber) === (?:id|caseNumber|row\.id)\))? \}$/);
      // And none is built by a ternary on the id alone, `id: … ? "" : id`, which leaves no place to say where.
      expect(set.filter((s) => /(?:id|caseNumber): [^,{}]*\? "" :/.test(s)), `${f}: an empty id built in place`).toEqual([]);
      // Above the list only when the list is empty: no sentence is drawn between the shell and a list that has rows.
      const list = src.slice(src.lastIndexOf("  return (\n    <>"));
      expect(list, `${f}: the list branch draws no sentence above the list`).not.toMatch(/\{above\}|\{left &&|\{error && /);
    });
  }
});
