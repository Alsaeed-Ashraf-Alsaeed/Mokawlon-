// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE `GET /me` PER PAGE OF HEARTS, WHETHER OR NOT THIS BROWSER STILL HOLDS A GUEST LIST (round 16's review of batch H, L1; round 17; then the
// owner's ruling of 24 Nov 2026, «the user can't save anything unless they are signed in»). The guest list was never cleared after its
// hand-over (on purpose, as the app keeps the device's), so the hand-over asked the account BEFORE it looked at its «already handed» mark, on
// every page: three requests where two were due. The ruling took the guest list and its hand-over away (the app leaves a list a guest kept
// unread and hands none to the account), so the page is back to one for good, and a list still held here costs nothing and sends nothing.
// Held by value: the REAL stores with their default deps, a stubbed storage and a counting `fetch`, first draw and one return to the tab,
// with a guest list left in the browser (and its old hand-over's mark) and with none.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const G1 = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};
const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

/** A signed-in browser: its storage (with the guest list of `lingering`, already handed to ME), its tab, and a counting `fetch`. */
function world(lingering: boolean) {
  const calls: string[] = [];
  /** Every write the page sent: a hand-over would be a PUT or a POST on the account's behalf. */
  const writes: string[] = [];
  const handlers: Record<string, Array<(e: unknown) => void>> = {};
  const target = {
    addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
    removeEventListener: () => {},
  };
  const store = new Map<string, string>();
  if (lingering) {
    store.set("savedContractors.api", JSON.stringify([G1]));
    store.set(`savedContractors.api|${ME}`, JSON.stringify([G1]));
    store.set("savedRequests.api", JSON.stringify([G1]));
    store.set(`savedRequests.api|${ME}`, JSON.stringify([G1]));
  }
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", ...target });
  vi.stubGlobal("window", { localStorage, ...target });
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url.replace(/^\/api\/v1/, ""));
    if (init?.method && init.method !== "GET") writes.push(`${init.method} ${url.replace(/^\/api\/v1/, "")}`);
    const body = /\/me\/saved\//.test(url) ? { ids: [G1] } : url.endsWith("/me") ? { id: ME } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { calls, writes, store, tab: () => (handlers["visibilitychange"] ?? []).forEach((h) => h({})) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe.each([false, true])("a signed-in page of contractor hearts, a guest list held here: %s", (lingering) => {
  it("sends ONE GET /me and ONE list read on its first draw, and the same on one return to the tab", async () => {
    const w = world(lingering);
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const viewer = m.viewerAccountStore();
    // Two hearts mount (each subscribes to the page's one copy of the list and of the viewer, as `HeartLive` does).
    const stops = [ids.subscribe(() => {}), viewer.subscribe(() => {}), ids.subscribe(() => {}), viewer.subscribe(() => {})];
    await settle();
    expect(w.calls.filter((c) => c === "/me"), "the account is asked once, by the own-card check alone").toHaveLength(1);
    expect(w.calls.filter((c) => c === "/me/saved/contractor")).toHaveLength(1);
    expect([...(ids.snapshot() ?? [])]).toEqual([G1]);
    expect(viewer.snapshot()).toBe(ME);
    w.calls.length = 0;
    w.tab();
    await settle();
    expect(w.calls.filter((c) => c === "/me")).toHaveLength(1);
    expect(w.calls.filter((c) => c === "/me/saved/contractor")).toHaveLength(1);
    stops.forEach((s) => s());
  });
});

describe("a guest list left in this browser is neither read nor handed to the account", () => {
  it("a contractors' page with the old lists present sends no write, reads no `/me` for them, and leaves every old key as it was", async () => {
    const w = world(true);
    const before = JSON.stringify([...w.store.entries()]);
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const viewer = m.viewerAccountStore();
    const stops = [ids.subscribe(() => {}), viewer.subscribe(() => {})];
    await settle();
    w.tab();
    await settle();
    expect(w.writes, "nothing was handed to the account").toEqual([]);
    expect(JSON.stringify([...w.store.entries()]), "nothing was read into, written to or cleared from the browser").toBe(before);
    stops.forEach((s) => s());
  });

  it("and the module that did it is gone: no source imports a guest list's hand-over", () => {
    for (const gone of ["lib/guestSaved.ts", "components/me/GuestSavedHandover.tsx"]) {
      expect(() => site(gone), gone).toThrow();
    }
  });
});
