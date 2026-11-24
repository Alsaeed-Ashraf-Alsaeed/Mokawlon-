// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A SIGN-OUT FORGETS THE UNSENT HEARTS (round 3, the Opus review's L6). A press the list did not take is kept in this browser under the
// account's own key (`savedContractors.api|<account>|pending`, `savedPending.ts`); another account never sends it, but it stayed behind a
// sign-out: the contractors somebody tried to save, in a browser the next person uses. `forgetOnSignOut` (the local half of every way out,
// where the offer drafts go) now removes them, of every account, when it is the person who leaves: «خروج» and a deleted account. A sign-in the
// API ended keeps them (`presses: false`): that person did not leave, and the same account's next sign-in sends the press (the review's S1,
// K-401: kept under the page's account), as the app's mark is.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { forgetAllMarks, pendingKey, readMarks, writeMarks } from "@/lib/savedPending";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";

const A = "0b6f1a52-6c1e-4a57-9a0e-2f3a4b5c6d7e";
const B = "1c7a2b63-7d2f-4b68-8b1f-3a4b5c6d7e8f";
const ME = "0e9b1c2d-3f40-4a51-8b62-7c83d94ea5f6";
const OTHER = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a";
const KEY = "savedContractors.api";
const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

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
/** A browser that holds two accounts' unsent hearts, the hand-over's mark, the guest list and unrelated keys. */
function browser() {
  const s = memory();
  writeMarks(s, KEY, ME, { [A]: true });
  writeMarks(s, KEY, OTHER, { [B]: false });
  s.setItem(`${KEY}|${ME}`, JSON.stringify([A]));
  s.setItem(KEY, JSON.stringify([B]));
  s.setItem("bidDefaultMessage", "رسالتي");
  s.setItem(`savedRequests.api|${ME}|pending`, JSON.stringify({ [A]: true }));
  return s;
}

afterEach(() => vi.unstubAllGlobals());

describe("forgetAllMarks", () => {
  it("removes every account's unsent hearts of the lists named, and nothing else the browser keeps", () => {
    const s = browser();
    forgetAllMarks([KEY], s);
    expect([...s.data.keys()].sort()).toEqual([KEY, `${KEY}|${ME}`, "bidDefaultMessage", `savedRequests.api|${ME}|pending`].sort());
    expect(readMarks(s, KEY, ME)).toEqual({});
    expect(readMarks(s, KEY, OTHER)).toEqual({});
  });

  it("a browser that refuses its storage, or has none, is a sign-out all the same", () => {
    expect(() => forgetAllMarks([KEY], null)).not.toThrow();
    const refusing = { get length(): number { throw new Error("blocked"); }, key: () => null, removeItem: () => {} } as unknown as Storage;
    expect(() => forgetAllMarks([KEY], refusing)).not.toThrow();
  });
});

describe("the sign-out", () => {
  it("forgetOnSignOut() forgets the unsent hearts, of every account, beside the offer drafts", async () => {
    const s = browser();
    vi.stubGlobal("window", { localStorage: s });
    await forgetOnSignOut();
    expect(s.data.has(pendingKey(KEY, ME)) || s.data.has(pendingKey(KEY, OTHER))).toBe(false);
    expect(s.data.get("bidDefaultMessage")).toBe("رسالتي");
  });

  it("forgetOnSignOut({ presses: false }), a sign-in the API ended, keeps them for the same account's next sign-in", async () => {
    const s = browser();
    vi.stubGlobal("window", { localStorage: s });
    await forgetOnSignOut({ presses: false });
    expect(readMarks(s, KEY, ME)).toEqual({ [A]: true });
  });

  it("the person's own ways out take the default and the API's ended session does not (each call site, pinned)", () => {
    expect(site("components/auth/AccountMenu.tsx")).toContain("await forgetOnSignOut();");
    expect(site("components/me/DeleteAccountApi.tsx")).toContain("await forgetOnSignOut();");
    expect(site("components/me/DeleteAccount.tsx")).toContain("await forgetOnSignOut();");
    expect(site("components/auth/SignInEnded.tsx")).toContain("void forgetOnSignOut({ presses: false });");
    const helper = site("lib/auth/forgetOnSignOut.ts");
    expect(helper).toContain("if (options.presses === false) return;");
    expect(helper).toContain("forgetAllMarks([GUEST_CONTRACTORS_KEY]);");
  });

  it("end to end, the real stores: after the sign-out the same account's next page sends nothing it had kept", async () => {
    const s = browser();
    const calls: string[] = [];
    vi.stubGlobal("document", { cookie: "mk_in=1", visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("window", { localStorage: s, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input).replace(/^\/api\/v1/, "");
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const body = url === "/me" ? { id: ME } : url === "/me/saved/contractor" ? { ids: [] } : {};
      return new Response(url.includes("/me/saved/contractor/") ? null : JSON.stringify(body), { status: url.includes("/me/saved/contractor/") ? 204 : 200, headers: { "Content-Type": "application/json" } });
    });
    await forgetOnSignOut();
    vi.resetModules();
    const m = await import("@/components/contractors/savedContractors");
    const ids = m.signedInContractors();
    const off = ids.subscribe(() => {});
    for (let i = 0; i < 12; i++) await new Promise<void>((r) => setTimeout(r, 0));
    expect(calls.filter((c) => c.startsWith("PUT ") || c.startsWith("DELETE ")), "nothing kept is sent").toEqual([]);
    expect(ids.snapshot()?.has(A), "and nothing is laid over the list").toBe(false);
    off();
  });
});
