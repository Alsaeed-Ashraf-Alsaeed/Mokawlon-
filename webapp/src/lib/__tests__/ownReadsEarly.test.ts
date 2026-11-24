// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HEART'S SAVED READ GOES OUT BESIDE THE OWNER-ONLY READ, AND ONLY ITS DRAWING WAITS (round 16's review of the three
// integrated batches, INT-L2; round 17; round 3's change of mechanism). On the property, goods-listing and project pages
// `<HiddenFromOwner … waits><SaveToggle/>` mounted the toggle only after the owner-only read had answered, so its saved-list read
// (`SaveToggleLive`'s effect) went out a round trip later: measured at +104 ms against +13 ms with every answer 60 ms away. The board's
// bookmark has held only the drawing since batch P's S1 (`OwnCardContext`'s «waiting»). `readsEarly` does the same for these pages: the
// toggle is mounted from the first frame, inside the page's «held» context (`OwnHeldContext`), which it reads and draws nothing
// under until the answer says it is not the visitor's own (or the silence has lasted 3 s); the same element before and after (so the answer
// does not mount it again and read the list a second time), and gone on «yes». It made a hidden `<div>` first; that left the project
// panel's box with a child and a 12 px margin while the owner read was out (the review's L1), so the held state is a context and holds
// NO element of its own. Held by the same tiny renderer as ownHold.test.ts: HiddenFromOwner run for real, hooks and all, the owner-only
// read stood in, the timers faked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { filesWhere, names, sourceFiles } from "./codeScan";

type Effect = { deps: unknown[] | undefined; cleanup: (() => void) | void };
const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  effects: [] as Effect[],
  s: 0,
  e: 0,
  marked: true,
  rerender: () => {},
  asks: [] as { resolve: (r: unknown) => void }[],
}));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = rt.s++;
    if (!(k in rt.slots)) rt.slots[k] = initial;
    return [rt.slots[k], (v: unknown) => { rt.slots[k] = v; rt.rerender(); }];
  },
  useEffect: (run: () => (() => void) | void, deps?: unknown[]) => {
    const k = rt.e++;
    const before = rt.effects[k];
    if (before && deps && before.deps && deps.length === before.deps.length && deps.every((d, i) => Object.is(d, before.deps![i]))) return;
    if (before?.cleanup) before.cleanup();
    rt.effects[k] = { deps, cleanup: undefined };
    pending.push(() => { rt.effects[k].cleanup = run(); });
  },
  useSyncExternalStore: () => rt.marked,
}));
vi.mock("@/lib/api/ownAdvert", () => ({
  askIfMine: () => new Promise((resolve) => { rt.asks.push({ resolve }); }),
}));

import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { OwnHeldContext } from "@/components/ownHeld";
import { OWN_HOLD_MS, type Owned } from "@/lib/models/ownAdvert";

const OWNED: Owned = { propertyId: "01890a5d-ac96-774b-bcce-b302099e0001" };
const KID = "the heart";
const pending: Array<() => void> = [];
const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

let readsEarly: boolean | undefined = true;
let waits: boolean | undefined = true;
let out: unknown = null;

function render(): void {
  rt.s = 0;
  rt.e = 0;
  // The props are typed (`Holds`: `readsEarly` only beside `waits`), and this run also hands it the pairs the types forbid, as CONTROLS.
  const top = HiddenFromOwner({ owned: OWNED, waits, readsEarly, children: KID } as Parameters<typeof HiddenFromOwner>[0]) as ReactElement<Record<string, unknown>>;
  out = isValidElement(top) && typeof top.type === "function" ? (top.type as (p: unknown) => ReactNode)(top.props) : top;
  while (pending.length) pending.shift()!();
}
let drawing = false;
rt.rerender = () => {
  if (drawing) return;
  drawing = true;
  try { render(); } finally { drawing = false; }
};
function leave(): void {
  for (const e of rt.effects) e?.cleanup?.();
  rt.effects = [];
}
type Held = ReactElement<{ value: boolean; children: unknown }>;
/** What the heart is mounted in: the page's held context, with whether it holds now. No element of the page's own. */
const held = (): Held | null => (isValidElement(out) && (out as Held).type === OwnHeldContext.Provider ? (out as Held) : null);
const answer = async (r: unknown) => {
  rt.asks.at(-1)!.resolve(r);
  await vi.advanceTimersByTimeAsync(0);
};
const mine = { ok: true, status: 200, data: null };
const notMine = { ok: false, status: 404, error: { code: "not_found" } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
  rt.slots = [];
  rt.effects = [];
  rt.asks = [];
  rt.marked = true;
  pending.length = 0;
  readsEarly = true;
  waits = true;
  out = null;
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what reads early is mounted in the first frame and drawn only once the answer allows it", () => {
  it("the first frame: the heart is IN the tree (so its own read goes out beside the owner-only read), told it is held", () => {
    render();
    expect(rt.asks, "the owner-only read is out").toHaveLength(1);
    const h = held();
    expect(h, "mounted at once").not.toBeNull();
    expect(h!.props.children).toBe(KID);
    expect(h!.props.value, "and told to draw nothing").toBe(true);
  });

  it("holds NO element of its own: the page's box (the project panel's) keeps no child and no margin while the owner read is out (the review's L1)", async () => {
    render();
    expect(held()).not.toBeNull();
    expect(isValidElement(out) && typeof (out as ReactElement).type === "string", "not a DOM element").toBe(false);
    // Drawn for real, with a heart that draws nothing while held: the box stays empty (`:empty`), so its `empty:hidden` takes it away.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement, useContext } = await import("react");
    const Heart = () => (useContext(OwnHeldContext) ? null : createElement("button", null, "x"));
    const box = (value: boolean) =>
      renderToStaticMarkup(createElement("div", { className: "mt-3 empty:hidden" }, createElement(OwnHeldContext.Provider, { value }, createElement(Heart))));
    expect(box(true)).toBe('<div class="mt-3 empty:hidden"></div>');
    expect(box(false)).toBe('<div class="mt-3 empty:hidden"><button>x</button></div>');
  });

  it("«not mine» lifts the hold on the SAME element (one element, so it is not mounted twice and its list is not read twice); «mine» takes it away", async () => {
    render();
    const before = held()!;
    await answer(notMine);
    const after = held()!;
    expect(after.type).toBe(before.type);
    expect(after.key).toBe(before.key);
    expect([after.props.value, after.props.children]).toEqual([false, KID]);
    leave();
    rt.slots = [];
    rt.effects = [];
    rt.asks = [];
    pending.length = 0;
    render();
    await answer(mine);
    expect(out, "the visitor's own advert: nothing mounted").toBeNull();
  });

  it("the silence has lasted 3 s: drawn as for a stranger's; a late «mine» takes it away again", async () => {
    render();
    expect(held()!.props.value).toBe(true);
    await vi.advanceTimersByTimeAsync(OWN_HOLD_MS - 1);
    expect(held()!.props.value).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(held()!.props.value).toBe(false);
    await answer(mine);
    expect(out).toBeNull();
  });

  it("CONTROL: what only waits (no `readsEarly`) is still not mounted until the answer, as before", async () => {
    readsEarly = undefined;
    render();
    expect(out).toBeNull();
    await answer(notMine);
    expect(isValidElement(out) ? (out as ReactElement<{ children?: unknown }>).props.children : out).toBe(KID);
    expect(held()).toBeNull();
  });

  it("CONTROL: what neither waits nor reads early is drawn in the first frame, under no context", () => {
    waits = false;
    readsEarly = false;
    render();
    expect(held()).toBeNull();
    expect(isValidElement(out) ? (out as ReactElement<{ children?: unknown }>).props.children : out).toBe(KID);
  });

  it("nobody signed in is nobody's owner: drawn at once, nothing asked", () => {
    rt.marked = false;
    render();
    expect(rt.asks).toHaveLength(0);
    expect(held()).toBeNull();
  });
});

describe("the three pages ask for it, on the heart and the bookmark alone", () => {
  it("the property's, the listing's and the project's toggle sit in `<HiddenFromOwner … waits readsEarly>`", () => {
    expect(site("app/properties/[id]/page.tsx")).toMatch(/<HiddenFromOwner owned=\{[^}]*\{ propertyId: p\.saveKey \}[^}]*\} waits readsEarly>\s*<SaveToggle kind="savedProperties"/);
    expect(site("app/marketplace/[slug]/page.tsx")).toMatch(/<HiddenFromOwner owned=\{\{ listingId: l\.advertKey \}\} waits readsEarly>\s*<SaveToggle kind="savedGoods"/);
    expect(site("app/requests/[slug]/page.tsx")).toMatch(/<HiddenFromOwner owned=\{[^}]*\{ requestId: request\.quoteKey \}[^}]*\} waits readsEarly>\s*<SaveToggle kind="savedRequests"/);
  });

  it("the report menu and the takedown keep their hold (`waits` alone): they read nothing of their own the answer could beat", () => {
    for (const page of ["app/properties/[id]/page.tsx", "app/marketplace/[slug]/page.tsx", "app/requests/[slug]/page.tsx"]) {
      for (const m of site(page).matchAll(/<HiddenFromOwner [^>]*readsEarly[^>]*>\s*<(\w+)/g)) expect(m[1], page).toBe("SaveToggle");
    }
  });
});

describe("`readsEarly` only beside `waits`, and only over a child that reads the context (the round 17 review's L7 and R3-L4)", () => {
  it("the type says it: `readsEarly` is allowed with `waits` alone (the pairs below are errors for `tsc`, which checks this file)", () => {
    expect(site("components/HiddenFromOwner.tsx")).toContain(
      "export type Holds = { waits?: false; readsEarly?: never } | { waits: true; readsEarly?: boolean };");
    expect(site("components/HiddenFromOwner.tsx")).toContain("}: { owned: Owned | null; children: React.ReactNode } & Holds) {");
    const fine = [
      HiddenFromOwner({ owned: OWNED, children: KID }),
      HiddenFromOwner({ owned: OWNED, waits: true, children: KID }),
      HiddenFromOwner({ owned: OWNED, waits: true, readsEarly: true, children: KID }),
    ];
    expect(fine).toHaveLength(3);
    // @ts-expect-error `readsEarly` alone: it would draw a fragment where the box is meant.
    const alone: Parameters<typeof HiddenFromOwner>[0] = { owned: OWNED, readsEarly: true, children: KID };
    // @ts-expect-error `readsEarly` beside `waits: false` is no pairing at all.
    const never: Parameters<typeof HiddenFromOwner>[0] = { owned: OWNED, waits: false, readsEarly: true, children: KID };
    expect([alone.owned, never.owned]).toEqual([OWNED, OWNED]);
  });

  /** Every `<HiddenFromOwner … readsEarly>` the build compiles, with the props it names and the elements it holds. */
  function readers() {
    const out: Array<{ file: string; props: string[]; children: string[] }> = [];
    for (const file of sourceFiles(SRC)) {
      const full = join(SRC, file);
      if (!names(full).includes("readsEarly")) continue;
      const tree = ts.createSourceFile(full, readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node): void => {
        if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "HiddenFromOwner") {
          const props = node.openingElement.attributes.properties.map((a) => (ts.isJsxAttribute(a) ? a.name.getText() : "..."));
          if (props.includes("readsEarly")) {
            const children = node.children.flatMap((c) => (ts.isJsxText(c) ? (c.getText().trim() ? ["text"] : []) : ts.isJsxElement(c) ? [c.openingElement.tagName.getText()] : ts.isJsxSelfClosingElement(c) ? [c.tagName.getText()] : ["expression"]));
            out.push({ file, props, children });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
    return out;
  }

  it("the three pages pair it with `waits`, and each holds `<SaveToggle>` and nothing else; no other file uses the prop", () => {
    const found = readers();
    expect(found.map((f) => f.file).sort()).toEqual(["app/marketplace/[slug]/page.tsx", "app/properties/[id]/page.tsx", "app/requests/[slug]/page.tsx"]);
    for (const f of found) {
      expect(f.props, f.file).toContain("waits");
      expect(f.children, f.file).toEqual(["SaveToggle"]);
    }
    // The prop is named in code by those pages and by the component that holds it, and by nothing else.
    expect(filesWhere(SRC, (path) => names(path).includes("readsEarly")).sort())
      .toEqual(["app/marketplace/[slug]/page.tsx", "app/properties/[id]/page.tsx", "app/requests/[slug]/page.tsx", "components/HiddenFromOwner.tsx"]);
  });

  it("the context has exactly one reader, and it is the child those pages hold: it draws nothing while held (the cooperation is checked, not trusted)", () => {
    expect(filesWhere(SRC, (path) => names(path).includes("OwnHeldContext")).sort())
      .toEqual(["components/HiddenFromOwner.tsx", "components/SaveToggleLive.tsx", "components/ownHeld.ts"]);
    const live = site("components/SaveToggleLive.tsx");
    expect(live).toContain("const held = useContext(OwnHeldContext);");
    expect(live).toContain("if (saved === null || held) return null;");
    // And the gate the pages hold reaches that reader, in a build for the new backend, for a signed-in visitor.
    expect(site("components/SaveToggle.tsx")).toContain("return <>{room}<Live {...props} onNoDoor={setNoDoor} /></>;");
  });
});
