// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { specCount } from "@/lib/models/specCount";

/**
 * WHAT THE CARD SHOWED, ON EVERY ROW OF THE SHARED TABLE.
 *
 * `backend/db/test/spec-count-cases.json` is the one reading of a room count, run
 * through `spec_count()` in Postgres and — from batch 5b-ii — through the
 * website's own. Where the old card and that reading disagree is a change in what
 * the website shows, and it has to be declared before `diff_boards` meets it. It
 * was declared in `why` sentences, six of the sixteen differences had one, and six
 * whitespace classes were not in the table at all. (`mokawlon-84`, who ran the real
 * reading over every case.)
 *
 * So each case records `cardBefore`, and this checks those values against the old
 * reading itself. The difference set is then `cardBefore !== count` — complete over
 * the cases this table holds, and no further. It is a comparison of two readings on
 * inputs somebody chose, not a census of what Firestore holds: a shape nobody wrote
 * a case for still arrives undeclared, so `diff_boards` must report "differs, and
 * no case covers it" as a bucket of its own. (`mokawlon-2f`.)
 *
 * What `diff_boards` does with it, since it was built: both boards now read counts
 * through the one shared reading, so the card's meta line is compared as CONTENT and any
 * difference in it is reported, never declared — the `cardBefore` differences are
 * between the OLD card and the shared reading, which no live board serves any more.
 * (`src/lib/diffBoards.ts`; `mokawlon-47`.)
 */
interface Case {
  value?: unknown;
  json?: string;
  absent?: true;
  count: number | null;
  cardBefore: number | null;
  why: string;
}

const repo = (p: string) => resolve(__dirname, "../../../..", p);
const TABLE: { cases: Case[] } = JSON.parse(
  readFileSync(repo("backend/db/test/spec-count-cases.json"), "utf8"),
);

// FROZEN on 16 September 2026: `asNum` from `models/parse.ts` and the `> 0` in
// `roomCountsOf`, copied rather than imported. Batch 5b-ii replaces the card's
// reading, and a test that imported it would then describe the new card and call
// it the old one.
function asNumAsItWas(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed === "") return fallback;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}
const cardAsItWas = (v: unknown): number | null => {
  const n = asNumAsItWas(v);
  return n > 0 ? n : null;
};

const input = (c: Case): unknown =>
  c.absent ? undefined : c.json !== undefined ? JSON.parse(c.json) : c.value;
const label = (c: Case): string =>
  c.absent ? "(key absent)" : c.json !== undefined ? `raw ${c.json}` : JSON.stringify(c.value);

describe("the website reads every case the way Postgres does", () => {
  // The other half of the table's purpose: 0204's tests hold `spec_count()` to
  // `count`, and this holds `specCount` to the same column, so the two boards
  // cannot disagree on a value neither chose.
  it.each(TABLE.cases.map((c) => [label(c), c] as const))("%s", (_name, c) => {
    expect(specCount(input(c))).toBe(c.count);
  });

  it("CONTROL — the reading counts and refuses, so agreement is not two nulls", () => {
    expect(TABLE.cases.filter((c) => c.count !== null).length).toBeGreaterThan(10);
    expect(TABLE.cases.filter((c) => c.count === null).length).toBeGreaterThan(20);
  });
});

describe("the shared case table records what the old card showed", () => {
  it.each(TABLE.cases.map((c) => [label(c), c] as const))("%s", (_name, c) => {
    expect(cardAsItWas(input(c))).toBe(c.cardBefore);
  });

  it("CONTROL — every case carries the field, and the two readings both agree and differ", () => {
    for (const c of TABLE.cases) expect(c, label(c)).toHaveProperty("cardBefore");
    const differ = TABLE.cases.filter((c) => c.cardBefore !== c.count);
    expect(differ.length).toBeGreaterThan(0);
    expect(differ.length).toBeLessThan(TABLE.cases.length);
  });
});
