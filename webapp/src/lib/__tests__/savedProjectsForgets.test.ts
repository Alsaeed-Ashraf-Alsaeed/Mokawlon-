// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PAGE'S COPY OF THE SAVED PROJECTS IS FORGOTTEN WHEN THE PAGE'S LAST BOOKMARK IS GONE (round 17 batch S, review B1; round 3).
// `savedProjects` read the visitor's list only when its copy was `null` and never forgot it, so a copy read earlier in the tab (on the home or
// the board), or under the PREVIOUS account on a shared browser, lived across client navigations. «الطلبات المحفوظة» filters its rows by that
// copy (`DropRequestWhenUnsaved`), so a project bookmarked on its own page, or in the phone app, or by the other account's turn, was dropped:
// the page drew its title over nothing, not even the empty state. Held by value with the REAL store against a stubbed server (the review's
// probe): subscribe, unsubscribe, the server changes, subscribe again.
import { afterEach, describe, expect, it, vi } from "vitest";

const P = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const Q = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};

/** A signed-in browser and a server holding `projects`; each request recorded. */
function world(delayMs = 0) {
  const calls: string[] = [];
  const server = { projects: new Set<string>() };
  const handlers: Record<string, Array<(e: unknown) => void>> = {};
  const target = {
    addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
    removeEventListener: (t: string, h: (e: unknown) => void) => { handlers[t] = (handlers[t] ?? []).filter((x) => x !== h); },
  };
  const data = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k), key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", ...target });
  vi.stubGlobal("window", { localStorage, ...target });
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input).replace(/^\/api\/v1/, "");
    calls.push(url);
    // The server's answer is `delayMs` away: a page can be left while its read is still out.
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const body = url === "/me/saved/request" ? { ids: [...server.projects] } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { calls, server, listeners: () => Object.values(handlers).reduce((n, h) => n + h.length, 0) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function store() {
  const { savedProjects } = await import("@/components/requests/CardSaveButton");
  return savedProjects;
}

describe("the real project store forgets its copy with its last bookmark", () => {
  it("D-STALE: a list read on the board, then a project bookmarked elsewhere, then «الطلبات المحفوظة»: the page reads afresh and holds it", async () => {
    const w = world();
    const projects = await store();
    // The board: its cards' bookmarks subscribe, the list is read (P is not in it), the visitor goes to a project's page.
    const board = projects.subscribe(() => {});
    await settle();
    expect([...(projects.snapshot() ?? [])]).toEqual([]);
    expect(w.calls).toEqual(["/me/saved/request"]);
    board();
    // The project page's own bookmark saves P (another engine: this store is not told), as does the phone app.
    w.server.projects.add(P);
    // «الطلبات المحفوظة»: the page's rows and bookmarks subscribe to the same store.
    w.calls.length = 0;
    const page = projects.subscribe(() => {});
    expect(projects.snapshot(), "no stale copy to filter the page's rows by").toBeNull();
    await settle();
    expect(w.calls, "one read on mount").toEqual(["/me/saved/request"]);
    expect([...(projects.snapshot() ?? [])]).toEqual([P]);
    page();
  });

  it("D-ACCT: another account's list is never the next account's copy", async () => {
    const w = world();
    const projects = await store();
    w.server.projects.add(Q);
    const first = projects.subscribe(() => {});
    await settle();
    expect([...(projects.snapshot() ?? [])]).toEqual([Q]);
    first();
    // Sign-out and another account's sign-in: the server now answers THAT account's list.
    w.server.projects.clear();
    w.server.projects.add(P);
    const second = projects.subscribe(() => {});
    expect(projects.snapshot()).toBeNull();
    await settle();
    expect([...(projects.snapshot() ?? [])]).toEqual([P]);
    second();
  });

  it("while ANOTHER bookmark of the page still listens the copy stays: one read per page, however many cards", async () => {
    const w = world();
    w.server.projects.add(P);
    const projects = await store();
    const a = projects.subscribe(() => {});
    const b = projects.subscribe(() => {});
    await settle();
    expect(w.calls).toEqual(["/me/saved/request"]);
    a();
    expect([...(projects.snapshot() ?? [])], "one card left: the copy is still the page's").toEqual([P]);
    b();
    expect(projects.snapshot()).toBeNull();
    expect(w.calls).toHaveLength(1);
  });

  it("the page's last bookmark gone takes the tab's watch with it, and an answer that lands after is dropped, not drawn for the next page", async () => {
    const w = world();
    w.server.projects.add(P);
    const projects = await store();
    const off = projects.subscribe(() => {});
    expect(w.listeners(), "the one watch of the page").toBeGreaterThan(0);
    off(); // before the read answered
    expect(w.listeners(), "no watch outlives the page").toBe(0);
    await settle();
    expect(projects.snapshot(), "the late answer is not kept").toBeNull();
  });

  it("the visitor's own press is kept in the copy while the page lives (so every card of the project agrees), and goes with it", async () => {
    const w = world();
    const projects = await store();
    const off = projects.subscribe(() => {});
    await settle();
    projects.set(P, true);
    expect(projects.snapshot()?.has(P)).toBe(true);
    off();
    w.server.projects.clear();
    const again = projects.subscribe(() => {});
    await settle();
    expect(projects.snapshot()?.has(P), "the next page asks the server, not the last page's press").toBe(false);
    again();
  });

  it("a page left while its read is STILL OUT does not jam the store: the next page reads afresh and is told (round 3's R3-L1, the line `inflight = null`)", async () => {
    // Without it the left page's read stays as the store's `inflight`; its answer is dropped by the epoch and its `finally` returns before
    // clearing it, so every later page of the tab joins a settled promise: the store never reads again and every project bookmark stays
    // undrawn until a reload (the review's probe: next page calls=[GET], snapshot=null, listener told=0).
    const w = world(40);
    w.server.projects.add(P);
    const projects = await store();
    const board = projects.subscribe(() => {});
    await new Promise((r) => setTimeout(r, 5));
    board(); // the board is left while its saved-projects read is out
    let told = 0;
    const next = projects.subscribe(() => { told += 1; });
    await new Promise((r) => setTimeout(r, 200));
    expect(w.calls, "the next page asks for itself: a second read").toEqual(["/me/saved/request", "/me/saved/request"]);
    expect([...(projects.snapshot() ?? [])], "and holds the list").toEqual([P]);
    expect(told, "and its bookmarks are told").toBeGreaterThan(0);
    // And every later page of the tab.
    next();
    const later = projects.subscribe(() => {});
    await new Promise((r) => setTimeout(r, 200));
    expect(w.calls).toHaveLength(3);
    expect([...(projects.snapshot() ?? [])]).toEqual([P]);
    later();
  });
});
