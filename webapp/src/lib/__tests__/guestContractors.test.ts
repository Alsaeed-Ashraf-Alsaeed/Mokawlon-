// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GUEST'S HEARTED CONTRACTORS (the app's SaveContractorButton: «Works for guests: the shortlist is device-local first, and a
// guest browsing the directory is exactly the person most likely to want to keep a name before deciding to sign up»): kept in
// this browser under the app's own key for that list, apart from the projects', and taken by the account the guest signs in as,
// once, through L2 as `contractor`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GUEST_CONTRACTORS_KEY,
  GUEST_SAVED_KEY,
  accountKey,
  handGuestContractorsOnce,
  handGuestSavedOnce,
  readGuestSaved,
  writeGuestSaved,
  type Handover,
} from "@/lib/guestSaved";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const C = "2d8b3c74-8e30-4c79-9c20-4b5c6d7e8f90";
const SRC = join(__dirname, "..", "..");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as Storage & { data: Map<string, string> };
}

function handover(store: Storage, key: string | undefined, account = "acc-1", refused: string[] = []) {
  const calls = { account: 0, saved: [] as string[] };
  const deps: Handover = {
    store,
    key,
    account: async () => (calls.account++, { ok: true, data: { id: account } }),
    save: async (id) => (calls.saved.push(id), { ok: !refused.includes(id) }),
  };
  return { deps, calls };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("@/lib/api/saved");
  vi.doUnmock("@/lib/api/reviewReplies");
  vi.resetModules();
});

describe("the guest's hearted contractors, in this browser", () => {
  it("are kept under the app's own key for that list: `savedContractors` and its API build's `.api`", () => {
    const store = dart("logic/favourites/saved_contractors.dart");
    expect(store).toContain("prefsKey: 'savedContractors',\n  kind: 'contractor',");
    expect(store).toContain("String get _base => '$_prefsKey.api';");
    expect(GUEST_CONTRACTORS_KEY).toBe("savedContractors.api");
    expect(GUEST_CONTRACTORS_KEY).not.toBe(GUEST_SAVED_KEY);
  });

  it("each list reads and writes its own key: a guest's projects are never read as contractors, nor the other way", () => {
    const store = memory();
    writeGuestSaved([A, B], store);
    writeGuestSaved([C], store, GUEST_CONTRACTORS_KEY);
    expect(readGuestSaved(store)).toEqual([A, B]);
    expect(readGuestSaved(store, GUEST_CONTRACTORS_KEY)).toEqual([C]);
    expect(store.getItem(GUEST_CONTRACTORS_KEY)).toBe(JSON.stringify([C]));
    // The API's ids alone, each once, as the projects' list: a Firebase-era phone is dropped.
    writeGuestSaved([C, "+9665XXXXXXXX", C], store, GUEST_CONTRACTORS_KEY);
    expect(readGuestSaved(store, GUEST_CONTRACTORS_KEY)).toEqual([C]);
  });

  it("an account's mark for the list is under that list's key", () => {
    expect(accountKey("acc-1")).toBe(`${GUEST_SAVED_KEY}|acc-1`);
    expect(accountKey("acc-1", GUEST_CONTRACTORS_KEY)).toBe("savedContractors.api|acc-1");
  });
});

describe("at sign-in, the account takes the guest's hearted contractors once, through L2 as `contractor`", () => {
  it("each guest id is saved for the account, the account is marked under the contractors' key, the guest's list stays", async () => {
    const store = memory();
    writeGuestSaved([A, B], store, GUEST_CONTRACTORS_KEY);
    const { deps, calls } = handover(store, GUEST_CONTRACTORS_KEY);
    expect(await handGuestContractorsOnce(deps)).toBe(2);
    expect(calls.saved).toEqual([A, B]);
    expect(store.getItem(accountKey("acc-1", GUEST_CONTRACTORS_KEY))).toBe(JSON.stringify([A, B]));
    expect(readGuestSaved(store, GUEST_CONTRACTORS_KEY)).toEqual([A, B]);
    // The projects' mark is not set by it, and a repeat sends nothing.
    expect(store.getItem(accountKey("acc-1"))).toBeNull();
    const again = handover(store, GUEST_CONTRACTORS_KEY);
    expect(await handGuestContractorsOnce(again.deps)).toBe(0);
    expect(again.calls.saved).toEqual([]);
  });

  it("a contractor gone since (404) or the account's own profile (409 `self`) is skipped, the rest are taken", async () => {
    const store = memory();
    writeGuestSaved([A, B, C], store, GUEST_CONTRACTORS_KEY);
    const { deps, calls } = handover(store, GUEST_CONTRACTORS_KEY, "acc-1", [B]);
    expect(await handGuestContractorsOnce(deps)).toBe(2);
    expect(calls.saved).toEqual([A, B, C]);
  });

  it("the two lists are handed over independently, each once at a time, and a list with nothing in it reads no account", async () => {
    const store = memory();
    writeGuestSaved([A], store);
    writeGuestSaved([B], store, GUEST_CONTRACTORS_KEY);
    const projects = handover(store, undefined);
    const contractors = handover(store, GUEST_CONTRACTORS_KEY);
    const [p1, p2, c1] = [handGuestSavedOnce(projects.deps), handGuestSavedOnce(projects.deps), handGuestContractorsOnce(contractors.deps)];
    // The same list asked twice at once is one hand-over; the other list is its own.
    expect(p1).toBe(p2);
    expect(c1).not.toBe(p1);
    expect(await Promise.all([p1, c1])).toEqual([1, 1]);
    expect([projects.calls.saved, contractors.calls.saved]).toEqual([[A], [B]]);
    const nothing = handover(memory(), GUEST_CONTRACTORS_KEY);
    expect(await handGuestContractorsOnce(nothing.deps)).toBe(0);
    expect(nothing.calls.account).toBe(0);
  });

  it("the live hand-over saves as `contractor` (L2) and reads the browser's own storage", async () => {
    const saved: Array<[string, string]> = [];
    vi.doMock("@/lib/api/saved", () => ({
      savedIds: async () => ({ ok: true, data: { ids: [] } }),
      saveItem: async (kind: string, id: string) => (saved.push([kind, id]), { ok: true, data: {} }),
      unsaveItem: async () => ({ ok: true, data: {} }),
    }));
    vi.doMock("@/lib/api/reviewReplies", () => ({ myAccount: async () => ({ ok: true, data: { id: "acc-9" } }) }));
    const store = memory();
    vi.stubGlobal("window", { localStorage: store });
    vi.resetModules();
    const g = await import("@/lib/guestSaved");
    g.writeGuestSaved([A], undefined, g.GUEST_CONTRACTORS_KEY);
    g.writeGuestSaved([B]);
    expect(await g.handGuestContractorsOnce()).toBe(1);
    expect(saved).toEqual([["contractor", A]]);
    expect(await g.handGuestSavedOnce()).toBe(1);
    expect(saved).toEqual([["contractor", A], ["request", B]]);
    expect([...store.data.keys()].sort()).toEqual(
      [GUEST_CONTRACTORS_KEY, GUEST_SAVED_KEY, accountKey("acc-9", GUEST_CONTRACTORS_KEY), accountKey("acc-9")].sort(),
    );
  });

  it("«المحفوظات» hands both lists over, and reads itself again when either took anything", () => {
    const src = site("components/me/GuestSavedHandover.tsx");
    expect(src).toContain("Promise.all([handGuestSavedOnce(), handGuestContractorsOnce()])");
    expect(src).toContain("if (live && taken > 0) router.refresh();");
  });
});
