// منصة مقاولون — callers of useReadsAgainWhenShown that share a path (ReadsAgainWhenShown.tsx `shownAgain`; N4's NEXT 4): each is
// told about its OWN mount, so a page's caller and one in the layout above it (whose bfcacheId is the layout's, kept while the layout
// is) each hear the same back navigation, and two callers on one fresh visit (a page and a form it loads after it, on one id) are
// both a fresh visit. With one map of the id each path last showed, they overwrote each other: neither heard the back, and the
// second of two on a fresh visit read it again.
//
// Each caller here is a component with its own hooks: its effects queued by its draw and run when the test commits, as React runs
// a commit's passive effects — every cleanup first (an unmount, a dependency that changed), then every new effect. The hook's record
// is the module's, kept for the tab as the site keeps it, so each test walks paths of its own (/t1/…, /t2/…).
import { beforeEach, describe, expect, it, vi } from "vitest";

type Effect = { deps: readonly unknown[] | undefined; cleanup: unknown };
type Slot = { refs: Array<{ current: unknown }>; effects: Effect[]; r: number; e: number };
const live = vi.hoisted(() => ({
  slot: null as Slot | null,
  cleanups: [] as Array<() => void>,
  mounts: [] as Array<() => void>,
  path: "/",
  id: undefined as string | undefined,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useRef: (initial: unknown) => {
    const s = live.slot!;
    const k = s.r++;
    if (!(k in s.refs)) s.refs[k] = { current: initial };
    return s.refs[k];
  },
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => {
    const s = live.slot!;
    const k = s.e++;
    const held = s.effects[k];
    if (held && deps && held.deps && deps.length === held.deps.length && deps.every((d, n) => Object.is(d, held.deps![n]))) return;
    if (typeof held?.cleanup === "function") live.cleanups.push(held.cleanup as () => void);
    const now: Effect = { deps, cleanup: undefined };
    s.effects[k] = now;
    live.mounts.push(() => { now.cleanup = effect(); });
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ bfcacheId: live.id, refresh: () => {} }),
  usePathname: () => live.path,
}));

import { SHOWN_KEPT, shownAgain, useReadsAgainWhenShown, type ShownPage } from "@/components/nav/ReadsAgainWhenShown";

let reads: string[] = [];
const quiet = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" };

/** A component calling the hook, named for what it reads. */
function caller(name: string) {
  let slot: Slot = { refs: [], effects: [], r: 0, e: 0 };
  return {
    /** Drawn on `path`, in a segment whose id is `id`: its effects wait for the commit. */
    draw(path: string, id: string | undefined) {
      live.slot = slot;
      slot.r = 0;
      slot.e = 0;
      live.path = path;
      live.id = id;
      useReadsAgainWhenShown(() => reads.push(name));
      live.slot = null;
    },
    /** Unmounted: its cleanups wait for the commit; drawn again it is a new mount. */
    unmount() {
      for (const held of slot.effects) if (typeof held?.cleanup === "function") live.cleanups.push(held.cleanup as () => void);
      slot = { refs: [], effects: [], r: 0, e: 0 };
    },
  };
}
function commit() {
  for (const run of live.cleanups.splice(0)) run();
  for (const run of live.mounts.splice(0)) run();
}

beforeEach(() => {
  reads = [];
  live.cleanups = [];
  live.mounts = [];
  vi.stubGlobal("document", quiet);
  vi.stubGlobal("window", quiet);
});

describe("callers on one path: each told about its own mount", () => {
  it("a page's caller and one in the layout above it: BOTH hear the same back navigation, and neither a fresh visit", () => {
    // The layout kept since the tab's first load (the hydration's id); each page's segment freshly made by a push.
    const layout = caller("layout");
    const a = caller("page /a");
    const b = caller("page /b");
    a.draw("/t1/a", "_b_3_");
    layout.draw("/t1/a", "_b_0_");
    commit();
    expect(reads).toEqual([]);
    // A push to /b: /a's page goes; the layout draws again on the new path.
    a.unmount();
    b.draw("/t1/b", "_b_4_");
    layout.draw("/t1/b", "_b_0_");
    commit();
    expect(reads).toEqual([]);
    // Back to /a: the router restores its page with the id it had, under the same layout.
    b.unmount();
    a.draw("/t1/a", "_b_3_");
    layout.draw("/t1/a", "_b_0_");
    commit();
    expect(reads.sort()).toEqual(["layout", "page /a"]);
  });

  it("two callers on one fresh visit — the page's, and a form it loads after it, on one id — are both a fresh visit; back, both read", () => {
    const page = caller("page");
    const form = caller("form");
    const other = caller("other page");
    page.draw("/t2/requests/x", "_b_5_");
    commit();
    form.draw("/t2/requests/x", "_b_5_");
    commit();
    expect(reads).toEqual([]);
    page.unmount();
    form.unmount();
    other.draw("/t2/y", "_b_6_");
    commit();
    other.unmount();
    page.draw("/t2/requests/x", "_b_5_");
    form.draw("/t2/requests/x", "_b_5_");
    commit();
    expect(reads.sort()).toEqual(["form", "page"]);
  });

  it("the tab's first load (every segment on the hydration's id): no caller reads; a later fresh push to the path is no return for the page", () => {
    const layout = caller("layout");
    const first = caller("page, first load");
    const other = caller("other page");
    const again = caller("page, pushed again");
    first.draw("/t3/a", "_b_0_");
    layout.draw("/t3/a", "_b_0_");
    commit();
    expect(reads).toEqual([]);
    first.unmount();
    other.draw("/t3/b", "_b_1_");
    layout.draw("/t3/b", "_b_0_");
    commit();
    other.unmount();
    again.draw("/t3/a", "_b_2_");
    layout.draw("/t3/a", "_b_0_");
    commit();
    // The page was drawn fresh by the server; the layout's own data was not, and its id cannot tell a push from a back.
    expect(reads).toEqual(["layout"]);
  });

  it("two steps back: each page restored reads once, though the path was pushed again in between", () => {
    const first = caller("/a first");
    const b = caller("/b");
    const second = caller("/a second");
    first.draw("/t4/a", "_b_1_");
    commit();
    first.unmount();
    b.draw("/t4/b", "_b_2_");
    commit();
    b.unmount();
    second.draw("/t4/a", "_b_3_");
    commit();
    expect(reads).toEqual([]);
    second.unmount();
    b.draw("/t4/b", "_b_2_");
    commit();
    expect(reads).toEqual(["/b"]);
    b.unmount();
    first.draw("/t4/a", "_b_1_");
    commit();
    expect(reads).toEqual(["/b", "/a first"]);
  });
});

describe("shownAgain: the record each caller's mount is told from", () => {
  it("no id is never a return; a caller gone twice is gone once", () => {
    const pages = new Map<string, ShownPage>();
    expect(shownAgain("/a", undefined, pages).returned).toBe(false);
    expect(shownAgain("/a", "", pages).returned).toBe(false);
    expect(pages.size).toBe(0);
    const one = shownAgain("/a", "_b_1_", pages);
    const two = shownAgain("/a", "_b_1_", pages);
    expect([one.returned, two.returned]).toEqual([false, false]);
    one.gone();
    one.gone();
    // One still shows it: a third caller joins the same visit.
    expect(shownAgain("/a", "_b_1_", pages).returned).toBe(false);
  });

  it(`keeps ${SHOWN_KEPT} pages; past them the oldest nobody shows now is forgotten, never one shown now`, () => {
    const pages = new Map<string, ShownPage>();
    const held = shownAgain("/held", "_b_0_", pages);
    for (let n = 1; n < SHOWN_KEPT; n++) shownAgain(`/p${n}`, `_b_${n}_`, pages).gone();
    expect(pages.size).toBe(SHOWN_KEPT);
    shownAgain("/new", "_b_new_", pages).gone();
    expect(pages.size).toBe(SHOWN_KEPT);
    // The oldest is shown now, so the next oldest went.
    expect(shownAgain("/p1", "_b_1_", pages).returned).toBe(false);
    held.gone();
    expect(shownAgain("/held", "_b_0_", pages).returned).toBe(true);
  });
});
