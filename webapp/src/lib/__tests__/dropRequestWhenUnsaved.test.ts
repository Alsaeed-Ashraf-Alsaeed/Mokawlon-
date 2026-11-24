// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT OF «الطلبات المحفوظة» LEAVES THE MOMENT ITS BOOKMARK IS TAKEN OFF (the app's `SavedRequestsPage._onSavedChanged`: «Un-bookmarking
// from a card here drops the row without re-reading»; round 17, H-L4). The page's own copy of the saved projects (`savedProjects`, the one the
// page's bookmarks share, so the row asks nothing of its own) says it; until the copy is read, or where it is not known, the row stays as the
// server drew it; and it comes back if the list refused the unsave (the bookmark puts the project back). The component runs as a function,
// the store hook standing in for React's.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const store = vi.hoisted(() => ({ ids: null as ReadonlySet<string> | null, subscribed: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (subscribe: unknown, snapshot: () => unknown) => {
    store.subscribed.push(subscribe);
    return store.ids ?? (snapshot() as null);
  },
}));
vi.mock("@/components/requests/CardSaveButton", () => ({
  savedProjects: { subscribe: function subscribeProjects() { return () => {}; }, snapshot: () => store.ids },
}));

import { DropRequestWhenUnsaved } from "@/components/requests/DropRequestWhenUnsaved";

const R1 = "01a22001-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const R2 = "01a22002-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const KID = "the card";
const draw = (id: string) => DropRequestWhenUnsaved({ id, children: KID }) as unknown as { props: { children: unknown } } | null;
const drawn = (id: string) => draw(id)?.props.children === KID;

afterEach(() => { store.ids = null; store.subscribed.length = 0; });

describe("the row follows the page's copy of the saved projects", () => {
  it("is drawn while the copy is not read (null): the row stays as the server drew it", () => {
    store.ids = null;
    expect(drawn(R1)).toBe(true);
  });

  it("is drawn while its bookmark holds, and leaves when the copy no longer holds it; the others stay", () => {
    store.ids = new Set([R1, R2]);
    expect([drawn(R1), drawn(R2)]).toEqual([true, true]);
    store.ids = new Set([R2]);
    expect([drawn(R1), drawn(R2)]).toEqual([false, true]);
    expect(draw(R1)).toBeNull();
  });

  it("comes back when the list refused the unsave and the bookmark put the project back", () => {
    store.ids = new Set([R2]);
    expect(drawn(R1)).toBe(false);
    store.ids = new Set([R1, R2]);
    expect(drawn(R1)).toBe(true);
  });

  it("asks the page's one copy (`savedProjects`) and nothing of its own: it hands React that store's subscribe", () => {
    drawn(R1);
    expect(store.subscribed).toHaveLength(1);
    expect((store.subscribed[0] as { name: string }).name).toBe("subscribeProjects");
    const src = readFileSync(join(__dirname, "..", "..", "components/requests/DropRequestWhenUnsaved.tsx"), "utf8");
    expect(src).toContain('import { savedProjects } from "./CardSaveButton";');
    expect(src).toContain("if (ids !== null && !ids.has(id)) return null;");
    expect(src).not.toContain("fetch(");
  });
});
