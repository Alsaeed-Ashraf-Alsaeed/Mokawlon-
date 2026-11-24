// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PRESS THE LIST HAS NOT TAKEN IS KEPT, SENT AGAIN, AND THE WORD IS ALWAYS SAID (round 16's review of batch H, L2; round 17; the
// signed-in half: the owner's ruling of 24 Nov 2026 that a guest saves nothing leaves the contractor heart of a SIGNED-IN visitor as
// the only heart whose press can fail on a weak network). The app's heart never puts itself back: `SavedIdStore.save` keeps the save
// on the device, marks it as still to send (`_pending`, `'$_key|pending'`, per account), keeps the mark when the send fails, takes a
// thing gone (404) or yourself (409) as done, and sends what is still to send FIRST at the next sync; the SnackBar «تمت الإضافة إلى
// المفضلة» shows whatever the mirror answered. The site's list is the server's, so the nearest a browser comes: the press is kept
// under the account's key in this browser, the heart stays, the word is said, and the next read of the list sends it first and lays
// what is still unsent over the answer. Every app line is pinned; each site rule is held by value, with the real stores and a stubbed
// server and storage.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyMarks, clearMark, holdsMarks, keepMark, pendingKey, readMarks, resendMarks, writeMarks, type PendingDeps,
} from "@/lib/savedPending";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const C = "2d8b3c74-8e30-4c79-9c20-4b5c6d7e8f90";
const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const OTHER = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a";
const KEY = "savedContractors.api";
const SRC = join(__dirname, "..", "..");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as Storage & { data: Map<string, string> };
}
/** The page's viewer where no account is compared: nothing is anybody's own (the press tests below do not teach the page whose it is). */
const NOBODY = { subscribe: () => () => {}, snapshot: () => null, learn: () => {}, reset: () => {} };

function deps(store: Storage | null, account: string | null = ME) {
  const calls = { account: 0 };
  const d: PendingDeps = { store, account: async () => (calls.account++, account) };
  return { d, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the app's rule, line by line (the Dart this holds the site to)", () => {
  const store = dart("logic/favourites/saved_contractors.dart");
  const api = dart("data/api/saved_api.dart");
  const button = dart("ui/widgets/request/save_contractor_button.dart");

  it("a signed-in save is kept on the device and marked as still to send BEFORE it is sent; a guest's is refused outright, so it is never marked (the owner, 24 Nov 2026)", () => {
    expect(store).toContain("if (phone.isEmpty || !_mine(ownerPhone) || !_saved.add(phone)) return;\n    _mark(phone, saving: true);");
    expect(store).toContain("if (!_mine(ownerPhone) || !_saved.remove(phone)) return;\n    _mark(phone, saving: false);");
    expect(store).toContain("// Persisted and announced first, so the heart fills immediately and the\n    // save survives a failed mirror.");
  });

  it("the marks are kept per account under `'$_key|pending'`, and a send that fails KEEPS its mark; a taken one drops it", () => {
    expect(store).toContain("await _prefs?.setString('$_key|pending', jsonEncode(_pending));");
    expect(store).toContain("final String? raw = _prefs?.getString('$_key|pending');");
    expect(store).toContain("debugPrint('SavedIdStore mirror failed: $e');\n      debugPrintStack(stackTrace: s);\n      return;\n    }");
    expect(store).toContain("_pending.remove(id);\n    await _persist();");
  });

  it("what is still to send goes first at the next sync, and an unsave still unsent is not taken back in by the server's list", () => {
    expect(store).toContain("for (final String id in List<String>.of(_pending.keys)) {\n      _enqueue(id, ownerPhone);\n    }");
    expect(store).toContain("_pending[id] != false && (_editedAt[id] ?? 0) <= since));");
  });

  it("a thing gone (404) or yourself (409) is taken as done: the save stays on the device and mirrors nothing", () => {
    expect(api).toContain("if (e.status == 404 || e.status == 409) return;\n      rethrow;");
  });

  it("the SnackBar is said AFTER the send completes and for the toggle's own result (the device's), whatever the mirror answered: the answer is never read by the button", () => {
    expect(button).toContain("final bool nowSaved = await SavedContractors.instance.toggle(");
    expect(button).toContain("if (!context.mounted) return;\n            ScaffoldMessenger.of(context).showSnackBar(");
    expect(button).toContain("nowSaved ? 'تمت الإضافة إلى المفضلة' : 'تمت الإزالة من المفضلة',");
    // The store's `save` and `unsave` END with `return _enqueue(...)`, so the button's `await toggle` returns once the send is DONE (the
    // review's L2: it is not before it): after it, the SnackBar, whatever `_send` answered (it never throws; a failure keeps the mark).
    expect(store).toContain("    await _persist();\n    notifyListeners();\n\n    return _enqueue(phone, ownerPhone);");
    expect(store).toContain("/// Never throws. Taken — including a thing gone or yourself, which SavedApi takes as done — the");
  });
});

describe("the marks, in this browser", () => {
  it("are kept under `<list's key>|<account>|pending`, as the app's `'$_key|pending'`", () => {
    expect(pendingKey(KEY, ME)).toBe(`${KEY}|${ME}|pending`);
  });

  it("a press the list did not take is written for the account that pressed it, and a later press of the same thing replaces it", async () => {
    const s = memory();
    const { d } = deps(s);
    await keepMark(KEY, A, true, d);
    await keepMark(KEY, B, false, d);
    expect(readMarks(s, KEY, ME)).toEqual({ [A]: true, [B]: false });
    await keepMark(KEY, A, false, d);
    expect(readMarks(s, KEY, ME)).toEqual({ [A]: false, [B]: false });
    expect(readMarks(s, KEY, OTHER), "another account's browser sees none of them").toEqual({});
  });

  it("is not kept (and nothing throws) with no account to scope it by, no storage, or an id that is not the API's", async () => {
    const s = memory();
    await keepMark(KEY, A, true, deps(s, null).d);
    await keepMark(KEY, A, true, deps(null).d);
    await keepMark(KEY, "a-phone-number", true, deps(s).d);
    expect(s.data.size).toBe(0);
  });

  it("a press the list took drops the older mark of the same thing, and asks the account only when a mark is held", async () => {
    const s = memory();
    const none = deps(s);
    await clearMark(KEY, A, none.d);
    expect(none.calls.account, "nothing held: no request").toBe(0);
    writeMarks(s, KEY, ME, { [A]: true, [B]: false });
    const some = deps(s);
    await clearMark(KEY, A, some.d);
    expect(readMarks(s, KEY, ME)).toEqual({ [B]: false });
    await clearMark(KEY, B, some.d);
    expect(s.data.has(pendingKey(KEY, ME)), "the last mark takes its key with it").toBe(false);
  });

  it("holdsMarks reads the keys and no network: any account's non-empty marks for THAT list, and no other list's", () => {
    const s = memory();
    expect(holdsMarks(s, KEY)).toBe(false);
    writeMarks(s, "savedRequests.api", ME, { [A]: true });
    expect(holdsMarks(s, KEY), "another list's").toBe(false);
    s.setItem(`${KEY}|${ME}`, JSON.stringify([A]));
    expect(holdsMarks(s, KEY), "a key that is not a press (the old hand-over's mark, left in a browser that ran one) is not one").toBe(false);
    s.setItem(pendingKey(KEY, ME), "{}");
    expect(holdsMarks(s, KEY), "empty").toBe(false);
    writeMarks(s, KEY, ME, { [A]: true });
    expect(holdsMarks(s, KEY)).toBe(true);
    expect(holdsMarks(null, KEY)).toBe(false);
  });

  it("an unreadable or foreign value is none; a mark of something not an API id, or not a yes/no, is dropped", () => {
    const s = memory();
    s.setItem(pendingKey(KEY, ME), "not json");
    expect(readMarks(s, KEY, ME)).toEqual({});
    s.setItem(pendingKey(KEY, ME), JSON.stringify([A]));
    expect(readMarks(s, KEY, ME)).toEqual({});
    s.setItem(pendingKey(KEY, ME), JSON.stringify({ [A]: true, "+966000000000": true, [B]: "yes" }));
    expect(readMarks(s, KEY, ME)).toEqual({ [A]: true });
  });

  it("the list the server answered, with the presses it has not taken laid over it: a save in, an unsave out", () => {
    expect([...applyMarks([B, C], { [A]: true, [B]: false })].sort()).toEqual([A, C].sort());
    expect([...applyMarks([A], {})]).toEqual([A]);
  });
});

describe("what is still to send goes first, one after another", () => {
  it("sends each mark in the order pressed; the taken ones (and 'self') go, the refused one stays; the marks left come back", async () => {
    const s = memory();
    writeMarks(s, KEY, ME, { [A]: true, [B]: false, [C]: true });
    const sent: Array<[string, boolean]> = [];
    const answers: Record<string, "taken" | "self" | "refused"> = { [A]: "taken", [B]: "refused", [C]: "self" };
    const left = await resendMarks(KEY, async (id, on) => (sent.push([id, on]), answers[id]), deps(s).d);
    expect(sent).toEqual([[A, true], [B, false], [C, true]]);
    expect(left).toEqual({ [B]: false });
    expect(readMarks(s, KEY, ME)).toEqual({ [B]: false });
  });

  it("asks nothing when this browser holds no mark; sends nothing without an account; never throws", async () => {
    const s = memory();
    const none = deps(s);
    expect(await resendMarks(KEY, async () => "taken", none.d)).toEqual({});
    expect(none.calls.account).toBe(0);
    writeMarks(s, KEY, ME, { [A]: true });
    const send = vi.fn(async () => "taken" as const);
    expect(await resendMarks(KEY, send, deps(s, null).d)).toEqual({});
    expect(send).not.toHaveBeenCalled();
    expect(await resendMarks(KEY, async () => { throw new Error("boom"); }, deps(s).d)).toEqual({});
  });

  it("a press made while one was out is a newer mark, and stays", async () => {
    const s = memory();
    writeMarks(s, KEY, ME, { [A]: true });
    const left = await resendMarks(KEY, async (id) => {
      writeMarks(s, KEY, ME, { [id]: false });
      return "taken";
    }, deps(s).d);
    expect(left).toEqual({ [A]: false });
  });

  it("another account's marks are never sent as this one's", async () => {
    const s = memory();
    writeMarks(s, KEY, OTHER, { [A]: true });
    const send = vi.fn(async () => "taken" as const);
    expect(await resendMarks(KEY, send, deps(s, ME).d)).toEqual({});
    expect(send).not.toHaveBeenCalled();
    expect(readMarks(s, KEY, OTHER)).toEqual({ [A]: true });
  });
});

describe("the signed-in store: what is still to send is sent before the one read, then laid over the answer", () => {
  it("resend, then read, in that order; a save the list lacks is in, an unsave it still holds is out", async () => {
    const { signedInContractors } = await import("@/components/contractors/savedContractors");
    const order: string[] = [];
    const store = signedInContractors({
      resend: async () => (order.push("resend"), { [A]: true, [B]: false }),
      read: async () => (order.push("read"), { ok: true, status: 200, data: { ids: [B, C] } }),
      watch: () => () => {},
    });
    const off = store.subscribe(() => {});
    await settle();
    expect(order).toEqual(["resend", "read"]);
    expect([...(store.snapshot() ?? [])].sort()).toEqual([A, C].sort());
    off();
  });

  it("a resend that fails still reads the list; one with no `resend` dep reads as before", async () => {
    const { signedInContractors } = await import("@/components/contractors/savedContractors");
    const failing = signedInContractors({
      resend: async () => { throw new Error("boom"); },
      read: async () => ({ ok: true, status: 200, data: { ids: [C] } }),
      watch: () => () => {},
    });
    const plain = signedInContractors({
      read: async () => ({ ok: true, status: 200, data: { ids: [C] } }),
      watch: () => () => {},
    });
    const offs = [failing.subscribe(() => {}), plain.subscribe(() => {})];
    await settle();
    expect([...(failing.snapshot() ?? [])]).toEqual([C]);
    expect([...(plain.snapshot() ?? [])]).toEqual([C]);
    offs.forEach((o) => o());
  });
});

describe("end to end, the real stores against a server that refuses and then takes", () => {
  /** A signed-in browser, its storage, and a server whose L2/L3 answer `fail` (a 500) until it is told to take. */
  function world() {
    const calls: string[] = [];
    // `mode`: «up» answers; «offline» is no network at all (the fetch throws); «unauth» is a session that has ended (401 to everything).
    const server = { ids: new Set<string>(), fail: true, mode: "up" as "up" | "offline" | "unauth" };
    const handlers: Record<string, Array<(e: unknown) => void>> = {};
    const target = {
      addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
      removeEventListener: () => {},
    };
    const store = memory();
    vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", ...target });
    vi.stubGlobal("window", { localStorage: store, ...target });
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input).replace(/^\/api\/v1/, "");
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (server.mode === "offline") throw new TypeError("Failed to fetch");
      const json = (status: number, body?: unknown) =>
        new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
      if (server.mode === "unauth") return json(401, { error: { code: "unauthenticated" } });
      if (url === "/me") return json(200, { id: ME });
      if (url === "/me/saved/contractor") return json(200, { ids: [...server.ids] });
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      if (server.fail) return json(500, { error: { code: "internal" } });
      if (method === "PUT") server.ids.add(id);
      if (method === "DELETE") server.ids.delete(id);
      return json(204);
    });
    return { calls, server, store, tab: () => (handlers["visibilitychange"] ?? []).forEach((h) => h({})) };
  }

  it("a save the server refused is kept for this account; the heart stays, the word is said; the next read sends it first, and the list holds it", async () => {
    const w = world();
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const off = ids.subscribe(() => {});
    await settle();
    expect([...(ids.snapshot() ?? [])]).toEqual([]);
    const said: boolean[] = [];
    const out = await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: NOBODY, say: (o) => said.push(o) });
    expect(out).toBe("refused");
    expect(said, "the app's SnackBar, whatever the mirror answered").toEqual([true]);
    expect(ids.snapshot()?.has(A), "the heart stays").toBe(true);
    expect(readMarks(w.store, KEY, ME), "kept for this account").toEqual({ [A]: true });
    // The server recovers; the page is shown again: what was still to send goes first, then the one read.
    w.server.fail = false;
    w.calls.length = 0;
    w.tab();
    await settle();
    expect(w.calls.filter((c) => c !== "GET /me")).toEqual([`PUT /me/saved/contractor/${A}`, "GET /me/saved/contractor"]);
    expect(w.server.ids.has(A)).toBe(true);
    expect(ids.snapshot()?.has(A)).toBe(true);
    expect(readMarks(w.store, KEY, ME), "taken: the mark goes").toEqual({});
    off();
  });

  it("an unsave the server refused stays unsaved on the page, even though the server's list still holds it, until it is taken", async () => {
    const w = world();
    w.server.ids.add(B);
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const off = ids.subscribe(() => {});
    await settle();
    expect(ids.snapshot()?.has(B)).toBe(true);
    await m.pressHeart(B, false, { store: ids, send: m.sendContractor, viewer: NOBODY, say: () => {} });
    expect(readMarks(w.store, KEY, ME)).toEqual({ [B]: false });
    // Still refused at the next read: the list still holds B, and the mark lays the visitor's unsave over it.
    w.tab();
    await settle();
    expect(ids.snapshot()?.has(B), "the server's list is not allowed to undo the visitor's unsave").toBe(false);
    expect(readMarks(w.store, KEY, ME)).toEqual({ [B]: false });
    off();
  });

  it("a press the server took keeps nothing, and a visitor with nothing to resend sends no request for it: one list read, no /me", async () => {
    const w = world();
    w.server.fail = false;
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const off = ids.subscribe(() => {});
    await settle();
    expect(w.calls, "no mark: the account is not asked").toEqual(["GET /me/saved/contractor"]);
    await m.pressHeart(C, true, { store: ids, send: m.sendContractor, viewer: NOBODY, say: () => {} });
    expect(w.calls.slice(1)).toEqual([`PUT /me/saved/contractor/${C}`]);
    expect(w.store.data.size).toBe(0);
    off();
  });

  /** The page as the heart draws it: the contractors' list store and the page's one account read (`viewerAccount`, the singleton the heart's
   *  `sendContractor` reads), both subscribed, read once. */
  async function page() {
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const stops = [ids.subscribe(() => {}), m.viewerAccount.subscribe(() => {})];
    await settle();
    expect(m.viewerAccount.snapshot(), "the page already knows whose it is").toBe(ME);
    return { m, ids, leave: () => stops.forEach((s) => s()) };
  }

  it("K-OFF (the review's S1): no network at all: the press is kept under the account the PAGE already holds, the word says what is stored, and the next read sends it", async () => {
    const w = world();
    const { m, ids, leave } = await page();
    w.server.mode = "offline";
    w.calls.length = 0;
    const said: boolean[] = [];
    const out = await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: (o) => said.push(o) });
    expect([out, said, ids.snapshot()?.has(A)]).toEqual(["refused", [true], true]);
    expect(readMarks(w.store, KEY, ME), "kept: the id was on the page, no second GET /me was needed").toEqual({ [A]: true });
    expect(w.calls, "the PUT alone: the account is not asked after a failure").toEqual([`PUT /me/saved/contractor/${A}`]);
    // The network is back; the tab is shown again: what was kept goes first, and the heart is still there.
    w.server.mode = "up";
    w.server.fail = false;
    w.calls.length = 0;
    w.tab();
    await settle();
    expect(w.calls.filter((c) => c !== "GET /me")).toEqual([`PUT /me/saved/contractor/${A}`, "GET /me/saved/contractor"]);
    expect([w.server.ids.has(A), ids.snapshot()?.has(A)]).toEqual([true, true]);
    expect(readMarks(w.store, KEY, ME)).toEqual({});
    leave();
  });

  it("K-401 (the review's S1): a session that has ended: the press is kept under the page's account and sent at the next sign-in, as the app's mark is", async () => {
    const w = world();
    const { m, ids, leave } = await page();
    w.server.mode = "unauth";
    w.calls.length = 0;
    const said: boolean[] = [];
    const out = await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: (o) => said.push(o) });
    expect([out, said]).toEqual(["refused", [true]]);
    expect(readMarks(w.store, KEY, ME)).toEqual({ [A]: true });
    // The client's own session renewal may follow the 401; the ACCOUNT is not asked.
    expect(w.calls[0]).toBe(`PUT /me/saved/contractor/${A}`);
    expect(w.calls.filter((c) => c === "GET /me"), "no GET /me after a 401").toEqual([]);
    leave();
    // Signed in again as the same account: the first read of a page sends it.
    w.server.mode = "up";
    w.server.fail = false;
    const again = await page();
    expect(w.server.ids.has(A)).toBe(true);
    expect(again.ids.snapshot()?.has(A)).toBe(true);
    expect(readMarks(w.store, KEY, ME)).toEqual({});
    again.leave();
  });

  it("the page's account is asked only when the page has none: an unknown viewer still falls back to one GET /me", async () => {
    const w = world();
    const m = await import("@/components/contractors/savedContractors");
    expect(m.viewerAccount.snapshot(), "no heart of this page has read the account").toBeNull();
    expect(await m.sendContractor(A, true)).toBe("refused");
    expect(w.calls.filter((c) => c === "GET /me")).toHaveLength(1);
    expect(readMarks(w.store, KEY, ME)).toEqual({ [A]: true });
  });

  it("S2 (the review's V8): a kept save, then an unsave the server TAKES: the older mark goes, so the next read does not save it again", async () => {
    const w = world();
    const { m, ids, leave } = await page();
    // The save is refused and kept.
    await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    expect(readMarks(w.store, KEY, ME)).toEqual({ [A]: true });
    // The server recovers; the visitor takes the heart off and the server takes the unsave.
    w.server.fail = false;
    w.calls.length = 0;
    const out = await m.pressHeart(A, false, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    expect(out).toBe("taken");
    // Dropping the old mark is scoped by the account the page holds, as keeping one is: no second GET /me for it.
    expect(w.calls, "the DELETE alone").toEqual([`DELETE /me/saved/contractor/${A}`]);
    expect(w.store.data.has(pendingKey(KEY, ME)), "the old mark of the same thing is out of date and goes").toBe(false);
    // The page is shown again: nothing is sent, the server does not hold A, the heart is off.
    w.calls.length = 0;
    w.tab();
    await settle();
    expect(w.calls.filter((c) => c.startsWith("PUT ") || c.startsWith("DELETE "))).toEqual([]);
    expect([w.server.ids.has(A), ids.snapshot()?.has(A)]).toEqual([false, false]);
    leave();
  });

  it("a press that fails while no account can be learned is the page's alone: nothing is written", async () => {
    const w = world();
    w.server.fail = true;
    vi.stubGlobal("fetch", async (input: string | URL) => {
      w.calls.push(String(input));
      return new Response(JSON.stringify({ error: { code: "internal" } }), { status: 500, headers: { "Content-Type": "application/json" } });
    });
    const m = await import("@/components/contractors/savedContractors");
    expect(await m.sendContractor(A, true)).toBe("refused");
    expect(w.store.data.size).toBe(0);
  });
});
