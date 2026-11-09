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
    href: "/requests/2026-10-23-09-00-00-000000", planHref: null, requestId: null,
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
      planHref: `/me/offers/${P(1)}/plan`, requestId: P(1),
    });
  });

  it("SITE-CONTRACTOR-PLAN: an approved quote, and only one, opens the project's payment schedule as its contractor's", async () => {
    const { offerRowFromMine } = await import("@/lib/data/myOffers");
    const rows = (await offers([
      ROW(1, "inProgress", { status: "approved" }), ROW(2, "completed", { status: "approved" }),
      ROW(3, "open", { status: "pending" }), ROW(4, "inProgress", { status: "rejected" }), ROW(5, "open", { status: "withdrawn" }),
      // Approved on a project D19 no longer lists (taken down, or its customer gone): E1 would answer nothing for it.
      ROW(6, null, { status: "approved" }),
    ])).map(offerRowFromMine);
    expect(rows.map((r) => r.planHref)).toEqual([`/me/offers/${P(1)}/plan`, `/me/offers/${P(2)}/plan`, null, null, null, null]);
    // The page that address opens is the contractor's own (its own test: planFlow.test.ts).
    expect(read("app/me/offers/[id]/plan/page.tsx")).toContain("if (!quote || quote.status !== \"approved\") return { me, hired: false, view: null };");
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

  it("hands on no account id core's row carries, and the project's id only as the address «سحب العرض» and the schedule use", async () => {
    const { offerRowFromMine } = await import("@/lib/data/myOffers");
    const rows = await offers([ROW(1, "open")]);
    // CONTROL: core's row does carry all three.
    for (const id of [ME, PROPOSER, P(1)]) expect(JSON.stringify(rows)).toContain(id);
    const [open] = rows.map(offerRowFromMine);
    for (const id of [ME, PROPOSER]) expect(JSON.stringify(open)).not.toContain(id);
    // The project's id is D14's address for a withdrawal, and nowhere else on the row.
    expect(open.requestId).toBe(P(1));
    expect(JSON.stringify({ ...open, requestId: null })).not.toContain(P(1));
    // Hired: the schedule's address too, and nowhere else.
    const [hired] = (await offers([ROW(1, "inProgress", { status: "approved" })])).map(offerRowFromMine);
    for (const id of [ME, PROPOSER]) expect(JSON.stringify(hired)).not.toContain(id);
    expect(JSON.stringify({ ...hired, planHref: null, requestId: null })).not.toContain(P(1));
    // A quote whose project D19 no longer lists (taken down, or its customer gone) has no address to withdraw by.
    const [gone] = (await offers([ROW(2, null)])).map(offerRowFromMine);
    expect(gone.requestId).toBeNull();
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
  async function run(mode: "api" | "firebase", cursor?: string) {
    server.mode = mode;
    const { default: MyOffersPage } = await import("@/app/me/offers/page");
    const { AppLink } = await import("@/components/nav/AppLink");
    const page = await MyOffersPage({ searchParams: Promise.resolve(cursor === undefined ? {} : { cursor }) });
    const links = all(page, AppLink);
    return {
      page, hrefs: links.filter((e) => e.props.children !== "عروض أقدم").map((e) => String(e.props.href)),
      older: links.filter((e) => e.props.children === "عروض أقدم").map((e) => String(e.props.href)),
    };
  }

  it("on the new backend: the visitor's own quotes, in one transaction, the fifty newest, each project by its slug", async () => {
    database([ROW(1, "open"), ROW(2, "pending"), ROW(3, null)]);
    const { page, hrefs } = await run("api");
    expect(server.asked).toEqual(["asVisitor"]);
    const listing = server.statements.find((s) => s.text.includes("WHERE a.contractor_id = app_account_id()"));
    expect(listing?.values).toEqual([null, 51]);
    // Fifty asked, as Firebase's list reads fifty: core clamps any ask to fifty, so the statement alone cannot tell.
    expect(read("app/me/offers/page.tsx")).toContain("await myOwnOffers(tx, { cursor, limit: SHOWN });");
    expect(read("app/me/offers/page.tsx")).toContain("const SHOWN = 50;");
    // One link, the open project's, by its slug; none by an id, none for a project the public page does not show.
    expect(hrefs).toEqual([`/requests/${encodeURIComponent("مشروع-1")}`]);
    expect(JSON.stringify(page)).not.toMatch(/\/requests\/[0-9a-f]{8}-[0-9a-f]{4}-/);
    for (const id of [ME, PROPOSER]) expect(JSON.stringify(page)).not.toContain(id);
  });

  it("SITE-CONTRACTOR-PLAN: a hired contractor's quote links the project and its payment schedule; no other quote links a schedule", async () => {
    database([ROW(1, "inProgress", { status: "approved" }), ROW(2, "open"), ROW(3, null, { status: "approved" })]);
    const { page, hrefs } = await run("api");
    expect(hrefs).toEqual([`/requests/${encodeURIComponent("مشروع-1")}`, `/me/offers/${P(1)}/plan`, `/requests/${encodeURIComponent("مشروع-2")}`]);
    const { AppLink } = await import("@/components/nav/AppLink");
    const plan = all(page, AppLink).filter((e) => String(e.props.href).endsWith("/plan"));
    // In the app's words for its card (plan_entry_card.dart).
    expect(plan.map((e) => e.props.children)).toEqual(["مراحل المشروع والدفعات"]);
    expect(readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/widgets/project_plan/plan_entry_card.dart"), "utf8"))
      .toContain("'مراحل المشروع والدفعات',");
  });

  it("MINE-SET: a page past the fiftieth by D19's own cursor (`?cursor=`), «عروض أقدم» to the next while core hands one back and none on the last; a cursor that is not D19's, or one past rows since removed, back to the first page", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-21 08:00:00.123456+00";
    const id = (n: number) => `01a16${String(n).padStart(3, "0")}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
    const listing = () => server.statements.filter((q) => q.text.includes("WHERE a.contractor_id = app_account_id()"));
    // Fifty-one rows as the database answers, all at one instant: fifty drawn, and the one that says there is another page.
    database(Array.from({ length: 51 }, (_, n) => ROW(1, "open", { id: id(n), sort_key: at })));
    const first = await run("api");
    expect(listing().map((q) => q.values)).toEqual([[null, 51]]);
    expect(all(first.page, "li")).toHaveLength(50);
    expect(first.older).toEqual([`/me/offers?cursor=${encodeURIComponent(encodeCursor("filed", at, id(49)))}`]);
    // The next page: the cursor reaches core as its key and id, and the last page has no link.
    server.statements.length = 0;
    database([ROW(1, "open", { id: id(60), sort_key: at })]);
    const last = await run("api", encodeCursor("filed", at, id(49)));
    expect(listing().map((q) => q.values)).toEqual([[null, 51, at, id(49)]]);
    expect(listing()[0].text).toContain("AND (a.filed_at, a.id) < ($3::timestamptz, $4::uuid)");
    expect([all(last.page, "li").length, last.older]).toEqual([1, []]);
    // Not D19's (another list's cursor names another sort), and past rows since removed: the first page, by a redirect.
    server.statements.length = 0; server.asked.length = 0;
    await expect(run("api", encodeCursor(null, at, id(49)))).rejects.toThrow("NEXT_REDIRECT /me/offers");
    expect(listing()).toEqual([]);
    database([]);
    await expect(run("api", encodeCursor("filed", at, id(49)))).rejects.toThrow("NEXT_REDIRECT /me/offers");
    expect(server.asked.filter((a) => a.startsWith("redirect"))).toEqual(["redirect /me/offers", "redirect /me/offers"]);
    // A first page with nothing on it is the empty state, not a redirect: `?cursor=` with nothing after it too.
    server.asked.length = 0;
    await run("api");
    await run("api", "");
    expect(server.asked).toEqual(["asVisitor", "asVisitor"]);
  });

  it("a Firebase build pages none: a cursor is not read, and no «عروض أقدم»", async () => {
    const { older } = await run("firebase", "anything");
    expect(server.asked).toEqual(["currentPhone", "myOffers (Firebase)"]);
    expect(older).toEqual([]);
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

  it("«سحب العرض»: on the new backend every row whose project D19 lists carries it, by the project's id and the quote's standing; Firebase's rows none", async () => {
    const { WithdrawMyOffer } = await import("@/components/me/WithdrawMyOffer");
    database([ROW(1, "open"), ROW(2, "inProgress", { status: "approved" }), ROW(3, null), ROW(4, "pending", { status: "withdrawn" })]);
    const { page } = await run("api");
    expect(all(page, WithdrawMyOffer).map((e) => e.props)).toEqual([
      { requestId: P(1), status: "pending" }, { requestId: P(2), status: "approved" }, { requestId: P(4), status: "withdrawn" },
    ]);
    const firebase = await run("firebase");
    expect(all(firebase.page, WithdrawMyOffer)).toEqual([]);
    // Firebase's list withdraws nothing: its rows carry no project id.
    expect(read("lib/data/me.ts")).toContain("      planHref: null,\n      requestId: null,\n");
  });
});
