// منصة مقاولون — the contractor's «عروضي» (/me/offers) as the app's current my_offers_page.dart reads it: on the new backend
// ONE transaction as the visitor — core's myOffers (D19) under the chip and the order the address asks (`?chip=`
// `?sort=`), from its cursor (`?cursor=`), fifteen at most (the app's page), with every chip's count on the first page and
// each offer's talk inline — every offer a card opening «عرضي على هذا المشروع» by its project's id, keyset pages the list
// grows by (the page's Server Function, fifteen more under the same chip and order), and nothing of core's account ids
// handed to the page; on Firebase, its fifty newest documents, unpaged. Run with its server reads stood in; the offers'
// SQL is core's own, against a stood-in database.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { isValidElement, cloneElement, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
  core: [] as unknown[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
// The session's chip and order (myOffersView.test.ts): none kept here, so the address's own are the ones asked.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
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
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({
    cardPlaceNames: async ({ cityId }: { cityId: number | null }) =>
      (server.asked.push(`city ${cityId}`), { city: cityId === 10 ? "الرياض" : null, district: null }),
  }),
}));
// What the page asks core, recorded, and core's own answer to it.
vi.mock("../../../../backend/core/src/application-read.ts", async (original) => {
  const real = await original<typeof import("../../../../backend/core/src/application-read.ts")>();
  return { ...real, myOffers: async (tx: never, opts: never) => (server.core.push(opts), real.myOffers(tx, opts)) };
});
vi.mock("@/components/me/MeShell", () => ({ MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");

const P = (n: number) => `01a1680${n}-2c3d-7e4f-8a9b-0c1d2e3f4a5b`;
const Q = (n: number) => `01a1681${n}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
/** Account ids core's rows carry and the page never draws: the contractor's own, a visit's proposer, a round's author. */
const ME = "01a1aaaa-c0c0-7000-8000-000000000001";
const PROPOSER = "01a1bbbb-c0c0-7000-8000-000000000002";
const AUTHOR = "01a1cccc-c0c0-7000-8000-000000000003";

/** core's row for one of the contractor's quotes, on a project in `status` (or none: one D19 no longer lists). */
const ROW = (n: number, status: string | null, extra: Record<string, unknown> = {}) => ({
  id: Q(n), request_id: P(n), contractor_id: ME, contractor_name: "مؤسسة السباكة", contractor_slug: "sabaka",
  contractor_image: "", rating_score: "4.5", rating_count: 8, message: `عرض رقم ${n}`, price: "15000", duration_days: 10,
  valid_days: 14, materials: "included", vat: "excluded", vat_rate: "15", status: "pending", negotiation: "none", rounds: 0,
  visit_at: "2026-10-30T07:00:00Z", visit_status: "proposed", visit_proposed_by: PROPOSER, visit_mine: false,
  filed_at: `2026-10-2${n % 10}T08:00:00Z`, decided_at: null, lost_to_hire: false, proposed_stages: [],
  cost_labour: "0", cost_materials: "0", cost_equipment: "0", cost_other: "0", sort_key: `2026-10-2${n % 10} 08:00:00+00`,
  request_id_seen: status === null ? null : P(n), request_slug: status === null ? null : `مشروع-${n}`,
  request_details: status === null ? null : `ترميم رقم ${n}`, request_status: status, request_city: status === null ? null : 10,
  chip: status === null ? "closed" : "open",
  ...extra,
});
/** The rounds core reads for the page, by quote. */
let ROUNDS: Record<string, unknown[]> = {};
const isList = (t: string) => t.includes("WHERE a.contractor_id = app_account_id()") && t.includes("ORDER BY");
const isCounts = (t: string) => t.includes("count(*) FILTER (WHERE");
function database(rows: unknown[], counts: Record<string, number> = { all: rows.length }) {
  server.answer = (text, values) => {
    if (isList(text)) return rows;
    if (isCounts(text)) return [counts];
    if (text.includes("WHERE application_id = ANY($1::uuid[])")) {
      const ids = (values?.[0] ?? []) as string[];
      return ids.flatMap((id) => (ROUNDS[id] ?? []).map((r) => ({ application_id: id, ...(r as object) })));
    }
    return [];
  };
}
const listing = () => server.statements.filter((s) => isList(s.text));

beforeEach(() => {
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => []; server.core.length = 0;
  server.mode = "api"; ROUNDS = {};
});
afterEach(() => { vi.unstubAllEnvs(); });

type El = ReactElement<Record<string, unknown>>;
/** The page with its server parts run: each async component awaited where it stands (the Suspense's offers). */
async function resolve(node: unknown): Promise<unknown> {
  if (Array.isArray(node)) return Promise.all(node.map(resolve));
  if (!isValidElement(node)) return node;
  const el = node as El;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolve(await (el.type as (p: unknown) => Promise<unknown>)(el.props));
  }
  if (el.props.children === undefined) return el;
  return cloneElement(el, undefined, ...([await resolve(el.props.children)].flat() as React.ReactNode[]));
}
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}

async function run(mode: "api" | "firebase", params: Record<string, string> = {}) {
  server.mode = mode;
  const { default: MyOffersPage } = await import("@/app/me/offers/page");
  const page = await resolve(await MyOffersPage({ searchParams: Promise.resolve(params) }));
  const { OffersBoard } = await import("@/components/me/myOffers/OffersBoard");
  const { OfferCardsList } = await import("@/components/me/myOffers/OfferCardsList");
  const { OfferCard } = await import("@/components/me/myOffers/OfferCard");
  const [board] = all(page, OffersBoard);
  const items = ((board?.props.items ?? all(page, OfferCardsList)[0]?.props.items ?? []) as { key: string; card: El }[]);
  const cards = items.map((i) => all(i.card, OfferCard)[0]?.props.card as import("@/lib/data/myOffers").MyOfferCard);
  return { page, board, items, cards };
}

describe("«عروضي» on the new backend", () => {
  it("ONE transaction as the visitor: core's myOffers, fifteen at most (the app's page), «الكل» and «الأحدث» from the top; the counts asked on the first page", async () => {
    database([ROW(1, "open"), ROW(2, "pending"), ROW(3, null)], { all: 3, open: 1, closed: 2, active: 1 });
    const { board, cards } = await run("api");
    expect(server.asked.filter((a) => a === "asVisitor")).toEqual(["asVisitor"]);
    expect(server.core).toEqual([{ filter: "all", sort: "latest", cursor: null, limit: 15 }]);
    // Fifteen asked, and the one past them that says whether another page follows.
    expect(listing().map((s) => s.values)).toEqual([[null, 16]]);
    expect(server.statements.filter((s) => isCounts(s.text))).toHaveLength(1);
    // The app's page: fifteen a fetch, through the API's `limit`.
    const api = dart("data/api/quotes_api.dart");
    expect(api).toContain("static const int pageSize = 15;");
    expect(api).toContain("'limit': '$pageSize',");
    // The counts drawn, each chip by its name (an older build's `active` read nowhere), the chip and order asked.
    expect(board.props).toMatchObject({ filter: "all", sort: "latest", cursor: null, more: null, counts: { all: 3, open: 1, closed: 2 } });
    expect(board.props.counts).not.toHaveProperty("active");
    expect(cards.map((c) => c.key)).toEqual([Q(1), Q(2), Q(3)]);
  });

  it("THE CHIP AND THE ORDER THE ADDRESS ASKS reach core, and core asks them: «مقبول - جارٍ» by «الأعلى سعرًا»", async () => {
    database([ROW(1, "inProgress", { status: "approved", chip: "accepted", price: "90000" })]);
    const { board } = await run("api", { chip: "accepted", sort: "priceHigh" });
    expect(server.core).toEqual([{ filter: "accepted", sort: "priceHigh", cursor: null, limit: 15 }]);
    const [list] = listing();
    expect(list.text).toContain("AND (a.status = 'approved' AND r.id IS NOT NULL AND r.status NOT IN ('completed', 'closed'))");
    expect(list.text).toContain("ORDER BY nullif(a.price, 0) DESC NULLS LAST, a.id DESC");
    expect(board.props).toMatchObject({ filter: "accepted", sort: "priceHigh" });
    // A word this build does not know asks for «الكل» and «الأحدث», never a guess.
    server.core.length = 0;
    database([]);
    await run("api", { chip: "active", sort: "cheapest" });
    expect(server.core).toEqual([{ filter: "all", sort: "latest", cursor: null, limit: 15 }]);
  });

  it("A CARD PER OFFER, each under the chip the server put it under: its word, its title, its city, and the app's fallback with no chip", async () => {
    database([
      ROW(1, "open"), ROW(2, "inProgress", { status: "approved", chip: "accepted" }), ROW(3, "completed", { status: "approved", chip: "done" }),
      ROW(4, "open", { status: "rejected", chip: "notPicked", lost_to_hire: true }), ROW(5, "open", { status: "rejected", chip: "notAccepted" }),
      ROW(6, "open", { status: "withdrawn", chip: "withdrawn" }), ROW(7, "closed", { status: "approved", chip: "cancelled" }),
      ROW(8, "closed", { chip: "closed" }),
      // A server that sends no chip: the offer's own status, and its mark, say the nearest.
      ROW(9, "open", { status: "rejected", chip: null, lost_to_hire: true }),
    ]);
    const { cards } = await run("api");
    expect(cards.map((c) => c.standing)).toEqual(["open", "accepted", "done", "notPicked", "notAccepted", "withdrawn", "cancelled", "closed", "notPicked"]);
    expect(cards.map((c) => c.pill)).toEqual(["amber", "accent", "accent", "muted", "muted", "muted", "muted", "muted", "muted"]);
    expect(cards.map((c) => c.messagesCustomer)).toEqual([false, true, true, false, false, false, false, false, false]);
    expect(cards[0]).toMatchObject({ title: "ترميم رقم 1", location: "الرياض", customerName: "", projectSummary: "ترميم رقم 1" });
    // The city named from the process's catalogue, once per offer that has one.
    expect(server.asked.filter((a) => a.startsWith("city"))).toEqual(Array(9).fill("city 10"));
  });

  it("an offer the server put under another chip than the one asked is not drawn under it (the app's `wanted.matches`)", async () => {
    database([ROW(1, "open"), ROW(2, "closed", { chip: "closed" }), ROW(3, "open", { chip: null })]);
    const { cards } = await run("api", { chip: "open" });
    expect(cards.map((c) => [c.key, c.standing])).toEqual([[Q(1), "open"], [Q(3), "open"]]);
    expect(dart("logic/users_cubit/user_cubit.dart")).toContain("if (!wanted.matches(offer)) continue;");
  });

  it("THE WHOLE CARD opens «عرضي على هذا المشروع» by the project's id — its project gone or not — and no card links the public page or the schedule", async () => {
    database([ROW(1, "open"), ROW(2, "inProgress", { status: "approved", chip: "accepted" }), ROW(3, null), ROW(4, "pending")]);
    const { cards } = await run("api");
    expect(cards.map((c) => c.href)).toEqual([1, 2, 3, 4].map((n) => `/me/offers/${P(n)}`));
    expect(cards.map((c) => c.requestId)).toEqual([1, 2, 3, 4].map(P));
    // A project D19 no longer lists: titled by the offer's day, in no city.
    expect(cards[2]).toMatchObject({ title: "مشروع بتاريخ 2026-10-23", location: "", projectSummary: "" });
    // The app's card opens MyQuotePage, nothing else: no project page, no «مراحل المشروع والدفعات» (PlanEntryCard is drawn
    // nowhere in the app now).
    const page = dart("ui/pages/my_offers_page.dart");
    expect(page).toContain("child: MyQuotePage(askedService: project!),");
    for (const gone of ["PlanEntryCard", "FullAskedServicePage"]) expect(page).not.toContain(gone);
    expect(JSON.stringify(cards.map((c) => c.href))).not.toMatch(/\/requests\/|\/plan/);
  });

  it("WHAT THE CUSTOMER DID comes with each offer, read for the whole page in one query: the new price, owed, the card amber", async () => {
    ROUNDS = { [Q(1)]: [{ ordinal: 1, by_id: AUTHOR, by_role: "customer", kind: "counter", price: "12000", duration_days: 0, note: "", at: "2026-11-18T08:00:00Z" }] };
    database([ROW(1, "open", { negotiation: "countered", visit_status: "none", visit_at: null }), ROW(2, "open", { visit_status: "none", visit_at: null })]);
    const { cards } = await run("api");
    const threads = server.statements.filter((s) => s.text.includes("WHERE application_id = ANY($1::uuid[])"));
    expect(threads.map((s) => s.values)).toEqual([[[Q(1), Q(2)]]]);
    expect(cards[0].updates.map((u) => [u.title, u.detail, u.tag, u.tone])).toEqual([
      ["العميل اقترح سعرًا جديدًا", "12,000 ريال بدل 15,000 ريال", "بانتظار ردك", "owed"],
    ]);
    expect([cards[0].edge, cards[1].edge, cards[1].updates]).toEqual(["owed", "plain", []]);
  });

  it("hands on no account id core's rows carry: the contractor's, the visit's proposer's, a round's author's", async () => {
    ROUNDS = { [Q(1)]: [{ ordinal: 1, by_id: AUTHOR, by_role: "customer", kind: "counter", price: "12000", duration_days: 0, note: "", at: "2026-11-18T08:00:00Z" }] };
    database([ROW(1, "open"), ROW(2, "inProgress", { status: "approved", chip: "accepted" })]);
    const { page, cards } = await run("api");
    // CONTROL: core's rows carry all three.
    const rows = JSON.stringify([ROW(1, "open"), ROUNDS]);
    for (const id of [ME, PROPOSER, AUTHOR]) expect(rows).toContain(id);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(page as El);
    for (const id of [ME, PROPOSER, AUTHOR]) {
      expect(JSON.stringify(cards), id).not.toContain(id);
      expect(html, id).not.toContain(id);
    }
    // The project's id only where the card opens, withdraws and opens the hire's conversation by it.
    expect(html).toContain(`href="/me/offers/${P(1)}"`);
  });

  it("«سحب العرض» on every card, by the quote's project and its standing; «مراسلة العميل» on work won, by the project", async () => {
    const { WithdrawMyOffer } = await import("@/components/me/WithdrawMyOffer");
    const { MessageCustomer } = await import("@/components/me/myOffers/MessageCustomer");
    database([ROW(1, "open"), ROW(2, "inProgress", { status: "approved", chip: "accepted" }), ROW(3, null), ROW(4, "pending", { status: "withdrawn", chip: "withdrawn" })]);
    const { items } = await run("api");
    const rendered = items.map((i) => {
      const card = i.card;
      return (card.type as (p: unknown) => unknown)(card.props);
    });
    expect(rendered.flatMap((r) => all(r, WithdrawMyOffer)).map((e) => e.props)).toEqual([
      { requestId: P(1), status: "pending" }, { requestId: P(2), status: "approved" }, { requestId: P(3), status: "pending" },
      { requestId: P(4), status: "withdrawn" },
    ]);
    expect(rendered.flatMap((r) => all(r, MessageCustomer)).map((e) => e.props)).toEqual([{ requestId: P(2), projectSummary: "ترميم رقم 2" }]);
  });

  it("PAGES BY D19'S OWN CURSOR: the next page's cursor and its address under the same chip and order while core hands one back, none on the last; the counts on the first page only", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-21 08:00:00.123456+00";
    const id = (n: number) => `01a16${String(n).padStart(3, "0")}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
    // Sixteen rows as the database answers, all at one instant: fifteen drawn, and the one that says there is another page.
    database(Array.from({ length: 16 }, (_, n) => ROW(1, "open", { id: id(n), sort_key: at })));
    const first = await run("api", { chip: "open" });
    expect(listing().map((q) => q.values)).toEqual([[null, 16]]);
    expect(first.items).toHaveLength(15);
    expect(first.board.props.cursor).toBe(encodeCursor("filed", at, id(14)));
    expect(first.board.props.more).toBe(`/me/offers?chip=open&cursor=${encodeURIComponent(encodeCursor("filed", at, id(14)))}`);
    expect(server.statements.filter((s) => isCounts(s.text))).toHaveLength(1);
    // The next page by its address (a reader with no script): the cursor reaches core as its key and id, no counts are
    // asked, and the last page has no next.
    server.statements.length = 0; server.core.length = 0;
    database([ROW(1, "open", { id: id(60), sort_key: at })]);
    const last = await run("api", { chip: "open", cursor: encodeCursor("filed", at, id(14)) });
    expect(server.core).toEqual([{ filter: "open", sort: "latest", cursor: encodeCursor("filed", at, id(14)), limit: 15 }]);
    expect(listing().map((q) => q.values)).toEqual([[null, 16, at, id(14)]]);
    expect(listing()[0].text).toContain("AND (a.filed_at, a.id) < ($3::timestamptz, $4::uuid)");
    expect(server.statements.filter((s) => isCounts(s.text))).toEqual([]);
    expect([last.items.length, last.board.props.cursor, last.board.props.more, last.board.props.counts]).toEqual([1, null, null, null]);
    // «الأقدم» pages forwards, by its own cursor.
    server.statements.length = 0;
    database([ROW(1, "open", { id: id(61), sort_key: at })]);
    await run("api", { sort: "oldest", cursor: encodeCursor("filedAsc", at, id(49)) });
    expect(listing()[0].text).toContain("AND (a.filed_at, a.id) > ($3::timestamptz, $4::uuid)");
  });

  it("a cursor that is not this list's — another order's, another list's — or one past rows since removed: the same chip and order from the first page", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-21 08:00:00.123456+00";
    const id = "01a16049-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
    database([ROW(1, "open")]);
    await expect(run("api", { chip: "done", sort: "oldest", cursor: encodeCursor("filed", at, id) })).rejects.toThrow("NEXT_REDIRECT /me/offers?chip=done&sort=oldest");
    await expect(run("api", { cursor: encodeCursor(null, at, id) })).rejects.toThrow("NEXT_REDIRECT /me/offers");
    expect(listing()).toEqual([]);
    database([]);
    await expect(run("api", { chip: "closed", cursor: encodeCursor("filed", at, id) })).rejects.toThrow("NEXT_REDIRECT /me/offers?chip=closed");
    expect(server.asked.filter((a) => a.startsWith("redirect"))).toEqual([
      "redirect /me/offers?chip=done&sort=oldest", "redirect /me/offers", "redirect /me/offers?chip=closed",
    ]);
    // A first page with nothing on it is the chip's empty state, not a redirect: `?cursor=` with nothing after it too.
    server.asked.length = 0;
    const empty = await run("api", { chip: "done" });
    await run("api", { cursor: "" });
    expect(server.asked).toEqual(["asVisitor", "asVisitor"]);
    expect([empty.items, empty.board.props.filter]).toEqual([[], "done"]);
  });

  it("nobody signed in goes to sign in", async () => {
    server.visitor = false;
    await expect(run("api")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Foffers");
  });

  it("the page reads again when it is shown again — the tab back, a back or forward — through D's ReadsAgainWhenShown, once", async () => {
    database([]);
    const { ReadsAgainWhenShown } = await import("@/components/nav/ReadsAgainWhenShown");
    expect(all((await run("api")).page, ReadsAgainWhenShown).map((e) => e.props)).toEqual([{}]);
    expect(read("app/me/offers/page.tsx")).not.toContain("ReadsAgainOnReturn");
    // The app's page: the mixin, its read the first page again.
    const page = dart("ui/pages/my_offers_page.dart");
    expect(page).toContain("class _MyOffersPageState extends State<MyOffersPage> with ReadsAgainWhenShown<MyOffersPage> {");
    expect(page).toContain("Future<void> readAgain() => _loadMore(reset: true);");
  });
});

describe("the list grows by the page's own Server Function (the app's _onScroll and «عرض المزيد»: fifteen more a fetch)", () => {
  const at = "2026-10-21 08:00:00.123456+00";
  const id = (n: number) => `01a16${String(n).padStart(3, "0")}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
  const FAILED = "تعذر تحميل المزيد من العروض";
  type Load = (cursor: string) => Promise<import("@/components/layout/appendWalk").MorePage>;
  /** «عروضي» drawn under a chip and an order with a page after its first; then the database as the next read finds it. */
  async function drawn(params: Record<string, string>) {
    database(Array.from({ length: 16 }, (_, n) => ROW(1, "open", { id: id(n), sort_key: at })));
    const { board } = await run("api", params);
    server.statements.length = 0; server.core.length = 0; server.asked.length = 0;
    return { load: board.props.load as Load, next: board.props.cursor as string };
  }

  it("reads the NEXT FIFTEEN under the chip and the order the page was drawn under, from the cursor handed, in ONE transaction as the visitor: no counts; the quote sheet fed (not a first page), then a row per card in order; none after the last", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const { load, next } = await drawn({ chip: "open", sort: "oldest" });
    expect(next).toBe(encodeCursor("filedAsc", at, id(14)));
    // The next read finds three: one the server put under another chip, which is not drawn under «نشط».
    database([ROW(2, "open", { id: id(20), sort_key: at }), ROW(3, "closed", { id: id(21), chip: "closed", sort_key: at }), ROW(4, "open", { id: id(22), sort_key: at, price: "0" })]);
    const page = await load(next);
    expect(server.asked.filter((a) => a === "asVisitor")).toEqual(["asVisitor"]);
    expect(server.core).toEqual([{ filter: "open", sort: "oldest", cursor: next, limit: 15 }]);
    expect(listing().map((q) => q.values)).toEqual([[null, 16, at, id(14)]]);
    expect(listing()[0].text).toContain("AND (a.filed_at, a.id) > ($3::timestamptz, $4::uuid)");
    // Three statements' worth in the transaction: the list and its rounds (the visitor's own is asVisitor's); no counts.
    expect(server.statements.map((q) => (isList(q.text) ? "list" : isCounts(q.text) ? "counts" : "other"))).toEqual(["list", "other"]);
    const { RemembersBids } = await import("@/components/me/myOffers/RemembersBids");
    const { OfferRow } = await import("@/components/me/myOffers/OfferRow");
    const { OfferCard } = await import("@/components/me/myOffers/OfferCard");
    const rows = page.rows as El[];
    expect(rows[0].type).toBe(RemembersBids);
    expect(rows[0].props).toEqual({ first: false, offers: [{ key: id(20), price: 15000, approved: false }, { key: id(22), price: 0, approved: false }] });
    expect(rows.slice(1).map((r) => [r.type === OfferRow, r.key, r.props.index])).toEqual([[true, id(20), 0], [true, id(22), 1]]);
    const cards = rows.slice(1).map((r) => all(r, OfferCard)[0]?.props.card as import("@/lib/data/myOffers").MyOfferCard);
    expect(cards.map((c) => [c.key, c.standing, c.href])).toEqual([[id(20), "open", `/me/offers/${P(2)}`], [id(22), "open", `/me/offers/${P(4)}`]]);
    expect([page.next, page.href, page.failed]).toEqual([null, null, undefined]);
  });

  it("a page with another after it hands back that page's cursor and its own address, under the same chip and order", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const { load, next } = await drawn({ chip: "open", sort: "oldest" });
    database(Array.from({ length: 16 }, (_, n) => ROW(1, "open", { id: id(n + 20), sort_key: at })));
    const page = await load(next);
    expect((page.rows as El[]).slice(1)).toHaveLength(15);
    expect(page.next).toBe(encodeCursor("filedAsc", at, id(34)));
    expect(page.href).toBe(`/me/offers?chip=open&sort=oldest&cursor=${encodeURIComponent(encodeCursor("filedAsc", at, id(34)))}`);
  });

  it("a cursor that is not this list's, or a visitor signed out since: nothing added, in the app's words, and nobody sent anywhere", async () => {
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const { load, next } = await drawn({ chip: "open", sort: "oldest" });
    database([ROW(2, "open", { id: id(20), sort_key: at })]);
    // Another order's cursor: core refuses it before any list is read.
    expect(await load(encodeCursor("filed", at, id(14)))).toEqual({ rows: null, next: null, href: null, failed: FAILED });
    expect(listing()).toEqual([]);
    server.visitor = false;
    expect(await load(next)).toEqual({ rows: null, next: null, href: null, failed: FAILED });
    expect(server.asked.filter((a) => a.startsWith("redirect"))).toEqual([]);
    expect(dart("ui/pages/my_offers_page.dart")).toContain(`: '${FAILED}',`);
  });
});

describe("«عروضي» on a Firebase build", () => {
  it("reads Firebase's offers, never the new backend, each the same card by its own status, opening its project's public page", async () => {
    const { page, cards } = await run("firebase");
    expect(server.asked).toEqual(["currentPhone", "myOffers (Firebase)"]);
    expect(server.core).toEqual([]);
    expect(cards.map((c) => [c.href, c.standing, c.title, c.requestId, c.messagesCustomer])).toEqual([
      ["/requests/2026-10-23-09-00-00-000000", "open", "مشروع بتاريخ 2026-10-23", null, false],
    ]);
    // No chips, no order, no pages: Firebase's list carries no project state and pages none.
    const { OffersBoard } = await import("@/components/me/myOffers/OffersBoard");
    expect(all(page, OffersBoard)).toEqual([]);
  });

  it("a cursor, a chip or an order is not read", async () => {
    await run("firebase", { cursor: "anything", chip: "closed", sort: "oldest" });
    expect(server.asked).toEqual(["currentPhone", "myOffers (Firebase)"]);
  });

  it("Firebase's row keeps the address its date makes, and carries no project id to withdraw by", async () => {
    expect(read("lib/data/me.ts")).toContain('      href: `/requests/${requestSlugFor(parts[3] ?? "")}`,');
    expect(read("lib/data/me.ts")).toContain("      planHref: null,\n      requestId: null,\n");
    const { WithdrawMyOffer } = await import("@/components/me/WithdrawMyOffer");
    const { items } = await run("firebase");
    const rendered = items.map((i) => (i.card.type as (p: unknown) => unknown)(i.card.props));
    expect(rendered.flatMap((r) => all(r, WithdrawMyOffer))).toEqual([]);
  });
});

describe("«عروضك السابقة»'s feed (quote_form.dart `history: BidHistory.of(_usersCubit.myOffers)`)", () => {
  it("each page hands the quote sheet the offers it drew, priced and accepted; the first page starts the list again", async () => {
    const { RemembersBids } = await import("@/components/me/myOffers/RemembersBids");
    database([ROW(1, "open", { price: "20000", status: "approved" }), ROW(2, "open", { price: "0" }), ROW(3, null)]);
    const { page, cards } = await run("api");
    const fed = all(page, RemembersBids);
    expect(fed.map((f) => f.props.first)).toEqual([true]);
    expect(fed[0].props.offers).toEqual([
      { key: Q(1), price: 20000, approved: true },
      { key: Q(2), price: 0, approved: false },
      { key: Q(3), price: 15000, approved: false },
    ]);
    // The same offers the board draws, and nothing else of them.
    expect((fed[0].props.offers as { key: string }[]).map((o) => o.key)).toEqual(cards.map((c) => c.key));
    // A later page adds to it.
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    database([ROW(4, "open")]);
    const later = await run("api", { cursor: encodeCursor("filed", "2026-10-21 08:00:00+00", Q(3)) });
    expect(all(later.page, RemembersBids).map((f) => [f.props.first, (f.props.offers as unknown[]).length])).toEqual([[false, 1]]);
  });
});
