// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNERSHIP HOLD ENDS BY ITSELF (the app's c680d72b9 / d3f8016a9, own_hold.dart: `kOwnHoldFor`, `OwnHold`; points A and B of the
// delta review of 23 Nov 2026; pathwalk item 19). What makes no sense on one's own item (the heart, the report menu, a
// moderator's «إخفاء المحتوى»; on a project the bookmark and the takedown; NOT «مراسلة», a buyer's main action, which draws at once) is not drawn while the owner-only read has not answered,
// but for 3 s at most: after it the page draws as for a stranger's, so a dead or hanging network never leaves a stranger's advert
// without its heart for the client's own 20 s, and a LATE «it is yours» hides it all again. Nobody signed in never starts it. Held
// by the clock: HiddenFromOwner is run for real, hooks and all, by a tiny renderer (a state keeps its value, an effect runs when its
// dependencies change and is cleaned up before it runs again or when the page goes), with the owner-only read stood in and the
// timers faked, and asked what it draws at each second.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";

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
import { OWN_HOLD_MS, startOwnHold, type Owned } from "@/lib/models/ownAdvert";

const OWNED: Owned = { propertyId: "01890a5d-ac96-774b-bcce-b302099e0001" };
const KID = "the heart";
const pending: Array<() => void> = [];

let owned: Owned | null = OWNED;
let waits: boolean | undefined = true;
let out: unknown = null;

/** One render of what the page drew: HiddenFromOwner, then its asking half (the element it hands the item to), then its effects. */
function render(): void {
  rt.s = 0;
  rt.e = 0;
  const top = HiddenFromOwner({ owned, waits, children: KID }) as ReactElement<Record<string, unknown>>;
  out = isValidElement(top) && typeof top.type === "function" ? (top.type as (p: unknown) => ReactNode)(top.props) : top;
  while (pending.length) pending.shift()!();
}
/** The page's own state changes redraw it, as React's would, once the effects of the render before have run. */
let drawing = false;
rt.rerender = () => {
  if (drawing) return;
  drawing = true;
  try { render(); } finally { drawing = false; }
};
/** Gone from the page: every effect's stop runs. */
function leave(): void {
  for (const e of rt.effects) e?.cleanup?.();
  rt.effects = [];
}
/** Whether the item is drawn now (and not nothing). */
const drawn = (): boolean => {
  if (out === null) return false;
  return isValidElement(out) ? (out as ReactElement<{ children?: unknown }>).props.children === KID : out === KID;
};
const mine = { ok: true, status: 200, data: null };
const notMine = { ok: false, status: 404, error: { code: "not_found" } };
const answer = async (r: unknown) => {
  rt.asks.at(-1)!.resolve(r);
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
  rt.slots = [];
  rt.effects = [];
  rt.asks = [];
  rt.marked = true;
  pending.length = 0;
  owned = OWNED;
  waits = true;
  out = null;
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the first frame, before any answer", () => {
  it("claims nothing: the answer's state starts as «no answer» (null), not «not his», and the hold's as running (false), whichever owner-only read it is", () => {
    // The component's OWN start state, in a real render (the renderer keeps what `useState` was given): a start of `false` would
    // draw the heart and the takedown of one's own item for the moment before the answer, the flash the app's `ownHeld` exists to
    // prevent (the review of the hG range, S2: the old line was `useState(false)`).
    for (const read of [{ propertyId: "p1" }, { listingId: "l1" }, { adId: "a1" }, { requestId: "r1" }] as const) {
      rt.slots = [];
      rt.effects = [];
      rt.asks = [];
      pending.length = 0;
      owned = read;
      render();
      const why = Object.keys(read)[0];
      expect(rt.slots[0], `${why}: the answer`).toBeNull();
      expect(rt.slots[1], `${why}: the hold is not over`).toBe(false);
      expect(drawn(), `${why}: what waits is not drawn`).toBe(false);
      leave();
    }
  });

  it("what does not wait is drawn in the first frame (its owner loses it on the answer)", () => {
    waits = false;
    render();
    expect(rt.slots[0]).toBeNull();
    expect(drawn()).toBe(true);
  });
});

describe("the hold's clock", () => {
  it("is the app's 3 s, once, and its stop prevents it", () => {
    expect(OWN_HOLD_MS).toBe(3000);
    const over = vi.fn();
    const stop = startOwnHold(over);
    vi.advanceTimersByTime(OWN_HOLD_MS - 1);
    expect(over).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(over).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(over).toHaveBeenCalledTimes(1);
    const stopped = vi.fn();
    startOwnHold(stopped)();
    vi.advanceTimersByTime(60_000);
    expect(stopped).not.toHaveBeenCalled();
    stop();
  });
});

describe("a signed-in visitor, what waits, the server silent (a dead or hanging network)", () => {
  it("is held back for 3 s and drawn as for a stranger's after, and a late «yes» takes it away again", async () => {
    render();
    expect(rt.asks).toHaveLength(1);
    expect(drawn(), "at once").toBe(false);
    await vi.advanceTimersByTimeAsync(OWN_HOLD_MS - 1);
    expect(drawn(), "one tick before the hold runs out").toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(drawn(), "the hold has run out").toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(drawn(), "and stays so while the server is silent").toBe(true);
    await answer(mine);
    expect(drawn(), "the server later says it is his").toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(drawn()).toBe(false);
  });

  it("a late «no» changes nothing: it stays drawn", async () => {
    render();
    await vi.advanceTimersByTimeAsync(OWN_HOLD_MS);
    expect(drawn()).toBe(true);
    await answer(notMine);
    expect(drawn()).toBe(true);
  });
});

describe("a signed-in visitor, what waits, the server answers inside the hold", () => {
  it("«no» draws it at once, and the clock stops", async () => {
    render();
    await vi.advanceTimersByTimeAsync(1000);
    expect(drawn()).toBe(false);
    await answer(notMine);
    expect(drawn(), "the answer, not the clock").toBe(true);
    expect(vi.getTimerCount(), "the answer is the app's releaseOwnHold: the timer is cancelled").toBe(0);
  });

  it("«yes» keeps it away for good, and the clock stops", async () => {
    render();
    await vi.advanceTimersByTimeAsync(1000);
    await answer(mine);
    expect(drawn()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(drawn(), "the silence after an answer never draws it").toBe(false);
  });

  it("an answer that says nothing (a refusal, a lapsed sign-in) is «not his»", async () => {
    render();
    await answer({ ok: false, status: 401, error: { code: "unauthenticated" } });
    expect(drawn()).toBe(true);
  });
});

describe("where there is nothing to hold", () => {
  it("nobody signed in is nobody's owner: drawn at once, nothing asked, no clock started", async () => {
    rt.marked = false;
    render();
    expect(drawn()).toBe(true);
    expect(rt.asks).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("what does not wait (a profile's contact) is drawn from the first moment and starts no clock", async () => {
    waits = false;
    render();
    expect(drawn()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await answer(mine);
    expect(drawn(), "its owner loses it on the answer").toBe(false);
  });

  it("a page with nothing to ask about (a Firebase build, no id) draws it, asks nothing, starts no clock", () => {
    owned = null;
    render();
    expect(drawn()).toBe(true);
    expect(rt.asks).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("the page going away takes the clock with it", async () => {
    render();
    expect(vi.getTimerCount()).toBe(1);
    leave();
    expect(vi.getTimerCount()).toBe(0);
  });
});
