// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACTOR HEARTS' LINE OF SENDS, AS THE APP'S IS (round 18, batch I, round 2: the Opus review of round 1, B1, S1, S2, S3). The line of sends
// (`inOrder`) made a press wait for the one before it, which the app does too (`SavedIdStore._enqueue`); it did not carry the rest of what the app does with
// that line, and four things were wrong with it:
//   B1  a READ of the list went out while a press was still waiting, was answered first, and drew the heart as it was before the press (the app's
//       `syncFromServer` awaits `_sending` before `fetchSaved`);
//   S1  a send that never answered held every later press, and then the read: the app's client times out at twenty seconds and keeps the mark;
//   S2  the order of the marks and the presses laid over a read had no test;
//   S3  a press waiting in the line was sent as whoever was signed in when its turn came (the app drops a send whose list changed hands, `_generation`).
// Held with the real stores against a server whose answers are held, never given, or refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readMarks, writeMarks } from "@/lib/savedPending";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const X = "2d8b3c74-8e30-4c79-9c20-4b5c6d7e8f90";
const Y = "3e9c4d85-9f41-4d8a-8d31-5c6d7e8f90a1";
const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const OTHER = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a";
const KEY = "savedContractors.api";
const SRC = join(__dirname, "..", "..");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};
const name = (id: string) => ({ [A]: "A", [B]: "B", [X]: "X", [Y]: "Y" })[id] ?? id;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the app's lines (the Dart this holds the site to)", () => {
  const store = dart("logic/favourites/saved_contractors.dart");
  const client = dart("data/api/api_client.dart");

  it("a read of the list waits for the line as it stands, and what was pressed after it began is protected", () => {
    expect(store).toContain("    final int since = _edits;\n    final Future<void>? sending = _sending;\n    if (sending != null) await sending;\n    if (generation != _generation) return;");
    expect(store).toContain("_pending[id] != false && (_editedAt[id] ?? 0) <= since));");
  });

  it("a send that does not answer in twenty seconds is a failed send (`ApiException(0, 'network')`), whose mark is kept", async () => {
    expect(client).toContain("this.timeout = const Duration(seconds: 20),");
    expect(client).toContain("        return await issue(headers).timeout(timeout);\n      } catch (_) {\n        throw const ApiException(0, 'network');\n      }");
    expect(dart("logic/favourites/saved_contractors.dart")).toContain("debugPrint('SavedIdStore mirror failed: $e');\n      debugPrintStack(stackTrace: s);\n      return;\n    }");
    const { SEND_TIMEOUT_MS } = await import("@/lib/savedPending");
    expect(SEND_TIMEOUT_MS).toBe(20_000);
  });

  it("a send whose list changed hands is dropped", () => {
    expect(store).toContain("if (generation != _generation || saving == null) return;");
    expect(store).toContain("    _generation++;\n    _sending = null;\n    _owner = owner;");
    expect(store).toContain("  void clearInMemory() {\n    _generation++;\n    _sending = null;");
  });
});

/**
 * A signed-in browser, its storage, and a server per account (`who.now` is whose cookies a request goes out under). Each answer is let go at once, or
 * `hold`: held until `release` (and applied then), `never`: never given, `fail`: a 500; the first read of the list may be held (`holdRead`).
 */
function world(opts: { hold?: string[]; never?: string[]; fail?: string[]; holdRead?: boolean; meNever?: boolean } = {}) {
  const calls: string[] = [];
  const sent: string[] = [];
  const who = { now: "A" as "A" | "B" };
  const lists: Record<string, Set<string>> = { A: new Set(), B: new Set() };
  const accountOf = { A: ME, B: OTHER };
  const gates = new Map<string, () => void>();
  const read = { holdRead: !!opts.holdRead, release: () => {} };
  const handlers: Record<string, Array<(e: unknown) => void>> = {};
  const target = {
    addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
    removeEventListener: () => {},
  };
  const data = new Map<string, string>();
  const storage = {
    get length() { return data.size; },
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as unknown as Storage;
  vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", ...target });
  vi.stubGlobal("window", { localStorage: storage, ...target });
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input).replace(/^\/api\/v1/, "");
    const method = init?.method ?? "GET";
    const call = `${method} ${url}`;
    calls.push(call);
    sent.push(`${call} as ${who.now}`);
    const as = who.now;
    const json = (status: number, body?: unknown) =>
      new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/me") {
      if (opts.meNever) await new Promise(() => {});
      return json(200, { id: accountOf[as] });
    }
    if (url === "/me/saved/contractor") {
      if (read.holdRead) await new Promise<void>((r) => { read.release = r; });
      return json(200, { ids: [...lists[as]] });
    }
    const id = decodeURIComponent(url.split("/").pop() ?? "");
    if (opts.never?.includes(call)) await new Promise(() => {});
    if (opts.fail?.includes(call)) return json(500, { error: { code: "internal" } });
    if (opts.hold?.includes(call)) {
      await new Promise<void>((r) => gates.set(call, r));
      // A held send that is let go may be refused (a server that failed meanwhile).
      if (refuse.held) return json(500, { error: { code: "internal" } });
    }
    if (method === "PUT") lists[as].add(id);
    if (method === "DELETE") lists[as].delete(id);
    return json(204);
  });
  const writes = () => calls.filter((c) => c.startsWith("PUT ") || c.startsWith("DELETE ")).map((c) => c.replace(/\/[0-9a-f-]{36}$/, (m) => `/${name(m.slice(1))}`));
  const refuse = { held: false };
  const listReads = () => calls.filter((c) => c === "GET /me/saved/contractor").length;
  return {
    calls, sent, who, lists, storage, writes, listReads, read, refuse,
    release: (call: string) => gates.get(call)?.(),
    shownAgain: () => (handlers["visibilitychange"] ?? []).forEach((h) => h({})),
  };
}
type World = ReturnType<typeof world>;

/** The page as the heart draws it, with the live stores and a watch the test can fire (the page shown again). With `own: false` the store is the
 *  module's own, as the hearts draw it (`signedInContractors()`, no deps handed), and the page is shown again through the document's own event. */
async function page(w?: World, own = true) {
  const m = await import("@/components/contractors/savedContractors");
  const p = await import("@/lib/savedPending");
  const { savedIds } = await import("@/lib/api/saved");
  let shown: () => void = () => {};
  const ids = own
    ? m.signedInContractors({
      resend: () => p.resendMarks(KEY, (id, on) => m.sendRaw(id, on)),
      line: () => p.lineEnd(KEY),
      marksNow: () => p.currentMarks(KEY, p.knownFirst(() => m.viewerAccount.snapshot())),
      read: () => savedIds("contractor"),
      watch: (again) => { shown = again; return () => {}; },
    })
    : m.signedInContractors();
  if (!own) shown = () => w!.shownAgain();
  const stops = [ids.subscribe(() => {}), m.viewerAccount.subscribe(() => {})];
  const said: string[] = [];
  const press = (id: string, on: boolean) =>
    m.pressHeart(id, on, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: (o) => said.push(`${name(id)} ${o}`) });
  const has = (id: string) => ids.snapshot()?.has(id) ?? null;
  return { m, p, ids, press, said, has, shown: () => shown(), leave: () => stops.forEach((s) => s()) };
}

describe("B1: a read of the list waits for the presses already in the line, as the app's does", () => {
  const putA = `PUT /me/saved/contractor/${A}`;

  it("two presses, then the page shown again, then the first answers: both hearts are saved, and the read went out after both were on the server", async () => {
    const w = world({ hold: [putA] });
    const { press, said, has, shown, leave } = await page();
    await settle();
    expect(w.listReads(), "the page's own read").toBe(1);
    const a = press(A, true);
    await settle();
    const b = press(B, true);
    await settle();
    shown();
    await settle();
    expect([has(A), has(B), w.listReads(), w.writes()], "meanwhile: both hearts as pressed, no second read yet, only the first save out").toEqual([true, true, 1, ["PUT /me/saved/contractor/A"]]);
    w.release(putA);
    await a;
    await b;
    await settle();
    expect([has(A), has(B)], "both hearts saved: B's is not drawn as it was before it was pressed").toEqual([true, true]);
    expect([...w.lists.A].map(name).sort()).toEqual(["A", "B"]);
    expect(said).toEqual(["A true", "B true"]);
    expect(w.calls.filter((c) => c !== "GET /me").map((c) => c.replace(A, "A").replace(B, "B")))
      .toEqual(["GET /me/saved/contractor", "PUT /me/saved/contractor/A", "PUT /me/saved/contractor/B", "GET /me/saved/contractor"]);
    leave();
  });

  it("the page's own stores, as the hearts draw them (no deps handed), wait the same: the wiring is the production's", async () => {
    const w = world({ hold: [putA] });
    const { press, has, shown, leave } = await page(w, false);
    await settle();
    const a = press(A, true);
    await settle();
    const b = press(B, true);
    await settle();
    shown();
    await settle();
    expect([has(A), has(B), w.listReads()], "the second read has not gone out").toEqual([true, true, 1]);
    w.release(putA);
    await a;
    await b;
    await settle();
    expect([has(A), has(B), w.listReads()]).toEqual([true, true, 2]);
    leave();
  });

  it("one press, the page shown again while it is out: a save ends saved and an unsave ends unsaved, the server and the heart agreeing", async () => {
    const delB = `DELETE /me/saved/contractor/${B}`;
    const w = world({ hold: [putA, delB] });
    w.lists.A.add(B);
    const { press, has, shown, leave } = await page();
    await settle();
    const save = press(A, true);
    await settle();
    shown();
    await settle();
    w.release(putA);
    await save;
    await settle();
    expect([has(A), w.lists.A.has(A)], "a save").toEqual([true, true]);
    const unsave = press(B, false);
    await settle();
    shown();
    await settle();
    w.release(delB);
    await unsave;
    await settle();
    expect([has(B), w.lists.A.has(B)], "an unsave").toEqual([false, false]);
    leave();
  });
});

describe("S1: each send is bounded at the app's twenty seconds, and a late send is a refused one", () => {
  const putA = `PUT /me/saved/contractor/${A}`;
  const putB = `PUT /me/saved/contractor/${B}`;
  const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("a send that never answers does not hold the press behind it: after twenty seconds it is refused and kept, its word is said, and the next press is sent and its word said", async () => {
    vi.useFakeTimers();
    const w = world({ never: [putA] });
    const { press, said, has, leave } = await page();
    await tick(0);
    const a = press(A, true);
    await tick(0);
    const b = press(B, true);
    await tick(0);
    expect([w.writes(), said], "A is out and never answers; B waits").toEqual([["PUT /me/saved/contractor/A"], []]);
    await tick(19_999);
    expect(w.writes()).toEqual(["PUT /me/saved/contractor/A"]);
    await tick(1);
    expect(await a, "A: refused").toBe("refused");
    await b;
    await tick(0);
    expect(w.writes(), "B is sent after A's bound").toEqual(["PUT /me/saved/contractor/A", "PUT /me/saved/contractor/B"]);
    expect(said, "each press's word, in the order pressed").toEqual(["A true", "B true"]);
    expect(readMarks(w.storage, KEY, ME), "A is kept, to be sent again").toEqual({ [A]: true });
    expect([has(A), has(B), w.lists.A.has(B)]).toEqual([true, true, true]);
    leave();
  });

  it("a read waits for a send that never answers for its twenty seconds, and then asks", async () => {
    vi.useFakeTimers();
    const w = world({ never: [putA] });
    const { press, shown, leave } = await page();
    await tick(0);
    void press(A, true);
    await tick(0);
    shown();
    await tick(19_999);
    expect(w.listReads(), "still waiting for the send").toBe(1);
    await tick(1);
    await tick(0);
    expect(w.listReads(), "its bound is up: the read goes out").toBe(2);
    leave();
  });

  it("the asking of whose press it is is bounded too: a stalled network cannot hold the line there either", async () => {
    vi.useFakeTimers();
    // A page that knows no account (the viewer's read never answers), and a press that is refused: its mark needs an account to be kept under.
    const w = world({ fail: [putA], meNever: true });
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors({ read: async () => ({ ok: true, status: 200, data: { ids: [] } }), watch: () => () => {} });
    const off = ids.subscribe(() => {});
    await tick(0);
    const said: string[] = [];
    const press = (id: string) => m.pressHeart(id, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => said.push(name(id)) });
    const a = press(A);
    await tick(0);
    const b = press(B);
    await tick(0);
    expect(w.writes(), "A was refused and asks whose it is: B waits").toEqual(["PUT /me/saved/contractor/A"]);
    await tick(19_999);
    expect(w.writes()).toEqual(["PUT /me/saved/contractor/A"]);
    await tick(1);
    await a;
    await b;
    await tick(0);
    expect(w.writes(), "no account could be learned: nothing is kept, and the line moves on").toEqual(["PUT /me/saved/contractor/A", "PUT /me/saved/contractor/B"]);
    expect(readMarks(w.storage, KEY, ME)).toEqual({});
    expect(said).toEqual(["A", "B"]);
    off();
  });
});

describe("R2-B1: the marks are laid over the answer as they stand when it comes (the review of round 2)", () => {
  // A press whose send times out while a read waits for the line keeps its mark only AFTER the resend handed its own marks over, and it was made before
  // the read began (so it is not in `pressed`). The app checks `_pending` when the answer comes; the site laid the marks it had been handed.
  for (const on of [true, false]) {
    for (const own of [true, false]) {
      it(`${on ? "a save" : "an unsave"} that never answers, the page shown again while it waits, twenty seconds, the read answers: the heart is as pressed, its mark kept and its word said (${own ? "explicit deps" : "the production stores"})`, async () => {
        vi.useFakeTimers();
        const call = `${on ? "PUT" : "DELETE"} /me/saved/contractor/${A}`;
        const w = world({ never: [call] });
        if (!on) w.lists.A.add(A);
        const { press, said, has, shown, leave } = await page(w, own);
        await vi.advanceTimersByTimeAsync(0);
        const out = press(A, on);
        await vi.advanceTimersByTimeAsync(0);
        shown();
        await vi.advanceTimersByTimeAsync(0);
        expect(w.listReads(), "the read is waiting for the send").toBe(1);
        await vi.advanceTimersByTimeAsync(20_000);
        expect(await out).toBe("refused");
        await vi.advanceTimersByTimeAsync(10);
        expect(w.listReads(), "the read has answered").toBe(2);
        expect([has(A), w.lists.A.has(A)], "the heart as pressed; the server never got it").toEqual([on, !on]);
        expect(readMarks(w.storage, KEY, ME), "kept, to be sent at the next read").toEqual({ [A]: on });
        expect(said).toEqual([`A ${on}`]);
        leave();
      });
    }
  }

  it("CONTROL: a press the server TOOK meanwhile needs no mark: the heart is as pressed and nothing is kept", async () => {
    vi.useFakeTimers();
    const call = `PUT /me/saved/contractor/${A}`;
    const w = world({ hold: [call] });
    const { press, has, shown, leave } = await page(w, false);
    await vi.advanceTimersByTimeAsync(0);
    const out = press(A, true);
    await vi.advanceTimersByTimeAsync(0);
    shown();
    await vi.advanceTimersByTimeAsync(0);
    w.release(call);
    await out;
    await vi.advanceTimersByTimeAsync(10);
    expect([has(A), w.lists.A.has(A), readMarks(w.storage, KEY, ME)]).toEqual([true, true, {}]);
    leave();
  });
});

describe("R2-B1, the edges of laying the marks when the answer comes", () => {
  it("an answer that comes after the sign-in changed hands is not drawn: the next account's page is not given the last one's list", async () => {
    const m = await import("@/components/contractors/savedContractors");
    const { signInChangedHands } = await import("@/lib/auth/signedInMark");
    let answer!: (ids: string[]) => void;
    const store = m.signedInContractors({
      read: () => new Promise((r) => { answer = (ids) => r({ ok: true, status: 200, data: { ids } }); }),
      watch: () => () => {},
    });
    const off = store.subscribe(() => {});
    await settle();
    signInChangedHands();
    answer([A]);
    await settle();
    expect(store.snapshot(), "the answer was for the last sign-in: nothing is drawn from it").toBeNull();
    off();
  });

  it("the marks are asked for only where this browser holds some: no mark, no account asked; a mark, the page's own account, with no request when the page holds it", async () => {
    const p = await import("@/lib/savedPending");
    const data = new Map<string, string>();
    const store = {
      get length() { return data.size; },
      getItem: (k: string) => data.get(k) ?? null,
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (k: string) => void data.delete(k),
      setItem: (k: string, v: string) => void data.set(k, v),
    } as unknown as Storage;
    let asked = 0;
    const deps = { store, account: async () => (asked++, ME) };
    expect(await p.currentMarks(KEY, deps), "none held").toEqual({});
    expect(asked, "and nobody asked").toBe(0);
    p.writeMarks(store, KEY, ME, { [A]: true });
    p.writeMarks(store, KEY, OTHER, { [B]: false });
    expect(await p.currentMarks(KEY, deps), "this account's, not another's").toEqual({ [A]: true });
    expect(asked).toBe(1);
    expect(await p.currentMarks(KEY, p.knownFirst(() => ME, deps)), "the page's own account: no request").toEqual({ [A]: true });
    expect(asked).toBe(1);
    expect(await p.currentMarks(KEY, { store: null, account: async () => ME }), "no storage").toEqual({});
    expect(await p.currentMarks(KEY, { store, account: async () => null }), "no account").toEqual({});
  });
});

describe("S2: a press made while the read is out wins over an older mark the resend returned", () => {
  it("a kept save of A refused again at the resend, then the visitor unsaves A during the read and the server takes it: the heart shows A not saved", async () => {
    const putA = `PUT /me/saved/contractor/${A}`;
    const w = world({ fail: [putA], holdRead: true });
    writeMarks(w.storage, KEY, ME, { [A]: true });
    const { press, has, leave } = await page();
    await settle();
    expect(readMarks(w.storage, KEY, ME), "the resend was refused: the mark is still held").toEqual({ [A]: true });
    expect(w.listReads(), "the read is out").toBe(1);
    // The visitor takes the heart off while the read is out; the server takes the unsave and drops the older mark.
    const out = press(A, false);
    await settle();
    expect(readMarks(w.storage, KEY, ME)).toEqual({});
    w.read.holdRead = false;
    w.read.release();
    await out;
    await settle();
    expect([has(A), w.lists.A.has(A)], "the read's answer holds nothing of A, and the older mark is not laid over the press").toEqual([false, false]);
    leave();
  });
});

describe("S2, the order itself: the press made after the read began is laid LAST, over a mark still held", () => {
  it("a kept save of A refused again, the visitor unsaves A while the read is out, and the unsave is still out when the read answers: the old mark says «save», the press says «unsave», and the heart shows the press", async () => {
    const putA = `PUT /me/saved/contractor/${A}`;
    const delA = `DELETE /me/saved/contractor/${A}`;
    const w = world({ fail: [putA], hold: [delA], holdRead: true });
    writeMarks(w.storage, KEY, ME, { [A]: true });
    const { press, has, leave } = await page(w, false);
    await settle();
    expect(w.listReads(), "the read is out").toBe(1);
    const out = press(A, false);
    await settle();
    expect(readMarks(w.storage, KEY, ME), "the unsave is still out: the old mark is still held").toEqual({ [A]: true });
    w.read.holdRead = false;
    w.read.release();
    await settle();
    expect(has(A), "the later press wins over the older mark").toBe(false);
    w.release(delA);
    await out;
    leave();
  });
});

describe("S3: a press waiting in the line is never sent as the next account", () => {
  const putX = `PUT /me/saved/contractor/${X}`;

  it("A presses X (out) and Y (waiting), signs out, B signs in on the same tab: Y is not sent as B, and B's list gains nothing", async () => {
    const w = world({ hold: [putX] });
    const { press, said, leave } = await page();
    await settle();
    const x = press(X, true);
    await settle();
    const y = press(Y, true);
    await settle();
    // «خروج» (the person's own leaving), then B signs in on the same tab.
    const { forgetOnSignOut } = await import("@/lib/auth/forgetOnSignOut");
    await forgetOnSignOut();
    w.who.now = "B";
    const { signInHands } = await import("@/lib/auth/signedInMark");
    const hands = signInHands();
    w.release(putX);
    await x;
    expect(await y, "Y: nothing was sent for it").toBe("dropped");
    await settle();
    expect(w.sent.filter((c) => c.startsWith("PUT ")).map((c) => c.replace(X, "X").replace(Y, "Y")), "X went out as A; Y never went out").toEqual(["PUT /me/saved/contractor/X as A"]);
    expect([[...w.lists.A].map(name), [...w.lists.B]], "A's list holds X, B's holds nothing").toEqual([["X"], []]);
    expect(said, "no word is said for a press that is dropped").toEqual(["X true"]);
    expect(signInHands()).toBe(hands);
    leave();
  });

  it("a press that was out when the person left and is refused keeps no mark under whoever signs in next, and says nothing", async () => {
    const w = world({ hold: [putX] });
    const { press, said, leave, m } = await page();
    await settle();
    // X's send is held, and refused once it is let go.
    const x = press(X, true);
    await settle();
    const { forgetOnSignOut } = await import("@/lib/auth/forgetOnSignOut");
    await forgetOnSignOut();
    w.who.now = "B";
    w.refuse.held = true;
    w.release(putX);
    expect(await x).toBe("dropped");
    await settle();
    expect(readMarks(w.storage, KEY, ME), "nothing kept for A after the person left").toEqual({});
    expect(readMarks(w.storage, KEY, OTHER), "nor for B").toEqual({});
    expect(said).toEqual([]);
    expect(typeof m.sendContractor).toBe("function");
    leave();
  });

  it("what a resend still has to send is not sent as the next account either", async () => {
    const putA = `PUT /me/saved/contractor/${A}`;
    const w = world({ hold: [putA] });
    writeMarks(w.storage, KEY, ME, { [A]: true, [B]: true });
    const { leave } = await page();
    await settle();
    expect(w.writes()).toEqual(["PUT /me/saved/contractor/A"]);
    // Another account signs in on this tab while the first mark is out (the marks stay: this is no sign-out of the person).
    const { signInChangedHands } = await import("@/lib/auth/signedInMark");
    signInChangedHands();
    w.who.now = "B";
    w.release(putA);
    await settle();
    expect(w.sent.filter((c) => c.startsWith("PUT ")).map((c) => c.replace(A, "A").replace(B, "B")), "B's mark is not sent as the other account").toEqual(["PUT /me/saved/contractor/A as A"]);
    expect(readMarks(w.storage, KEY, ME), "A's marks stay for A's next sign-in").toEqual({ [A]: true, [B]: true });
    expect([...w.lists.B]).toEqual([]);
    leave();
  });
});

describe("whose sign-in a press is made under moves when the person leaves or another signs in", () => {
  const hands = async () => (await import("@/lib/auth/signedInMark")).signInHands();
  const answer = (body: unknown, status = 200) => ({
    fetcher: (async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as typeof fetch,
  });

  it("a sign-in moves it BEFORE its request goes out, not after the answer is read: the new session's cookies are set when the API answers, and a queued send that started in the gap would go out under them with the old count (the review's R2-L4)", async () => {
    const auth = await import("@/lib/api/auth");
    const seen: number[] = [];
    // The counter as it stands the moment the API is asked.
    const asked = (body: unknown, status = 200) => (async () => {
      seen.push(await hands());
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    const start = await hands();
    await auth.verifyCode("p", "1", asked({ accountId: "a-1", isNew: false }));
    await auth.verifyFirebase("t", asked({ accountId: "a-1", isNew: false }));
    await auth.register("t".repeat(40), "حساب", "customer", { terms: "terms-x", privacy: "privacy-x" }, asked({ accountId: "a-2" }));
    expect(seen, "each request already found the counter moved").toEqual([start + 1, start + 2, start + 3]);
    expect(await hands()).toBe(start + 3);
  });

  it("a try that does not sign in has moved it too (a wrong code, a refusal, a new number's ticket): what waited for the last account does not wait for the next; asking for a code is no sign-in", async () => {
    const auth = await import("@/lib/api/auth");
    const start = await hands();
    await auth.verifyCode("p", "1", answer({ error: { code: "wrong_code" } }, 400).fetcher);
    await auth.register("t", "n", "customer", { terms: "x", privacy: "y" }, answer({ error: { code: "conflict" } }, 409).fetcher);
    await auth.verifyCode("p", "1", answer({ isNew: true, signupToken: "t".repeat(40), signupValidUntil: "z" }).fetcher);
    expect(await hands()).toBe(start + 3);
    await auth.requestCode("+966500000001", answer({ expiresInSeconds: 300 }).fetcher);
    expect(await hands(), "A1 sends a code and signs nobody in").toBe(start + 3);
  });

  it("the person's own leaving moves it; a session the API ended does not (the same account signs in again and what it left is sent then)", async () => {
    const { forgetOnSignOut } = await import("@/lib/auth/forgetOnSignOut");
    const start = await hands();
    await forgetOnSignOut({ presses: false });
    expect(await hands()).toBe(start);
    await forgetOnSignOut();
    expect(await hands()).toBe(start + 1);
  });
});
