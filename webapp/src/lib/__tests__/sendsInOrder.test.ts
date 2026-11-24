// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PRESS AND A RESEND ARE ONE LINE OF SENDS (round 18, batch I; the round 17 review of batch S, L5). The app's `SavedIdStore._enqueue` is ONE
// line for the visitor's own press and for what is still to send («Sends [id]'s still-to-send change after every send queued before it. What
// is sent is read when its turn comes, so a later edit is the one sent»). The site sent the two apart: a resend of a save that was still out
// and the visitor's own unsave of the same contractor could reach the server in either order, and a PUT landing after the DELETE saved the
// contractor again, undoing the unsave. They now go through one line per list (`inOrder`), and a resend reads each mark when its turn comes.
// Held: the app's two lines; the line itself; and the real stores against a server whose answers are held and let go by the test.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inOrder, readMarks, writeMarks } from "@/lib/savedPending";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const KEY = "savedContractors.api";
const SRC = join(__dirname, "..", "..");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the app's line (the Dart this holds the site to)", () => {
  const store = dart("logic/favourites/saved_contractors.dart");

  it("one `_sending` future is the line: each send is queued after the last, for a press and for a resend alike", () => {
    expect(store).toContain("return _sending = (_sending ?? Future<void>.value()).then((_) => _send(id, ownerPhone, generation));");
    expect(store).toContain("for (final String id in List<String>.of(_pending.keys)) {\n      _enqueue(id, ownerPhone);\n    }");
    expect(store).toContain("    return _enqueue(phone, ownerPhone);");
  });

  it("what is sent is read when its turn comes, and a change made meanwhile is still to send", () => {
    expect(store).toContain("final bool? saving = _pending[id];\n    if (generation != _generation || saving == null) return;");
    expect(store).toContain("if (generation != _generation || _editedAt[id] != edit) return;\n    _pending.remove(id);");
  });
});

describe("the line (`inOrder`)", () => {
  const later = () => { let go!: () => void; const p = new Promise<void>((r) => { go = r; }); return { p, go }; };

  it("runs one task at a time, each after the last has answered, in the order queued", async () => {
    const log: string[] = [];
    const first = later();
    const a = inOrder("line-1", async () => { log.push("a starts"); await first.p; log.push("a ends"); return 1; }, -1);
    const b = inOrder("line-1", async () => { log.push("b starts"); return 2; }, -1);
    await settle();
    expect(log, "b waits for a").toEqual(["a starts"]);
    first.go();
    expect([await a, await b]).toEqual([1, 2]);
    expect(log).toEqual(["a starts", "a ends", "b starts"]);
  });

  it("a task that fails reaches its own caller and does not stop the ones behind it", async () => {
    const failing = inOrder("line-2", async () => { throw new Error("boom"); }, "dropped");
    const after = inOrder("line-2", async () => "still ran", "dropped");
    await expect(failing).rejects.toThrow("boom");
    await expect(after).resolves.toBe("still ran");
  });

  it("each list has its own line: a send of one list that is still out holds nothing of another", async () => {
    const held = later();
    void inOrder("line-3", () => held.p, undefined);
    await expect(inOrder("line-4", async () => "free", "dropped")).resolves.toBe("free");
    held.go();
  });
});

describe("a press made while the list is being read is not taken back by the answer", () => {
  it("the heart pressed on stays as pressed when an answer written before the press lands: a save in, an unsave out, and the next page starts clean", async () => {
    const { signedInContractors } = await import("@/components/contractors/savedContractors");
    let answer!: (ids: string[]) => void;
    const store = signedInContractors({
      read: () => new Promise((r) => { answer = (ids) => r({ ok: true, status: 200, data: { ids } }); }),
      watch: () => () => {},
    });
    const off = store.subscribe(() => {});
    await settle();
    // The visitor presses two hearts while the read is out; the server's answer was written before either press was sent.
    store.set(A, true);
    store.set(B, false);
    answer([B]);
    await settle();
    expect([...(store.snapshot() ?? [])], "A saved by the press is in, B unsaved by the press is out").toEqual([A]);
    off();
    // A press is not carried to the next page: it asks afresh and takes the server's list as it is.
    const next = signedInContractors({ read: async () => ({ ok: true, status: 200, data: { ids: [B] } }), watch: () => () => {} });
    const offNext = next.subscribe(() => {});
    await settle();
    expect([...(next.snapshot() ?? [])]).toEqual([B]);
    offNext();
  });

  it("what was pressed during one read is laid over THAT read's answer only: the page shown again takes the server's list, which another device may have changed", async () => {
    const { signedInContractors } = await import("@/components/contractors/savedContractors");
    const answers: Array<(ids: string[]) => void> = [];
    let shown: () => void = () => {};
    const store = signedInContractors({
      read: () => new Promise((r) => { answers.push((ids) => r({ ok: true, status: 200, data: { ids } })); }),
      watch: (again) => { shown = again; return () => {}; },
    });
    const off = store.subscribe(() => {});
    await settle();
    store.set(A, true);
    answers[0]([]);
    await settle();
    expect([...(store.snapshot() ?? [])], "laid over the read it was made during").toEqual([A]);
    // The press was taken. Another device then unsaved A, and the page is shown again: the second read's answer is the server's.
    shown();
    await settle();
    answers[1]([B]);
    await settle();
    expect([...(store.snapshot() ?? [])], "the first read's presses are not carried into the second").toEqual([B]);
    off();
  });

  it("a press made when no read is out is only the copy's: the next read's answer is the server's list", async () => {
    const { signedInContractors } = await import("@/components/contractors/savedContractors");
    const lists = [[B], [B]];
    const store = signedInContractors({
      read: async () => ({ ok: true, status: 200, data: { ids: lists.shift()! } }),
      watch: (again) => { shown = again; return () => {}; },
    });
    let shown: () => void = () => {};
    const off = store.subscribe(() => {});
    await settle();
    store.set(A, true);
    expect([...(store.snapshot() ?? [])].sort()).toEqual([A, B].sort());
    shown();
    await settle();
    expect([...(store.snapshot() ?? [])], "a press the server never took is not laid over a later read").toEqual([B]);
    off();
  });
});

describe("end to end, the real stores against a server whose answers are held", () => {
  /** A signed-in browser, its storage, and a server that applies each save or unsave at the moment its answer is let go (`release`). */
  function world(hold: string[]) {
    const calls: string[] = [];
    const server = { ids: new Set<string>() };
    const gates = new Map<string, () => void>();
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
      const name = `${method} ${url}`;
      calls.push(name);
      const json = (status: number, body?: unknown) =>
        new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
      if (url === "/me") return json(200, { id: ME });
      if (url === "/me/saved/contractor") return json(200, { ids: [...server.ids] });
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      if (hold.includes(name)) await new Promise<void>((r) => gates.set(name, r));
      if (method === "PUT") server.ids.add(id);
      if (method === "DELETE") server.ids.delete(id);
      return json(204);
    });
    const writes = () => calls.filter((c) => c.startsWith("PUT ") || c.startsWith("DELETE "));
    return { calls, server, storage, writes, release: (name: string) => gates.get(name)?.() };
  }

  async function page() {
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const stops = [ids.subscribe(() => {}), m.viewerAccount.subscribe(() => {})];
    return { m, ids, leave: () => stops.forEach((s) => s()) };
  }
  const press = (m: typeof import("@/components/contractors/savedContractors"), ids: ReturnType<typeof m.signedInContractors>, id: string, on: boolean) =>
    m.pressHeart(id, on, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });

  it("a save still out and the visitor's unsave of the same contractor: the unsave is sent after it answers, so the server ends without the contractor", async () => {
    const put = `PUT /me/saved/contractor/${A}`;
    const w = world([put]);
    writeMarks(w.storage, KEY, ME, { [A]: true });
    const { m, ids, leave } = await page();
    await settle();
    expect(w.writes(), "the resend of the kept save is out").toEqual([put]);
    // The visitor takes the heart off while it is.
    const out = press(m, ids, A, false);
    await settle();
    expect(w.writes(), "the unsave waits its turn: not sent while the save is out").toEqual([put]);
    w.release(put);
    expect(await out).toBe("taken");
    await settle();
    expect(w.writes()).toEqual([put, `DELETE /me/saved/contractor/${A}`]);
    expect(w.server.ids.has(A), "the visitor's unsave is the last word").toBe(false);
    expect(ids.snapshot()?.has(A)).toBe(false);
    expect(w.storage.length, "nothing is left kept").toBe(0);
    leave();
  });

  it("what a resend sends is read at its turn: a mark the visitor's own press has since cleared is not sent from an older reading", async () => {
    const put = `PUT /me/saved/contractor/${A}`;
    const w = world([put]);
    writeMarks(w.storage, KEY, ME, { [A]: true, [B]: true });
    const { m, ids, leave } = await page();
    await settle();
    expect(w.writes()).toEqual([put]);
    // While A's save is out, B's heart is taken off and the server takes it: B's older mark is out of date and goes.
    const out = press(m, ids, B, false);
    w.release(put);
    expect(await out).toBe("taken");
    await settle();
    expect(w.writes(), "B's kept save is never sent after the visitor took B off").toEqual([put, `DELETE /me/saved/contractor/${B}`]);
    expect([w.server.ids.has(A), w.server.ids.has(B)]).toEqual([true, false]);
    expect(readMarks(w.storage, KEY, ME)).toEqual({});
    leave();
  });

  it("a refused unsave made while a resend is out keeps its own mark in the kept save's place, and the next read sends THAT", async () => {
    const put = `PUT /me/saved/contractor/${A}`;
    const w = world([put]);
    writeMarks(w.storage, KEY, ME, { [A]: true });
    const { m, ids, leave } = await page();
    await settle();
    // The unsave will be refused (a 500 for DELETE only).
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) =>
      (init?.method === "DELETE"
        ? (w.calls.push(`DELETE ${String(input).replace(/^\/api\/v1/, "")}`), new Response(JSON.stringify({ error: { code: "internal" } }), { status: 500, headers: { "Content-Type": "application/json" } }))
        : real(input, init)));
    const out = press(m, ids, A, false);
    w.release(put);
    expect(await out).toBe("refused");
    await settle();
    expect(readMarks(w.storage, KEY, ME), "the older save was sent and dropped; the unsave that was refused is kept").toEqual({ [A]: false });
    expect(ids.snapshot()?.has(A), "the heart stays as pressed").toBe(false);
    leave();
  });
});
