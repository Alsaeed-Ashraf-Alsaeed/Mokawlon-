// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// A list that grows by itself (AppendList's `auto`, for /me/offers: E1-NEXT item 8): the app's my_offers_page.dart reads the
// next page once the scroll is within a screen of its end, and keeps «عرض المزيد». AppendList runs here as a function, with
// React's state, transitions and effects stood in — an effect runs after the draw that asked for it when its dependencies
// changed, after the last one's cleanup, as React commits — and IntersectionObserver stood in by watches the test reports to.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  i: 0,
  effects: [] as ({ deps?: unknown[]; cleanup?: () => void } | undefined)[],
  e: 0,
  pending: false,
  runs: [] as Promise<unknown>[],
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Pending from the call until the transition's promise settles, as React's async transitions are.
  useTransition: () => [hooks.pending, (fn: () => Promise<unknown>) => {
    hooks.pending = true;
    hooks.runs.push(Promise.resolve(fn()).finally(() => { hooks.pending = false; }));
  }],
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const k = hooks.e++;
    const last = hooks.effects[k];
    if (last && deps && last.deps && deps.length === last.deps.length && deps.every((d, j) => Object.is(d, last.deps![j]))) return;
    last?.cleanup?.();
    const cleanup = fn();
    hooks.effects[k] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
  },
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));
vi.mock("@/components/Busy", () => ({ Spinner: function Spinner() { return null; } }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));

import { AppendList } from "@/components/layout/AppendList";
import { NEAR_END_MARGIN, type MorePage } from "@/components/layout/appendWalk";
import { AppLink } from "@/components/nav/AppLink";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const n of node) all(n, pick, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as unknown as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

/** A watch the page built: what it observes, with what margin, and whether it was ended. A ended one reports nothing. */
class Watch {
  static made: Watch[] = [];
  readonly report: (entries: { isIntersecting: boolean }[]) => void;
  readonly options: { rootMargin?: string } | undefined;
  observed: unknown[] = [];
  ended = false;
  constructor(report: (entries: { isIntersecting: boolean }[]) => void, options?: { rootMargin?: string }) {
    this.report = report;
    this.options = options;
    Watch.made.push(this);
  }
  observe(el: unknown) { this.observed.push(el); }
  unobserve() {}
  disconnect() { this.ended = true; }
  takeRecords() { return []; }
  /** The browser's report: the row is (or is not) within the margin. */
  sees(near: boolean) { if (!this.ended) this.report([{ isIntersecting: near }]); }
}
const live = () => Watch.made.filter((w) => !w.ended);

/** The server's pages after each cursor: c1 → c2 → c3 → end. */
function server(fail: (cursor: string) => boolean = () => false) {
  const asked: string[] = [];
  const load = async (cursor: string): Promise<MorePage> => {
    asked.push(cursor);
    if (fail(cursor)) throw new Error("down");
    const n = Number(cursor.slice(1));
    return { rows: `ROWS${n}`, next: n < 3 ? `c${n + 1}` : null, href: n < 3 ? `/x?after=c${n + 1}` : null };
  };
  return { asked, load };
}

const ROW = { nodeType: 1, id: "the control's row" };
type Props = Record<string, unknown>;
function draw(props: Props): El {
  hooks.i = 0;
  hooks.e = 0;
  return AppendList({ listClassName: "grid", initialNext: "c1", initialHref: "/x?after=c1", children: null, ...props } as never) as unknown as El;
}
const rowOf = (tree: El) => all(tree, (e) => e.props["data-append-end"] !== undefined)[0];
/** The browser drawing the row: React hands it to the row's ref, and draws the list again. */
function mount(props: Props): El {
  const row = rowOf(draw(props));
  (row.props.ref as (el: unknown) => void)(ROW);
  return draw(props);
}
const landed = async () => {
  await Promise.all(hooks.runs);
  await new Promise((r) => setTimeout(r, 0));
};
const press = (tree: El) =>
  (all(tree, (e) => e.type === AppLink)[0].props.onClick as (e: unknown) => void)({
    metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault: () => {},
  });
const listed = (tree: El) => JSON.stringify(all(tree, (e) => e.type === "ul")[0].props.children);

beforeEach(() => {
  hooks.states = [];
  hooks.effects = [];
  hooks.pending = false;
  hooks.runs = [];
  Watch.made = [];
  vi.stubGlobal("IntersectionObserver", Watch);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AppendList with `auto`: the next page as the list's end comes near", () => {
  it("watches the control's row with a screen's margin below the window, and reads the next page only when it is near", async () => {
    const s = server();
    mount({ auto: true, load: s.load });
    expect(live()).toHaveLength(1);
    expect(live()[0].observed).toEqual([ROW]);
    expect(live()[0].options?.rootMargin).toBe(NEAR_END_MARGIN);
    expect(NEAR_END_MARGIN).toBe("0px 0px 100% 0px");
    live()[0].sees(false);
    await landed();
    expect(s.asked).toEqual([]);
    live()[0].sees(true);
    await landed();
    expect(s.asked).toEqual(["c1"]);
    expect(listed(draw({ auto: true, load: s.load }))).toContain("ROWS1");
    // The app's rule, as my_offers_page.dart's scroll listener asks: within one viewport of the scroll's end.
    const dart = readFileSync(join(__dirname, "../../../../../mobile-app/lib/ui/pages/my_offers_page.dart"), "utf8");
    expect(dart).toContain("position.maxScrollExtent - position.viewportDimension");
    expect(dart).toContain("if (_paginating || _completed || _error != null) return;");
  });

  it("nothing watches while a page is on its way; its landing arms a new watch, which reads the next from where the list stands", async () => {
    const s = server();
    mount({ auto: true, load: s.load });
    live()[0].sees(true);
    draw({ auto: true, load: s.load });
    expect(hooks.pending).toBe(true);
    expect(live()).toEqual([]);
    await landed();
    draw({ auto: true, load: s.load });
    expect(live()).toHaveLength(1);
    live()[0].sees(true);
    await landed();
    expect(s.asked).toEqual(["c1", "c2"]);
    const tree = draw({ auto: true, load: s.load });
    expect(listed(tree)).toContain("ROWS1");
    expect(listed(tree)).toContain("ROWS2");
  });

  it("never past the last page: once the list has no more, nothing watches and nothing is read", async () => {
    const s = server();
    mount({ auto: true, load: s.load, initialNext: "c3", initialHref: "/x?after=c3" });
    live()[0].sees(true);
    await landed();
    const tree = draw({ auto: true, load: s.load, initialNext: "c3", initialHref: "/x?after=c3" });
    expect(s.asked).toEqual(["c3"]);
    expect(rowOf(tree)).toBeUndefined();
    expect(live()).toEqual([]);
    for (const w of Watch.made) w.report([{ isIntersecting: true }]);
    await landed();
    expect(s.asked).toEqual(["c3"]);
  });

  it("after a failure nothing is read by itself until «عرض المزيد» is pressed; the press reads, and its landing watches again", async () => {
    let down = true;
    const s = server(() => down);
    mount({ auto: true, load: s.load });
    live()[0].sees(true);
    await landed();
    let tree = draw({ auto: true, load: s.load });
    expect(all(tree, (e) => e.props.role === "alert")).toHaveLength(1);
    expect(live()).toEqual([]);
    expect(all(tree, (e) => e.type === AppLink)).toHaveLength(1);
    down = false;
    press(tree);
    await landed();
    expect(s.asked).toEqual(["c1", "c1"]);
    tree = draw({ auto: true, load: s.load });
    expect(listed(tree)).toContain("ROWS1");
    expect(live()).toHaveLength(1);
  });

  it("a sighting and a press at once read one page", async () => {
    const s = server();
    const tree = mount({ auto: true, load: s.load });
    live()[0].sees(true);
    press(tree);
    await landed();
    expect(s.asked).toEqual(["c1"]);
  });

  it("with no IntersectionObserver in the browser the list draws as before, and «عرض المزيد» reads", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const s = server();
    const tree = mount({ auto: true, load: s.load });
    expect(Watch.made).toEqual([]);
    press(tree);
    await landed();
    expect(s.asked).toEqual(["c1"]);
  });

  it("without `auto` the row is not handed to anyone and nothing watches: «عرض المزيد» alone, as every list had it", () => {
    const tree = draw({ load: server().load });
    expect(rowOf(tree).props.ref).toBeUndefined();
    expect(Watch.made).toEqual([]);
  });
});

// After a page did not come, the app's list footer offers «إعادة المحاولة» (list_footer.dart): `retryLabel` (V11, for E1k).
describe("AppendList's `retryLabel`: the control's words after a failure", () => {
  const RETRY = "إعادة المحاولة";
  const EVENT = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault: () => {} };
  /** The control (the link, or the button for a list with no page of its own) and its words. */
  const control = (tree: El, kind: "link" | "button") => all(tree, (e) => (kind === "link" ? e.type === AppLink : e.type === "button"))[0];
  const said = (tree: El, kind: "link" | "button") => (control(tree, kind).props.children as unknown[])[0];

  for (const kind of ["link", "button"] as const) {
    // A list with no page of its own to link to: no href at first, and none with any page after.
    const base = kind === "link" ? {} : { initialHref: null };
    const pages = (s: ReturnType<typeof server>) =>
      kind === "link" ? s : { ...s, load: async (c: string) => ({ ...(await s.load(c)), href: null }) };
    it(`${kind}: «عرض المزيد» before; «${RETRY}» once a page failed; «عرض المزيد» again once the retry landed`, async () => {
      let down = true;
      const s = pages(server(() => down));
      let tree = draw({ ...base, load: s.load, retryLabel: RETRY });
      expect(said(tree, kind)).toBe("عرض المزيد");
      (control(tree, kind).props.onClick as (e: unknown) => void)(EVENT);
      await landed();
      tree = draw({ ...base, load: s.load, retryLabel: RETRY });
      expect(all(tree, (e) => e.props.role === "alert")).toHaveLength(1);
      expect(said(tree, kind)).toBe(RETRY);
      down = false;
      (control(tree, kind).props.onClick as (e: unknown) => void)(EVENT);
      await landed();
      tree = draw({ ...base, load: s.load, retryLabel: RETRY });
      expect(listed(tree)).toContain("ROWS1");
      expect(said(tree, kind)).toBe("عرض المزيد");
    });

    it(`${kind}: with no retryLabel a failure keeps the label, as every list had it`, async () => {
      const s = pages(server(() => true));
      let tree = draw({ ...base, load: s.load, label: "المزيد" });
      (control(tree, kind).props.onClick as (e: unknown) => void)(EVENT);
      await landed();
      tree = draw({ ...base, load: s.load, label: "المزيد" });
      expect(all(tree, (e) => e.props.role === "alert")).toHaveLength(1);
      expect(said(tree, kind)).toBe("المزيد");
    });
  }
});
