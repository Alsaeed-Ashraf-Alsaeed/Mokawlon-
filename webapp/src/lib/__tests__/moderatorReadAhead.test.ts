// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A MODERATOR'S «إخفاء المحتوى» IS NOT BEHIND TWO ROUND TRIPS IN SERIES (the Opus review of the hG range, L3). On the four pages the
// button is held back with the heart until the owner-only read has said the item is not the visitor's (HiddenFromOwner `waits`),
// and it is mounted only then; asking B1 (`GET /me`, `isListedModerator`) from the button would start after that read. So
// `ModeratorRead` stands above the wrapper and asks B1 in the page's first commit, beside the owner-only read, and the button
// takes its answer from it: no read of its own, and none more than before for anyone who is not the item's owner. The app's
// `Moderators.drawsTab()` asks nothing (the app has the account already), so there is no Dart line to pin: the rule is the site's
// own. Held by value: the components run for real, hooks and all, by a tiny renderer (a state keeps its value, an effect runs after
// the render and is cleaned up when its dependencies change or the page goes), with the two reads stood in and answered by hand.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Effect = { deps: unknown[] | undefined; cleanup: (() => void) | void };
const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  effects: [] as Effect[],
  s: 0,
  e: 0,
  marked: true,
  /** What the nearest provider above says (the mini renderer sets it while it walks down). */
  ahead: undefined as unknown,
  rerender: () => {},
  asks: [] as { path: string; resolve: (r: unknown) => void }[],
}));
const queued: Array<() => void> = [];

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = rt.s++;
    if (!(k in rt.slots)) rt.slots[k] = initial;
    return [rt.slots[k], (v: unknown) => { rt.slots[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(rt.slots[k]) : v; rt.rerender(); }];
  },
  useEffect: (run: () => (() => void) | void, deps?: unknown[]) => {
    const k = rt.e++;
    const before = rt.effects[k];
    if (before && deps && before.deps && deps.length === before.deps.length && deps.every((d, i) => Object.is(d, before.deps![i]))) return;
    if (before?.cleanup) before.cleanup();
    rt.effects[k] = { deps, cleanup: undefined };
    queued.push(() => { rt.effects[k].cleanup = run(); });
  },
  useContext: () => rt.ahead,
  useSyncExternalStore: () => rt.marked,
}));
// The button now goes to the router after a takedown on the moderators' own pages (round 18, batch T, round 2); this reads no takedown, and the
// router's own hooks need the real React this file stands in.
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, replace() {}, push() {}, prefetch() {}, back() {} }) }));
vi.mock("@/lib/api/ownAdvert", async (original) => ({
  ...(await original<object>()),
  askIfMine: (o: Owned) => new Promise((resolve) => { rt.asks.push({ path: ownerReadPath(o), resolve }); }),
}));

import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { TAKEDOWN_COPY } from "@/lib/models/moderatorTakedown";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

const SRC = join(__dirname, "..", "..");
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const OWNED: Owned = { propertyId: ID };

type El = ReactElement<Record<string, unknown>>;
/** The tree a draw of `node` comes to: function components called in order (their hooks take the next slots), a provider handing
 *  its value to what is below it, and a fragment dissolved into its children. Host elements are kept. */
function expand(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(expand);
  if (!isValidElement(node)) return node;
  const el = node as El;
  if (typeof el.type === "function") return expand((el.type as (p: unknown) => ReactNode)(el.props));
  if (typeof el.type === "object" && el.type !== null && "value" in el.props) {
    const before = rt.ahead;
    rt.ahead = el.props.value;
    try { return expand(el.props.children); } finally { rt.ahead = before; }
  }
  if (typeof el.type === "symbol") return expand(el.props.children);
  return { ...el, props: { ...el.props, children: expand(el.props.children) } };
}
const textOf = (n: unknown): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(textOf).join("") : isValidElement(n) ? textOf((n as El).props.children) : "");

/** What the page of one wrapper draws: the reader of B1 above (when `read`), then the owner-only wrapper, then the button. */
let read = true;
let out: unknown = null;
function render(): void {
  rt.s = 0;
  rt.e = 0;
  rt.ahead = undefined;
  const takedown = ModeratorTakedown({ kind: "property", id: ID });
  const held = HiddenFromOwner({ owned: OWNED, waits: true, children: takedown });
  out = expand(read ? ModeratorRead({ children: held }) : held);
  while (queued.length) queued.shift()!();
}
let drawing = false;
rt.rerender = () => {
  if (drawing) return;
  drawing = true;
  try { render(); } finally { drawing = false; }
};
const settle = () => vi.advanceTimersByTimeAsync(0);
const answer = async (path: string, r: unknown) => {
  rt.asks.filter((a) => a.path === path).at(-1)!.resolve(r);
  await settle();
};
const buttonDrawn = (): boolean => textOf(out).includes(TAKEDOWN_COPY.button);
const paths = (): string[] => rt.asks.map((a) => a.path);

const moderator = { ok: true, status: 200, data: { isListedModerator: true, isModerator: false } };
const stranger = { ok: true, status: 200, data: { isListedModerator: false } };
const notMine = { ok: false, status: 404, error: { code: "not_found" } };
const mine = { ok: true, status: 200, data: null };
const OWNER_READ = ownerReadPath(OWNED);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
  rt.slots = [];
  rt.effects = [];
  rt.asks = [];
  rt.marked = true;
  rt.ahead = undefined;
  queued.length = 0;
  read = true;
  out = null;
});
afterEach(() => {
  for (const e of rt.effects) e?.cleanup?.();
  rt.effects = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("B1 is asked beside the owner-only read, not after it", () => {
  it("the page's first commit asks both, and the button is not drawn yet", () => {
    render();
    expect([...paths()].sort()).toEqual([OWNER_READ, "/me"].sort());
    expect(buttonDrawn()).toBe(false);
  });

  it("a moderator's button is drawn the moment the owner-only read says it is not his: no read after it", async () => {
    render();
    await answer("/me", moderator);
    expect(buttonDrawn(), "B1 alone does not draw it: the item may be his").toBe(false);
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn()).toBe(true);
    expect(paths(), "no second read of either").toHaveLength(2);
  });

  it("whichever read answers last, the button comes then and not after a further read", async () => {
    render();
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn(), "the owner read alone: B1 has not said").toBe(false);
    await answer("/me", moderator);
    expect(buttonDrawn()).toBe(true);
    expect(paths()).toHaveLength(2);
  });

  it("the three seconds' silence of the owner-only read draws it for a moderator, and still asks nothing more", async () => {
    render();
    await answer("/me", moderator);
    await vi.advanceTimersByTimeAsync(2999);
    expect(buttonDrawn()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(buttonDrawn()).toBe(true);
    expect(paths()).toHaveLength(2);
  });

  it("nobody else sees it: not a visitor who is no moderator, not the item's own owner, not a moderator who owns the item", async () => {
    render();
    await answer("/me", stranger);
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn(), "no moderator").toBe(false);
    leave();
    render();
    await answer("/me", moderator);
    await answer(OWNER_READ, mine);
    expect(buttonDrawn(), "a moderator's own item").toBe(false);
    leave();
    render();
    await answer("/me", { ok: false, status: 401, error: { code: "unauthenticated" } });
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn(), "a failed read of B1 is nobody").toBe(false);
  });

  it("a guest is asked nothing", () => {
    rt.marked = false;
    render();
    expect(paths()).toEqual([]);
    expect(buttonDrawn()).toBe(false);
  });

  it("a sign-out takes the answer with it: signed in again, B1 is asked afresh and says nothing of the last account until it answers", async () => {
    render();
    await answer("/me", moderator);
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn()).toBe(true);
    rt.marked = false;
    render();
    expect(buttonDrawn()).toBe(false);
    rt.marked = true;
    render();
    expect(paths().filter((p) => p === "/me"), "asked again for the new sign-in").toHaveLength(2);
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn(), "the earlier account's «yes» is gone").toBe(false);
    await answer("/me", stranger);
    expect(buttonDrawn()).toBe(false);
  });

  it("an answer of the earlier sign-in that lands after a new one began is dropped (only the latest account's counts)", async () => {
    render();
    const first = rt.asks.find((a) => a.path === "/me")!;
    rt.marked = false;
    render();
    rt.marked = true;
    render();
    first.resolve(moderator);
    await settle();
    await answer(OWNER_READ, notMine);
    expect(buttonDrawn(), "the dropped answer says nothing").toBe(false);
    await answer("/me", stranger);
    expect(buttonDrawn()).toBe(false);
  });
});

describe("where nothing stands above it, the button asks for itself", () => {
  it("the moderators' history rows (no ModeratorRead): one read of B1 by the button, and it draws on «yes»", async () => {
    rt.s = 0;
    rt.e = 0;
    rt.ahead = undefined;
    const draw = () => { rt.s = 0; rt.e = 0; out = expand(ModeratorTakedown({ kind: "property", id: ID })); while (queued.length) queued.shift()!(); };
    rt.rerender = () => draw();
    draw();
    expect(paths()).toEqual(["/me"]);
    expect(buttonDrawn()).toBe(false);
    await answer("/me", moderator);
    expect(buttonDrawn()).toBe(true);
    expect(paths()).toHaveLength(1);
    for (const e of rt.effects) e?.cleanup?.();
    rt.rerender = () => { if (!drawing) { drawing = true; try { render(); } finally { drawing = false; } } };
  });
});

/** Gone from the page: every effect's stop runs. */
function leave(): void {
  for (const e of rt.effects) e?.cleanup?.();
  rt.effects = [];
  rt.slots = [];
  rt.asks = [];
  queued.length = 0;
}

describe("the four pages stand the reader above the wrapper, and the history rows do not", () => {
  const page = (f: string) => readFileSync(join(SRC, "app", f), "utf8");
  const cases: [string, string, string, string][] = [
    ["properties/[id]/page.tsx", "{ propertyId: p.saveKey }", "property", "p.saveKey"],
    ["marketplace/[slug]/page.tsx", "{ listingId: l.advertKey }", "listing", "l.advertKey"],
    ["ads/[id]/page.tsx", "{ adId: ad.advertKey }", "ad", "ad.advertKey"],
    ["requests/[slug]/page.tsx", "{ requestId: request.quoteKey }", "request", "request.quoteKey"],
  ];
  for (const [f, owned, kind, id] of cases) {
    it(f, () => {
      const src = page(f);
      expect(src).toMatch(
        new RegExp(`<ModeratorRead>\\s*<HiddenFromOwner owned=\\{${owned.replace(/[{}.]/g, "\\$&")}\\} waits>\\s*<ModeratorTakedown kind="${kind}" id=\\{${id.replace(".", "\\.")}\\} />\\s*</HiddenFromOwner>\\s*</ModeratorRead>`),
      );
      expect(src.match(/<ModeratorTakedown /g), "one button on the page").toHaveLength(1);
      expect(src.match(/<ModeratorRead>/g), "one reader on the page").toHaveLength(1);
    });
  }

  it("the moderators' own history rows, and the advert's view they open, draw the button without it", () => {
    const rows = readFileSync(join(SRC, "components/admin/QueueHistory.tsx"), "utf8");
    expect(rows).toContain("{r.hide && (");
    expect(rows).toContain('<ModeratorTakedown kind={kind} id={r.id} after="refresh" />');
    expect(rows).not.toContain("ModeratorRead");
    const view = readFileSync(join(SRC, "components/admin/QueueAdvertView.tsx"), "utf8");
    expect(view).toContain("{sheet.hide && <div className=\"mt-1\"><ModeratorTakedown kind={kind} id={sheet.id} after={{ leave: back }} /></div>}");
    expect(view).not.toContain("ModeratorRead");
  });

  it("the reader asks B1 in an effect on the sign-in mark, and the button reads it from the context, asking for itself only where there is none", () => {
    const src = readFileSync(join(SRC, "components/ModeratorTakedown.tsx"), "utf8");
    expect(src).toContain("void askIfMine({ accountId: \"me\" }).then((r) => { if (live) setAnswer(drawsTakedown(r)); });");
    expect(src).toContain("<ModeratorAnswer.Provider value={marked ? answer : undefined}>{children}</ModeratorAnswer.Provider>");
    expect(src).toContain("const moderator = ahead === undefined ? asked : ahead === true;");
    expect(src).toContain("const alone = ahead === undefined;");
    expect(src).toContain("if (!alone) return;");
  });
});
