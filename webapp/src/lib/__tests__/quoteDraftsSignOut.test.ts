// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — signing out forgets every offer draft kept in this browser, whoever's (the offer plan §14.8; the app's
// `resetToGuest` → `QuoteDrafts.forgetAll`): the next person to sign in on the device finds none. «خروج», an account deleted
// and a sign-in the API ended each end with it; a sign-out that failed (the person is still signed in) forgets nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";
import { QUOTE_DRAFT_PREFIX } from "@/components/quote/quoteSheetModel";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

/** A Storage the way a browser has it: keys by index, in insertion order. */
function storage(start: Record<string, string>) {
  const kept = new Map(Object.entries(start));
  return {
    kept,
    get length() { return kept.size; },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}

describe("forgetOnSignOut", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("removes every account's offer drafts and nothing else the browser keeps", async () => {
    const s = storage({
      [`${QUOTE_DRAFT_PREFIX}01a1-acc|01b2-project`]: "{}",
      [`${QUOTE_DRAFT_PREFIX}02a2-other|01b3-project`]: "not even json",
      bidDefaultMessage: "رسالتي",
      mutedNotificationChannels: "[]",
    });
    vi.stubGlobal("window", { localStorage: s });
    await forgetOnSignOut();
    expect([...s.kept.keys()]).toEqual(["bidDefaultMessage", "mutedNotificationChannels"]);
  });

  it("a browser that refuses its storage is a sign-out all the same", async () => {
    vi.stubGlobal("window", { get localStorage(): never { throw new Error("blocked"); } });
    await expect(forgetOnSignOut()).resolves.toBeUndefined();
  });
});

describe("every way out of a sign-in forgets them", () => {
  it("the app does it in resetToGuest, for every account on the handset", () => {
    expect(repo("mobile-app/lib/main.dart")).toContain("await QuoteDrafts.forgetAll();");
    expect(repo("mobile-app/lib/ui/widgets/quotes/quote_draft.dart")).toContain("k.startsWith(kQuoteDraftPrefix)");
  });

  it("«خروج» does it once the sign-out went through, not before: a refused one leaves the person signed in with their drafts", () => {
    const menu = site("components/auth/AccountMenu.tsx");
    const refused = menu.indexOf("if (!(await logout()).ok) return;");
    const forgot = menu.indexOf("await forgetOnSignOut();");
    expect(refused).toBeGreaterThan(0);
    expect(forgot).toBeGreaterThan(refused);
    // Both builds reach it: the Firebase branch ends above it too.
    expect(menu.indexOf("fbSignOut(getAuth(firebaseApp))")).toBeLessThan(forgot);
    expect(menu.indexOf("router.replace(\"/\")", forgot)).toBeGreaterThan(forgot);
  });

  it("the header carries none of the sheet's model: the helper loads it when a sign-out happens", () => {
    for (const file of ["components/auth/AccountMenu.tsx", "components/auth/SignInEnded.tsx"]) {
      const src = site(file);
      expect(src, file).not.toMatch(/^import .*quoteSheetModel/m);
      expect(src, file).toContain('import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";');
    }
    const helper = site("lib/auth/forgetOnSignOut.ts");
    expect(helper).toContain('await import("@/components/quote/quoteSheetModel")');
    // Its one static import is the sign-in mark's counter (`signInChangedHands`: the person's leaving moves it at once, before anything awaits), a module the
    // header already carries; nothing of the sheet's model.
    expect([...helper.matchAll(/^import .*$/gm)].map((m) => m[0])).toEqual(['import { signInChangedHands } from "@/lib/auth/signedInMark";']);
  });

  it("a deleted account does it, on the new backend and on Firebase", () => {
    for (const file of ["components/me/DeleteAccountApi.tsx", "components/me/DeleteAccount.tsx"]) {
      const src = site(file);
      expect(src, file).toContain('import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";');
      expect(src, file).toContain("await forgetOnSignOut();");
    }
  });

  it("a sign-in the API ended does it, when the page held one", () => {
    const src = site("components/auth/SignInEnded.tsx");
    const held = src.indexOf("if (!held.current) return;");
    expect(held).toBeGreaterThan(0);
    expect(src.indexOf("void forgetOnSignOut({ presses: false });")).toBeGreaterThan(held);
  });
});
