// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A customer is never shown the projects board (the app's seesProjectsBoard; the owner, 12 Nov 2026: «projects listing
// should not appear to the normal user»): the app's customer has no «المشاريع» tab and finds their projects in «مشاريعي» on
// «حسابي». The site sends a signed-in customer who reaches /requests to «مشاريعي»; a guest and a contractor keep the board,
// and an account that did not answer is sent nowhere.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The browser's half stood in: an effect runs when the component does, the sign-in mark is held, and the account's
// answer is whatever the test says.
const seen = vi.hoisted(() => ({ marked: true, answer: null as unknown, replaced: [] as string[], asked: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: () => unknown) => { effect(); },
  useSyncExternalStore: () => seen.marked,
}));
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: (to: string) => { seen.replaced.push(to); }, refresh: () => {}, push: () => {} }),
}));
vi.mock("@/components/HiddenFromOwner", () => ({
  askAndReadOnReturn: (_owned: unknown, read: (r: unknown) => unknown, tell: (v: unknown) => void) => {
    seen.asked++;
    tell(read(seen.answer));
    return () => {};
  },
}));

import { NoBoardForCustomers } from "@/components/requests/NoBoardForCustomers";
import { CUSTOMER_PROJECTS, boardViewerOf } from "@/lib/models/boardOwn";
import { ME_SECTIONS } from "@/components/me/sections";
import { MY_PROJECTS_TITLE } from "@/lib/models/myProject";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
const me = (role: string) => ({ ok: true, status: 200, data: { role } });

beforeEach(() => {
  seen.marked = true;
  seen.answer = null;
  seen.replaced = [];
  seen.asked = 0;
});

describe("the app's rule (projects_board.dart, home_page.dart)", () => {
  it("a guest or an account that is not a customer's; the «المشاريع» tab only for a signed-in one the profile says so", () => {
    expect(repo("mobile-app/lib/logic/users_cubit/projects_board.dart")).toContain("guest || (user != null && !user.wasCustomer);");
    const home = repo("mobile-app/lib/ui/pages/home_page.dart");
    expect(home).toMatch(/if \(!isGuestUser && seesBoard\)\n\s+_HomeTab\(\n\s+id: _TabId\.requests,\n\s+label: 'المشاريع',/);
    // What a customer has instead: «مشاريعي» on «حسابي».
    expect(home).toContain("a customer's projects are «مشاريعي» on حسابي");
    expect(ME_SECTIONS.find((s) => s.title === MY_PROJECTS_TITLE)?.href).toBe(CUSTOMER_PROJECTS);
  });

  it("who the board is for, from the account's answer: a customer's, another's, or undecided", () => {
    expect(boardViewerOf(me("customer") as never)).toBe("customer");
    expect(boardViewerOf(me("contractor") as never)).toBe("board");
    expect(boardViewerOf({ ok: false, status: 0, error: { code: "network" } } as never)).toBeNull();
    expect(boardViewerOf({ ok: true, status: 200, data: {} } as never)).toBeNull();
    expect(boardViewerOf({ ok: true, status: 200, data: null } as never)).toBeNull();
  });
});

describe("the board's gate", () => {
  it("is on the board, and draws nothing", () => {
    const page = repo("webapp/src/app/requests/(board)/page.tsx");
    expect(page).toContain("<NoBoardForCustomers />");
    seen.answer = me("contractor");
    expect(NoBoardForCustomers()).toBeNull();
  });

  it("sends a signed-in customer to «مشاريعي», and nobody else anywhere", () => {
    seen.answer = me("customer");
    NoBoardForCustomers();
    expect(seen.replaced).toEqual([CUSTOMER_PROJECTS]);
    for (const answer of [me("contractor"), { ok: false, status: 0, error: { code: "network" } }, { ok: true, status: 200, data: {} }]) {
      seen.replaced = [];
      seen.answer = answer;
      NoBoardForCustomers();
      expect(seen.replaced, JSON.stringify(answer)).toEqual([]);
    }
  });

  it("asks nothing of a guest", () => {
    seen.marked = false;
    seen.answer = me("customer");
    NoBoardForCustomers();
    expect(seen.asked).toBe(0);
    expect(seen.replaced).toEqual([]);
  });

  it("the funnel has no last screen of its own since 0511: the project form it draws sends its customer to «مشاريعي» (the engine's landing), never to the board", () => {
    const form = repo("webapp/src/components/QuoteRequestForm.tsx");
    expect(form).not.toContain('href="/requests"');
    expect(form).not.toContain("تصفح المقاولين");
    expect(repo("webapp/src/components/me/apiRequestEngine.ts")).toContain('landing: "/me/requests",');
    expect(repo("webapp/src/components/me/RequestForm.tsx")).toContain("engine.landing");
    expect(CUSTOMER_PROJECTS).toBe("/me/requests");
  });
});
