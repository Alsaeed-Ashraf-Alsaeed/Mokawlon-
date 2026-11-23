// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The old id of a project, on the pages that keep core's `myRequestById` (the offers, the accepted offer and the plan; the review's S1, B0 round 3):
// it reads no hidden project and no replaced one, by design, and the app follows both — `fetchMineDetail` follows `error.replacedBy` to the
// replacement (requests_owner.dart), and since 0511 D10 reads a standing takedown to its owner, whose page is read-only and has no offers. So on the
// MISS alone each page asks `missedProjectOf` (two key reads at most, owner-only) and sends the customer to the replacement or to the read-only page,
// never a 404. A project that is not theirs, and an id that is not a project's, stay not found.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const stood = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase",
  missed: null as null | { replacedBy: string } | { takenDown: true },
  asked: [] as string[],
  statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => stood.mode }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => "none" }));
vi.mock("@/lib/data/missedProject", () => ({ missedProjectOf: async (id: string) => (stood.asked.push(id), stood.missed) }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    const tx = { query: async (text: string, values?: unknown[]) => (stood.statements.push({ text, values }), { rows: stood.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("Firebase is not read"); } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

const OLD = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const NEW = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const exactly = (href: string) => new RegExp(`^NEXT_REDIRECT ${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

const PAGES = {
  offers: () => import("@/app/me/requests/[date]/offers/page").then((m) => m.default({ params: Promise.resolve({ date: OLD }), searchParams: Promise.resolve({}) })),
  accepted: () => import("@/app/me/requests/[date]/accepted/page").then((m) => m.default({ params: Promise.resolve({ date: OLD }) })),
  plan: () => import("@/app/me/requests/[date]/plan/page").then((m) => m.default({ params: Promise.resolve({ date: OLD }) })),
};

beforeEach(() => {
  stood.mode = "api"; stood.missed = null; stood.asked.length = 0; stood.statements.length = 0;
  // The plan page's own read: the account, and no project of the visitor's under that id (the miss).
  stood.answer = (text) => (text.includes("FROM accounts a")
    ? [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }] : []);
});

describe("the three pages, on a miss", () => {
  it("a project its customer replaced: the offers page opens the replacement's offers (the app follows `replacedBy` to its offers); the accepted-offer and plan pages its page — a new project has no hire and no plan", async () => {
    stood.missed = { replacedBy: NEW };
    await expect(PAGES.offers()).rejects.toThrow(exactly(`/me/requests/${NEW}/offers`));
    await expect(PAGES.accepted()).rejects.toThrow(exactly(`/me/requests/${NEW}`));
    await expect(PAGES.plan()).rejects.toThrow(exactly(`/me/requests/${NEW}`));
    expect(stood.asked).toEqual([OLD, OLD, OLD]);
  });

  it("a project a report's takedown hid: the read-only page of the project, which has no offers (all three)", async () => {
    stood.missed = { takenDown: true };
    for (const page of ["offers", "accepted", "plan"] as const) await expect(PAGES[page](), page).rejects.toThrow(exactly(`/me/requests/${OLD}`));
  });

  it("anything else is still not found: a project that is not the visitor's, an id that is no project's", async () => {
    stood.missed = null;
    for (const page of ["offers", "accepted", "plan"] as const) await expect(PAGES[page](), page).rejects.toThrow("NEXT_NOT_FOUND");
    expect(stood.asked).toEqual([OLD, OLD, OLD]);
  });

  it("a Firebase build asks nothing of the new backend: the plan page is not found, the others read their own (no replacement to follow)", async () => {
    stood.mode = "firebase";
    stood.missed = { replacedBy: NEW };
    await expect(PAGES.offers()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(PAGES.accepted()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(stood.asked).toEqual([]);
  });

  it("the question is asked on the MISS alone: each page's source asks it inside the none branch, and only these three pages keep myRequestById", () => {
    const at = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");
    for (const f of ["app/me/requests/[date]/offers/page.tsx", "app/me/requests/[date]/accepted/page.tsx", "app/me/requests/[date]/plan/page.tsx"]) {
      const src = at(f);
      expect(src.indexOf("missedProjectOf("), f).toBeGreaterThan(src.indexOf('found === "none"'));
      expect(src.match(/missedProjectOf\(/g), f).toHaveLength(1);
    }
    expect(at("app/me/requests/[date]/plan/page.tsx")).toContain("await myRequestById(tx, id)");
    expect(at("lib/data/myProjectOffers.ts")).toContain('page === "project" ? myRequestOrTakedownById(tx, id) : myRequestById(tx, id)');
  });
});

describe("missedProjectOf, the question itself", () => {
  async function ask(id: string) {
    vi.resetModules();
    vi.doUnmock("@/lib/data/missedProject");
    const { missedProjectOf } = await import("@/lib/data/missedProject");
    return missedProjectOf(id);
  }
  const ROW = {
    id: OLD, slug: "ترميم", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status: "open", review_note: "",
    city_id: 10, district_id: null, project_type_key: null, contract_scope: null, budget_min: "0", budget_max: "0",
    is_urgent: false, applications_count: 3, posted_at: "2026-10-23T06:00:00Z", published_at: "2026-10-23T07:00:00Z",
    completed_at: null, location_url: "", specs: {}, lng: null, lat: null, trade_ids: [], site_photos: [], inspiration_photos: [], taken_down: true,
  };

  it("a takedown that stands is read first (D10's route) and is the answer; a replaced one is not read there and is followed; neither is none", async () => {
    stood.answer = (text) => (text.includes("FROM requests r") ? [ROW] : []);
    expect(await ask(OLD)).toEqual({ takenDown: true });
    expect(stood.statements.map((s) => (s.text.includes("my_content_taken_down") ? "takedown" : "other"))).toEqual(["takedown"]);
    stood.statements.length = 0;
    stood.answer = (text) => (text.includes("WITH RECURSIVE chain") ? [{ id: NEW }] : []);
    expect(await ask(OLD)).toEqual({ replacedBy: NEW });
    expect(stood.statements.map((s) => (s.text.includes("WITH RECURSIVE chain") ? "replacementOf" : "takedown"))).toEqual(["takedown", "replacementOf"]);
    stood.statements.length = 0;
    stood.answer = () => [];
    expect(await ask(OLD)).toBeNull();
  });

  it("an id that is no project's binds nothing and asks nothing; both reads are owner-only", async () => {
    stood.statements.length = 0;
    expect(await ask("not-an-id")).toBeNull();
    expect(stood.statements).toEqual([]);
    stood.answer = () => [];
    await ask(OLD);
    expect(stood.statements.find((s) => s.text.includes("my_content_taken_down"))?.text).toContain("r.customer_id = app_account_id()");
    expect(stood.statements.find((s) => s.text.includes("WITH RECURSIVE chain"))?.text).toContain("o.customer_id = app_account_id() AND n.customer_id = app_account_id()");
  });
});
