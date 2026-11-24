// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHEN THE LAST PROJECT LEAVES «الطلبات المحفوظة», THE PAGE DRAWS THE APP'S EMPTY BLOCK (round 3, the Opus review's S4; the app's
// `SavedRequestsPage._onSavedChanged` filters `_requests` and `_body()` draws `AppEmptyState` when it is empty). The page chose its
// empty state on the server only, so the last row going left a bare title over an empty list. `SavedProjectsList` asks the page's one copy of
// the saved projects (the REAL store here: no mock of it) and draws `empty` once every row is known to have left. The component runs as a
// function, React's store hook standing in for the subscription.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));

import { savedProjects } from "@/components/requests/CardSaveButton";
import { SavedProjectsList } from "@/components/requests/SavedProjectsList";

const R1 = "01a22001-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const R2 = "01a22002-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const LIST = "the list";
const EMPTY = "the empty block";
const draw = (ids: string[], total = ids.length) =>
  (SavedProjectsList({ ids, total, empty: EMPTY, children: LIST }) as unknown as { props: { children: unknown } }).props.children;
const hold = (...held: string[]) => held.forEach((id) => savedProjects.set(id, true));

afterEach(() => savedProjects.reset());

describe("the list and its empty block", () => {
  it("while the copy is not read (null) the list stays as the server drew it", () => {
    expect(draw([R1, R2])).toBe(LIST);
  });

  it("every row bookmarked: the list; one taken off: the list; the LAST taken off: the app's empty block, not a bare title", () => {
    hold(R1, R2);
    expect(draw([R1, R2])).toBe(LIST);
    savedProjects.set(R1, false);
    expect(draw([R1, R2])).toBe(LIST);
    savedProjects.set(R2, false);
    expect(draw([R1, R2])).toBe(EMPTY);
  });

  it("a bookmark the list refused to take off (the copy puts the project back) brings the list back", () => {
    hold(R1);
    savedProjects.set(R1, false);
    expect(draw([R1])).toBe(EMPTY);
    savedProjects.set(R1, true);
    expect(draw([R1])).toBe(LIST);
  });

  it("a row that cannot leave (a card with no project id of its own) keeps the list: the empty block only when EVERY row has gone", () => {
    hold(R1);
    savedProjects.set(R1, false);
    expect(draw([R1], 2)).toBe(LIST);
    expect(draw([], 1)).toBe(LIST);
    expect(draw([], 0), "no rows at all is the server's empty block, not this one's").toBe(LIST);
  });

  it("asks the page's one copy and nothing of its own", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components/requests/SavedProjectsList.tsx"), "utf8");
    expect(src).toContain('import { savedProjects } from "./CardSaveButton";');
    expect(src).toContain("const allGone = saved !== null && total > 0 && ids.length === total && ids.every((id) => !saved.has(id));");
    expect(src).not.toContain("fetch(");
  });
});
