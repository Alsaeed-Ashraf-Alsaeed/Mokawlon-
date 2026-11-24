// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO GUEST LIST (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»). The app's saved stores and
// ideabook shelf hold nothing, load nothing and write nothing with no account, and a list a guest kept on the device before that rule is
// left where it is, unread: not shown, not handed to the account at sign-in. The site did the same thing in this browser (a guest's projects
// and contractors under the app's own keys, taken by the account at sign-in); that is gone. Held here: the Dart rules the removal follows,
// and that nothing on the site reads, writes, clears or hands over the old keys.
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const dart = (p: string) => repo(`mobile-app/lib/${p}`);

/** Every source file of the site that is not a test. */
function sources(dir = SRC, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "__tests__" || name === "node_modules") continue;
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

describe("the app: with no account the stores hold nothing, load nothing and write nothing", () => {
  const saved = dart("logic/favourites/saved_contractors.dart");
  const books = dart("logic/ideas/ideabooks_store.dart");

  it("the saved lists refuse a write that is not for the account they were loaded for (an empty one, a guest's, included), read nothing for no owner, and write nothing to the device", () => {
    expect(saved).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(saved).toContain("if (phone.isEmpty || !_mine(ownerPhone)) return false;");
    expect(saved).toContain("if (phone.isEmpty || !_mine(ownerPhone) || !_saved.add(phone)) return;");
    expect(saved).toContain("if (!_mine(ownerPhone) || !_saved.remove(phone)) return;");
    expect(saved).toContain("    if (owner.isEmpty) {\n      notifyListeners();\n      return;\n    }");
    expect(saved).toContain("    // A guest's list is nothing and stays nothing: not written, under the device's unscoped key or any other.\n    if (_owner.isEmpty) return;");
  });

  it("a list a guest kept on the device is left where it is, unread, and never handed to the account at sign-in", () => {
    expect(saved).toContain("final List<String> stored = _prefs?.getStringList(_key) ?? const <String>[];");
    expect(saved).not.toContain("getStringList(_base)");
    expect(books).toContain("final List<String> raw = _prefs?.getStringList(_key) ?? const <String>[];");
    expect(books).not.toContain("getStringList(_prefsKey)");
    expect(saved).toContain("left where it is, unread: it is not shown, and not handed to the account at");
  });

  it("the shelf of ideabooks refuses a write that is not for the account it was loaded for at every door, and loads and writes nothing for a guest", () => {
    expect(books).toContain("bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;");
    expect(books).toContain("if (!_mine(ownerPhone) || isFull) return null;");
    // Each door by its own line AND the line after it (the first line alone repeats across doors, so one door losing it would not show).
    for (const door of [
      "if (!_mine(ownerPhone) || book == null) return;\n    final String next = Ideabook.cleanTitle(title);",
      "if (!_mine(ownerPhone) || index < 0) return;\n    _books.removeAt(index);",
      "if (!_mine(ownerPhone) || book == null) return false;\n    if (book.contains(photo.id)) return true;",
      "if (!_mine(ownerPhone) || book == null) return;\n    final int before = book.items.length;",
      "if (!_mine(ownerPhone) || book == null || item == null) return;\n    final String next = Ideabook.cleanNote(note);",
    ]) {
      expect(books, door).toContain(door);
    }
    expect(books).toContain("    if (owner.isEmpty) {\n      _reindex();\n      notifyListeners();\n      return;\n    }");
    expect(books).toContain("    // A guest's shelf is nothing and stays nothing: not written, under the device's unscoped key or any other.\n    if (_owner.isEmpty) return;");
  });
});

describe("the site: no guest list, no hand-over, and the old keys are left alone", () => {
  it("the guest list and its hand-over are gone", () => {
    expect(existsSync(join(SRC, "lib/guestSaved.ts"))).toBe(false);
    expect(existsSync(join(SRC, "components/me/GuestSavedHandover.tsx"))).toBe(false);
  });

  it("no source reads, writes, clears or hands over a guest's list: the one place the old list name still appears is the SIGNED-IN marks' key, which is never read bare", () => {
    const hits: string[] = [];
    const marksKey = 'export const CONTRACTOR_MARKS_KEY = "savedContractors.api";';
    for (const file of sources()) {
      const rel = relative(SRC, file);
      // The code, not its commentary (a comment may say what the names were).
      let text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      // The one allowed line: the app's own name for the contractors' list in its API build, under which a SIGNED-IN visitor's kept presses
      // live at `<name>|<account id>|pending` (savedPending.ts). Taken out, nothing of the old names may be left in the file.
      if (rel === "lib/savedPending.ts") {
        expect(text, "the marks' key is declared once, with the app's name").toContain(marksKey);
        text = text.replace(marksKey, "");
      }
      for (const needle of [/saved(Requests|Contractors)\.api/, /guestSaved/, /GuestSavedHandover/, /handGuest/, /readGuestSaved|writeGuestSaved/, /guestProjects|guestContractors/, /GUEST_(SAVED|CONTRACTORS)_KEY/]) {
        if (needle.test(text)) hits.push(`${rel}: ${needle}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("the signed-in marks never name the bare list: every key made from the marks' key names an account and ends in |pending, so a guest's list left in the browser is not a mark", async () => {
    const { CONTRACTOR_MARKS_KEY, forgetAllMarks, holdsMarks, pendingKey, readMarks } = await import("@/lib/savedPending");
    expect(CONTRACTOR_MARKS_KEY).toBe("savedContractors.api");
    expect(pendingKey(CONTRACTOR_MARKS_KEY, "acc-1")).toBe("savedContractors.api|acc-1|pending");
    const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
    const data = new Map<string, string>([
      // What a guest left on the device before the ruling: the bare list, the projects' list, and an account's «handed over» mark.
      ["savedContractors.api", JSON.stringify([A])],
      ["savedRequests.api", JSON.stringify([A])],
      ["savedContractors.api|acc-1", JSON.stringify([A])],
    ]);
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    } as Storage;
    const before = JSON.stringify([...data.entries()]);
    expect(holdsMarks(store, CONTRACTOR_MARKS_KEY), "a left-over list is not a press").toBe(false);
    expect(readMarks(store, CONTRACTOR_MARKS_KEY, "acc-1"), "nor is it this account's marks").toEqual({});
    forgetAllMarks([CONTRACTOR_MARKS_KEY], store);
    expect(JSON.stringify([...data.entries()]), "a sign-out leaves the old lists as they were: it forgets presses alone").toBe(before);
  });

  it("«المفضلة» and «الطلبات المحفوظة» hand nothing over and still send a guest to sign in; the lists they draw are the account's own", () => {
    const page = readFileSync(join(SRC, "app/me/saved/page.tsx"), "utf8");
    expect(page).not.toContain("GuestSavedHandover");
    expect(page).not.toMatch(/hand ?over|inherits/i);
    expect(page).toContain('if (!found) redirect("/login?next=%2Fme%2Fsaved");');
    const projects = readFileSync(join(SRC, "app/me/saved-requests/page.tsx"), "utf8");
    expect(projects).not.toMatch(/GuestSavedHandover|handGuest|hand ?over|inherits/i);
    expect(projects).toContain("redirect(");
  });

  it("the account read the hand-over made (`myAccount`, B1) is deleted with it: nothing else read it", () => {
    expect(readFileSync(join(SRC, "lib/api/reviewReplies.ts"), "utf8")).not.toContain("myAccount");
    const users = sources().filter((f) => /\bmyAccount\b/.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f));
    expect(users).toEqual([]);
  });

  it("the two helpers other code uses live on, in a module of their own", () => {
    const text = readFileSync(join(SRC, "lib/browserStorage.ts"), "utf8");
    expect(text).toContain("export function isApiId(");
    expect(text).toContain("export function browserStorage(");
  });
});


// ---------------------------------------------------------------------------------------------------------------------------------
// THE RULE, NOT JUST THE NAMES (the Opus review of batch G, S1). The scan above bans old NAMES; a guest list read back through the marks'
// own constant, or kept under a name nobody banned, would pass it. These drive the real code against storages that RECORD every touch,
// localStorage and sessionStorage both, and hold what is touched: a signed-in visitor's flow touches no key but `<marks' key>|<account>|pending`,
// and a guest's first paint and presses touch nothing at all.
// ---------------------------------------------------------------------------------------------------------------------------------
const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const C = "2d8b3c74-8e30-4c79-9c20-4b5c6d7e8f90";
const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
};

/** A storage that records every touch, as `<name>.<operation>(<key>)`; `length` and `key(i)` (a scan of every key) are recorded as those. */
function recording(name: string, touches: string[]): Storage {
  const data = new Map<string, string>();
  return {
    get length() { touches.push(`${name}.length`); return data.size; },
    clear: () => { touches.push(`${name}.clear()`); data.clear(); },
    getItem: (k: string) => { touches.push(`${name}.getItem(${k})`); return data.get(k) ?? null; },
    key: (i: number) => { touches.push(`${name}.key(${i})`); return [...data.keys()][i] ?? null; },
    removeItem: (k: string) => { touches.push(`${name}.removeItem(${k})`); data.delete(k); },
    setItem: (k: string, v: string) => { touches.push(`${name}.setItem(${k})`); data.set(k, v); },
  } as Storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the rule, driven: what the browser's storages are touched with", () => {
  const MARK = /^(local|session)\.(getItem|setItem|removeItem)\(savedContractors\.api\|[^|)]+\|pending\)$/;
  const NAMED = /^(local|session)\.(getItem|setItem|removeItem)\(/;

  /** A signed-in browser with both storages recording, and a server that refuses saves until told to take them. */
  function signedIn() {
    const touches: string[] = [];
    const server = { ids: new Set<string>(), fail: true };
    const handlers: Record<string, Array<(e: unknown) => void>> = {};
    const target = {
      addEventListener: (t: string, h: (e: unknown) => void) => ((handlers[t] ??= []).push(h)),
      removeEventListener: () => {},
    };
    const local = recording("local", touches);
    const session = recording("session", touches);
    vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", ...target });
    vi.stubGlobal("window", { localStorage: local, sessionStorage: session, ...target });
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input).replace(/^\/api\/v1/, "");
      const method = init?.method ?? "GET";
      const json = (status: number, body?: unknown) =>
        new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
      if (url === "/me") return json(200, { id: ME });
      if (url === "/me/saved/contractor") return json(200, { ids: [...server.ids] });
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      if (server.fail) return json(500, { error: { code: "internal" } });
      if (method === "PUT") server.ids.add(id);
      if (method === "DELETE") server.ids.delete(id);
      return json(204);
    });
    return { touches, server, local, tab: () => (handlers["visibilitychange"] ?? []).forEach((h) => h({})) };
  }

  it("a signed-in visitor's whole flow (load, a refused press kept, a resend, a taken press, a sign-out) touches no key but `<marks' key>|<account>|pending`, and never sessionStorage", async () => {
    const w = signedIn();
    const m = await import("@/components/contractors/savedContractors");
    const { forgetOnSignOut } = await import("@/lib/auth/forgetOnSignOut");
    const ids = m.signedInContractors();
    const stops = [ids.subscribe(() => {}), m.viewerAccount.subscribe(() => {})];
    await settle();
    // A press the server refuses is kept under the account; the server recovers; the page is shown again (the resend); a press it takes.
    await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    expect(w.local.getItem(`savedContractors.api|${ME}|pending`), "the refused press was kept").not.toBeNull();
    w.server.fail = false;
    w.tab();
    await settle();
    await m.pressHeart(B, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    await m.pressHeart(C, false, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    await forgetOnSignOut();
    stops.forEach((s) => s());
    // The flow really touched the marks (not a vacuous pass), and only the marks.
    const named = w.touches.filter((t) => NAMED.test(t));
    expect(named.some((t) => t.includes(".setItem(")), "a mark was written").toBe(true);
    expect(named.filter((t) => !MARK.test(t)), "every key touched by name is a mark of an account").toEqual([]);
    expect(w.touches.filter((t) => t.startsWith("session.")), "sessionStorage is never touched").toEqual([]);
    // The scans (`length`, `key(i)`) are what finding a mark costs, and are localStorage's alone.
    expect(w.touches.filter((t) => !NAMED.test(t) && !/^local\.(length|key\(\d+\))$/.test(t))).toEqual([]);
  });

  it("a left-over guest list is not touched by that flow: the bare name is never read, written or removed", async () => {
    const w = signedIn();
    w.local.setItem("savedContractors.api", JSON.stringify([A]));
    w.local.setItem("savedRequests.api", JSON.stringify([A]));
    w.touches.length = 0;
    const m = await import("@/components/contractors/savedContractors");
    const { forgetOnSignOut } = await import("@/lib/auth/forgetOnSignOut");
    const ids = m.signedInContractors();
    const stops = [ids.subscribe(() => {}), m.viewerAccount.subscribe(() => {})];
    await settle();
    await m.pressHeart(A, true, { store: ids, send: m.sendContractor, viewer: m.viewerAccount, say: () => {} });
    w.tab();
    await settle();
    await forgetOnSignOut();
    stops.forEach((s) => s());
    expect(w.touches.filter((t) => /savedContractors\.api\)|savedRequests\.api/.test(t)), "the old lists' names").toEqual([]);
    expect(w.local.getItem("savedContractors.api")).toBe(JSON.stringify([A]));
    expect(w.local.getItem("savedRequests.api")).toBe(JSON.stringify([A]));
  });

  it("a guest's doors, drawn and pressed, touch no storage at all (the four guest components, each with the event a browser hands it)", async () => {
    const touches: string[] = [];
    const local = recording("local", touches);
    const session = recording("session", touches);
    vi.stubGlobal("window", { localStorage: local, sessionStorage: session });
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const said: string[] = [];
    const { GuestHeart } = await import("@/components/contractors/ContractorHeart");
    const { GuestBookmark } = await import("@/components/requests/CardSaveButton");
    const { GuestToggle } = await import("@/components/SaveToggle");
    const { GuestIdeabookButton } = await import("@/components/SaveToIdeabook");
    const { SaveToggleButton } = await import("@/components/SaveToggleButton");
    const { SaveToIdeabookButton } = await import("@/components/SaveToIdeabookButton");
    const { Bookmark } = await import("@/components/requests/CardSaveButton");
    const { HeartButton } = await import("@/components/contractors/ContractorHeart");
    type El = { type: unknown; props: { onPress: (e?: unknown) => void } };
    const say = () => said.push("said");
    const doors: El[] = [
      GuestHeart({ look: "card", say }) as unknown as El,
      GuestHeart({ look: "page", say }) as unknown as El,
      GuestBookmark({ say }) as unknown as El,
      GuestToggle({ kind: "savedProperties", say }) as unknown as El,
      GuestIdeabookButton({ say }) as unknown as El,
    ];
    expect(doors.map((d) => d.type)).toEqual([HeartButton, HeartButton, Bookmark, SaveToggleButton, SaveToIdeabookButton]);
    // Pressed as a browser presses: with the click event, which the door must not hand on to the sayer.
    for (const d of doors) d.props.onPress({ type: "click" });
    expect(said, "each door said its sentence once").toEqual(["said", "said", "said", "said", "said"]);
    expect(touches, "no touch of localStorage or sessionStorage, not even a scan").toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
