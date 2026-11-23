// منصة مقاولون — a project's own page and its offers (/me/requests/[date]) on the new backend (W-2o): the project read as
// its owner with its quotes, each quote read as the app's API build reads it — and nothing more of it handed to the page
// than the API itself publishes — the hire, a refusal, the customer's counter, a visit and the completion sent as the
// app's API build sends them, Firebase's writes moved out of the four components word for word, and what a build for the
// new backend downloads with them.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes the documents; it is tested against these stand-ins.
const fb = vi.hoisted(() => ({
  writes: [] as Array<{ op: string; path: string; data: unknown }>, fail: null as null | Error, notified: [] as unknown[][],
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  arrayUnion: (...items: unknown[]) => ({ arrayUnion: items }),
  setDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw fb.fail; fb.writes.push({ op: "set", path: ref.path, data }); },
  writeBatch: () => {
    const staged: Array<{ op: string; path: string; data: unknown }> = [];
    return {
      set: (ref: { path: string }, data: unknown) => { staged.push({ op: "batch.set", path: ref.path, data }); },
      commit: async () => { if (fb.fail) throw fb.fail; fb.writes.push(...staged); },
    };
  },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/notifications/send", () => ({
  notify: async (...a: unknown[]) => { fb.notified.push(["notify", ...a]); },
  notifyMany: async (...a: unknown[]) => { fb.notified.push(["notifyMany", ...a]); },
}));
// The page's server reads, stood in, each recording that it was asked; redirect and notFound end the render as Next's do.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
  /** The status Firebase's stood-in project carries. */
  fbStatus: "open",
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
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008020") }));
vi.mock("@/lib/data/me", () => ({
  myRequest: async () => (server.asked.push("myRequest (Firebase)"), { id: "2026-10-23 09:00:00.000000", serviceDetails: "تسريب", location: "الرياض", date: "2026-10-23 09:00:00.000000", isOpen: true, status: server.fbStatus, applicationsCount: 0, views: 4, services: [], isUrgent: false, reviewNote: "", readiness: "thin" }),
  requestOffers: async () => (server.asked.push("requestOffers (Firebase)"), []),
}));
vi.mock("@/components/me/OffersList", () => ({ OffersList: function OffersList() { return null; } }));
vi.mock("@/components/me/CompleteProject", () => ({ CompleteProject: function CompleteProject() { return null; } }));
vi.mock("@/components/me/MeShell", () => ({ MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { server.asked.push("refresh"); } }),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { server.asked.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
// The price talk's answers (PriceTalkActions, 7ae3a4f6) file the customer's rounds through the offers' engine and the
// contractor's through their quote's, each loaded only when a round is sent.
// «قيّم المقاول» opens the chat's box (RateInChat's RateBox), whose review form loads the build's engine when it opens
// (reviewForm.test.ts declares the same loader).
const ON_DEMAND: Record<string, string[]> = {
  "components/offers/offersChoice.ts": ["loadOffersEngine"],
  "components/offers/quoteChoice.ts": ["loadQuoteEngine"],
  "components/reviewForm/reviewFormChoice.ts": ["loadReviewFormEngine"],
};

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const Q1 = "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
const Q2 = "01a16811-bbbb-7e4f-8a9b-0c1d2e3f4a5b";
/** Account ids core's rows carry and the API drops: a quote's contractor, the visit's proposer, a round's mover. */
const CONTRACTOR = "01a1aaaa-c0c0-7000-8000-000000000001";
const PROPOSER = "01a1bbbb-c0c0-7000-8000-000000000002";
const MOVER = "01a1cccc-c0c0-7000-8000-000000000003";

/** core's rows for A's project, in progress, and its two quotes: Q1 hired with a staged bid and a visit proposed by the
 *  contractor and a two-round negotiation; Q2 turned down. */
const REQUEST = {
  id: P, slug: "ترميم", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status: "inProgress", review_note: "",
  city_id: 10, district_id: null, project_type_key: "bathroom", contract_scope: "labourOnly", budget_min: "0", budget_max: "0",
  is_urgent: false, applications_count: 2, posted_at: "2026-10-23T06:00:00Z", published_at: "2026-10-23T07:00:00Z",
  completed_at: null, location_url: "", specs: {}, lng: null, lat: null, trade_ids: [3], site_photos: [], inspiration_photos: [],
};
const QUOTE = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, request_id: P, contractor_id: CONTRACTOR, contractor_name: "مؤسسة السباكة", contractor_slug: "sabaka",
  contractor_image: "https://files.mokawlon.com/public/images/c.webp", rating_score: "4.5", rating_count: 8,
  message: "نستطيع البدء خلال أسبوع", price: "15000", duration_days: 10, valid_days: 14, materials: "included",
  vat: "excluded", vat_rate: "15", status, negotiation: "countered", rounds: 2,
  visit_at: "2026-10-30T07:00:00Z", visit_status: "proposed", visit_proposed_by: PROPOSER, visit_mine: false,
  filed_at: "2026-10-23T08:00:00Z", decided_at: null,
  proposed_stages: [{ stageKey: "s1", title: "الهدم", amount: 5000, durationDays: 3, note: "" }],
  cost_labour: "9000", cost_materials: "6000", cost_equipment: "0", cost_other: "0", ...extra,
});
function database(mine: boolean, quotes: unknown[] = [QUOTE(Q1, "approved"), QUOTE(Q2, "rejected", { visit_status: "none", visit_at: null, visit_proposed_by: null })], status = "inProgress") {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
    // The ownership probe of the offers' reads (`SELECT 1 FROM requests WHERE id = …`), not the project page's own read, which holds a
    // `SELECT 1 FROM requests n` inside its takedown test (myRequestOrTakedownById, 0511).
    if (text.includes("SELECT 1 FROM requests WHERE")) return mine ? [{ "?column?": 1 }] : [];
    if (text.includes("FROM requests r")) return mine ? [{ ...REQUEST, status }] : [];
    // core's approvedQuote asks for the accepted one alone (D11-PAGE); D11 for a page of all.
    if (text.includes("FROM applications a")) return text.includes("a.status = 'approved'") ? quotes.filter((q) => (q as { status: string }).status === "approved") : quotes;
    if (text.includes("FROM negotiation_rounds")) {
      return [
        { application_id: Q1, ordinal: 1, by_id: MOVER, by_role: "customer", kind: "counter", price: "14000", duration_days: 12, note: "أقل قليلاً", at: "2026-10-23T09:00:00Z" },
        { application_id: Q1, ordinal: 2, by_id: CONTRACTOR, by_role: "contractor", kind: "accepted", price: "0", duration_days: 0, note: "", at: "2026-10-23T10:00:00Z" },
      ];
    }
    if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
    if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
    if (text.includes("FROM districts")) return [];
    if (text.includes("FROM trades")) return [{ id: 3, label: "سباك" }];
    return [];
  };
}

type Answer = [number, unknown] | "throws";
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => {
  fb.writes.length = 0; fb.fail = null; fb.notified.length = 0;
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => []; server.fbStatus = "open";
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function quotes() {
  const { listQuotes } = await import("../../../../backend/core/src/application-read.ts");
  database(true);
  return (await listQuotes({ query: async (t: string, v?: unknown[]) => ({ rows: server.answer(t, v) }) } as never, P))!.items;
}

describe("a quote as the customer's offers show it (applicationFromQuote)", () => {
  it("the terms, the standing, the cost lines, the staged bid, the visit and each round, as the app reads them", async () => {
    const { applicationFromQuote } = await import("@/lib/data/myQuotes");
    const [hired] = (await quotes()).map(applicationFromQuote);
    expect(hired).toMatchObject({
      apiId: Q1, contractorPhone: "", contractorName: "مؤسسة السباكة", contractorImageUrl: "https://files.mokawlon.com/public/images/c.webp",
      message: "نستطيع البدء خلال أسبوع", date: "2026-10-23T08:00:00.000Z", status: "approved", price: 15000, durationDays: 10,
      validDays: 14, materials: "included", vat: "excluded", vatRate: 15, costLabour: 9000, costMaterials: 6000,
      visitAt: "2026-10-30T07:00:00.000Z", visitStatus: "proposed", visitProposedBy: "", visitProposedByMe: false,
      negotiation: "countered",
      rounds: [
        { by: "customer", kind: "counter", price: 14000, durationDays: 12, note: "أقل قليلاً", at: "2026-10-23T09:00:00.000Z" },
        { by: "contractor", kind: "accepted", price: 0, durationDays: 0, note: "", at: "2026-10-23T10:00:00.000Z" },
      ],
      proposedStages: [{ id: "s1", title: "الهدم", amount: 5000, durationDays: 3, note: "" }],
    });
  });

  it("hands on no account id core's row carries but the contractor's, and that once, as the one «مراسلة» opens by", async () => {
    const { applicationFromQuote } = await import("@/lib/data/myQuotes");
    const rows = await quotes();
    // CONTROL: core's rows do carry all three.
    expect(JSON.stringify(rows)).toContain(CONTRACTOR);
    expect(JSON.stringify(rows)).toContain(PROPOSER);
    expect(JSON.stringify(rows)).toContain(MOVER);
    const offers = rows.map(applicationFromQuote);
    const handed = JSON.stringify(offers);
    // The visit's proposer and a round's mover: never (the API's serialiser drops them, QUOTE_ROW and ROUND_OUT).
    for (const id of [PROPOSER, MOVER]) expect(handed).not.toContain(id);
    // The contractor's account (W-14c): the API's QUOTE_ROW answers it to this same customer, and the app's API build
    // opens the offer's conversation by it (applications_section.dart's _chatParty) — handed as `contractorId`, and in
    // no other field (the second round is the contractor's own, and its `by_id` is not handed on either).
    expect(offers[0].contractorId).toBe(CONTRACTOR);
    const { contractorId: _id, ...rest } = offers[0];
    expect(JSON.stringify(rest)).not.toContain(CONTRACTOR);
  });

  it("whose visit it is: the API's word where it gave one, Firebase's phone otherwise; an offer keyed by its address", async () => {
    const { applicationFromJson, offerKey, visitIsMine } = await import("@/lib/models/application");
    const fbOffer = applicationFromJson({ contractorPhone: "+966590008019", visitProposedBy: "+966590008020" });
    expect(visitIsMine(fbOffer, "+966590008020")).toBe(true);
    expect(visitIsMine(fbOffer, "+966590008019")).toBe(false);
    expect(visitIsMine({ ...fbOffer, visitProposedByMe: false }, "+966590008020")).toBe(false);
    expect(visitIsMine({ ...fbOffer, visitProposedBy: "", visitProposedByMe: true }, "")).toBe(true);
    expect(offerKey(fbOffer)).toBe("+966590008019");
    expect(offerKey({ ...fbOffer, contractorPhone: "", apiId: Q1 })).toBe(Q1);
  });
});

describe("the project's page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  /** The project page (design F): no offers of its own, the door to them, the hire's own cards. */
  async function run(mode: "api" | "firebase", date: string) {
    server.mode = mode;
    const { default: MyRequestPage } = await import("@/app/me/requests/[date]/page");
    return MyRequestPage({ params: Promise.resolve({ date }) });
  }
  /** «العروض على هذا المشروع» (01541695): the offers, D11's pages, «عروض أقدم». */
  async function offersPage(mode: "api" | "firebase", date: string, cursor?: string, contractor?: string) {
    server.mode = mode;
    const { default: ProjectOffersPage } = await import("@/app/me/requests/[date]/offers/page");
    const query = { ...(cursor === undefined ? {} : { cursor }), ...(contractor === undefined ? {} : { contractor }) };
    return ProjectOffersPage({ params: Promise.resolve({ date }), searchParams: Promise.resolve(query) });
  }
  /** «العرض المقبول» (22b6aef7): the hired offer alone. */
  async function acceptedPage(mode: "api" | "firebase", date: string) {
    server.mode = mode;
    const { default: AcceptedOfferPage } = await import("@/app/me/requests/[date]/accepted/page");
    return AcceptedOfferPage({ params: Promise.resolve({ date }) });
  }

  it("on the new backend: the project as its owner with its quotes, in one transaction, and the offers handed on", async () => {
    const { OffersList } = await import("@/components/me/OffersList");
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    const { MeShell } = await import("@/components/me/MeShell");
    database(true);
    // The offers moved to a page of their own (01541695): read there, in one transaction, as the project's owner.
    const offers = await offersPage("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    const project = server.statements.find((s) => s.text.includes("FROM requests r"));
    expect(project?.text).toContain("r.customer_id = app_account_id()");
    expect(project?.values).toEqual([P]);
    const own = server.statements.find((s) => s.text.includes("SELECT 1 FROM requests WHERE"));
    expect(own?.text).toContain("customer_id = app_account_id()");
    // The project page reads no quote list at all, in its one transaction.
    server.asked.length = 0;
    server.statements.length = 0;
    const page = await run("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.statements.filter((q) => q.text.includes("ORDER BY a.filed_at DESC, a.id DESC"))).toEqual([]);
    expect(all(page, OffersList)).toEqual([]);
    const [list] = all(offers, OffersList).map((e) => e.props as { offers: Array<{ apiId: string }>; serviceDate: string; customerPhone: string; requestIsOpen: boolean });
    expect(list.serviceDate).toBe(P);
    expect(list.requestIsOpen).toBe(false);
    expect(list.offers.map((o) => o.apiId)).toEqual([Q1, Q2]);
    // What crosses into the client components is written into the page: no account id of core's but the contractor's,
    // as each offer's `contractorId` (W-14c: the API's QUOTE_ROW answers it to this customer, and «مراسلة» opens by
    // it), and the conversation's line about the project.
    const crossing = JSON.stringify([all(offers, OffersList).map((e) => e.props), all(page, CompleteProject).map((e) => e.props)]);
    for (const id of [PROPOSER, MOVER]) expect(crossing).not.toContain(id);
    const offered = all(offers, OffersList).map((e) => e.props as { offers: Array<Record<string, unknown>>; projectSummary: string });
    expect(offered[0].offers.map((o) => o.contractorId)).toEqual([CONTRACTOR, CONTRACTOR]);
    expect(JSON.stringify(offered[0].offers.map(({ contractorId: _id, ...o }) => o))).not.toContain(CONTRACTOR);
    // The completion card (A-a): the contractor's account only as `hire.contractorId`, and only while the hire has no chat —
    // J2 opens the pair's chat about the project by it, as the app's _chatParty does — and this fixture's hire has none.
    const cards = all(page, CompleteProject).map((e) => e.props as { hire: { contractorId: string | null } });
    expect(cards.map((c) => c.hire.contractorId)).toEqual([CONTRACTOR]);
    expect(JSON.stringify(cards.map(({ hire: { contractorId: _cid, ...hire }, ...rest }) => ({ ...rest, hire })))).not.toContain(CONTRACTOR);
    expect(offered[0].projectSummary).toBe("ترميم حمامين في شقة مسكونة مع تغيير السباكة");
    // A conversation's «عرض المقاول» opens the page on that contractor's offer (`?contractor=`); with none, on nobody's.
    const focus = (p: unknown) => all(p, OffersList).map((e) => (e.props as { focusContractorId: string }).focusContractorId);
    expect(focus(offers)).toEqual([""]);
    expect(focus(await offersPage("api", P, undefined, CONTRACTOR))).toEqual([CONTRACTOR]);
    // The customer's budget reaches the list, for each offer's verdict (theirs alone to see).
    const stood = server.answer;
    server.answer = (t, v) => t.includes("FROM requests r")
      ? (stood(t, v) as Array<Record<string, unknown>>).map((r) => ({ ...r, budget_min: "10000", budget_max: "20000" })) : stood(t, v);
    const budgets = all(await offersPage("api", P), OffersList).map((e) => (e.props as { budget: unknown }).budget);
    expect(budgets).toEqual([{ budgetMin: 10000, budgetMax: 20000 }]);
    server.answer = stood;
    // In progress: the completion is offered, by the project's id; no «خطة الدفعات» (55877fb5: the project's milestones
    // replace the plan, agreed in its chat); the door is «العرض المقبول», somebody being hired.
    expect(all(page, CompleteProject).map((e) => (e.props as { serviceDate: string }).serviceDate)).toEqual([P]);
    expect(all(page, MeShell).map((e) => e.props.action)).toEqual([undefined]);
    // «الصفحة العامة» by its canonical address, the slug, never the id the public page answers with a redirect (the
    // W-2n review's F1, which this page's link shared).
    const { AppLink } = await import("@/components/nav/AppLink");
    const hrefs = all(page, AppLink).map((e) => String(e.props.href));
    expect(hrefs).toContain(`/requests/${encodeURIComponent("ترميم")}`);
    expect(hrefs.filter((h) => /^\/requests\/[0-9a-f]{8}-[0-9a-f]{4}-/.test(h))).toEqual([]);
    expect(hrefs).toContain(`/me/requests/${P}/accepted`);
    expect(hrefs).not.toContain(`/me/requests/${P}/offers`);
  });

  it("A-a: «إنجاز المشروع» reads the hire's page from the chat its close is asked in, with the project, only in progress with a chat", async () => {
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    const { CancelProject } = await import("@/components/me/CancelProject");
    const CHAT = "01a16899-cccc-7e4f-8a9b-0c1d2e3f4a5b";
    const HIRE = "01a168aa-dddd-7e4f-8a9b-0c1d2e3f4a5b";
    const ASK = "01a168bb-eeee-7e4f-8a9b-0c1d2e3f4a5b";
    type Card = { hire: { chatId: string | null; contractorId: string | null; page: { role: string; closing: unknown } | null } };
    const hiredWith = (chat: string | null, status = "inProgress") => {
      database(true, undefined, status);
      const stood = server.answer;
      server.answer = (t, v) => {
        if (t.includes("FROM requests r")) return (stood(t, v) as Array<Record<string, unknown>>).map((r) => ({ ...r, hire_chat_id: chat }));
        if (t.includes("FROM chat_threads_open t")) return [{ id: HIRE }];
        if (t.includes("can_review(app_account_id(), o.id, e.request_id)")) {
          return [{ request_id: P, contractor: false, hire: "hired", other_live: true, can_review: false }];
        }
        if (t.includes("FROM project_asks k")) {
          return [{ id: ASK, kind: "close", milestone_id: null, by_contractor: true, asked_at: "2026-11-19T08:00:00Z", revision: 2,
            title: null, details: null, starts_on: null, ends_on: null, amount: null }];
        }
        return stood(t, v);
      };
      server.statements.length = 0;
    };
    // In progress, its chat known (D10's hireChatId): the chat's page, read by that chat, in the project's one transaction.
    hiredWith(CHAT);
    const page = await run("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.statements.filter((q) => q.text.includes("FROM chat_threads_open t")).map((q) => q.values)).toEqual([[CHAT]]);
    const [card] = all(page, CompleteProject).map((e) => e.props as Card);
    expect(card.hire.chatId).toBe(CHAT);
    expect(card.hire.page).toMatchObject({ role: "customer", hire: "hired", otherGone: false, closing: { id: ASK, kind: "close", mine: false, revision: 2 } });
    // With the chat known, no account crosses into the card at all.
    expect(card.hire.contractorId).toBeNull();
    expect(JSON.stringify(all(page, CompleteProject).map((e) => e.props))).not.toContain(CONTRACTOR);
    // «إلغاء المشروع» inside the card, beside each state.
    expect(all(page, CancelProject).map((e) => e.props)).toEqual([{ projectId: P, contractorName: "مؤسسة السباكة" }]);
    // In progress with no chat yet: nothing to read the page from; the card opens one by the contractor's account on the tap.
    hiredWith(null);
    const unread = await run("api", P);
    expect(server.statements.filter((q) => q.text.includes("FROM chat_threads_open t"))).toEqual([]);
    expect(all(unread, CompleteProject).map((e) => (e.props as Card).hire)).toMatchObject([{ chatId: null, page: null, contractorId: CONTRACTOR }]);
    // Not under way: the hire's page is never read, its chat known or not. Done, the card stays and says so, with no step and no
    // cancel (the app draws it for the hire, ended or not); open, or closed with no cancel on it, nothing.
    for (const status of ["open", "completed", "closed"]) {
      hiredWith(CHAT, status);
      const ended = await run("api", P);
      expect(server.statements.filter((q) => q.text.includes("FROM chat_threads_open t")), status).toEqual([]);
      const drawn = all(ended, CompleteProject).map((e) => (e.props as { hire: { ended: string | null; contractorId: string | null } }).hire);
      expect(drawn.map((h) => [h.ended, h.contractorId]), status).toEqual(status === "completed" ? [["completed", null]] : []);
      expect(all(ended, CancelProject), status).toHaveLength(0);
    }
    // No accepted quote while in progress: the app draws no card; the cancel stands alone.
    hiredWith(CHAT);
    const stood = server.answer;
    server.answer = (t, v) => (t.includes("FROM applications a") ? [] : stood(t, v));
    const unhired = await run("api", P);
    expect(all(unhired, CompleteProject)).toHaveLength(0);
    expect(all(unhired, CancelProject).map((e) => e.props)).toEqual([{ projectId: P, contractorName: "" }]);
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("if (hired != null) _completionCard(hired),");
  });

  it("D1 of D's notes: the id a conversation's «عرض المقاول» carries in ?contractor= is the very id OffersList compares", async () => {
    const { OffersList } = await import("@/components/me/OffersList");
    const { offerHref } = await import("@/lib/models/chatAbout");
    database(true, [QUOTE(Q1, "pending"), QUOTE(Q2, "pending", { contractor_id: MOVER })], "open");
    // The chat's link, before a hire: the other party's ACCOUNT id (J3's otherId) under `contractor`.
    const href = offerHref({ kind: "request", advertId: P, summary: "", title: "", mine: true, gone: false,
      request: { quote: "pending", hire: "", agreedPrice: null, milestones: null } }, CONTRACTOR)!;
    const carried = new URL(href, "https://x").searchParams.get("contractor")!;
    expect([new URL(href, "https://x").pathname, carried]).toEqual([`/me/requests/${P}/offers`, CONTRACTOR]);
    const [list] = all(await offersPage("api", P, undefined, carried), OffersList)
      .map((e) => e.props as { focusContractorId: string; offers: Array<{ contractorId?: string }> });
    // It reaches the list as given, and exactly one offer has it: core's `contractor.id`, the quote's contractor_id.
    expect(list.focusContractorId).toBe(CONTRACTOR);
    expect(list.offers.filter((o) => o.contractorId === list.focusContractorId)).toHaveLength(1);
    expect(list.offers.map((o) => o.contractorId)).toEqual([CONTRACTOR, MOVER]);
    // The list's rule, and both ids out of the same table: a quote's contractor and a conversation's parties are accounts.
    expect(read("components/me/OffersList.tsx")).toContain('focused={focusContractorId !== "" && o.contractorId === focusContractorId}');
    expect(repo("backend/core/src/application-read.ts")).toContain("id: String(r.contractor_id), name: String(r.contractor_name ?? ''),");
    expect(repo("backend/core/src/application-read.ts")).toContain("JOIN accounts c ON c.id = a.contractor_id");
    expect(repo("backend/core/src/chat.ts")).toContain("String(String(r.party_low) === String(r.me) ? r.party_high : r.party_low);");
    expect(repo("backend/db/migrations/0040_requests.sql")).toMatch(/CREATE TABLE applications \([\s\S]*?contractor_id\s+uuid NOT NULL REFERENCES accounts/);
    expect(repo("backend/db/migrations/0140_messaging.sql")).toMatch(/party_low\s+uuid NOT NULL REFERENCES accounts[\s\S]*?party_high\s+uuid NOT NULL REFERENCES accounts/);
  });

  it("the project page offers no payment plan, hired or not: the app's milestones replace it, agreed in the chat (55877fb5)", async () => {
    const { MeShell } = await import("@/components/me/MeShell");
    for (const [quotes, status] of [[[QUOTE(Q1, "pending"), QUOTE(Q2, "rejected")], "open"], [undefined, "inProgress"]] as const) {
      database(true, quotes as unknown[] | undefined, status);
      const page = await run("api", P);
      expect(all(page, MeShell).map((e) => e.props.action), status).toEqual([undefined]);
      expect(JSON.stringify(page), status).not.toContain("/plan");
    }
    const app = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(app).toContain("// No payment plan's door under it: the project's milestones replace the plan, agreed in its chat (the owner,");
    expect(app).not.toContain("if (_approvedApplication != null) ...[");
  });

  it("the door to the offers: «عرض كل العروض على هذا المشروع» before a hire, «العرض المقبول» after, none before review", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const door = async (status: string, cancelledAt: string | null = null) => {
      database(true, [], status);
      const stood = server.answer;
      server.answer = (text, values) => text.includes("FROM requests r")
        ? (stood(text, values) as Array<Record<string, unknown>>).map((r) => ({ ...r, cancelled_at: cancelledAt })) : stood(text, values);
      return all(await run("api", P), AppLink).filter((e) => e.props["data-offers-door"]).map((e) => [e.props.href, e.props.children]);
    };
    const offers = [`/me/requests/${P}/offers`, "عرض كل العروض على هذا المشروع"];
    const accepted = [`/me/requests/${P}/accepted`, "العرض المقبول"];
    expect(await door("open")).toEqual([offers]);
    expect(await door("closed")).toEqual([offers]);
    expect(await door("inProgress")).toEqual([accepted]);
    expect(await door("completed")).toEqual([accepted]);
    expect(await door("closed", "2026-11-09T10:00:00Z")).toEqual([accepted]);
    expect(await door("pending")).toEqual([]);
    expect(await door("rejected")).toEqual([]);
    const app = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    // 0511 (the review's L3): none on a project a report's takedown hid either — it has no offers to act on (takenDownReadOnly.test.ts draws it).
    expect(app).toContain("if (_isOwner && !s.status.awaitingReview && !s.takenDown)");
    expect(app).toContain("hired ? kAcceptedOfferButton : kAllOffersButton,");
    expect(repo("mobile-app/lib/ui/pages/accepted_offer_page.dart")).toContain(
      "bool projectHasHire(AskedService project) => project.isInProgress || project.isCompleted || project.isCancelled;");
  });

  it("«العرض المقبول» draws the accepted quote alone, read for itself; a project not the visitor's is not found", async () => {
    const { OffersList } = await import("@/components/me/OffersList");
    const { AppLink } = await import("@/components/nav/AppLink");
    database(true);
    const page = await acceptedPage("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    // approvedQuote alone: no page of D11's, no catalogue.
    expect(server.statements.filter((q) => q.text.includes("ORDER BY a.filed_at DESC, a.id DESC"))).toEqual([]);
    expect(server.statements.some((q) => q.text.includes("FROM cities") || q.text.includes("FROM trades"))).toBe(false);
    const [list] = all(page, OffersList).map((e) => e.props as { offers: Array<{ apiId: string }>; hiredOnly: boolean });
    expect([list.offers.map((o) => o.apiId), list.hiredOnly]).toEqual([[Q1], true]);
    expect(all(page, AppLink).map((e) => String(e.props.href))).toContain(`/me/requests/${P}/offers`);
    database(false);
    await expect(acceptedPage("api", P)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("on the new backend a project not the visitor's, and a segment that is no project's id, are not found", async () => {
    database(false);
    await expect(run("api", P)).rejects.toThrow("NEXT_NOT_FOUND");
    server.statements.length = 0;
    database(true);
    await expect(run("api", "abc")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.statements.some((s) => s.text.includes("FROM requests r") || s.text.includes("FROM applications a"))).toBe(false);
  });

  it("on the new backend a project awaiting review, or turned down, is called so in the list's words, never «مغلق»", async () => {
    const words = (node: unknown, out: string[] = []): string[] => {
      if (typeof node === "string" || typeof node === "number") out.push(String(node));
      else if (Array.isArray(node)) for (const n of node) words(n, out);
      // The status is written on the photo (design F): HeroWords' `status`, a prop of its own rather than a child.
      else if (node && typeof node === "object" && "props" in node) {
        words((node as El).props.children, out);
        words((node as El).props.status, out);
      }
      return out;
    };
    for (const [status, label] of [["pending", "قيد المراجعة"], ["rejected", "مرفوض"], ["closed", "مغلق"], ["completed", "مكتمل"]]) {
      database(true, [], status);
      const said = words(await run("api", P));
      expect(said, status).toContain(label);
      if (status === "pending" || status === "rejected") expect(said, status).not.toContain("مغلق");
    }
    const list = read("app/me/requests/page.tsx");
    expect(list).toContain('  pending: "قيد المراجعة",');
    expect(list).toContain('  rejected: "مرفوض",');
  });

  // D11-PAGE (rev11's FR14-a): the customer's project read fifty quotes and no more.
  it("on the new backend a page past the fiftieth by D11's own cursor: «عروض أقدم» while core hands one back, the count the project's own, «العرض المقبول» by the accepted quote wherever it sits; a cursor not D11's, or past quotes since removed, back to page one", async () => {
    const { OffersList } = await import("@/components/me/OffersList");
    const { AppLink } = await import("@/components/nav/AppLink");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-23 08:00:00.123456+00";
    const id = (n: number) => `01a16${String(n).padStart(3, "0")}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
    const pending = Array.from({ length: 51 }, (_, n) => QUOTE(id(n), "pending", { sort_key: at }));
    // The accepted one is NOT among the page's rows: D11's page holds pending quotes only, as one past the fiftieth.
    const won = QUOTE(Q1, "approved", { sort_key: at });
    server.answer = (() => { database(true, [...pending, won]); const inner = server.answer;
      return (t: string, v?: unknown[]) => (t.includes("FROM applications a") && !t.includes("a.status = 'approved'") ? pending : inner(t, v)); })();
    const page = await offersPage("api", P);
    const d11 = () => server.statements.filter((q) => q.text.includes("FROM applications a") && q.text.includes("ORDER BY a.filed_at DESC, a.id DESC"));
    expect(d11().map((q) => q.values)).toEqual([[P, 51]]);
    const [list] = all(page, OffersList).map((e) => e.props as { offers: unknown[]; wholeList: boolean; total: number });
    expect(list.offers).toHaveLength(50);
    // Page one of more: not the whole list, so the list draws no «الأقل سعرًا» and no «ترتيب» (rev11's D11P-a).
    expect(list.wholeList).toBe(false);
    const older = all(page, AppLink).filter((e) => e.props.children === "عروض أقدم").map((e) => String(e.props.href));
    expect(older).toEqual([`/me/requests/${P}/offers?cursor=${encodeURIComponent(encodeCursor("D11", at, id(49)))}`]);
    // The count is the project's own (applications_count), not the page's fifty.
    expect(list.total).toBe(REQUEST.applications_count);
    // «العرض المقبول» draws the accepted quote, read for itself: D11's first page holds none of it.
    const hired = all(await acceptedPage("api", P), OffersList).map((e) => (e.props as { offers: Array<{ apiId: string }> }).offers);
    expect(hired.map((o) => o.map((q) => q.apiId))).toEqual([[Q1]]);
    // The next page: the cursor reaches core as its key and id, and each page's list its own.
    server.statements.length = 0;
    const two = await offersPage("api", P, encodeCursor("D11", at, id(49)));
    expect(d11().map((q) => q.values)).toEqual([[P, 51, at, id(49)]]);
    expect(all(two, OffersList).map((e) => (e as unknown as { key: string }).key)).toEqual([encodeCursor("D11", at, id(49))]);
    // A middle page, by a cursor and with one after it: not the whole list.
    const whole = (p: unknown) => all(p, OffersList).map((e) => (e.props as { wholeList: boolean }).wholeList);
    expect(whole(two)).toEqual([false]);
    // The last page, by a cursor and with none after it (three rows answered): not the whole list either.
    server.answer = (() => { database(true, pending.slice(0, 3)); return server.answer; })();
    const last = await offersPage("api", P, encodeCursor("D11", at, id(49)));
    expect(all(last, AppLink).filter((e) => e.props.children === "عروض أقدم")).toEqual([]);
    expect(whole(last)).toEqual([false]);
    // CONTROL: the same three as a project's only page are the whole list, and draw both as before.
    expect(whole(await offersPage("api", P))).toEqual([true]);
    server.answer = (() => { database(true, [...pending, won]); const inner = server.answer;
      return (t: string, v?: unknown[]) => (t.includes("FROM applications a") && !t.includes("a.status = 'approved'") ? pending : inner(t, v)); })();
    // Not D11's: D19's (`filed`), the bare shape; and an empty page past the first: page one, by one redirect each.
    for (const c of [encodeCursor("filed", at, id(1)), encodeCursor(null, at, id(1)), "garbage"]) {
      await expect(offersPage("api", P, c)).rejects.toThrow(`NEXT_REDIRECT /me/requests/${P}/offers`);
    }
    server.answer = (() => { database(true, []); return server.answer; })();
    await expect(offersPage("api", P, encodeCursor("D11", at, id(49)))).rejects.toThrow(`NEXT_REDIRECT /me/requests/${P}/offers`);
  });

  it("the plan's first draft is seeded from the accepted quote read for itself, not from D11's first page", () => {
    const plan = read("app/me/requests/[date]/plan/page.tsx");
    expect(plan).toContain("const won = await approvedQuote(tx, id);");
    expect(plan).not.toContain("listQuotes(");
  });

  it("on the new backend nobody signed in goes to sign in, back to this project, or to its offers", async () => {
    server.visitor = false;
    await expect(run("api", P)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/requests/${P}`)}`);
    await expect(offersPage("api", P)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/requests/${P}/offers`)}`);
    await expect(acceptedPage("api", P)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/requests/${P}/accepted`)}`);
  });

  it("a Firebase build reads Firebase's project and offers, no plan door on either build (55877fb5), never the new backend", async () => {
    const { MeShell } = await import("@/components/me/MeShell");
    const page = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(server.asked).toEqual(["currentPhone", "myRequest (Firebase)", "requestOffers (Firebase)"]);
    expect(all(page, MeShell).map((e) => e.props.action)).toEqual([undefined]);
    // Its offers page reads the same, Firebase's whole list.
    server.asked.length = 0;
    await offersPage("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(server.asked).toEqual(["currentPhone", "myRequest (Firebase)", "requestOffers (Firebase)"]);
  });

  // «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16).
  const texts = (node: unknown, out: string[] = []): string[] => {
    if (typeof node === "string") out.push(node);
    else if (Array.isArray(node)) for (const n of node) texts(n, out);
    // The status is written on the photo (design F): HeroWords' `status`, a prop of its own rather than a child.
    else if (node && typeof node === "object" && "props" in node) {
      texts((node as El).props.children, out);
      texts((node as El).props.status, out);
    }
    return out;
  };
  it("«إلغاء المشروع»: on the new backend a project in progress offers the cancel, by its id, beside the completion", async () => {
    const { CancelProject } = await import("@/components/me/CancelProject");
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    database(true);
    const page = await run("api", P);
    // The first warning names the hired contractor (D2 of D's notes): the accepted quote's name, as the app's
    // `confirmCancelProject(context, contractorName: approved.contractorName)`.
    expect(all(page, CancelProject).map((e) => e.props)).toEqual([{ projectId: P, contractorName: "مؤسسة السباكة" }]);
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart"))
      .toContain("await confirmCancelProject(context, contractorName: approved.contractorName);");
    const { cancelProjectWarning } = await import("@/components/me/CancelProject");
    expect(cancelProjectWarning("مؤسسة السباكة")).toContain("انتبه: قبلت عرض مؤسسة السباكة.");
    // A quote that names nobody: the model's «مقاول», as the app's fromJson reads it (`fallback: 'مقاول'`); «المقاول» is
    // the warning's own word for no name at all.
    database(true, [QUOTE(Q1, "approved", { contractor_name: "" })]);
    const nameless = await run("api", P);
    expect(all(nameless, CancelProject).map((e) => e.props.contractorName)).toEqual(["مقاول"]);
    expect(repo("mobile-app/lib/data/models/service_application_model.dart"))
      .toContain("contractorName: asString(json['contractorName'], fallback: 'مقاول'),");
    expect(cancelProjectWarning("")).toContain("انتبه: قبلت عرض المقاول.");
    expect(all(page, CompleteProject)).toHaveLength(1);
    expect(texts(page)).toContain("قيد التنفيذ");
  });
  it("«إلغاء المشروع»: a cancelled project is «ملغي», with neither the completion nor the cancel; one merely closed is «مغلق»", async () => {
    const { CancelProject } = await import("@/components/me/CancelProject");
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    for (const [cancelledAt, label, not] of [["2026-11-09T10:00:00Z", "ملغي", "مغلق"], [null, "مغلق", "ملغي"]] as const) {
      database(true, undefined, "closed");
      const stood = server.answer;
      server.answer = (text, values) => text.includes("FROM requests r")
        ? (stood(text, values) as Array<Record<string, unknown>>).map((r) => ({ ...r, cancelled_at: cancelledAt })) : stood(text, values);
      const page = await run("api", P);
      expect(texts(page), label).toContain(label);
      expect(texts(page), label).not.toContain(not);
      expect(all(page, CancelProject)).toHaveLength(0);
      // Cancelled, the card stays and says so («تم إلغاء المشروع»), as the app's does for the hire; merely closed, none.
      expect(all(page, CompleteProject).map((e) => (e.props as { hire: { ended: string | null } }).hire.ended), label)
        .toEqual(cancelledAt ? ["cancelled"] : []);
    }
  });

  it("the review of the hired contractor (F2): read with the project for a hire, in progress or ended, by its contractor and the project; its account handed on only while a review may be written", async () => {
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    type Card = { hire: { ended: string | null; review: { written: boolean; mayWrite: boolean; account: string | null } | null } };
    const F2 = "SELECT can_review(app_account_id(), $1, $2) AS v";
    const read = async (status: string, canReview: boolean, written = false) => {
      database(true, undefined, status);
      const stood = server.answer;
      server.answer = (t, v) => {
        if (t.includes(F2)) return [{ v: canReview }];
        if (t.includes("r.rater_id = app_account_id() AND r.subject_id = $1")) return written ? [{ id: "rv-1", rate: 5, body: "", written_at: "2026-11-19T08:00:00Z", rater_name: "", criteria: {} }] : [];
        return stood(t, v);
      };
      server.statements.length = 0;
      const page = await run("api", P);
      return { page, cards: all(page, CompleteProject).map((e) => (e.props as Card).hire), asked: server.statements.filter((q) => q.text.includes(F2)) };
    };
    // Done, a review may be written: asked in the project's one transaction, by the hired contractor's account and the project.
    const done = await read("completed", true);
    expect(server.asked).toEqual(["asVisitor"]);
    expect(done.asked.map((q) => q.values)).toEqual([[CONTRACTOR, P]]);
    expect(done.cards).toMatchObject([{ ended: "completed", review: { written: false, mayWrite: true, account: CONTRACTOR } }]);
    // Written, or not open (a takedown included): the standing alone, and no account crosses into the card.
    for (const [status, may, written] of [["completed", false, true], ["inProgress", false, false]] as const) {
      const r = await read(status, may, written);
      expect(r.asked, status).toHaveLength(1);
      expect(r.cards.map((c) => c.review), status).toEqual([{ written, mayWrite: may, account: null }]);
      // (While the work is under way with no chat, `hire.contractorId` carries it for J2, as before: A-a's pin above.)
      const props = all(r.page, CompleteProject).map((e) => e.props as { hire: Record<string, unknown> });
      expect(JSON.stringify(props.map(({ hire: { contractorId: _c, ...hire }, ...rest }) => ({ ...rest, hire }))), status).not.toContain(CONTRACTOR);
    }
    // No accepted offer: nothing to ask the store about.
    database(true, [], "inProgress");
    server.statements.length = 0;
    await run("api", P);
    expect(server.statements.filter((q) => q.text.includes(F2))).toEqual([]);
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("if (hired != null && _canReview(hired)) {\n          await _askReviewStanding(hired);");
  });
  it("«إلغاء المشروع»: the Firebase build draws no cancel on a project in progress — it has no such door — and its completion as ever", async () => {
    const { CancelProject } = await import("@/components/me/CancelProject");
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    server.fbStatus = "inProgress";
    const page = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(all(page, CompleteProject)).toHaveLength(1); // CONTROL: the project is in progress on this build
    expect(all(page, CancelProject)).toHaveLength(0);
  });
});

describe("«إلغاء المشروع» (0390), as the app's API build sends it", () => {
  it("POST /requests/:id/cancel with no body; each answer in the app's words, else the card's own line", async () => {
    const { sendCancel, CANCEL_FAILED } = await import("@/components/me/CancelProject");
    const route = `POST /api/v1/requests/${P}/cancel`;
    let calls = api({ [route]: [200, { status: "closed" }] });
    expect(await sendCancel(P)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: route, body: {} }]);
    api({ [route]: [409, { error: { code: "conflict", reason: "not_cancellable" } }] });
    expect(await sendCancel(P)).toEqual({ ok: false, message: "لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن" });
    api({ [route]: [409, { error: { code: "conflict", reason: "something_new" } }] });
    expect(await sendCancel(P)).toEqual({ ok: false, message: CANCEL_FAILED });
    // A code the table names is its sentence; one it does not, the card's line.
    api({ [route]: [404, { error: { code: "not_found" } }] });
    expect(await sendCancel(P)).toEqual({ ok: false, message: "العنصر غير موجود" });
    api({ [route]: [418, { error: { code: "teapot" } }] });
    expect(await sendCancel(P)).toEqual({ ok: false, message: CANCEL_FAILED });
    // No answer at all: the client's own `network`, in the table's words, as D7's.
    api({ [route]: "throws" });
    expect(await sendCancel(P)).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(CANCEL_FAILED).toBe("تعذر إلغاء المشروع، حاول مرة أخرى");
  });
  it("the card's words are the contract's, word for word, and only the customer's own project page draws it", () => {
    const card = read("components/me/CancelProject.tsx");
    // The app's two steps (55877fb5: the owner, 18 Nov 2026), each word copied from applications_section.dart's constants.
    const dart = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    for (const [name, words] of [["Button", "إلغاء المشروع"], ["Title", "إلغاء المشروع؟"], ["Continue", "متابعة الإلغاء"],
      ["FinalTitle", "إلغاء المشروع نهائيًا؟"], ["FinalBody", "لا يمكن التراجع عن هذا."], ["Confirm", "نعم، ألغِ المشروع"], ["Back", "تراجع"]]) {
      expect(dart, name).toContain(`const String kCancelProject${name} = '${words}';`);
      expect(card, words).toContain(`"${words}"`);
    }
    // The owner's "the user side only": imported by the customer's own project page and, since «إلغاء المشروع» joined the menu of
    // «مشاريعي»'s card (b061ffde3; the owner, 22 Nov 2026, «3-fix it»), by the customer's own list's card, and, since the board's card
    // of one's own project in progress offers it too (ba3d5395d, «3-fix it» applied to the board), by the board's own doors, which
    // load it on the first tap on «إلغاء المشروع» — and nothing else that ships.
    const drawers = filesWhere(SRC, (path) => specifiers(path).includes("@/components/me/CancelProject"));
    expect(drawers.filter((f) => !f.includes("__tests__"))).toEqual([
      "app/me/requests/[date]/page.tsx", "components/me/MyRequestActions.tsx", "components/requests/BoardOwnDoors.tsx",
    ]);
  });
});

describe("the new backend's offers, as the app's API build sends them", () => {
  const project = { customerPhone: "+966590008020", id: P, customerName: "" };
  const offer = (apiId?: string) => ({ apiId, contractorPhone: "", customerName: "" }) as never;

  it("the hire and a refusal: D16 with the decision; a refusal by name in apiMessage's words; an offer with no address sends nothing", async () => {
    const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
    let calls = api({ [`POST /api/v1/requests/${P}/applications/${Q1}/decision`]: [200, { status: "approved" }] });
    expect(await apiOffersEngine.approve(project, offer(Q1), [])).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/applications/${Q1}/decision`, body: { decision: "approved" } }]);
    calls = api({ [`POST /api/v1/requests/${P}/applications/${Q2}/decision`]: [200, { status: "rejected" }] });
    expect(await apiOffersEngine.reject(project, offer(Q2))).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/applications/${Q2}/decision`, body: { decision: "rejected" } }]);
    for (const [reason, words] of [
      ["already_hired", "سبق أن قبلت عرضًا على هذا الطلب"], ["not_pending", "لم يعد هذا العرض قيد المراجعة"],
      ["not_open", "لم يعد هذا الطلب يستقبل عروضًا"], ["blocked", "لا يمكن التواصل مع هذا الحساب"],
    ]) {
      api({ [`POST /api/v1/requests/${P}/applications/${Q1}/decision`]: [409, { error: { code: "conflict", reason } }] });
      expect(await apiOffersEngine.approve(project, offer(Q1), []), reason).toEqual({ ok: false, message: words });
    }
    calls = api({});
    expect(await apiOffersEngine.approve(project, offer(undefined), [])).toEqual({ ok: false, message: "لم يعد هذا العرض متاحًا" });
    expect(calls).toEqual([]);
  });

  it("the customer's counter: D15 with its numbers, a reason when given; a full negotiation in the app's words", async () => {
    const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
    const calls = api({ [`POST /api/v1/requests/${P}/applications/${Q1}/rounds`]: [200, { negotiation: "countered" }] });
    expect(await apiOffersEngine.counter(project, offer(Q1), { price: 14000, durationDays: 12, note: "أقل قليلاً" })).toEqual({ ok: true });
    expect(await apiOffersEngine.counter(project, offer(Q1), { price: 14000, durationDays: 0, note: "" })).toEqual({ ok: true });
    expect(calls.map((c) => c.body)).toEqual([{ kind: "counter", price: 14000, durationDays: 12, note: "أقل قليلاً" }, { kind: "counter", price: 14000 }]);
    api({ [`POST /api/v1/requests/${P}/applications/${Q1}/rounds`]: [409, { error: { code: "conflict", reason: "rounds_full" } }] });
    expect(await apiOffersEngine.counter(project, offer(Q1), { price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "بلغ التفاوض على هذا العرض حدّه من الجولات" });
  });

  it("a visit: D17, a proposal with its moment and an answer without one; a refusal by name", async () => {
    const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
    const calls = api({ [`PUT /api/v1/requests/${P}/applications/${Q1}/visit`]: [200, { status: "proposed" }] });
    expect(await apiOffersEngine.setVisit(project, offer(Q1), "proposed", "2026-10-30T07:00:00.000Z", "")).toEqual({ ok: true });
    expect(await apiOffersEngine.setVisit(project, offer(Q1), "confirmed", null, "")).toEqual({ ok: true });
    // An answer carries no moment of its own, whatever it is handed: it answers the proposal's (the app's visitToApi).
    expect(await apiOffersEngine.setVisit(project, offer(Q1), "declined", "2026-10-30T07:00:00.000Z", "")).toEqual({ ok: true });
    expect(calls.map((c) => c.body)).toEqual([{ status: "proposed", visitAt: "2026-10-30T07:00:00.000Z" }, { status: "confirmed" }, { status: "declined" }]);
    api({ [`PUT /api/v1/requests/${P}/applications/${Q1}/visit`]: [409, { error: { code: "conflict", reason: "own_proposal" } }] });
    expect(await apiOffersEngine.setVisit(project, offer(Q1), "confirmed", null, "")).toEqual({ ok: false, message: "لا يمكنك الرد على موعد اقترحته بنفسك" });
  });

  it("the completion: D6 titled as the app titles the job; a plan unpaid in the app's words, an unnamed code in its line", async () => {
    const { apiOffersEngine, COMPLETE_FAILED } = await import("@/components/offers/apiOffersEngine");
    const calls = api({ [`POST /api/v1/requests/${P}/complete`]: [200, { status: "completed" }] });
    expect(await apiOffersEngine.complete(project, `  ${"ترميم ".repeat(15)}  `, "")).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/complete`, body: { title: `${"ترميم ".repeat(15).trim().slice(0, 60)}...` } }]);
    api({ [`POST /api/v1/requests/${P}/complete`]: [409, { error: { code: "conflict", reason: "plan_unpaid" } }] });
    expect(await apiOffersEngine.complete(project, "ترميم", "")).toEqual({ ok: false, message: "ما زالت في خطة الدفع دفعات غير مسددة — يكتمل المشروع عند سداد آخر دفعة" });
    api({ [`POST /api/v1/requests/${P}/complete`]: [418, { error: { code: "teapot" } }] });
    expect(await apiOffersEngine.complete(project, "ترميم", "")).toEqual({ ok: false, message: COMPLETE_FAILED });
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("'تعذر تأكيد الإنجاز، حاول مرة أخرى'");
  });

  it("the job's title, as the app's _excerpt makes it", async () => {
    const { jobTitle } = await import("@/components/offers/offersEngine");
    expect(jobTitle("  ترميم   حمام  ")).toBe("ترميم حمام");
    expect(jobTitle("أ".repeat(60))).toBe("أ".repeat(60));
    expect(jobTitle("أ".repeat(61))).toBe(`${"أ".repeat(60)}...`);
    expect(repo("mobile-app/lib/logic/users_cubit/user_cubit.dart")).toContain("title: _excerpt(askedService.serviceDetails, max: 60)");
  });
});

describe("Firebase's offers, the four components' writes moved", () => {
  const project = { customerPhone: "+966590008020", id: "2026-10-23 09:00:00.000000", customerName: "عميل" };
  const base = "users/+966590008020/askedServices/2026-10-23 09:00:00.000000";
  const fbOffer = (phone: string, status = "pending") => ({ contractorPhone: phone, status, customerName: "عميل" }) as never;

  it("the hire: one batch — the chosen approved, the live rivals rejected, the project in progress — then the winner and the rivals told", async () => {
    const { firebaseOffersEngine } = await import("@/components/offers/firebaseOffersEngine");
    const offers = [fbOffer("+966590008001"), fbOffer("+966590008002"), fbOffer("+966590008003", "withdrawn")];
    expect(await firebaseOffersEngine.approve(project, offers[0], offers)).toEqual({ ok: true });
    expect(fb.writes).toEqual([
      { op: "batch.set", path: `${base}/applications/+966590008001`, data: { status: "approved" } },
      { op: "batch.set", path: `${base}/applications/+966590008002`, data: { status: "rejected" } },
      { op: "batch.set", path: base, data: { status: "inProgress", isOpen: false } },
    ]);
    expect(fb.notified.map((n) => [n[0], n[1]])).toEqual([["notify", "+966590008001"], ["notifyMany", ["+966590008002"]]]);
    fb.fail = new Error("permission-denied");
    expect(await firebaseOffersEngine.approve(project, offers[0], offers)).toEqual({ ok: false, message: "تعذر قبول العرض. حدّث الصفحة وحاول مرة أخرى." });
  });

  it("a refusal, a counter, a visit and a completion, each as the component wrote it, with its line", async () => {
    const { firebaseOffersEngine } = await import("@/components/offers/firebaseOffersEngine");
    const one = fbOffer("+966590008001");
    expect(await firebaseOffersEngine.reject(project, one)).toEqual({ ok: true });
    expect(await firebaseOffersEngine.counter(project, one, { price: 14000, durationDays: 12, note: "  أقل   قليلاً " })).toEqual({ ok: true });
    expect(await firebaseOffersEngine.setVisit(project, one, "proposed", "2026-10-30T07:00:00.000Z", "+966590008020")).toEqual({ ok: true });
    expect(await firebaseOffersEngine.setVisit(project, one, "declined", null, "+966590008020")).toEqual({ ok: true });
    expect(await firebaseOffersEngine.complete(project, "ترميم حمامين", "+966590008001")).toEqual({ ok: true });
    const [rejected, countered, proposed, declined, completed, credited] = fb.writes;
    expect(rejected).toEqual({ op: "batch.set", path: `${base}/applications/+966590008001`, data: { status: "rejected" } });
    // Exactly these two fields: a round never changes the offer's status, nor its price.
    expect(countered.data).toEqual({ negotiation: "countered", rounds: { arrayUnion: [{ by: "customer", kind: "counter", price: 14000, durationDays: 12, note: "أقل قليلاً", at: expect.any(String) }] } });
    expect(proposed.data).toEqual({ visitAt: "2026-10-30T07:00:00.000Z", visitStatus: "proposed", visitProposedBy: "+966590008020" });
    expect(declined.data).toEqual({ visitStatus: "declined" });
    expect(completed).toMatchObject({ path: base, data: { status: "completed", isOpen: false } });
    expect(credited).toMatchObject({ path: "users/+966590008001", data: { jobsDone: { arrayUnion: [{ id: `+966590008020|2026-10-23 09:00:00.000000`, title: "ترميم حمامين" }] } } });
    fb.fail = new Error("x");
    expect(await firebaseOffersEngine.reject(project, one)).toEqual({ ok: false, message: "تعذر رفض العرض" });
    expect(await firebaseOffersEngine.counter(project, one, { price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "تعذر إرسال السعر، حاول مرة أخرى." });
    expect(await firebaseOffersEngine.setVisit(project, one, "confirmed", null, "")).toEqual({ ok: false, message: "تعذر حفظ الموعد، برجاء المحاولة مرة أخرى" });
    expect(await firebaseOffersEngine.complete(project, "x", "")).toEqual({ ok: false, message: "تعذر تأكيد الإنجاز، برجاء المحاولة مرة أخرى" });
  });
});

describe("the offers' engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadOffersEngine } = await import("@/components/offers/offersChoice");
      const { apiOffersEngine } = await import("@/components/offers/apiOffersEngine");
      const { firebaseOffersEngine } = await import("@/components/offers/firebaseOffersEngine");
      expect(await loadOffersEngine(), String(built)).toBe(want === "api" ? apiOffersEngine : firebaseOffersEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader", () => {
    const f = join(SRC, "components/offers/offersChoice.ts");
    const both = ["./apiOffersEngine", "./firebaseOffersEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/offers/offersChoice.ts"])), engine).not.toContain(engine);
  });
});

describe("the offers' components, after the W-2o review", () => {
  it("no offer yet: «لا توجد عروض بعد» and the app's hint by the project's trades, never on a project not yet out (N1)", async () => {
    const { OffersList } = await vi.importActual<typeof import("@/components/me/OffersList")>("@/components/me/OffersList");
    const draw = (projectStatus: string, hasTrades?: boolean) => renderToStaticMarkup(createElement(OffersList, {
      offers: [], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: projectStatus === "open", projectStatus,
      ...(hasTrades === undefined ? {} : { hasTrades }),
    }));
    const NONE = "لا توجد عروض بعد";
    const WITH = "تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض.";
    const WITHOUT = "أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح المقاولين وادعُ من يناسبك للتقديم.";
    for (const html of [draw("open"), draw("open", true), draw("closed", true)]) {
      expect(html).toContain(NONE);
      expect(html).toContain(WITH);
      expect(html).not.toContain(WITHOUT);
    }
    expect(draw("open", false)).toContain(WITHOUT);
    expect(draw("open", false)).not.toContain(WITH);
    // Past review only: a project an admin still holds, or turned down, has reached no contractor to invite (N1).
    for (const held of ["pending", "rejected"]) {
      expect(draw(held), held).toContain(NONE);
      for (const hint of [WITH, WITHOUT]) expect(draw(held, false), held).not.toContain(hint);
    }
    // No offer: nothing to count or to order (the app draws its top band only over offers).
    expect(draw("open")).not.toContain("data-offers-count");
    const app = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(app).toContain("Text('لا توجد عروض بعد',");
    expect(app).toContain("widget.askedService.services.isEmpty\n                            ? 'أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح '\n                                'المقاولين وادعُ من يناسبك للتقديم.'\n                            : 'تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض.',");
    expect(app).toContain("if (offers && _applications.isNotEmpty)\n          OffersTopBand(");
  });

  it("«الأقل سعرًا» and «ترتيب» judge the whole list or nothing: a page of a longer one draws neither, and no VAT note (rev11's D11P-a)", async () => {
    const { OffersList } = await vi.importActual<typeof import("@/components/me/OffersList")>("@/components/me/OffersList");
    const { applicationFromJson } = await vi.importActual<typeof import("@/lib/models/application")>("@/lib/models/application");
    const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
    // This page's cheapest (5,001 with VAT included) is not the project's, whose cheapest sits on another page; and
    // the page's quotes disagree about VAT.
    // Declared numbers (backend/etl/fixtures/known-numbers.txt), never built: the registry's detector cannot read a
    // number split by `${` (rev11's note on D11-PAGE-b).
    const quote = (n: number, contractorPhone: string, price: number, vat: string) => applicationFromJson({
      contractorPhone, contractorName: `مقاول ${n}`, message: `عرض ${n}`, date: at, status: "pending", price, vat, vatRate: 15,
    });
    const offers = [quote(1, "+966590008001", 5001, "included"), quote(2, "+966590008002", 6000, "excluded")];
    const draw = (wholeList?: boolean) => renderToStaticMarkup(createElement(OffersList, {
      offers, customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open", ...(wholeList === undefined ? {} : { wholeList }),
    }));
    // Design C's card carries no VAT note (6ebdb435: the app's QuoteLine has none), on a page or the whole list.
    const NOTE = "بعض العروض شاملة الضريبة وبعضها غير شاملة";
    // The mark is the card's pill; «ترتيب»'s menu, closed, names only the order it is on («الأحدث»).
    const badges = (html: string) => html.split(">الأقل سعرًا</li>").length - 1;
    const SORT = "ترتيب: الأحدث";
    const paged = draw(false);
    expect(badges(paged)).toBe(0);
    expect(paged).not.toContain(SORT);
    expect(paged).not.toContain(NOTE);
    // CONTROL: the same offers as the whole list mark the cheapest, once, and offer «ترتيب».
    for (const whole of [draw(true), draw()]) {
      expect(badges(whole)).toBe(1);
      expect(whole).toContain(SORT);
      expect(whole).not.toContain(NOTE);
    }
    const app = repo("mobile-app/lib/ui/widgets/quotes/quote_widgets.dart");
    expect(app).toContain("_badge('الأقل سعرًا', Icons.trending_down, AppTheme.accent),");
    expect(app).not.toContain("الضريبة");
  });

  it("a rejected quote waits on nobody and offers no counter on the new backend's build; a Firebase build's still waits, in turn (rev11's FR17 T-a)", async () => {
    const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
    const draw = async (built: string) => {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { OffersList } = await vi.importActual<typeof import("@/components/me/OffersList")>("@/components/me/OffersList");
      const { applicationFromJson } = await vi.importActual<typeof import("@/lib/models/application")>("@/lib/models/application");
      // Rejected by the customer with the contractor's counter last: the customer's turn, if the quote were open.
      const rejected = applicationFromJson({
        contractorPhone: "+966500000002", contractorName: "مقاول", message: "عرضي", date: at, status: "rejected", price: 15000,
        rounds: [{ by: "contractor", kind: "counter", price: 14000, durationDays: 0, note: "", at }],
      });
      return renderToStaticMarkup(createElement(OffersList,
        { offers: [rejected], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open" }));
    };
    try {
      const api = await draw("api");
      expect(api).not.toContain("بانتظار");
      // price talks (owner 18 Nov): no answer and no price of the customer's on a quote the door no longer haggles over.
      for (const offered of ["قبول السعر", "رفض السعر", "سعر آخر", "سعر مقابل"]) expect(api, offered).not.toContain(offered);
      // CONTROL: the same quote on a Firebase build, whose rules reopen a rejected offer, still says whose turn it is.
      expect(await draw("")).toContain("بانتظار ردك");
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it("the customer's counter is offered in the customer's turn only, and an approved quote waits on nobody (O-3, 0356)", async () => {
    const { OffersList } = await vi.importActual<typeof import("@/components/me/OffersList")>("@/components/me/OffersList");
    const { applicationFromJson } = await vi.importActual<typeof import("@/lib/models/application")>("@/lib/models/application");
    // Filed an hour ago, in the shape the loader writes, so the offer is live today.
    const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
    const quote = (status: string, by: string) => applicationFromJson({
      contractorPhone: "+966500000002", contractorName: "مقاول", message: "عرضي", date: at, status, price: 15000,
      rounds: [{ by, kind: "counter", price: 14000, durationDays: 0, note: "", at }],
    });
    const draw = (status: string, by: string) => renderToStaticMarkup(createElement(OffersList,
      { offers: [quote(status, by)], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open" }));
    const mine = draw("pending", "customer");
    // price talks (owner 18 Nov): the talk names whose answer it waits on (negotiation_thread.dart's talkStateLine).
    expect(mine).toContain("بانتظار رد المقاول");
    for (const offered of ["قبول السعر", "رفض السعر", "سعر آخر", "سعر مقابل"]) expect(mine, offered).not.toContain(offered);
    // CONTROL: in the customer's turn the three answers are drawn (CounterAnswers), so their absence above is the turn's doing.
    const theirs = draw("pending", "contractor");
    expect(theirs).toContain("بانتظار ردك");
    for (const offered of ["قبول السعر 14,000 ريال", "رفض السعر", "سعر آخر"]) expect(theirs, offered).toContain(offered);
    const hired = draw("approved", "contractor");
    expect(hired).not.toContain("بانتظار");
    for (const offered of ["قبول السعر", "رفض السعر", "سعر آخر", "سعر مقابل"]) expect(hired, offered).not.toContain(offered);
  });

  it("a refusal reads the page again, as the app reads its list again after a refused hire or visit (N2)", () => {
    const list = read("components/me/OffersList.tsx");
    for (const action of ["approve(project, chosen, offers)", "reject(project, offer)"]) {
      const at = list.indexOf(`const done = await (await loadOffersEngine()).${action};`);
      expect(at, action).toBeGreaterThan(-1);
      expect(list.slice(at, at + 400), action).toMatch(/if \(!done\.ok\) \{\n\s+setError\(done\.message\);\n(\s+\/\/[^\n]*\n)*\s+router\.refresh\(\);\n\s+return;/);
    }
    // The visit card also tells its holder, whose quote the page's refresh does not reach (visitUnderWay.test.ts).
    expect(read("components/offers/SiteVisitCard.tsx")).toMatch(/setError\(done\.message\);\n(\s+\/\/[^\n]*\n)*\s+router\.refresh\(\);\n\s+onWritten\?\.\(\);\n\s+return;/);
    expect(read("components/me/CompleteProject.tsx")).toMatch(/setError\(done\.message\);\n\s+setBusy\(false\);\n(\s+\/\/[^\n]*\n)*\s+router\.refresh\(\);\n\s+return;/);
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain("// closed — said as it is, and the list read again, since what it refused has changed.");
  });

  it("a counter asks no days since a86f48bd7 (a round is about the price), and sends none: N3's bound has no field left to guard", async () => {
    // price talks (owner 18 Nov): the counter is «سعر جديد»'s, whose rules are asked before a byte (priceTalkRules.ts, the
    // app's price_talk_sheets.dart). The app dropped its days field (the offer plan §6: a period is two dates and a round
    // moves none of them), so the site's refusal of days past D15's bound went with it; D15 still bounds what it takes.
    const { newPriceProblem } = await import("@/components/offers/priceTalkRules");
    expect(newPriceProblem({ price: "14000", note: "أقل قليلاً", amounts: null }, 15000)).toBeNull();
    expect(read("components/offers/priceTalkRules.ts")).not.toContain("DAYS_INVALID_LINE");
    expect(read("components/offers/PriceTalkSheets.tsx")).toContain("durationDays: 0,");
    expect(repo("mobile-app/lib/ui/widgets/quotes/price_talk_sheets.dart")).not.toContain("'اكتب مدة صحيحة بالأيام'");
    // D15's own body: the days it takes, the bound the form now refuses past.
    const routes = repo("backend/api/src/request-routes.ts");
    const d15 = routes.slice(routes.indexOf("app.post('/api/v1/requests/:id/applications/:appId/rounds'"));
    expect(d15.match(/durationDays: \{ type: 'integer', minimum: 0, maximum: (\d+) \}/)?.[1]).toBe("3650");
    expect(read("lib/models/application.ts")).toContain("export const MAX_QUOTE_DURATION_DAYS = 3650;");
  });
});

describe("the offers' components", () => {
  const files = ["components/me/OffersList.tsx", "components/me/CompleteProject.tsx", "components/offers/CounterOfferForm.tsx", "components/offers/SiteVisitCard.tsx"];

  it("ask only the build's engine", () => {
    for (const f of files) expect(read(f), f).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|@\/lib\/notifications\/send|writeBatch|setDoc/);
    expect(read("components/me/OffersList.tsx")).toContain("const done = await (await loadOffersEngine()).approve(project, chosen, offers);");
    expect(read("components/me/OffersList.tsx")).toContain("const done = await (await loadOffersEngine()).reject(project, offer);");
    // Each offer is held by its quote's key, so a re-order moves the card rather than redrawing another in its place.
    expect(read("components/me/OffersList.tsx")).toContain("            <motion.li\n              key={offerKey(o)}\n");
    expect(read("components/offers/SiteVisitCard.tsx")).toContain("const iProposed = visitIsMine(offer, myPhone);");
  });

  it("reach no Firebase package in a build for the new backend, with the components or by what an action fetches", () => {
    const { packages } = staticReach(SRC, files, ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
  });
});
