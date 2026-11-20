// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A customer has no projects entry in the header (worker V14, 20 Nov 2026), as the app's bar has no «المشاريع» tab for one
// (home_page.dart `if (!isGuestUser && seesBoard)`; the owner, 12 Nov 2026: «projects listing should not appear to the
// normal user»): the row and the sheet draw one list, the whole nav for a guest and a contractor, and the nav without
// «طلبات المشاريع» once a signed-in visitor's own account says customer. React is stood in by a small one here: a render
// returns what the component draws, and its effects run after it, as React runs them after the commit.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const seen = vi.hoisted(() => ({
  signedIn: false,
  built: "api" as "api" | "firebase",
  asked: 0,
  stopped: 0,
  tell: null as ((r: unknown) => void) | null,
}));

// One component's worth of React: one state cell, one effect, run after the render when its deps change.
const hooks = vi.hoisted(() => ({
  cell: undefined as unknown,
  deps: null as unknown[] | null,
  cleanup: null as null | (() => void),
  pending: null as null | { effect: () => void | (() => void); deps?: unknown[] },
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    if (hooks.cell === undefined) hooks.cell = initial;
    return [hooks.cell, (v: unknown) => { hooks.cell = v; }];
  },
  useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
    hooks.pending = { effect, deps };
  },
}));
vi.mock("@/components/auth/AccountMenu", async (original) => ({
  ...(await original<object>()),
  useSignedIn: () => seen.signedIn,
}));
vi.mock("@/lib/auth/builtSignIn", () => ({
  get builtSignIn() {
    return seen.built;
  },
}));
vi.mock("@/components/HiddenFromOwner", () => ({
  askAndReadOnReturn: (owned: unknown, read: (r: unknown) => unknown, tell: (v: unknown) => void) => {
    expect(owned).toEqual({ accountId: "" });
    seen.asked++;
    seen.tell = (r) => tell(read(r));
    return () => {
      seen.stopped++;
    };
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import { navFor, useIsCustomer } from "@/components/SiteHeader";

const SRC = join(__dirname, "..", "..", "..");
const ROOT = join(SRC, "..", "..");
const me = (role: string) => ({ ok: true, status: 200, data: { role } });
const FAILED = { ok: false, status: 0, error: { code: "network" } };

/** One render of the hook, then its effect, as React commits: what the render drew is returned. */
function render(): boolean {
  const drawn = useIsCustomer();
  const next = hooks.pending;
  hooks.pending = null;
  // No deps: React runs the effect after every render.
  if (next && (!next.deps || hooks.deps === null || next.deps.some((d, i) => !Object.is(d, hooks.deps![i])))) {
    hooks.cleanup?.();
    hooks.deps = next.deps ?? null;
    hooks.cleanup = (next.effect() as (() => void) | undefined) ?? null;
  }
  return drawn;
}

beforeEach(() => {
  seen.signedIn = false;
  seen.built = "api";
  seen.asked = 0;
  seen.stopped = 0;
  seen.tell = null;
  hooks.cell = undefined;
  hooks.deps = null;
  hooks.cleanup = null;
  hooks.pending = null;
});

describe("the app's rule (home_page.dart)", () => {
  it("the «المشاريع» tab only for a signed-in account the profile says is not a customer's", () => {
    const home = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/home_page.dart"), "utf8");
    expect(home).toMatch(/if \(!isGuestUser && seesBoard\)\n\s+_HomeTab\(\n\s+id: _TabId\.requests,\n\s+label: 'المشاريع',/);
    expect(readFileSync(join(ROOT, "mobile-app/lib/logic/users_cubit/projects_board.dart"), "utf8"))
      .toContain("guest || (user != null && !user.wasCustomer);");
  });
});

describe("the nav a visitor is shown", () => {
  it("a guest's and a contractor's: all four entries, the projects board among them", () => {
    expect(navFor(false).map((i) => i.label)).toEqual(["العقارات", "المقاولون", "طلبات المشاريع", "سوق المواد"]);
    expect(navFor(false).find((i) => i.label === "طلبات المشاريع")?.href).toBe("/requests");
  });

  it("a customer's: the same, in the same order, without «طلبات المشاريع», and each group whole", () => {
    expect(navFor(true).map((i) => i.href)).toEqual(["/properties", "/contractors", "/marketplace"]);
    expect(navFor(true).filter((i) => i.children)).toEqual(navFor(false).filter((i) => i.children));
    // Nothing else of the header leads to the board.
    expect(JSON.stringify(navFor(true))).not.toContain('"/requests');
  });

  it("the row and the sheet both draw that one list, chosen by the visitor's account", () => {
    const header = readFileSync(join(SRC, "components/SiteHeader.tsx"), "utf8");
    expect(header).toContain("const nav = navFor(useIsCustomer());");
    expect(header.match(/\{nav\.map\(\(entry(, i)?\) => \(/g)).toHaveLength(2);
    expect(header).not.toContain("NAV.map(");
  });
});

describe("who is a customer, as the header learns it", () => {
  it("a guest is asked nothing, and keeps the whole nav", () => {
    expect(render()).toBe(false);
    expect(render()).toBe(false);
    expect(seen.asked).toBe(0);
  });

  it("a build for Firebase asks nothing, signed in or not", () => {
    seen.built = "firebase";
    seen.signedIn = true;
    expect(render()).toBe(false);
    expect(seen.asked).toBe(0);
  });

  it("a signed-in visitor: the entry stays until the account answers, and goes on a customer's answer", () => {
    seen.signedIn = true;
    expect(render()).toBe(false);
    expect(seen.asked).toBe(1);
    seen.tell!(me("customer"));
    expect(render()).toBe(true);
    // One read for the sign-in: a re-render asks nothing more (the read again on the tab's return is askAndReadOnReturn's).
    expect(seen.asked).toBe(1);
  });

  it("a contractor keeps it; a failed read decides nothing either way", () => {
    seen.signedIn = true;
    render();
    seen.tell!(me("contractor"));
    expect(render()).toBe(false);
    seen.tell!(FAILED);
    expect(render()).toBe(false);
    seen.tell!(me("customer"));
    expect(render()).toBe(true);
    // A customer's account whose read fails when the tab comes back is still a customer's.
    seen.tell!(FAILED);
    expect(render()).toBe(true);
    seen.tell!({ ok: true, status: 200, data: {} });
    expect(render()).toBe(true);
  });

  it("a sign-out stops the reads and forgets the answer: the next account in this tab is asked afresh", () => {
    seen.signedIn = true;
    render();
    seen.tell!(me("customer"));
    expect(render()).toBe(true);
    seen.signedIn = false;
    // The render that follows the sign-out draws the whole nav, before any effect has run.
    expect(render()).toBe(false);
    expect(seen.stopped).toBe(1);
    seen.signedIn = true;
    // A contractor signing in next is not drawn as the customer before them while their own account is read.
    expect(render()).toBe(false);
    expect(seen.asked).toBe(2);
    seen.tell!(me("contractor"));
    expect(render()).toBe(false);
  });
});
