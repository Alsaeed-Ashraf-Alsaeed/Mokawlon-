// منصة مقاولون — the contractor's «عروضي» (/me/offers) on the new backend (W-2q): their own quotes read as the app's API
// build reads them, each project linked by its canonical address and only where its public page shows it, and nothing
// of core's account ids handed to the page.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008011") }));
vi.mock("@/lib/data/me", () => ({
  myOffers: async () => (server.asked.push("myOffers (Firebase)"), [{
    path: "users/+966590008020/askedServices/2026-10-23 09:00:00.000000/applications/+966590008011",
    customerPhone: "+966590008020", serviceDate: "2026-10-23 09:00:00.000000", message: "نستطيع البدء", price: 15000,
    durationDays: 10, materials: "included", status: "pending", date: "2026-10-23 10:00:00.000000",
    href: "/requests/2026-10-23-09-00-00-000000",
  }]),
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("@/components/motion/Reveal", () => ({ Reveal: function Reveal(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

const P = (n: number) => `01a1680${n}-2c3d-7e4f-8a9b-0c1d2e3f4a5b`;
const Q = (n: number) => `01a1681${n}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
/** Account ids core's rows carry and the list never draws: the contractor's own, a visit's proposer. */
const ME = "01a1aaaa-c0c0-7000-8000-000000000001";
const PROPOSER = "01a1bbbb-c0c0-7000-8000-000000000002";

/** core's row for one of the contractor's quotes, on a project in `status` (or none: taken down). */
const ROW = (n: number, status: string | null, extra: Record<string, unknown> = {}) => ({
  id: Q(n), request_id: P(n), contractor_id: ME, contractor_name: "مؤسسة السباكة", contractor_slug: "sabaka",
  contractor_image: "", rating_score: "4.5", rating_count: 8, message: `عرض رقم ${n}`, price: "15000", duration_days: 10,
  valid_days: 14, materials: "included", vat: "excluded", vat_rate: "15", status: "pending", negotiation: "none", rounds: 0,
  visit_at: "2026-10-30T07:00:00Z", visit_status: "proposed", visit_proposed_by: PROPOSER, visit_mine: false,
  filed_at: `2026-10-2${n}T08:00:00Z`, decided_at: null, proposed_stages: [],
  cost_labour: "0", cost_materials: "0", cost_equipment: "0", cost_other: "0", sort_key: `2026-10-2${n} 08:00:00+00`,
  request_id_seen: status === null ? null : P(n), request_slug: status === null ? null : `مشروع-${n}`,
  request_details: status === null ? null : "ترميم حمامين", request_status: status, request_city: status === null ? null : 10,
  ...extra,
});
function database(rows: unknown[]) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: ME, phone: "+966590008011", name: "مؤسسة السباكة", nafath: false, has_profile: true, verification_status: "none" }];
    if (text.includes("WHERE a.contractor_id = app_account_id()")) return rows;
    return [];
  };
}

beforeEach(() => {
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
});
afterEach(() => { vi.unstubAllEnvs(); });

async function offers(rows: unknown[]) {
  const { myOffers } = await import("../../../../backend/core/src/application-read.ts");
  database(rows);
  return (await myOffers({ query: async (t: string, v?: unknown[]) => ({ rows: server.answer(t, v) }) } as never, { limit: 50 })).items;
}

describe("a quote as «عروضي» lists it (offerRowFromMine)", () => {
  it("its address, message, standing, price, duration, materials and filing, as the app reads them", async () => {
    const { offerRowFromMine } = await import("@/lib/data/myOffers");
    const [row] = (await offers([ROW(1, "open", { status: "approved", materials: "excluded", price: "0", duration_days: 0 })])).map(offerRowFromMine);
    expect(row).toEqual({
      path: Q(1), customerPhone: "", serviceDate: "", message: "عرض رقم 1", price: 0, durationDays: 0, materials: "excluded",
      status: "approved", date: "2026-10-21T08:00:00.000Z", href: `/requests/${encodeURIComponent("مشروع-1")}`,
    });
  });

  it("links a project by its slug wherever the public page shows it, and nowhere else", async () => {
    const { offerRowFromMine } = await import("@/lib/data/myOffers");
    const rows = (await offers([
      ROW(1, "open"), ROW(2, "inProgress"), ROW(3, "closed"), ROW(4, "completed"), ROW(5, "pending"), ROW(6, "rejected"), ROW(7, null),
    ])).map(offerRowFromMine);
    expect(rows.map((r) => r.href)).toEqual([
      ...[1, 2, 3, 4].map((n) => `/requests/${encodeURIComponent(`مشروع-${n}`)}`), null, null, null,
    ]);
  });

  it("hands on no account id core's row carries, nor the project's id", async () => {
    const { offerRowFromMine } = await import("@/lib/data/myOffers");
    const rows = await offers([ROW(1, "open")]);
    // CONTROL: core's row does carry all three.
    for (const id of [ME, PROPOSER, P(1)]) expect(JSON.stringify(rows)).toContain(id);
    const handed = JSON.stringify(rows.map(offerRowFromMine));
    for (const id of [ME, PROPOSER, P(1)]) expect(handed).not.toContain(id);
  });
});

describe("«عروضي», run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  async function run(mode: "api" | "firebase") {
    server.mode = mode;
    const { default: MyOffersPage } = await import("@/app/me/offers/page");
    const { AppLink } = await import("@/components/nav/AppLink");
    const page = await MyOffersPage();
    return { page, hrefs: all(page, AppLink).map((e) => String(e.props.href)) };
  }

  it("on the new backend: the visitor's own quotes, in one transaction, the fifty newest, each project by its slug", async () => {
    database([ROW(1, "open"), ROW(2, "pending"), ROW(3, null)]);
    const { page, hrefs } = await run("api");
    expect(server.asked).toEqual(["asVisitor"]);
    const listing = server.statements.find((s) => s.text.includes("WHERE a.contractor_id = app_account_id()"));
    expect(listing?.values).toEqual([null, 51]);
    // Fifty asked, as Firebase's list reads fifty: core clamps any ask to fifty, so the statement alone cannot tell.
    expect(read("app/me/offers/page.tsx")).toContain("await myOwnOffers(tx, { limit: 50 });");
    // One link, the open project's, by its slug; none by an id, none for a project the public page does not show.
    expect(hrefs).toEqual([`/requests/${encodeURIComponent("مشروع-1")}`]);
    expect(JSON.stringify(page)).not.toMatch(/\/requests\/[0-9a-f]{8}-[0-9a-f]{4}-/);
    for (const id of [ME, PROPOSER]) expect(JSON.stringify(page)).not.toContain(id);
  });

  it("on the new backend nobody signed in goes to sign in", async () => {
    server.visitor = false;
    await expect(run("api")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Foffers");
  });

  it("a Firebase build reads Firebase's offers and links each by its row's address, never the new backend", async () => {
    const { hrefs } = await run("firebase");
    expect(server.asked).toEqual(["currentPhone", "myOffers (Firebase)"]);
    expect(hrefs).toEqual(["/requests/2026-10-23-09-00-00-000000"]);
  });

  it("Firebase's row keeps the address its date makes, as the page linked it before", () => {
    expect(read("lib/data/me.ts")).toContain('      href: `/requests/${requestSlugFor(parts[3] ?? "")}`,');
  });
});
