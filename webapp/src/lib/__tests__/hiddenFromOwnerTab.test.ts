// منصة مقاولون — HiddenFromOwner asks again when the tab comes back into view (PRE-2d, rev11's P-b on PRE-2): a sign-in
// or out in another tab is heard by no listener here, and the mark reads `1` for every account, so a buyer in a tab the
// publisher had signed out of stayed hidden from them until a reload. The read is stood in and the tab is a stand-in
// that dispatches what a browser does; what is under test is when it asks, and which answer it keeps.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = vi.hoisted(() => ({ asked: 0, pending: [] as ((r: unknown) => void)[] }));
vi.mock("@/lib/api/ownAdvert", () => ({
  askIfMine: () => {
    read.asked += 1;
    return new Promise((resolve) => read.pending.push(resolve));
  },
}));

import { askAndReadOnReturn, askNowAndOnReturn, subscribeHere } from "@/components/HiddenFromOwner";
import { isCustomersAnswer } from "@/lib/models/inviteToBid";
import { markMayHaveChanged } from "@/lib/auth/signedInMark";

const MINE = { ok: true, status: 200, data: {} };
const THEIRS = { ok: false, status: 404, error: { code: "not_found" } };
const ADVERT = { listingId: "01890a5d-ac96-774b-bcce-b302099e0001" };

/** A tab: its visibility, and the listeners a browser would call when it changes. */
function tab() {
  const listeners = new Set<() => void>();
  const t = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (type: string, f: () => void) => { if (type === "visibilitychange") listeners.add(f); },
    removeEventListener: (type: string, f: () => void) => { if (type === "visibilitychange") listeners.delete(f); },
    show: (state: DocumentVisibilityState) => { t.visibilityState = state; for (const f of [...listeners]) f(); },
    listeners,
  };
  return t;
}
const settle = () => new Promise((r) => setTimeout(r, 0));
function fresh() { read.asked = 0; read.pending = []; }

describe("asked now, and again each time the tab comes back into view", () => {
  it("asks once now; hiding the tab asks nothing, showing it asks again", async () => {
    fresh();
    const t = tab(), told: boolean[] = [];
    askNowAndOnReturn(ADVERT, (m) => told.push(m), t as never);
    expect(read.asked).toBe(1);
    read.pending[0](MINE); await settle();
    expect(told).toEqual([true]);
    t.show("hidden");
    expect(read.asked).toBe(1);
    // The publisher signed out in another tab and a buyer signed in: shown again on the answer.
    t.show("visible");
    expect(read.asked).toBe(2);
    read.pending[1](THEIRS); await settle();
    expect(told).toEqual([true, false]);
  });

  it("keeps only the latest answer: an earlier one landing after it is dropped", async () => {
    fresh();
    const t = tab(), told: boolean[] = [];
    askNowAndOnReturn(ADVERT, (m) => told.push(m), t as never);
    t.show("visible");
    expect(read.asked).toBe(2);
    read.pending[1](THEIRS); await settle();
    read.pending[0](MINE); await settle();
    expect(told).toEqual([false]);
  });

  it("stopped, it hears the tab no more and tells nothing still in flight", async () => {
    fresh();
    const t = tab(), told: boolean[] = [];
    const stop = askNowAndOnReturn(ADVERT, (m) => told.push(m), t as never);
    stop();
    expect(t.listeners.size).toBe(0);
    t.show("visible");
    expect(read.asked).toBe(1);
    read.pending[0](MINE); await settle();
    expect(told).toEqual([]);
  });
});

describe("the mark is read again on the same two signals", () => {
  it("this tab's mark events and the tab coming back into view; neither once unsubscribed", () => {
    const t = tab();
    let heard = 0;
    const off = subscribeHere(() => { heard += 1; }, t as never);
    markMayHaveChanged();
    t.show("visible");
    expect(heard).toBe(2);
    off();
    markMayHaveChanged();
    t.show("visible");
    expect(heard).toBe(2);
  });

  it("the component reads its mark through subscribeHere and asks through askNowAndOnReturn", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "HiddenFromOwner.tsx"), "utf8");
    expect(src).toContain("useSyncExternalStore(subscribeHere, () => holdsSignIn(document.cookie), () => false)");
    expect(src).toContain("useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);");
  });
});

// PARITY-INVITE: the invitation's gate asks the same way and reads the role from the same answer.
describe("the invitation reads the visitor's role from the same asking", () => {
  const ME = { accountId: "01890a5d-ac96-774b-bcce-b302099e0002" };
  it("a customer's answer draws it, a contractor's does not, and the tab's return asks again", async () => {
    fresh();
    const t = tab(), told: boolean[] = [];
    askAndReadOnReturn(ME, isCustomersAnswer, (v) => told.push(v), t as never);
    expect(read.asked).toBe(1);
    read.pending[0]({ ok: true, status: 200, data: { id: "x", role: "customer" } }); await settle();
    t.show("visible");
    read.pending[1]({ ok: true, status: 200, data: { id: "y", role: "contractor" } }); await settle();
    expect(told).toEqual([true, false]);
  });
});
