// منصة مقاولون — a guest's saved projects (the app's SavedIdStore: «Works for guests»): kept in this browser, the API's
// ids alone, and taken by the account the guest signs in as, once (load(owner:)'s inheritance), through L2.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GUEST_SAVED_KEY,
  accountKey,
  handGuestSavedOnce,
  isApiId,
  readGuestSaved,
  toggledGuest,
  writeGuestSaved,
  type Handover,
} from "@/lib/guestSaved";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const C = "2d8b3c74-8e30-4c79-9c20-4b5c6d7e8f90";
const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

/** A browser's storage, in memory; `refuse` makes every call throw, as a private window's can. */
function memory(refuse = false): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  const no = () => {
    throw new Error("SecurityError");
  };
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => (refuse ? no() : data.clear()),
    getItem: (k: string) => (refuse ? no() : (data.get(k) ?? null)),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => (refuse ? no() : void data.delete(k)),
    setItem: (k: string, v: string) => (refuse ? no() : void data.set(k, v)),
  } as Storage & { data: Map<string, string> };
}

function handover(store: Storage | null, account = "acc-1", refused: string[] = []) {
  const calls = { account: 0, saved: [] as string[] };
  const deps: Handover = {
    store,
    account: async () => (calls.account++, { ok: true, data: { id: account } }),
    save: async (id) => (calls.saved.push(id), { ok: !refused.includes(id) }),
  };
  return { deps, calls };
}

afterEach(() => vi.restoreAllMocks());

describe("the guest's list in this browser", () => {
  it("is the app's key, holds the API's ids alone and each once, and survives a refusing or a foreign storage", () => {
    expect(dart("logic/favourites/saved_contractors.dart")).toContain("prefsKey: 'savedRequests',");
    expect(dart("logic/favourites/saved_contractors.dart")).toContain("String get _base => '$_prefsKey.api';");
    expect(GUEST_SAVED_KEY).toBe("savedRequests.api");
    const store = memory();
    writeGuestSaved([A, "+9665XXXXXXXX", A, B], store);
    expect(store.getItem(GUEST_SAVED_KEY)).toBe(JSON.stringify([A, B]));
    expect(readGuestSaved(store)).toEqual([A, B]);
    // Read as found, whoever wrote it: a Firebase-era phone dropped, a repeat taken once.
    store.setItem(GUEST_SAVED_KEY, JSON.stringify([B, "+9665XXXXXXXX", B, 7, C]));
    expect(readGuestSaved(store)).toEqual([B, C]);
    store.setItem(GUEST_SAVED_KEY, "{not json");
    expect(readGuestSaved(store)).toEqual([]);
    store.setItem(GUEST_SAVED_KEY, JSON.stringify({ ids: [A] }));
    expect(readGuestSaved(store)).toEqual([]);
    expect(readGuestSaved(memory(true))).toEqual([]);
    expect(() => writeGuestSaved([A], memory(true))).not.toThrow();
    expect(readGuestSaved(null)).toEqual([]);
  });

  it("an id is the API's uuid, as saved_remote.dart's isApiId", () => {
    expect(dart("data/api/saved_remote.dart")).toContain(
      "RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);",
    );
    expect(isApiId(A)).toBe(true);
    expect(isApiId(A.toUpperCase())).toBe(true);
    expect(isApiId("+9665XXXXXXXX|2026-11-19")).toBe(false);
    expect(isApiId(`${A}x`)).toBe(false);
    expect(isApiId(7)).toBe(false);
  });

  it("a save joins the end, an unsave leaves the rest as they were", () => {
    expect(toggledGuest([A], B, true)).toEqual([A, B]);
    expect(toggledGuest([A, B], A, true)).toEqual([B, A]);
    expect(toggledGuest([A, B, C], B, false)).toEqual([A, C]);
  });
});

describe("at sign-in, the account takes the guest's list once (load(owner:): «inherits the device's unscoped one once»)", () => {
  it("the Dart's rule is the one ported", () => {
    const store = dart("logic/favourites/saved_contractors.dart");
    expect(store).toContain("// An account with no scoped list yet inherits the device's unscoped\n      // one once");
    expect(store).toContain("(_owner.isEmpty ? null : _prefs?.getStringList(_base)) ??");
  });

  it("each guest id saved through L2 for the account, the account marked, and the guest's list left for the next guest", async () => {
    const store = memory();
    writeGuestSaved([A, B], store);
    const { deps, calls } = handover(store);
    expect(await handGuestSavedOnce(deps)).toBe(2);
    expect(calls.saved).toEqual([A, B]);
    expect(store.getItem(accountKey("acc-1"))).toBe(JSON.stringify([A, B]));
    expect(readGuestSaved(store)).toEqual([A, B]);
  });

  it("once: the same account signing in again sends nothing; another account on the same browser takes it too", async () => {
    const store = memory();
    writeGuestSaved([A], store);
    await handGuestSavedOnce(handover(store).deps);
    const again = handover(store);
    expect(await handGuestSavedOnce(again.deps)).toBe(0);
    expect(again.calls.saved).toEqual([]);
    const other = handover(store, "acc-2");
    expect(await handGuestSavedOnce(other.deps)).toBe(1);
    expect(other.calls.saved).toEqual([A]);
  });

  it("no guest list: nothing is read, not even the account", async () => {
    const { deps, calls } = handover(memory());
    expect(await handGuestSavedOnce(deps)).toBe(0);
    expect(calls.account).toBe(0);
    const refusing = handover(memory(true));
    expect(await handGuestSavedOnce(refusing.deps)).toBe(0);
    expect(refusing.calls.account).toBe(0);
  });

  it("a project gone since (L2's 404) is skipped and the rest are taken; nobody signed in takes nothing", async () => {
    const store = memory();
    writeGuestSaved([A, B, C], store);
    const { deps, calls } = handover(store, "acc-1", [B]);
    expect(await handGuestSavedOnce(deps)).toBe(2);
    expect(calls.saved).toEqual([A, B, C]);
    const nobody: Handover = { store: memory(), account: async () => ({ ok: false }), save: async () => ({ ok: true }) };
    writeGuestSaved([A], nobody.store);
    expect(await handGuestSavedOnce(nobody)).toBe(0);
    expect(nobody.store?.getItem(accountKey("acc-1"))).toBeNull();
  });

  it("the board's one read waits for it, and «المحفوظات» reads itself again when anything was taken", () => {
    const SRC = join(__dirname, "..", "..");
    const button = readFileSync(join(SRC, "components/requests/CardSaveButton.tsx"), "utf8");
    expect(button).toMatch(/inflight \?\?= handGuestSavedOnce\(\)\s+\.catch\(\(\) => 0\)\s+\.then\(\(\) => savedIds\("request"\)\)/);
    const handoverSrc = readFileSync(join(SRC, "components/me/GuestSavedHandover.tsx"), "utf8");
    expect(handoverSrc).toContain("if (live && taken > 0) router.refresh();");
    const page = readFileSync(join(SRC, "app/me/saved/page.tsx"), "utf8");
    expect(page).toContain('{signInFrom(process.env) === "api" && <GuestSavedHandover />}');
  });
});

describe("a guest's bookmark on the card, in a build for the new backend", () => {
  it("is drawn for a guest too, keeps the toggle in this browser and sends nothing", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.resetModules();
    const saved = { put: 0 };
    vi.doMock("@/lib/api/saved", () => ({
      savedIds: async () => ({ ok: true, data: { ids: [] } }),
      saveItem: async () => (saved.put++, { ok: true, data: {} }),
      unsaveItem: async () => ({ ok: true, data: {} }),
    }));
    const store = memory();
    vi.stubGlobal("window", { localStorage: store, addEventListener: () => {} });
    try {
      const { guestProjects } = await import("@/components/requests/CardSaveButton");
      guestProjects.subscribe(() => {});
      expect([...(guestProjects.snapshot() ?? [])]).toEqual([]);
      guestProjects.set(A, true);
      expect(readGuestSaved(store)).toEqual([A]);
      guestProjects.set(A, false);
      expect(readGuestSaved(store)).toEqual([]);
      expect(saved.put).toBe(0);
      const src = readFileSync(join(__dirname, "..", "..", "components/requests/CardSaveButton.tsx"), "utf8");
      // Nothing on a Firebase build, nor on one's own project where the board knows it is (ownCard.ts; the app's `viewerOwnsRequest`),
      // nor drawn while the board has asked and not been answered (`own` is then «waiting»: mounted, the read out, nothing drawn).
      expect(src).toContain("if (builtSignIn !== \"api\" || own === true) return null;");
      expect(src).toContain("if (ids === null || own !== false) return null;");
      expect(src).toContain("<Live projectId={projectId} store={guestProjects} send={null} own={own} />");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.doUnmock("@/lib/api/saved");
      vi.resetModules();
    }
  });
});
