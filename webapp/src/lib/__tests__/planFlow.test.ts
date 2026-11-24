// منصة مقاولون — a project's payment plan (/me/requests/[date]/plan) on the new backend (W-2p): the schedule read as its
// party reads it — and none of core's account ids handed to the page — the customer's first draft seeded from the
// winning quote, a due date and a move sent as the app's API build sends them in the plan's own words, Firebase's writes
// moved out of the board word for word, the board drawing what the page read, and what a build for the new backend
// downloads with it. And the hired contractor's page for the same schedule (/me/offers/[id]/plan, SITE-CONTRACTOR-PLAN):
// read only on an approved quote, «أوافق على الخطة» (E3) at the version drawn, and the answer to the customer's ask (E7).
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes the plan's identity and calls the three callables; it is tested against these stand-ins.
const fb = vi.hoisted(() => ({
  writes: [] as Array<{ path: string; data: unknown; options: unknown }>, calls: [] as Array<{ name: string; data: unknown }>,
  fail: null as null | { code: string }, callFail: null as null | { code: string }, notified: [] as unknown[][],
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  setDoc: async (ref: { path: string }, data: unknown, options: unknown) => {
    if (fb.fail) throw fb.fail;
    fb.writes.push({ path: ref.path, data, options });
  },
}));
vi.mock("firebase/functions", () => ({
  getFunctions: (_app: unknown, region: string) => ({ region }),
  httpsCallable: (fns: { region: string }, name: string) => async (data: unknown) => {
    if (fb.callFail) throw fb.callFail;
    fb.calls.push({ name: `${fns.region}/${name}`, data });
    return { data: {} };
  },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", firebaseApp: "the-app" }));
vi.mock("@/lib/notifications/send", () => ({
  notify: async (...a: unknown[]) => { fb.notified.push(["notify", ...a]); },
}));
// The page's server reads, stood in, each recording that it was asked; redirect and notFound end the render as Next's do.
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
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008020") }));
// Firebase's Admin SDK, stood in: the plan document, the winning offer and the project, each read recorded.
const admin = vi.hoisted(() => ({
  reads: [] as string[], plan: null as null | Record<string, unknown>, offer: null as null | Record<string, unknown>,
  request: { services: ["سباك", "كهربائي"] } as Record<string, unknown>,
}));
vi.mock("@/lib/firebase/admin", () => {
  type Ref = { collection: (c: string) => unknown; get: () => Promise<unknown> };
  const ref = (path: string): Ref => ({
    collection: (c: string) => ({
      doc: (d: string) => ref(`${path}/${c}/${d}`),
      where: (f: string, op: string, v: unknown) => ({
        limit: (n: number) => ({
          get: async () => {
            admin.reads.push(`query ${path}/${c} ${f} ${op} ${String(v)} limit ${n}`);
            return { docs: admin.offer ? [{ id: "+966590008001", data: () => admin.offer }] : [] };
          },
        }),
      }),
    }),
    get: async () => {
      admin.reads.push(`get ${path}`);
      const data = path.endsWith("/plan/agreement") ? admin.plan : admin.request;
      return { exists: data !== null, data: () => data };
    },
  });
  return { adminDb: () => ({ collection: (c: string) => ({ doc: (d: string) => ref(`${c}/${d}`) }) }) };
});
vi.mock("@/components/me/PlanBoard", async (original) => ({
  ...(await original<object>()),
  PlanBoard: function PlanBoard() { return null; },
}));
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
const ON_DEMAND: Record<string, string[]> = {
  "components/me/planChoice.ts": ["loadPlanEngine"],
  "components/ImagePicker.tsx": ["uploadToFirebase"],
  // The finished plan's card opens the app's one rating box (fixH), whose customer's half is the review form, which fetches its
  // engine when it sends (reviewForm.test.ts holds that loader to import() alone).
  "components/reviewForm/reviewFormChoice.ts": ["loadReviewFormEngine"],
};

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const Q1 = "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
const ST1 = "01a16820-1111-7e4f-8a9b-0c1d2e3f4a5b";
const ST2 = "01a16821-2222-7e4f-8a9b-0c1d2e3f4a5b";
/** The account id core's plan row and quote row carry, and the API's serialiser of a quote drops: the contractor's. */
const CONTRACTOR = "01a1aaaa-c0c0-7000-8000-000000000001";

const REQUEST = (status = "inProgress") => ({
  id: P, slug: "ترميم", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status, review_note: "",
  city_id: 10, district_id: null, project_type_key: "bathroom", contract_scope: "labourOnly", budget_min: "0", budget_max: "0",
  is_urgent: false, applications_count: 1, posted_at: "2026-10-23T06:00:00Z", published_at: "2026-10-23T07:00:00Z",
  completed_at: null, location_url: "", specs: {}, lng: null, lat: null, trade_ids: [99, 3], site_photos: [], inspiration_photos: [],
});
/** core's plan row for A's project, accepted by the contractor, and its two milestones: the first paid, with a legacy
 *  picture at its own address; the second submitted with four private photographs (E5 takes six; Firebase's model keeps
 *  three). */
const PLAN_ROW = {
  request_id: P, contractor_id: CONTRACTOR, contractor_name: "مؤسسة السباكة", structure_version: "3",
  accepted_by_contractor_at: "2026-10-23T11:00:00Z", accepted_total: "15000", total_amount: "15000", paid_amount: "5000",
  completed_at: null, created_at: "2026-10-23T10:30:00Z", updated_at: "2026-10-23T11:00:00Z", my_role: "customer", can_review: false,
};
const STAGE_ROWS = [
  { id: ST1, stage_key: "s1", ordinal: 1, title: "الهدم", amount: "5000", status: "paid", note: "", due_at: "2026-10-28",
    updated_at: "2026-10-23T11:00:00Z", photos: [{ ordinal: 1, url: "https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg" }] },
  { id: ST2, stage_key: "s2", ordinal: 2, title: "التمديدات", amount: "10000", status: "submitted", note: "تم التمديد", due_at: null,
    updated_at: "2026-10-23T12:00:00Z", photos: [1, 2, 3, 4].map((ordinal) => ({ ordinal, url: null })) },
];
const QUOTE = (status: string) => ({
  id: Q1, request_id: P, contractor_id: CONTRACTOR, contractor_name: "مؤسسة السباكة", contractor_slug: "sabaka",
  contractor_image: "", rating_score: "4.5", rating_count: 8, message: "نستطيع البدء خلال أسبوع", price: "15000",
  duration_days: 10, valid_days: 14, materials: "included", vat: "excluded", vat_rate: "15", status, negotiation: "none",
  rounds: 0, visit_at: null, visit_status: "none", visit_proposed_by: null, visit_mine: false,
  filed_at: "2026-10-23T08:00:00Z", decided_at: null,
  proposed_stages: [{ stageKey: "k-hadm", title: "الهدم", amount: 5000, durationDays: 3, note: "مع الترحيل" },
    { stageKey: "k-tamdid", title: "التمديدات", amount: 10000, durationDays: 7, note: "" }],
  cost_labour: "0", cost_materials: "0", cost_equipment: "0", cost_other: "0",
});
function database({ mine = true, plan = true, quotes = [QUOTE("approved")], status = "inProgress" }: {
  mine?: boolean; plan?: boolean; quotes?: unknown[]; status?: string;
} = {}) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
    if (text.includes("FROM project_plans p")) return plan ? [PLAN_ROW] : [];
    if (text.includes("FROM plan_stages s")) return plan ? STAGE_ROWS : [];
    if (text.includes("SELECT 1 FROM requests")) return mine ? [{ "?column?": 1 }] : [];
    if (text.includes("FROM requests r")) return mine ? [REQUEST(status)] : [];
    // core's approvedQuote asks for the accepted one alone (D11-PAGE), as the database answers it.
    if (text.includes("FROM applications a")) return text.includes("a.status = 'approved'") ? quotes.filter((q) => (q as { status: string }).status === "approved") : quotes;
    if (text.includes("FROM trades")) return [{ id: 3, label: "سباك" }, { id: 4, label: "كهربائي" }];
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
    // A 204 has no body, as the API sends it (and as a Response must be built).
    if (answer[0] === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => {
  fb.writes.length = 0; fb.calls.length = 0; fb.fail = null; fb.callFail = null; fb.notified.length = 0;
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
  admin.reads.length = 0; admin.plan = null; admin.offer = null;
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function view() {
  const { planFor } = await import("../../../../backend/core/src/plan.ts");
  database();
  return (await planFor({ query: async (t: string, v?: unknown[]) => ({ rows: server.answer(t, v) }) } as never, P))!;
}

describe("a schedule as its party reads it (planFromView)", () => {
  it("the reader's side, the contractor by name, the acceptance, and each milestone by its key with its own id beside it", async () => {
    const { planFromView } = await import("@/lib/data/myPlan");
    const plan = planFromView(await view());
    expect(plan).toMatchObject({
      contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "2026-10-23T10:30:00.000Z",
      myRole: "customer", acceptedByContractor: true,
      // E3: the version the contractor's acceptance names.
      structureVersion: "3",
    });
    expect(plan.stages.map(({ id, apiId, title, amount, status, note, dueAt }) => ({ id, apiId, title, amount, status, note, dueAt }))).toEqual([
      { id: "s1", apiId: ST1, title: "الهدم", amount: 5000, status: "paid", note: "", dueAt: "2026-10-28" },
      { id: "s2", apiId: ST2, title: "التمديدات", amount: 10000, status: "submitted", note: "تم التمديد", dueAt: "" },
    ]);
    // A legacy picture by its own address; an attached one by the API's, which answers a party with a signed GET — every
    // one of them, past Firebase's three, as the app shows them.
    expect(plan.stages[0].photos).toEqual(["https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg"]);
    expect(plan.stages[1].photos).toEqual([1, 2, 3, 4].map((n) => `/api/v1/requests/${P}/plan/stages/${ST2}/photos/${n}`));
  });

  it("an acceptance not on record, and the contractor's account id core's row carries handed on nowhere", async () => {
    const { planFromView } = await import("@/lib/data/myPlan");
    const v = await view();
    // CONTROL: core's row does carry it.
    expect(JSON.stringify(v)).toContain(CONTRACTOR);
    expect(JSON.stringify(planFromView(v))).not.toContain(CONTRACTOR);
    expect(planFromView({ ...v, acceptedAt: null }).acceptedByContractor).toBe(false);
    // E6: accepted once is accepted for plan_close — a redraft clears acceptedAt and keeps acceptedTotal.
    expect(planFromView(v).everAccepted).toBe(true);
    expect(planFromView({ ...v, acceptedAt: null }).everAccepted).toBe(true);
    expect(planFromView({ ...v, acceptedAt: null, acceptedTotal: null }).everAccepted).toBe(false);
    expect(planFromView({ ...v, contractorName: "" }).contractorName).toBe("المقاول");
    // E7: the customer's standing ask, as core reads it off the row — null when nobody asks.
    expect(v.closeAskedAt).toBe(null);
    expect(planFromView(v).closeAskedAt).toBe(null);
    const { planFor } = await import("../../../../backend/core/src/plan.ts");
    database();
    const answer = server.answer;
    server.answer = (t, vals) => (t.includes("FROM project_plans p") ? [{ ...PLAN_ROW, close_asked_at: "2026-11-08T10:00:00Z" }] : answer(t, vals));
    const asked = (await planFor({ query: async (t: string, vals?: unknown[]) => ({ rows: server.answer(t, vals) }) } as never, P))!;
    expect(asked.closeAskedAt).toBe("2026-11-08T10:00:00.000Z");
    expect(planFromView(asked).closeAskedAt).toBe("2026-11-08T10:00:00.000Z");
    expect(repo("backend/core/src/plan.ts")).toContain("p.accepted_by_contractor_at, p.accepted_total, p.close_asked_at,");
  });
});

describe("the plan page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  type Board = { customerPhone: string; serviceDate: string; initial: { stages: unknown[]; myRole?: string } | null; viewer: string;
    seed: unknown; editable: boolean; dueWhile: string[] };
  async function run(mode: "api" | "firebase", date: string): Promise<Board> {
    server.mode = mode;
    const { default: PlanPage } = await import("@/app/me/requests/[date]/plan/page");
    const { PlanBoard } = await import("@/components/me/PlanBoard");
    const page = await PlanPage({ params: Promise.resolve({ date }) });
    const [board] = all(page, PlanBoard);
    return board.props as unknown as Board;
  }

  it("on the new backend: the project as its owner and its schedule, in one transaction, handed to the board as the customer's", async () => {
    database();
    const board = await run("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    const project = server.statements.find((s) => s.text.includes("FROM requests r"));
    expect(project?.text).toContain("r.customer_id = app_account_id()");
    expect(project?.values).toEqual([P]);
    expect(server.statements.find((s) => s.text.includes("FROM project_plans p"))?.values).toEqual([P]);
    // A plan on record: the winning quote is not read.
    expect(server.statements.some((s) => s.text.includes("FROM applications a"))).toBe(false);
    expect(board).toMatchObject({ serviceDate: P, viewer: "+966590008020", editable: true, seed: null });
    // A milestone's due date only before it starts: E2 refuses one on a started milestone (stage_started_frozen).
    expect(board.dueWhile).toEqual(["pending"]);
    // The plan says which side the reader is: no phone is on it to compare.
    expect(board.initial).toMatchObject({ myRole: "customer" });
    expect(board.initial?.stages).toHaveLength(2);
    // What crosses into the client component is written into the page: no account id of core's.
    expect(JSON.stringify(board)).not.toContain(CONTRACTOR);
  });

  it("on the new backend with no plan yet: the first draft opens on the winning quote, its trade by name, no account id", async () => {
    database({ plan: false });
    const board = await run("api", P);
    expect(board.initial).toBeNull();
    expect(board.seed).toEqual({
      stages: [{ id: "k-hadm", title: "الهدم", amount: 5000, note: "مع الترحيل" }, { id: "k-tamdid", title: "التمديدات", amount: 10000, note: "" }],
      // The first of the project's trades the catalogue names, as the app's list names them (an unknown id dropped).
      trade: "سباك", total: 15000, contractorPhone: "", contractorName: "مؤسسة السباكة",
    });
    expect(JSON.stringify(board)).not.toContain(CONTRACTOR);
    // No hire among the quotes: nothing to seed from, and the trades are not read.
    server.statements.length = 0;
    database({ plan: false, quotes: [QUOTE("pending")] });
    expect((await run("api", P)).seed).toBeNull();
    expect(server.statements.some((s) => s.text.includes("FROM trades"))).toBe(false);
  });

  it("on the new backend a plan is drafted only while the project is in progress", async () => {
    for (const status of ["completed", "closed", "open"]) {
      database({ status });
      expect((await run("api", P)).editable, status).toBe(false);
    }
  });

  it("back to the list by the title the list wears, «مشاريعي» (the app's cab3fd12a), never «طلباتي»", async () => {
    database();
    server.mode = "api";
    const { default: PlanPage } = await import("@/app/me/requests/[date]/plan/page");
    const { AppLink } = await import("@/components/nav/AppLink");
    const { MY_PROJECTS_TITLE } = await import("@/lib/models/myProject");
    const page = await PlanPage({ params: Promise.resolve({ date: P }) });
    expect(all(page, AppLink).map((e) => [e.props.href, e.props.children])).toEqual([["/me/requests", MY_PROJECTS_TITLE]]);
    expect(MY_PROJECTS_TITLE).toBe("مشاريعي");
    expect(repo("mobile-app/lib/ui/pages/my_requests_page.dart")).toContain(`title: widget.onlyMine ? '${MY_PROJECTS_TITLE}' : 'المشاريع المعروضة',`);
    expect(read("app/me/requests/[date]/plan/page.tsx")).not.toContain("طلباتي");
  });

  it("on the new backend a project not the visitor's, and a segment that is no project's id, are not found", async () => {
    database({ mine: false });
    await expect(run("api", P)).rejects.toThrow("NEXT_NOT_FOUND");
    // Not the owner: the schedule is never read, though E1 would answer its contractor.
    expect(server.statements.some((s) => s.text.includes("FROM project_plans p"))).toBe(false);
    server.statements.length = 0;
    database();
    await expect(run("api", "2026-10-23 09:00:00.000000")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.statements.some((s) => s.text.includes("FROM requests r") || s.text.includes("FROM project_plans p"))).toBe(false);
  });

  it("on the new backend nobody signed in goes to sign in, back to this plan", async () => {
    server.visitor = false;
    await expect(run("api", P)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/requests/${P}/plan`)}`);
  });

  it("a Firebase build reads Firebase's plan — and, with none, the winning offer and the project — never the new backend", async () => {
    const at = "users/+966590008020/askedServices/2026-10-23 09:00:00.000000";
    admin.offer = { contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة", price: 15000, status: "approved",
      proposedStages: [{ id: "s1", title: "الهدم", amount: 5000, note: "" }] };
    const board = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(server.asked).toEqual(["currentPhone"]);
    expect(admin.reads).toEqual([`get ${at}/plan/agreement`, `query ${at}/applications status == approved limit 1`, `get ${at}`]);
    expect(board).toMatchObject({
      customerPhone: "+966590008020", serviceDate: "2026-10-23 09:00:00.000000", editable: true,
      // Every unpaid milestone's due date, as Firebase's board always let the customer set it.
      dueWhile: ["pending", "inProgress", "submitted", "approved"],
      seed: { stages: [{ id: "s1", title: "الهدم", amount: 5000, note: "" }], trade: "سباك", total: 15000, contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة" },
    });
    admin.reads.length = 0;
    admin.plan = { contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة", stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "pending" }] };
    const planned = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(admin.reads).toEqual([`get ${at}/plan/agreement`]);
    expect(planned.initial?.stages).toHaveLength(1);
  });
});

describe("the hired contractor's plan page (/me/offers/[id]/plan), run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  /** The database as the contractor reads it: their own quote on the project (D12) in `quote` standing, or none, and the
   *  schedule E1 answers them, on the side it names. */
  function hired({ quote = "approved" as string | null, plan = true, role = "contractor" } = {}) {
    server.answer = (text) => {
      if (text.includes("FROM accounts a")) return [{ id: CONTRACTOR, phone: "+966590008001", name: "مؤسسة السباكة", nafath: false, has_profile: true, verification_status: "none" }];
      if (text.includes("FROM applications a")) return quote === null ? [] : [QUOTE(quote)];
      if (text.includes("FROM project_plans p")) return plan ? [{ ...PLAN_ROW, my_role: role }] : [];
      if (text.includes("FROM plan_stages s")) return plan ? STAGE_ROWS : [];
      return [];
    };
  }
  async function run(mode: "api" | "firebase", id: string) {
    server.mode = mode;
    const { default: Page } = await import("@/app/me/offers/[id]/plan/page");
    const { PlanBoard } = await import("@/components/me/PlanBoard");
    const page = await Page({ params: Promise.resolve({ id }) });
    const [board] = all(page, PlanBoard);
    return { page, board: board.props as Record<string, unknown> & { initial: { myRole?: string; structureVersion?: string; stages: unknown[] } | null } };
  }

  it("the visitor's own approved quote, then the schedule E1 answers them, in one transaction, handed to the board as the contractor's", async () => {
    hired();
    const { page, board } = await run("api", P);
    expect(server.asked).toEqual(["asVisitor"]);
    const quote = server.statements.find((s) => s.text.includes("FROM applications a"));
    expect(quote?.text).toContain("WHERE a.request_id = $1 AND a.contractor_id = app_account_id()");
    expect(quote?.values).toEqual([P]);
    expect(server.statements.find((s) => s.text.includes("FROM project_plans p"))?.values).toEqual([P]);
    // The contractor drafts nothing, dates nothing, adds nothing, and attaches no photograph here yet (E5's batch).
    expect(board).toMatchObject({ serviceDate: P, viewer: "+966590008001", customerPhone: "", seed: null, editable: false,
      additions: false, side: "contractor", evidence: false, uploads: true });
    expect(board.initial).toMatchObject({ myRole: "contractor", structureVersion: "3" });
    expect(board.initial?.stages).toHaveLength(2);
    expect(JSON.stringify(board)).not.toContain(CONTRACTOR);
    // Back to «عروضي», where the page is reached from.
    const { AppLink } = await import("@/components/nav/AppLink");
    expect(all(page, AppLink).map((e) => [e.props.href, e.props.children])).toEqual([["/me/offers", "عروضي"]]);
  });

  it("hired with no schedule yet: the board says so as the contractor's, and nothing is seeded", async () => {
    hired({ plan: false });
    const { board } = await run("api", P);
    expect(board).toMatchObject({ initial: null, seed: null, side: "contractor", editable: false });
  });

  it("not hired on it — no quote, or one pending, turned down or withdrawn — is not found, and the schedule is never read", async () => {
    for (const quote of [null, "pending", "rejected", "withdrawn"]) {
      server.statements.length = 0;
      hired({ quote });
      await expect(run("api", P), String(quote)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(server.statements.some((s) => s.text.includes("FROM project_plans p")), String(quote)).toBe(false);
    }
    // A schedule E1 answers with the visitor on the customer's side is not this page's.
    hired({ role: "customer" });
    await expect(run("api", P)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("a segment that is no project's id is not found before a query; nobody signed in goes to sign in, back to this plan", async () => {
    hired();
    await expect(run("api", "2026-10-23 09:00:00.000000")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.statements.some((s) => s.text.includes("FROM applications a") || s.text.includes("FROM project_plans p"))).toBe(false);
    server.visitor = false;
    await expect(run("api", P)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/offers/${P}/plan`)}`);
  });

  it("a Firebase build has no contractor's schedule to open: not found, and nothing read", async () => {
    hired();
    await expect(run("firebase", P)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["notFound"]);
    expect(admin.reads).toEqual([]);
  });
});

describe("the new backend's plan, as the app's API build sends it", () => {
  const project = { customerPhone: "+966590008020", id: P };
  const stage = (apiId?: string) => ({ id: "s2", apiId, title: "التمديدات", amount: 10000, status: "submitted", updatedAt: "", note: "", dueAt: "", photos: [] }) as never;
  const plan = { contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", stages: [] } as never;

  it("a draft: E2 with each milestone by its key, its title trimmed, its amount and its day; the schedule refused in the plan's words", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const calls = api({ [`PUT /api/v1/requests/${P}/plan`]: [200, {}] });
    expect(await apiPlanEngine.save(project, [
      { id: "s1", title: "  الهدم ", amount: 5000, dueAt: "2026-10-28" },
      { id: "s2", title: "التمديدات", amount: 10000, dueAt: "2026-11-02 00:00:00.000" },
      { id: "s3", title: "التسليم", amount: 0, dueAt: "  " },
      { id: "s4", title: "التشطيب", amount: 1, dueAt: "قريبًا" },
    ], { contractorPhone: "+966590008001", contractorName: "x" })).toEqual({ ok: true });
    // The contractor is never sent: the new backend knows the hire. A stored date is sent as its day; anything that is no
    // day is sent as it is, for E2 to refuse by name; no date, no field (the app's `_day` and stagesToApi).
    expect(calls).toEqual([{ call: `PUT /api/v1/requests/${P}/plan`, body: { stages: [
      { id: "s1", title: "الهدم", amount: 5000, dueAt: "2026-10-28" },
      { id: "s2", title: "التمديدات", amount: 10000, dueAt: "2026-11-02" },
      { id: "s3", title: "التسليم", amount: 0 },
      { id: "s4", title: "التشطيب", amount: 1, dueAt: "قريبًا" },
    ] } }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "no_hire" } }], "خطة المراحل متاحة لمشروع قيد التنفيذ مع مقاول"],
      [[409, { error: { code: "conflict", reason: "finished" } }], "اكتملت خطة هذا المشروع ولم يعد تعديلها ممكنًا"],
      [[409, { error: { code: "conflict", reason: "stage_started_frozen" } }], "لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها"],
      [[409, { error: { code: "conflict", reason: "stage_started_kept" } }], "لا يمكن حذف مرحلة بدأ تنفيذها"],
      [[422, { error: { code: "too_many_stages", reason: "max 30" } }], "يمكن تقسيم الخطة إلى 30 مرحلة كحد أقصى"],
      [[403, { error: { code: "forbidden", reason: "not_the_customer" } }], "لا تملك صلاحية هذا الإجراء"],
    ] as const) {
      api({ [`PUT /api/v1/requests/${P}/plan`]: answer as unknown as Answer });
      expect(await apiPlanEngine.save(project, [{ id: "s1", title: "الهدم", amount: 1, dueAt: "" }], null), words).toEqual({ ok: false, message: words });
    }
  });

  it("E2's two caps refused before a byte, in the plan's words, never the validator's generic line", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const calls = api({});
    const many = Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, title: `مرحلة ${i}`, amount: 1, dueAt: "" }));
    expect(await apiPlanEngine.save(project, many, null)).toEqual({ ok: false, message: "يمكن تقسيم الخطة إلى 30 مرحلة كحد أقصى" });
    expect(await apiPlanEngine.save(project, [{ id: "s1", title: "x", amount: 100000001, dueAt: "" }], null))
      .toEqual({ ok: false, message: "لا يمكن أن يتجاوز مبلغ المرحلة الواحدة مئة مليون ريال" });
    expect(calls).toEqual([]);
    // At the caps themselves, sent.
    api({ [`PUT /api/v1/requests/${P}/plan`]: [200, {}] });
    expect(await apiPlanEngine.save(project, [...many.slice(0, 30)].map((s, i) => (i === 0 ? { ...s, amount: 100000000 } : s)), null)).toEqual({ ok: true });
  });

  it("a move: E4 to the milestone's own id, the note always sent; refused in the plan's words; a milestone with no id sends nothing", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    let calls = api({ [`POST /api/v1/requests/${P}/plan/stages/${ST2}/move`]: [200, { status: "approved" }] });
    expect(await apiPlanEngine.move(project, plan, stage(ST2), "approved")).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/plan/stages/${ST2}/move`, body: { next: "approved", note: "" } }]);
    for (const [answer, words] of [
      [[403, { error: { code: "move_not_allowed", reason: "paid" } }], "لا يمكنك نقل هذه المرحلة إلى هذه الحالة"],
      [[409, { error: { code: "conflict", reason: "unaccepted" } }], "لم يوافق المقاول على الخطة بعد"],
      // Anything else is apiMessage's, as the app's planRefusal falls back.
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ [`POST /api/v1/requests/${P}/plan/stages/${ST2}/move`]: answer as unknown as Answer });
      expect(await apiPlanEngine.move(project, plan, stage(ST2), "approved"), words).toEqual({ ok: false, message: words });
    }
    // The note the board asked for goes with the move.
    calls = api({ [`POST /api/v1/requests/${P}/plan/stages/${ST2}/move`]: [200, { status: "inProgress" }] });
    expect(await apiPlanEngine.move(project, plan, stage(ST2), "inProgress", { note: "  الصب غير مطابق " })).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/plan/stages/${ST2}/move`, body: { next: "inProgress", note: "الصب غير مطابق" } }]);
    calls = api({});
    expect(await apiPlanEngine.move(project, plan, stage(undefined), "approved")).toEqual({ ok: false, message: "لم تعد هذه المرحلة موجودة" });
    expect(await apiPlanEngine.setPhotos(project, stage(ST2), ["https://x/a.webp"])).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    expect(calls).toEqual([]);
  });

  it("E5 with the submission, as the app's store sends it: the photographs' upload ids first, the whole set, then the move with its note; refused there, nothing moves", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const PHOTOS = `PUT /api/v1/requests/${P}/plan/stages/${ST2}/photos`, MOVE = `POST /api/v1/requests/${P}/plan/stages/${ST2}/move`;
    const U1 = "01a16830-0001-7e4f-8a9b-0c1d2e3f4a5b", U2 = "01a16830-0002-7e4f-8a9b-0c1d2e3f4a5b";
    let calls = api({ [PHOTOS]: [200, { photos: 2 }], [MOVE]: [200, { status: "submitted" }] });
    expect(await apiPlanEngine.move(project, plan, stage(ST2), "submitted", { note: "تم التمديد", uploads: [U1, U2] })).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: PHOTOS, body: { uploadIds: [U1, U2] } },
      { call: MOVE, body: { next: "submitted", note: "تم التمديد" } },
    ]);
    // None picked: the set the milestone has is left as it is — no PUT.
    calls = api({ [MOVE]: [200, { status: "submitted" }] });
    expect(await apiPlanEngine.move(project, plan, stage(ST2), "submitted", { note: "", uploads: [] })).toEqual({ ok: true });
    expect(calls.map((c) => c.call)).toEqual([MOVE]);
    // E5 refused: its words, and the milestone is not submitted.
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "too_many_photos" } }], "يمكن إرفاق ست صور بالمرحلة كحد أقصى"],
      [[409, { error: { code: "conflict", reason: "unknown_photo" } }], "تعذر إرفاق إحدى الصور، أعد رفعها"],
      [[409, { error: { code: "conflict", reason: "evidence_frozen" } }], "لا يمكن تغيير صور مرحلة بعد اعتمادها"],
    ] as const) {
      calls = api({ [PHOTOS]: answer as unknown as Answer, [MOVE]: [200, { status: "submitted" }] });
      expect(await apiPlanEngine.move(project, plan, stage(ST2), "submitted", { note: "", uploads: [U1] }), words).toEqual({ ok: false, message: words });
      expect(calls.map((c) => c.call)).toEqual([PHOTOS]);
    }
    // The route's body: upload ids, six at most, nothing else.
    expect(repo("backend/api/src/plan-routes.ts")).toContain("properties: { uploadIds: { type: 'array', maxItems: 6, items: UUID } } },");
    expect(repo("mobile-app/lib/data/api/plans_api.dart")).toContain("await _client.sendJson('PUT', '$milestone/photos', <String, dynamic>{'uploadIds': uploads}, auth: true);");
  });

  it("E6, the customer's delete: DELETE to the plan's own address with no body; refused in the plan's words", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const calls = api({ [`DELETE /api/v1/requests/${P}/plan`]: [204, null] });
    expect(await apiPlanEngine.close(project)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `DELETE /api/v1/requests/${P}/plan` }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "accepted" } }], "وافق المقاول على الخطة، فلا تُحذف إلا بموافقته"],
      [[409, { error: { code: "conflict", reason: "stage_started" } }], "بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا"],
      [[403, { error: { code: "forbidden", reason: "not_the_customer" } }], "لا تملك صلاحية هذا الإجراء"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ [`DELETE /api/v1/requests/${P}/plan`]: answer as unknown as Answer });
      expect(await apiPlanEngine.close(project), words).toEqual({ ok: false, message: words });
    }
    // The route's own answers: 204, and a refusal as a conflict by plan_close's reason.
    const routes = repo("backend/api/src/plan-routes.ts");
    const e6 = routes.slice(routes.indexOf("app.delete('/api/v1/requests/:id/plan'"));
    expect(e6).toContain("case 'closed': return reply.code(204).send();");
    expect(e6).toContain("default: return fail(reply, 409, 'conflict', { reason: out });");
    expect(repo("backend/core/src/plan.ts")).toContain("export type CloseOutcome = 'closed' | 'unknown' | 'not_the_customer' | 'accepted' | 'stage_started';");
  });

  it("E7, the customer's ask: POST to the plan's closing, and DELETE it to take it back; each refused in the plan's words", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    let calls = api({ [`POST /api/v1/requests/${P}/plan/closing`]: [200, { closeAskedAt: "2026-11-08T10:00:00.000Z" }] });
    expect(await apiPlanEngine.askClose(project)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/plan/closing`, body: {} }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "never_accepted" } }], "لم يوافق المقاول على الخطة بعد، فيمكنك حذفها مباشرة"],
      [[409, { error: { code: "conflict", reason: "stage_started" } }], "بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا"],
      [[403, { error: { code: "forbidden", reason: "not_the_customer" } }], "لا تملك صلاحية هذا الإجراء"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ [`POST /api/v1/requests/${P}/plan/closing`]: answer as unknown as Answer });
      expect(await apiPlanEngine.askClose(project), words).toEqual({ ok: false, message: words });
    }
    calls = api({ [`DELETE /api/v1/requests/${P}/plan/closing`]: [204, null] });
    expect(await apiPlanEngine.withdrawClose(project)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `DELETE /api/v1/requests/${P}/plan/closing` }]);
    api({ [`DELETE /api/v1/requests/${P}/plan/closing`]: [403, { error: { code: "forbidden", reason: "not_the_customer" } }] });
    expect(await apiPlanEngine.withdrawClose(project)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    // The routes these are sent to, and what they answer.
    const routes = repo("backend/api/src/plan-routes.ts");
    expect(routes).toContain("app.post('/api/v1/requests/:id/plan/closing', {");
    expect(routes).toContain("app.delete('/api/v1/requests/:id/plan/closing', {");
    expect(routes).toContain("case 'withdrawn': return reply.code(204).send();");
    // Firebase's schedule has no acceptance, so nothing to ask: refused before a byte.
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    calls = api({});
    expect(await firebasePlanEngine.askClose(project)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    expect(await firebasePlanEngine.withdrawClose(project)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    expect(calls).toEqual([]);
    expect(fb.writes).toEqual([]); expect(fb.calls).toEqual([]);
  });

  it("E3, the contractor's acceptance: POST to the plan's accept with the version drawn; refused in the plan's words; none without a version", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const drawn = { structureVersion: "3" } as never;
    let calls = api({ [`POST /api/v1/requests/${P}/plan/accept`]: [200, { acceptedAt: "2026-11-08T10:00:00.000Z" }] });
    expect(await apiPlanEngine.accept(project, drawn)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/plan/accept`, body: { structureVersion: "3" } }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "changed" } }], "تغيّرت الخطة منذ فتحتها، راجعها ثم وافق عليها"],
      [[409, { error: { code: "conflict", reason: "empty" } }], "لا توجد مراحل في الخطة للموافقة عليها"],
      [[403, { error: { code: "forbidden", reason: "not_the_contractor" } }], "لا تملك صلاحية هذا الإجراء"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ [`POST /api/v1/requests/${P}/plan/accept`]: answer as unknown as Answer });
      expect(await apiPlanEngine.accept(project, drawn), words).toEqual({ ok: false, message: words });
    }
    // A plan with no version to name (one this build did not read from E1): refused before a byte, as a stale one is.
    calls = api({});
    expect(await apiPlanEngine.accept(project, {} as never)).toEqual({ ok: false, message: "تغيّرت الخطة منذ فتحتها، راجعها ثم وافق عليها" });
    expect(calls).toEqual([]);
    // The route this is sent to, and the body it takes: the version as digits, nothing else.
    const routes = repo("backend/api/src/plan-routes.ts");
    const e3 = routes.slice(routes.indexOf("app.post('/api/v1/requests/:id/plan/accept'"), routes.indexOf("// E4"));
    expect(e3).toContain("additionalProperties: false, required: ['structureVersion'],");
    expect(e3).toContain("structureVersion: { type: 'string', pattern: '^[0-9]{1,18}$' }");
    expect(repo("backend/core/src/plan.ts")).toContain("structureVersion: String(p.structure_version),");
  });

  it("E7, the contractor's answer: POST to the plan's closing answer with a JSON boolean; refused in the plan's words", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    for (const agree of [true, false]) {
      const calls = api({ [`POST /api/v1/requests/${P}/plan/closing/answer`]: [200, { closed: agree }] });
      expect(await apiPlanEngine.answerClose(project, agree)).toEqual({ ok: true });
      expect(calls).toEqual([{ call: `POST /api/v1/requests/${P}/plan/closing/answer`, body: { agree } }]);
    }
    // A refusal's reason (0386), trimmed and capped; none when there is nothing left; an agreement never sends one.
    const said = api({ [`POST /api/v1/requests/${P}/plan/closing/answer`]: [200, { closed: false }] });
    await apiPlanEngine.answerClose(project, false, "  اشترينا مواد المرحلة الأولى  ");
    await apiPlanEngine.answerClose(project, false, " \n ");
    await apiPlanEngine.answerClose(project, false, "س".repeat(301));
    await apiPlanEngine.answerClose(project, true, "لا بأس");
    expect(said.map((c) => c.body)).toEqual([
      { agree: false, reason: "اشترينا مواد المرحلة الأولى" }, { agree: false }, { agree: false, reason: "س".repeat(300) }, { agree: true }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "not_asked" } }], "لم يعد هناك طلب لحذف الخطة"],
      [[403, { error: { code: "forbidden", reason: "not_the_contractor" } }], "لا تملك صلاحية هذا الإجراء"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ [`POST /api/v1/requests/${P}/plan/closing/answer`]: answer as unknown as Answer });
      expect(await apiPlanEngine.answerClose(project, true), words).toEqual({ ok: false, message: words });
    }
    const routes = repo("backend/api/src/plan-routes.ts");
    const e7 = routes.slice(routes.indexOf("app.post('/api/v1/requests/:id/plan/closing/answer'"));
    expect(e7).toContain("properties: { agree: { type: 'boolean' }, reason: { type: 'string', maxLength: 300 } },");
    expect(e7).toContain("case 'answered': return reply.code(200).send({ closed: out.closed });");
    // Firebase's schedule records no acceptance: neither is sent there.
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    const calls = api({});
    expect(await firebasePlanEngine.accept(project, { structureVersion: "3" } as never)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    expect(await firebasePlanEngine.answerClose(project, true)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    expect(calls).toEqual([]);
    expect(fb.writes).toEqual([]); expect(fb.calls).toEqual([]);
  });

  it("the plan's words are the app's, word for word", async () => {
    const { PLAN_REFUSALS, PLAN_TOO_MANY_STAGES, PLAN_STAGE_AMOUNT_TOO_LARGE } = await import("@/lib/api/planMessages");
    const { MAX_PLAN_STAGES, MAX_STAGE_AMOUNT } = await import("@/components/me/planEngine");
    const dart = repo("mobile-app/lib/data/api/plans_api.dart");
    const block = /const Map<String, String> kPlanRefusals = <String, String>\{([\s\S]*?)\n\};/.exec(dart)![1];
    const named = Object.fromEntries([...block.matchAll(/'(\w+)': '([^']*)'/g)].map((m) => [m[1], m[2]]));
    // CONTROL: the Dart's table was read.
    expect(Object.keys(named).length).toBeGreaterThan(5);
    expect(PLAN_REFUSALS).toEqual(named);
    const model = repo("mobile-app/lib/data/models/project_plan_model.dart");
    const maxStages = Number(/static const int maxStages = (\d+);/.exec(model)![1]);
    expect(MAX_PLAN_STAGES).toBe(maxStages);
    expect(MAX_STAGE_AMOUNT).toBe(Number(/static const num maxAmount = (\d+);/.exec(model)![1]));
    expect(PLAN_TOO_MANY_STAGES).toBe(/const String kPlanTooManyStages = '([^']*)';/.exec(model)![1].replace("${ProjectPlan.maxStages}", String(maxStages)));
    expect(PLAN_STAGE_AMOUNT_TOO_LARGE).toBe(/const String kPlanStageAmountTooLarge = '([^']*)';/.exec(model)![1]);
    expect(dart).toContain("if (e.code == 'move_not_allowed') return 'لا يمكنك نقل هذه المرحلة إلى هذه الحالة';");
    expect(dart).toContain("if (e.code == 'forbidden') return 'لا تملك صلاحية هذا الإجراء';");
    expect(dart).toContain("StateError('لم تعد هذه المرحلة موجودة')");
    // E2's own caps, the ones the engine refuses before sending.
    const routes = repo("backend/api/src/plan-routes.ts");
    expect(routes).toContain(`type: 'array', minItems: 1, maxItems: ${MAX_PLAN_STAGES},`);
    expect(routes).toContain(`amount: { type: 'number', minimum: 0, maximum: ${MAX_STAGE_AMOUNT} },`);
  });
});

describe("Firebase's plan, the board's writes moved", () => {
  const project = { customerPhone: "+966590008020", id: "2026-10-23 09:00:00.000000" };
  const base = "users/+966590008020/askedServices/2026-10-23 09:00:00.000000";
  const plan = { contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة", createdAt: "", stages: [] } as never;
  const stage = (status: string) => ({ id: "s2", title: "التمديدات", amount: 10000, status, updatedAt: "", note: "", dueAt: "", photos: [] }) as never;
  const drafts = [{ id: "s1", title: "الهدم", amount: 5000, dueAt: "" }];

  it("the first draft: the identity merged without its stages, then savePlanStages, then the contractor told", async () => {
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    expect(await firebasePlanEngine.save(project, drafts, { contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة" })).toEqual({ ok: true });
    expect(fb.writes).toEqual([{
      path: `${base}/plan/agreement`,
      data: { contractorPhone: "+966590008001", contractorName: "مؤسسة السباكة", createdAt: expect.any(String), updatedAt: expect.any(String) },
      options: { merge: true },
    }]);
    expect(fb.calls).toEqual([{ name: "us-central1/savePlanStages", data: { customerPhone: "+966590008020", serviceDate: project.id, stages: drafts } }]);
    expect(fb.notified).toEqual([["notify", "+966590008001", expect.objectContaining({ title: "خطة دفعات جديدة" })]]);
    // A redraft (a due date): the callable alone, nobody told.
    fb.writes.length = 0; fb.calls.length = 0; fb.notified.length = 0;
    expect(await firebasePlanEngine.save(project, drafts, null)).toEqual({ ok: true });
    expect(fb.writes).toEqual([]);
    expect(fb.calls.map((c) => c.name)).toEqual(["us-central1/savePlanStages"]);
    expect(fb.notified).toEqual([]);
  });

  it("each failure in the board's own line, and a refused draft announces nothing", async () => {
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    const first = { contractorPhone: "+966590008001", contractorName: "x" };
    fb.fail = { code: "permission-denied" };
    expect(await firebasePlanEngine.save(project, drafts, first)).toEqual({ ok: false, message: "تعذر الحفظ: تأكد من أنك مسجل الدخول" });
    fb.fail = { code: "unavailable" };
    expect(await firebasePlanEngine.save(project, drafts, first)).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
    expect(fb.calls).toEqual([]);
    fb.fail = null;
    fb.callFail = { code: "functions/permission-denied" };
    expect(await firebasePlanEngine.save(project, drafts, first)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء" });
    fb.callFail = { code: "functions/internal" };
    expect(await firebasePlanEngine.move(project, plan, stage("approved"), "paid")).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
    expect(fb.notified).toEqual([]);
  });

  it("a move: moveProjectStage by the milestone's key, and the other party told of a submission, an approval and a payment", async () => {
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    for (const [from, next] of [["inProgress", "submitted"], ["submitted", "approved"], ["approved", "paid"], ["submitted", "inProgress"]] as const) {
      expect(await firebasePlanEngine.move(project, plan, stage(from), next)).toEqual({ ok: true });
    }
    expect(fb.calls.map((c) => c.data)).toEqual(["submitted", "approved", "paid", "inProgress"].map((next) => (
      { customerPhone: "+966590008020", serviceDate: project.id, stageId: "s2", next, note: "" })));
    // A stage sent back is followed by a conversation, not a notice — as in the app.
    expect(fb.notified.map((n) => [n[1], (n[2] as { title: string }).title])).toEqual([
      ["+966590008020", "مرحلة بانتظار الاعتماد"], ["+966590008001", "تم اعتماد المرحلة"], ["+966590008001", "تم تأكيد السداد"],
    ]);
    // The note the board asked for goes with the move, as the app's Firestore store sent it (moveProjectStage takes it).
    fb.calls.length = 0;
    expect(await firebasePlanEngine.move(project, plan, stage("inProgress"), "submitted", { note: "تم الصب" })).toEqual({ ok: true });
    expect(fb.calls.map((c) => (c.data as { note: string }).note)).toEqual(["تم الصب"]);
    expect(repo("backend/functions/index.js")).toContain("const note = typeof data.note === 'string' ? data.note.slice(0, 500) : null;");
  });

  it("the contractor's photographs: attachStagePhotos, three at most", async () => {
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    expect(await firebasePlanEngine.setPhotos(project, stage("inProgress"), ["a", "b", "c", "d"])).toEqual({ ok: true });
    expect(fb.calls).toEqual([{ name: "us-central1/attachStagePhotos", data: { customerPhone: "+966590008020", serviceDate: project.id, stageId: "s2", photos: ["a", "b", "c"] } }]);
  });
});

describe("the board", () => {
  const stage = (id: string, status: string, extra: Record<string, unknown> = {}) =>
    ({ id, apiId: `api-${id}`, title: `مرحلة ${id}`, amount: 1000, status, updatedAt: "", note: "", dueAt: "", photos: [], ...extra });
  const plan = (extra: Record<string, unknown> = {}) => ({
    contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "",
    stages: [stage("s1", "submitted"), stage("s2", "approved"), stage("s3", "pending", { photos: [`/api/v1/requests/${P}/plan/stages/x/photos/1`] })],
    ...extra,
  });
  async function draw(props: Record<string, unknown>) {
    const { PlanBoard } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    return renderToStaticMarkup(createElement(PlanBoard, { customerPhone: "+966590008020", serviceDate: P, viewer: "+966590008020", ...props } as never));
  }

  it("an API stage photograph that fails to load is asked once more, after one refresh, at an address not seen to fail; a Firebase one is not (W-2z)", async () => {
    const { photoRetry } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const api = `/api/v1/requests/${P}/plan/stages/x/photos/1`;
    expect(photoRetry(api, api)).toBe(`${api}?again=1`);
    expect(photoRetry(api, `${api}?again=1`), "asked a third time").toBeNull();
    const firebase = "https://firebasestorage.googleapis.com/v0/b/mokawlon/o/p.jpg?alt=media&token=t";
    expect(photoRetry(firebase, firebase)).toBeNull();
    expect(await draw({ initial: plan({ myRole: "customer" }), viewer: "" })).toContain(`src="${api}"`);
    // A static render draws no handler, so the board's own source says each photograph is drawn with its retry.
    const board = read("components/me/PlanBoard.tsx");
    expect(board).toMatch(/<StagePhoto url=\{url\} \/>/);
    expect(board.slice(board.indexOf("function StagePhoto("))).toMatch(/^[^]*?onError=\{retry\}/);
    // The second address is E5's with a query, which the route reads no schema for, so Fastify takes it as it is.
    const routes = repo("backend/api/src/plan-routes.ts");
    const at = routes.indexOf("app.get('/api/v1/requests/:id/plan/stages/:stageId/photos/:ordinal'");
    const e5 = routes.slice(at, routes.indexOf("// E6", at));
    expect(e5).toContain("params:");
    expect(e5).not.toContain("querystring");
  });

  it("draws the moves of the side the plan names, over the phones: the customer's approval, payment and send-back", async () => {
    const html = await draw({ initial: plan({ myRole: "customer" }), viewer: "" });
    expect(html).toContain("اعتماد الإنجاز");
    expect(html).toContain("تأكيد سداد الدفعة");
    expect(html).toContain("لم تكتمل بعد");
    expect(html).not.toContain("بدء التنفيذ");
    // An attached photograph by the API's address, which the browser asks with the session's cookies.
    expect(html).toContain(`src="/api/v1/requests/${P}/plan/stages/x/photos/1"`);
    // The plan's word wins over the phones.
    const contractor = await draw({ initial: plan({ myRole: "contractor" }) });
    expect(contractor).toContain("بدء التنفيذ");
    expect(contractor).not.toContain("اعتماد الإنجاز");
  });

  it("on Firebase, with no side named, the phones decide as they always did", async () => {
    expect(await draw({ initial: plan() })).toContain("اعتماد الإنجاز");
    const observer = await draw({ initial: plan(), viewer: "+966590008019" });
    // An onlooker is told they only read it, in the app's sentence (project_plan_page.dart); the two parties are not.
    const { OBSERVER_LINE } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    expect(observer).toContain(OBSERVER_LINE);
    expect(repo("mobile-app/lib/ui/pages/project_plan_page.dart")).toContain(`if (!cubit.isParticipant)\n            Padding(\n              padding: EdgeInsets.fromLTRB(16.w, 18.h, 16.w, 0),\n              child: Text(\n                '${OBSERVER_LINE}',`);
    for (const party of [await draw({ initial: plan() }), await draw({ initial: plan({ myRole: "contractor" }) })]) expect(party).not.toContain(OBSERVER_LINE);
    expect(observer).not.toContain("اعتماد الإنجاز");
  });

  it("drafts and due dates only where a plan may be drafted", async () => {
    expect(await draw({ initial: plan({ myRole: "customer" }), editable: true })).toContain('type="date"');
    expect(await draw({ initial: plan({ myRole: "customer" }), editable: false })).not.toContain('type="date"');
    const none = await draw({ initial: null, editable: false });
    expect(none).toContain("لا توجد خطة دفعات بعد");
    expect(none).not.toContain("إنشاء الخطة");
    expect(await draw({ initial: null })).toContain("إنشاء الخطة");
  });

  it("a due date on the milestones the build allows: every unpaid one, or only a pending one", async () => {
    const stages = [stage("s1", "pending"), stage("s2", "inProgress"), stage("s3", "submitted"), stage("s4", "approved"), stage("s5", "paid")];
    const dates = (html: string) => html.split('type="date"').length - 1;
    expect(dates(await draw({ initial: plan({ myRole: "customer", stages }) }))).toBe(4);
    expect(dates(await draw({ initial: plan({ myRole: "customer", stages }), dueWhile: ["pending"] }))).toBe(1);
    // The contractor sets none.
    expect(dates(await draw({ initial: plan({ myRole: "contractor", stages }) }))).toBe(0);
    // Nothing is sent from the field itself: the board saves a date only when it is committed (planDueDate.test.ts).
    expect(read("components/me/PlanBoard.tsx")).not.toMatch(/onChange=\{\(e\) => setDue\(/);
  });

  it("whether the contractor accepted the plan, in the app's sentences to the customer, where the plan says", async () => {
    const accepted = await draw({ initial: plan({ myRole: "customer", acceptedByContractor: true }) });
    expect(accepted).toContain("وافق مؤسسة السباكة على هذه الخطة");
    expect(accepted).not.toContain("بانتظار موافقة");
    const waiting = await draw({ initial: plan({ myRole: "customer", acceptedByContractor: false }) });
    expect(waiting).toContain("بانتظار موافقة مؤسسة السباكة على الخطة");
    expect(waiting).not.toContain("على هذه الخطة");
    // Not the customer's wait on the contractor's board (theirs asks them to accept: below), and not where the plan does
    // not say.
    for (const html of [await draw({ initial: plan({ myRole: "contractor", acceptedByContractor: false }) }), await draw({ initial: plan() })]) {
      expect(html).not.toContain("بانتظار موافقة");
      expect(html).not.toContain("على هذه الخطة");
    }
    const banner = repo("mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart");
    expect(banner).toContain("? 'وافق ${plan.contractorName} على هذه الخطة'");
    expect(banner).toContain(": 'بانتظار موافقة ${plan.contractorName} على الخطة',");
  });

  it("E6: «حذف الخطة» for the customer alone, on a schedule the contractor never accepted, while every milestone is pending", async () => {
    const pending = [stage("s1", "pending"), stage("s2", "pending")];
    const has = (html: string) => html.includes(">حذف الخطة</button>");
    expect(has(await draw({ initial: plan({ myRole: "customer", acceptedByContractor: false, everAccepted: false, stages: pending }) }))).toBe(true);
    // Accepted once and redrafted since: waiting for the contractor again, and plan_close still refuses it (`accepted`) —
    // with no ask in the plan (E7's closeAskedAt absent), nothing; E7's own test below draws it as the ask.
    expect(has(await draw({ initial: plan({ myRole: "customer", acceptedByContractor: false, everAccepted: true, stages: pending }) }))).toBe(false);
    // Accepted, a milestone started, the contractor's or an observer's view, or a plan that says nothing of acceptance
    // (Firebase's): none.
    expect(has(await draw({ initial: plan({ myRole: "customer", acceptedByContractor: true, everAccepted: true, stages: pending }) }))).toBe(false);
    expect(has(await draw({ initial: plan({ myRole: "customer", acceptedByContractor: false, everAccepted: false,
      stages: [stage("s1", "pending"), stage("s2", "inProgress")] }) }))).toBe(false);
    expect(has(await draw({ initial: plan({ myRole: "contractor", acceptedByContractor: false, everAccepted: false, stages: pending }) }))).toBe(false);
    expect(has(await draw({ initial: plan({ myRole: "observer", acceptedByContractor: false, everAccepted: false, stages: pending }) }))).toBe(false);
    expect(has(await draw({ initial: plan({ stages: pending }) }))).toBe(false);
    // Asked first, in the app's words: its dialog's title over its sentence.
    const { CLOSE_QUESTION } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    expect(CLOSE_QUESTION).toBe("حذف الخطة — هل تريد حذف خطة الدفعات؟ سيُبلَّغ المقاول بذلك.");
    const board = read("components/me/PlanBoard.tsx");
    expect(board).toContain("if (!window.confirm(alone ? CLOSE_QUESTION : ASK_CLOSE_QUESTION)) return;");
    expect(board).toContain("const alone = canClosePlan(role, plan);");
    // A refusal is the plan's news (accepted, or a milestone started, since the page read it): the page reads it again,
    // so the button and «بانتظار موافقة» go, while the refusal's words stay (run() keeps them in state).
    expect(board).toContain("if (!(await run((engine) => (alone ? engine.close(project) : engine.askClose(project))))) router.refresh();");
    expect(board.slice(board.indexOf("async function run("), board.indexOf("async function create("))).toMatch(/if \(!done\.ok\) \{\s*setError\(done\.message\);\s*return false;/);
  });

  it("E7: on a schedule the contractor agreed to, «حذف الخطة» asks; while the ask stands, the customer's line and «سحب طلب الحذف» instead", async () => {
    const pending = [stage("s1", "pending"), stage("s2", "pending")];
    const button = (html: string) => html.includes(">حذف الخطة</button>");
    const { ASK_CLOSE_QUESTION, CLOSE_ASKED_LINE, CLOSE_QUESTION, WITHDRAW_CLOSE_LABEL } =
      await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const standing = (html: string) => html.includes(CLOSE_ASKED_LINE) && html.includes(`>${WITHDRAW_CLOSE_LABEL}</button>`);
    const agreed = (extra: Record<string, unknown>) => plan({ myRole: "customer", everAccepted: true, closeAskedAt: null, stages: pending, ...extra });
    // Accepted, or accepted and redrafted since: the ask is offered, and nothing stands yet.
    for (const acceptedByContractor of [true, false]) {
      const html = await draw({ initial: agreed({ acceptedByContractor }) });
      expect(button(html), `accepted now: ${acceptedByContractor}`).toBe(true);
      expect(standing(html)).toBe(false);
    }
    // The ask standing: the line and the way back, and no second ask.
    const asked = await draw({ initial: agreed({ acceptedByContractor: true, closeAskedAt: "2026-11-08T10:00:00.000Z" }) });
    expect(standing(asked)).toBe(true);
    expect(button(asked)).toBe(false);
    // A milestone started: no ask. The contractor's view and Firebase's plan: neither the ask nor the line.
    expect(button(await draw({ initial: agreed({ stages: [stage("s1", "inProgress"), stage("s2", "pending")] }) }))).toBe(false);
    for (const html of [
      await draw({ initial: agreed({ myRole: "contractor", closeAskedAt: "2026-11-08T10:00:00.000Z" }) }),
      await draw({ initial: agreed({ myRole: "contractor" }) }),
      await draw({ initial: plan({ stages: pending, everAccepted: true }) }),
    ]) {
      expect(button(html)).toBe(false);
      expect(html).not.toContain(CLOSE_ASKED_LINE);
    }
    // The rule itself, plan_close_ask's: never on a schedule nobody agreed to (that one is E6's own delete).
    const { canAskClosePlan, canClosePlan, closeAskStands } = await import("@/lib/models/projectPlan");
    const rule = { everAccepted: true, closeAskedAt: null, stages: pending } as never;
    expect(canAskClosePlan("customer", rule)).toBe(true);
    expect(canAskClosePlan("customer", { ...(rule as object), everAccepted: false } as never)).toBe(false);
    expect(canAskClosePlan("customer", { ...(rule as object), everAccepted: undefined } as never)).toBe(false);
    expect(canAskClosePlan("contractor", rule)).toBe(false);
    for (const p of [rule, { ...(rule as object), everAccepted: false } as never])
      expect(canAskClosePlan("customer", p) && canClosePlan("customer", p), "both doors at once").toBe(false);
    expect(closeAskStands({ closeAskedAt: "2026-11-08T10:00:00.000Z" })).toBe(true);
    expect([null, undefined].map((closeAskedAt) => closeAskStands({ closeAskedAt }))).toEqual([false, false]);
    // The app's words (project_plan_page.dart): each dialog's title over its sentence, the line, the way back.
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart");
    const dart = (name: string) => new RegExp(`const String ${name} = '([^']*)';`).exec(page)![1];
    expect(CLOSE_QUESTION).toBe(`حذف الخطة — ${dart("kClosePlanQuestion")}`);
    expect(ASK_CLOSE_QUESTION).toBe(`${dart("kAskClosePlanTitle")} — ${dart("kAskClosePlanQuestion")}`);
    expect(CLOSE_ASKED_LINE).toBe(dart("kCloseAskedToCustomer"));
    expect(WITHDRAW_CLOSE_LABEL).toBe(dart("kWithdrawCloseAsk"));
    // Taking it back is not asked first, and a refusal reads the plan again as every E6/E7 step does.
    const board = read("components/me/PlanBoard.tsx");
    const withdraw = board.slice(board.indexOf("async function withdrawClose("), board.indexOf("async function accept("));
    expect(withdraw).not.toContain("confirm(");
    expect(withdraw).toContain("if (!(await run((engine) => engine.withdrawClose(project)))) router.refresh();");
    expect(withdraw).toContain('if (!plan || role !== "customer" || !closeAskStands(plan)) return;');
  });

  it("E3: the contractor asked to accept, with «أوافق على الخطة», on a schedule not accepted at its present version; the agreement once given", async () => {
    const { ACCEPT_LABEL, ACCEPT_PROMPT } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const button = (html: string) => html.includes(`>${ACCEPT_LABEL}</button>`);
    const asked = await draw({ initial: plan({ myRole: "contractor", acceptedByContractor: false }) });
    expect(asked).toContain(ACCEPT_PROMPT);
    expect(button(asked)).toBe(true);
    const agreed = await draw({ initial: plan({ myRole: "contractor", acceptedByContractor: true }) });
    expect(agreed).toContain("وافق مؤسسة السباكة على هذه الخطة");
    expect(button(agreed)).toBe(false);
    expect(agreed).not.toContain(ACCEPT_PROMPT);
    // Never the customer's, an observer's, or on a plan that says nothing of acceptance (Firebase's).
    for (const html of [
      await draw({ initial: plan({ myRole: "customer", acceptedByContractor: false }) }),
      await draw({ initial: plan({ acceptedByContractor: false }), viewer: "+966590008019" }),
      await draw({ initial: plan({ myRole: "contractor" }) }),
    ]) {
      expect(button(html)).toBe(false);
      expect(html).not.toContain(ACCEPT_PROMPT);
    }
    const { canAcceptPlan } = await import("@/lib/models/projectPlan");
    expect(canAcceptPlan("contractor", { acceptedByContractor: false })).toBe(true);
    expect([canAcceptPlan("contractor", { acceptedByContractor: true }), canAcceptPlan("contractor", {}),
      canAcceptPlan("customer", { acceptedByContractor: false }), canAcceptPlan("observer", { acceptedByContractor: false })]).toEqual([false, false, false, false]);
    // The app's words (plan_widgets.dart, PlanAcceptanceBanner).
    const banner = repo("mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart");
    expect(banner).toContain(`? '${ACCEPT_PROMPT}'`);
    expect(banner).toContain(`'${ACCEPT_LABEL}',`);
    // A refusal (redrafted since) reads the plan again, the refusal kept, so the next tap names the version now drawn.
    const board = read("components/me/PlanBoard.tsx");
    const accept = board.slice(board.indexOf("async function accept("), board.indexOf("async function answerClose("));
    expect(accept).toContain("if (!plan || !canAcceptPlan(role, plan)) return;");
    expect(accept).toContain("if (!(await run((engine) => engine.accept(project, plan)))) router.refresh();");
  });

  it("E7, the contractor's half: the customer's ask with «الموافقة على الحذف» and «رفض الحذف», and no «بدء التنفيذ» while it stands", async () => {
    const { AGREE_CLOSE_LABEL, AGREE_CLOSE_QUESTION, CLOSE_ASKED_LINE, CLOSE_ASKED_TO_CONTRACTOR, REFUSE_CLOSE_LABEL } =
      await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const pending = [stage("s1", "pending"), stage("s2", "pending")];
    const answers = (html: string) =>
      html.includes(CLOSE_ASKED_TO_CONTRACTOR) && html.includes(`>${AGREE_CLOSE_LABEL}</button>`) && html.includes(`>${REFUSE_CLOSE_LABEL}</button>`);
    const agreed = (extra: Record<string, unknown>) =>
      plan({ myRole: "contractor", acceptedByContractor: true, everAccepted: true, closeAskedAt: null, stages: pending, ...extra });
    const asked = await draw({ initial: agreed({ closeAskedAt: "2026-11-08T10:00:00.000Z" }) });
    expect(answers(asked)).toBe(true);
    expect(asked).not.toContain("بدء التنفيذ");
    expect(asked).not.toContain(CLOSE_ASKED_LINE);
    // Nobody asking: no answer, and the milestone starts as before.
    const quiet = await draw({ initial: agreed({}) });
    expect(answers(quiet)).toBe(false);
    expect(quiet).toContain("بدء التنفيذ");
    // The customer's view of the same ask draws their line, never the contractor's answer; Firebase's plan neither.
    for (const html of [
      await draw({ initial: agreed({ myRole: "customer", closeAskedAt: "2026-11-08T10:00:00.000Z" }) }),
      await draw({ initial: plan({ stages: pending }) }),
    ]) expect(answers(html)).toBe(false);
    const { canAnswerClose } = await import("@/lib/models/projectPlan");
    expect(canAnswerClose("contractor", { closeAskedAt: "2026-11-08T10:00:00.000Z" })).toBe(true);
    expect([canAnswerClose("contractor", { closeAskedAt: null }), canAnswerClose("contractor", {}),
      canAnswerClose("customer", { closeAskedAt: "2026-11-08T10:00:00.000Z" })]).toEqual([false, false, false]);
    // The app's words (project_plan_page.dart): the line, the two answers, the dialog's title over its sentence.
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart");
    const dart = (name: string) => new RegExp(`const String ${name} = '([^']*)';`).exec(page)![1];
    expect(CLOSE_ASKED_TO_CONTRACTOR).toBe(dart("kCloseAskedToContractor"));
    expect(AGREE_CLOSE_LABEL).toBe(dart("kAgreeClose"));
    expect(AGREE_CLOSE_QUESTION).toBe(`${dart("kAgreeClose")} — ${dart("kAgreeCloseQuestion")}`);
    expect(REFUSE_CLOSE_LABEL).toBe(dart("kRefuseClose"));
    // Agreeing is asked first, refusing is not; a refusal reads the plan again; the moves wait on the answer in the
    // handler too, not only in the render.
    const board = read("components/me/PlanBoard.tsx");
    const answer = board.slice(board.indexOf("async function answerClose("), board.indexOf("if (!plan) {"));
    expect(answer).toContain("if (!plan || !canAnswerClose(role, plan)) return;");
    expect(answer).toContain("if (agree && !window.confirm(AGREE_CLOSE_QUESTION)) return;");
    expect(answer).toContain('const answered = await run((engine) => engine.answerClose(project, agree, agree ? "" : reason));');
    expect(answer).toContain("if (!answered) router.refresh();");
    expect(answer.match(/confirm\(/g)).toHaveLength(1);
    // Each button answers its own word: a static render clicks nothing, so the panel's source says which is which.
    // «رفض الحذف» opens the reason's form (0386); the form's own «رفض الحذف» sends the refusal with what it holds.
    const panel = board.slice(board.indexOf("{canAnswerClose(role, plan) && ("));
    const agreeButton = panel.slice(panel.indexOf(") : ("), panel.indexOf("{AGREE_CLOSE_LABEL}"));
    const refuseButton = panel.slice(panel.indexOf("{AGREE_CLOSE_LABEL}"), panel.indexOf("{REFUSE_CLOSE_LABEL}"));
    expect(agreeButton.match(/answerClose\((true|false)\)/g)).toEqual(["answerClose(true)"]);
    expect(refuseButton.match(/answerClose\(/g)).toBeNull();
    expect(refuseButton).toContain("onClick={() => setRefusing(true)}");
    expect(panel).toContain("<RefuseCloseForm busy={busy} onCancel={() => setRefusing(false)} onRefuse={(reason) => void answerClose(false, reason)} />");
    // The reason's form: asked, optional, capped at E7's 300; an empty one still refuses; «إلغاء» goes back.
    const { RefuseCloseForm, REFUSE_REASON_TITLE, REFUSE_REASON_LEDE, REFUSE_REASON_HINT } =
      await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const form = (busy: boolean) => renderToStaticMarkup(createElement(RefuseCloseForm, { busy, onCancel: () => {}, onRefuse: () => {} }));
    expect(form(false)).toContain(`<span class="font-bold">${REFUSE_REASON_TITLE}</span>`);
    expect(form(false)).toContain(REFUSE_REASON_LEDE);
    expect(form(false)).toContain(`placeholder="${REFUSE_REASON_HINT}"`);
    expect(form(false)).toContain('maxLength="300"');
    expect(form(false)).toMatch(new RegExp(`<button type="submit"[^>]*>${REFUSE_CLOSE_LABEL}</button>`));
    expect(form(false)).toContain(">إلغاء</button>");
    expect(form(true)).toMatch(/<button type="submit" disabled=""[^>]*>\.\.\.<\/button>/);
    const formSrc = board.slice(board.indexOf("export function RefuseCloseForm("), board.indexOf("export function AddWork("));
    expect(formSrc).toContain("if (busy) return;\n        onRefuse(reason.trim());");
    expect(formSrc).toContain("maxLength={MAX_REFUSE_REASON}");
    // The app's words for it (project_plan_page.dart's reason dialog, phone's 9ae9ea85), and its cap.
    expect(REFUSE_REASON_TITLE).toBe(dart("kRefusalReasonTitle"));
    expect(REFUSE_REASON_LEDE).toBe(dart("kRefusalReasonLede"));
    expect(page).toContain(`maxLength: kCloseRefusalReasonMax,\n              textAlign: TextAlign.right,\n              style: AppTheme.body,\n              decoration: InputDecoration(\n                hintText: '${REFUSE_REASON_HINT}',`);
    expect(page).toContain("onPressed: () => Navigator.of(context).pop(_controller.text.trim()),\n            child: Text(kRefuseClose,");
    const { MAX_REFUSE_REASON } = await import("@/lib/models/projectPlan");
    expect(repo("mobile-app/lib/data/models/project_plan_model.dart")).toContain(`const int kCloseRefusalReasonMax = ${MAX_REFUSE_REASON};`);
    expect(board).toContain('if (role === "contractor" && closeAskStands(plan)) return false;');
  });

  it("with no schedule yet, the contractor's sentences and no draft; the customer's as before", async () => {
    const { NO_PLAN_FOR_CONTRACTOR, NO_PLAN_FOR_CONTRACTOR_LEDE } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    const html = await draw({ initial: null, side: "contractor", editable: true, additions: true });
    expect(html).toContain(NO_PLAN_FOR_CONTRACTOR);
    expect(html).toContain(NO_PLAN_FOR_CONTRACTOR_LEDE);
    expect(html).not.toContain("لا توجد خطة دفعات بعد");
    expect(html).not.toContain("إنشاء الخطة");
    expect(html).not.toContain("إضافة أعمال إضافية");
    expect(await draw({ initial: null })).toContain("لا توجد خطة دفعات بعد");
    // The app's two sentences (project_plan_page.dart's empty view), its adjacent literals joined as Dart joins them.
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart").replace(/'\s*\n\s*'/g, "");
    expect(page).toContain(`: '${NO_PLAN_FOR_CONTRACTOR}',`);
    expect(page).toContain(`: '${NO_PLAN_FOR_CONTRACTOR_LEDE}',`);
  });

  it("the contractor's photographs only where the build attaches them: not on the new backend's page yet", async () => {
    const working = plan({ myRole: "contractor", stages: [stage("s1", "inProgress")] });
    expect(await draw({ initial: working })).toContain("صور الإنجاز");
    expect(await draw({ initial: working, evidence: false })).not.toContain("صور الإنجاز");
  });

  it("a submission and a send-back ask first, in the stage's own form; the form is the app's two dialogs, word for word", async () => {
    const f = await vi.importActual<typeof import("@/components/me/StageStepForm")>("@/components/me/StageStepForm");
    const form = (props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(f.StageStepForm, { submitting: true, uploads: true, busy: false, onCancel: () => {}, onConfirm: () => {}, ...props } as never));
    const submit = form({});
    for (const words of [f.SUBMIT_TITLE, f.SUBMIT_LEDE, f.EVIDENCE_TITLE, f.EVIDENCE_LEDE, f.ADD_PHOTO, f.SUBMIT_LABEL, "إلغاء"]) expect(submit, words).toContain(words);
    expect(submit).toContain(`maxLength="280"`);
    expect(submit).toContain(`placeholder="${f.NOTE_HINT}"`);
    expect(submit).toContain('accept="image/jpeg,image/png,image/webp"');
    // A submission where the build attaches no photographs here (Firebase's page): the note alone.
    const bare = form({ uploads: false });
    expect(bare).toContain(f.SUBMIT_TITLE);
    expect(bare).not.toContain(f.EVIDENCE_TITLE);
    const back = form({ submitting: false });
    for (const words of [f.SEND_BACK_TITLE, f.SEND_BACK_LEDE, f.SEND_BACK_LABEL]) expect(back, words).toContain(words);
    expect(back).not.toContain(f.EVIDENCE_TITLE);
    expect(back).not.toContain(f.SUBMIT_TITLE);
    // The app's words (project_plan_page.dart's _StageNotePrompt and _StageEvidencePrompt), adjacent literals joined.
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart").replace(/'\s*\n\s*'/g, "");
    expect(page).toContain(`submitting ? '${f.SUBMIT_TITLE}' : '${f.SEND_BACK_TITLE}',`);
    expect(page).toContain(`? '${f.SUBMIT_LEDE}'`);
    expect(page).toContain(`: '${f.SEND_BACK_LEDE}',`);
    expect(page).toContain(`hintText: '${f.NOTE_HINT}',`);
    expect(page).toContain(`child: Text('${f.SEND_BACK_LABEL}', style:`);
    expect(page).toContain(`title: Text('${f.EVIDENCE_TITLE}',`);
    expect(page).toContain(`'${f.EVIDENCE_LEDE}',`);
    expect(page).toContain(`child: Text('${f.SUBMIT_LABEL}',`);
    expect(repo("mobile-app/lib/ui/widgets/request/site_photos.dart")).toContain(`'${f.ADD_PHOTO}'`);
    const model = repo("mobile-app/lib/data/models/project_plan_model.dart");
    const { MAX_NOTE, MAX_STAGE_PHOTOS } = await import("@/lib/models/projectPlan");
    expect(MAX_NOTE).toBe(Number(/static const int maxNoteLength = (\d+);/.exec(model)![1]));
    expect(MAX_STAGE_PHOTOS).toBe(Number(/static const int maxStagePhotos = (\d+);/.exec(model)![1]));
    // Which moves ask: the app's `next == submitted || (next == inProgress && stage.status == submitted)`; asked once,
    // the move goes with the form's answer, and the form closes when it lands.
    const board = read("components/me/PlanBoard.tsx");
    expect(board).toContain('next === "submitted" || (next === "inProgress" && stage.status === "submitted");');
    expect(board).toMatch(/if \(asksFirst\(stage, next\) && !step\) \{\s*setStepping\(\{ stageId: stage\.id, next \}\);\s*return false;/);
    expect(board).toContain("const done = await run((engine) => engine.move(project, plan, stage, next, step ?? { note: \"\" }));");
    expect(board).toContain("onConfirm={(step) => void move(s, stepping.next, step)}");
    expect(board).toContain("uploads={uploads}");
    expect(page).toContain("if (next == StageStatus.submitted ||\n        (next == StageStatus.inProgress &&\n            stage.status == StageStatus.submitted)) {");
  });

  it("a submission's photographs: each made one size and uploaded as evidence, in order, up to the room left; the first refusal stops the rest, in the photo's words", async () => {
    const { uploadEvidence } = await vi.importActual<typeof import("@/components/me/StageStepForm")>("@/components/me/StageStepForm");
    const files = ["a", "b", "c"].map((n) => new Blob([n], { type: "image/jpeg" }));
    const sent: string[] = [];
    const shrink = (async (f: Blob) => ({ ok: true, contentType: "image/webp", full: new Blob([`small-${await f.text()}`]) })) as never;
    const upload = async (p: { full: Blob }) => { const t = await p.full.text(); sent.push(t); return { ok: true, status: 200, data: { id: `id-${t}` } } as never; };
    const all = await uploadEvidence(files, 3, upload, shrink);
    expect(all.error).toBeNull();
    expect(all.added.map((e) => e.id)).toEqual(["id-small-a", "id-small-b", "id-small-c"]);
    sent.length = 0;
    expect((await uploadEvidence(files, 2, upload, shrink)).added).toHaveLength(2);
    expect(sent).toEqual(["small-a", "small-b"]);
    expect((await uploadEvidence(files, 0, upload, shrink)).added).toEqual([]);
    // A file that is no photo: refused before it is sent, and nothing after it.
    sent.length = 0;
    let n = 0;
    const second = (async (f: Blob) => (++n === 2 ? { ok: false, code: "unsupported_type" } : { ok: true, contentType: "image/webp", full: f })) as never;
    const half = await uploadEvidence(files, 3, upload, second);
    expect([half.added.length, sent.length]).toEqual([1, 1]);
    const { photoMessage } = await import("@/lib/api/messages");
    expect(half.error).toBe(photoMessage({ code: "unsupported_type" }));
    // The store refusing: its words, and nothing after.
    sent.length = 0;
    const refusing = async () => ({ ok: false, status: 429, error: { code: "upload_daily_limit" } }) as never;
    const none = await uploadEvidence(files, 3, refusing, shrink);
    expect(none).toEqual({ added: [], error: photoMessage({ code: "upload_daily_limit" }) });
    // The real pieces by default: the private evidence kind, one size.
    const form = read("components/me/StageStepForm.tsx");
    expect(form).toContain("upload: (photo: DocumentBytes) => Promise<ApiResult<{ id: string }>> = uploadStageEvidence,");
    expect(form).toContain("shrink: typeof fullOnlyPhoto = fullOnlyPhoto,");
    // What the form files: the uploads only for a submission that attaches them, the note trimmed.
    expect(form).toContain("onConfirm({ note: note.trim(), uploads: submitting && uploads ? evidence.map((x) => x.id) : [] });");
    expect(form).toContain("if (busy || sending) return;");
  });

  it("asks the app's question before a payment, and draws what the page read rather than a copy of its own", async () => {
    const { paidQuestion } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    expect(paidQuestion({ title: "الهدم", amount: 12000 })).toBe('تأكيد السداد — هل أكملت سداد 12,000 ريال عن مرحلة "الهدم"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.');
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart");
    expect(page).toContain("'تأكيد السداد',");
    expect(page).toContain("'هل أكملت سداد ${formatRiyals(stage.amount)} عن مرحلة '\n              '\"${stage.title}\"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.'");
    expect(repo("mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart")).toContain("String formatRiyals(num amount) => '${formatAmount(amount)} ريال';");
    const board = read("components/me/PlanBoard.tsx");
    expect(board).toContain('if (next === "paid" && !window.confirm(paidQuestion(stage))) return false;');
    // A plan kept in state ignored the page's next read: a move showed its old state, a created plan did not show.
    expect(board).toContain("  const plan = initial;\n");
    expect(board).not.toMatch(/useState<ProjectPlan/);
  });
});

describe("the plan's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadPlanEngine } = await import("@/components/me/planChoice");
      const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
      const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
      expect(await loadPlanEngine(), String(built)).toBe(want === "api" ? apiPlanEngine : firebasePlanEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader", () => {
    const f = join(SRC, "components/me/planChoice.ts");
    const both = ["./apiPlanEngine", "./firebasePlanEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/me/planChoice.ts"])), engine).not.toContain(engine);
  });

  it("the board asks only the engine, and reaches no Firebase package in a build for the new backend", () => {
    expect(read("components/me/PlanBoard.tsx")).not.toMatch(/firebase\/|@\/lib\/firebase\/client|@\/lib\/notifications\/send|setDoc|httpsCallable/);
    const { packages, files } = staticReach(SRC, ["components/me/PlanBoard.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the card to the app's one box and its form (the card reaches them by next/dynamic's import()),
    // and with the form's loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect(files).toEqual(expect.arrayContaining(["components/me/PlanCompletionCard.tsx", "components/chat/RateInChat.tsx", "components/ReviewFormLive.tsx"]));
    const { "components/reviewForm/reviewFormChoice.ts": _loader, ...planOnly } = ON_DEMAND;
    expect(_loader).toEqual(["loadReviewFormEngine"]);
    expect([...staticReach(SRC, ["components/me/PlanBoard.tsx"], planOnly, "api").packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("a finished schedule: «اكتمل المشروع», and the stars each party owes the other (F4)", () => {
  const project = { customerPhone: "+966590008020", id: P };
  const stage = (id: string, status: string) =>
    ({ id, apiId: `api-${id}`, title: `مرحلة ${id}`, amount: 1000, status, updatedAt: "", note: "", dueAt: "", photos: [] });
  const paid = [stage("s1", "paid"), stage("s2", "paid")];
  const plan = (extra: Record<string, unknown> = {}) =>
    ({ contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", acceptedByContractor: true, stages: paid, ...extra });
  async function draw(props: Record<string, unknown>) {
    const { PlanBoard } = await vi.importActual<typeof import("@/components/me/PlanBoard")>("@/components/me/PlanBoard");
    return renderToStaticMarkup(createElement(PlanBoard, { customerPhone: "+966590008020", serviceDate: P, viewer: "+966590008020", ...props } as never));
  }
  /** The stars drawn, in the page's order: each is a button named by its number. The card draws none (fixH: the box owns them). */
  const stars = (html: string) => [...html.matchAll(/<button type="button" title="(\d)" aria-label="(\d)"/g)].map((m) => m[2]);
  /** The card's one button, «قيّم المقاول» / «قيّم العميل»: its opening tag, or null where the card draws none. */
  const rateButton = (html: string) => /<button [^>]*data-plan-rate=""[^>]*>/.exec(html)?.[0] ?? null;
  const DONE = "2026-11-08T12:00:00.000Z";

  it("the job is over on the database's word on the new backend, every milestone paid on Firebase; a party owes stars only then", async () => {
    const { allPaid, isPlanComplete, owesRating } = await import("@/lib/models/projectPlan");
    expect([allPaid({ stages: [] }), allPaid({ stages: paid as never }), allPaid({ stages: [stage("s1", "paid"), stage("s2", "approved")] as never })])
      .toEqual([false, true, false]);
    // Firebase: no completedAt to read, so all paid is complete.
    expect(isPlanComplete({ stages: paid as never })).toBe(true);
    expect(isPlanComplete({ stages: [stage("s1", "approved")] as never })).toBe(false);
    // The new backend: the database's word, whatever the milestones look like — all paid and still open (a redraft below
    // what the contractor agreed, not yet accepted) is not complete.
    expect(isPlanComplete({ completedAt: null, stages: paid as never })).toBe(false);
    expect(isPlanComplete({ completedAt: DONE, stages: paid as never })).toBe(true);
    const done = { completedAt: DONE, stages: paid as never };
    expect([owesRating("customer", { ...done, canReview: true }), owesRating("contractor", { ...done, canReview: true })]).toEqual([true, true]);
    expect([
      owesRating("customer", { ...done, canReview: false }),
      owesRating("customer", { ...done }),
      owesRating("customer", { completedAt: null, stages: paid as never, canReview: true }),
      owesRating("observer", { ...done, canReview: true }),
    ]).toEqual([false, false, false, false]);
  });

  it("E1's completion and the reader's right to review are carried to the page, as core reads them off the row", async () => {
    const { planFromView } = await import("@/lib/data/myPlan");
    const open = planFromView(await view());
    expect([open.completedAt, open.canReview]).toEqual([null, false]);
    const { planFor } = await import("../../../../backend/core/src/plan.ts");
    database();
    const answer = server.answer;
    server.answer = (t, vals) => (t.includes("FROM project_plans p") ? [{ ...PLAN_ROW, completed_at: "2026-11-08T12:00:00Z", can_review: true }] : answer(t, vals));
    const finished = planFromView((await planFor({ query: async (t: string, vals?: unknown[]) => ({ rows: server.answer(t, vals) }) } as never, P))!);
    expect([finished.completedAt, finished.canReview]).toEqual([DONE, true]);
    expect(repo("backend/core/src/plan.ts")).toContain("canReview: p.can_review === true,");
  });

  it("the card in the app's words: the ask, the thanks once rated, and each party's own button — the rating form is the app's one box, not the card's", async () => {
    const card = await vi.importActual<typeof import("@/components/me/PlanCompletionCard")>("@/components/me/PlanCompletionCard");
    const box = await import("@/lib/models/reviewCompose");
    const customerAsked = await draw({ initial: plan({ myRole: "customer", completedAt: DONE, canReview: true }) });
    expect(customerAsked).toContain(`>${card.PLAN_COMPLETE_TITLE}</h2>`);
    expect(customerAsked).toContain(card.RATE_CONTRACTOR_ASK);
    // ONE button, «قيّم المقاول», and no form of the card's own: no stars, no field, no send (fixH, the owner, 23 Nov 2026).
    expect(rateButton(customerAsked)).not.toBeNull();
    expect(customerAsked).toContain(`${box.RATE_CONTRACTOR_TITLE}</span>`);
    expect(customerAsked).not.toContain(box.RATE_CUSTOMER_TITLE);
    expect(stars(customerAsked)).toEqual([]);
    expect(customerAsked).not.toContain("<textarea");
    expect(customerAsked).not.toContain(box.REVIEW_COPY.send);
    const contractorAsked = await draw({ initial: plan({ myRole: "contractor", completedAt: DONE, canReview: true }) });
    expect(contractorAsked).toContain(card.RATE_CUSTOMER_ASK);
    expect(contractorAsked).not.toContain(card.RATE_CONTRACTOR_ASK);
    expect(rateButton(contractorAsked)).not.toBeNull();
    expect(contractorAsked).toContain(`${box.RATE_CUSTOMER_TITLE}</span>`);
    expect(contractorAsked).not.toContain(box.RATE_CONTRACTOR_TITLE);
    expect(stars(contractorAsked)).toEqual([]);
    // Rated: thanked, and asked nothing more.
    const customerRated = await draw({ initial: plan({ myRole: "customer", completedAt: DONE, canReview: false }) });
    expect(customerRated).toContain(card.RATED_CONTRACTOR);
    expect(rateButton(customerRated)).toBeNull();
    const contractorRated = await draw({ initial: plan({ myRole: "contractor", completedAt: DONE, canReview: false }) });
    expect(contractorRated).toContain(card.RATED_CUSTOMER);
    expect(rateButton(contractorRated)).toBeNull();
    // Firebase's schedule, all paid: complete, the fact stated, no button — it says nothing of reviews.
    const firebase = await draw({ initial: plan({ acceptedByContractor: undefined }) });
    expect(firebase).toContain(`>${card.PLAN_COMPLETE_TITLE}</h2>`);
    expect(firebase).toContain(card.PLAN_COMPLETE_FACT);
    expect(rateButton(firebase)).toBeNull();
    // An onlooker is told the fact and asked for nothing.
    const onlooker = await draw({ initial: plan({ myRole: undefined, completedAt: DONE, canReview: true }), viewer: "+966500000001" });
    expect(onlooker).toContain(card.PLAN_COMPLETE_FACT);
    expect(rateButton(onlooker)).toBeNull();
    // All paid, and the database holds it open: what completes it, and neither the title nor a button.
    const held = await draw({ initial: plan({ myRole: "customer", completedAt: null, canReview: true }) });
    expect(held).toContain(card.PLAN_PAID_AWAITING_ACCEPTANCE);
    expect(held).not.toContain(card.PLAN_COMPLETE_TITLE);
    expect(rateButton(held)).toBeNull();
    // Work still going on: no card at all.
    const going = await draw({ initial: plan({ myRole: "customer", completedAt: null, canReview: true, stages: [stage("s1", "paid"), stage("s2", "submitted")] }) });
    expect(going).not.toContain(card.PLAN_COMPLETE_TITLE);
    expect(going).not.toContain(card.PLAN_PAID_AWAITING_ACCEPTANCE);
    expect(rateButton(going)).toBeNull();
    // The app's words (plan_widgets.dart's PlanCompletionCard, its adjacent literals joined; project_plan_model.dart).
    const widgets = repo("mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart");
    const dart = widgets.slice(widgets.indexOf("class PlanCompletionCard"), widgets.indexOf("Widget _evidence(")).replace(/'\s*\n\s*'/g, "");
    expect(dart).toContain(`'${card.PLAN_COMPLETE_TITLE}',`);
    expect(dart).toContain(`? '${card.RATED_CONTRACTOR}'\n          : '${card.RATE_CONTRACTOR_ASK}';`);
    expect(dart).toContain(`? '${card.RATED_CUSTOMER}'\n          : '${card.RATE_CUSTOMER_ASK}';`);
    expect(dart).toContain(`return '${card.PLAN_COMPLETE_FACT}';`);
    // The one button: the customer's «قيّم المقاول», the contractor's «قيّم العميل», outlined, with the rate_review mark, opening the
    // app's two boxes; and nothing of a form written in the card (fixH 2/2: the box owns the stars, the words and the send).
    expect(dart).toContain("isCustomer ? kRateContractorTitle : kRateCustomerTitle,");
    expect(dart).toContain("icon: Icon(Icons.rate_review_outlined, size: 17.r),");
    expect(dart).toContain("? ReviewComposerSheet(");
    // Both boxes are named and carry the project's chip, from what the page that holds the project passes (fix 14, the owner, 24 Nov 2026):
    // the customer's box the project's label, the contractor's box the customer's name and the label.
    expect(dart).toContain("                projectDate: '',\n                projectSummary: widget.projectLabel,\n                onSend: _sendFromBox,\n              )");
    expect(dart).toContain(
      ": CustomerReviewSheet(\n                raterName: widget.viewerName,\n                customerName: widget.customerName,\n                projectSummary: widget.projectLabel,\n                onSend: _sendFromBox,\n              ),",
    );
    expect(dart).toContain("    this.customerName = '',\n    this.projectLabel = '',");
    for (const form of ["StarInput(", "TextField(", "labelForScore(", "kMaxReviewBodyChars", "أرسل التقييم", "اكتب تجربتك", "يُنشر تقييمك"]) {
      expect(dart, form).not.toContain(form);
    }
    const reviews = repo("mobile-app/lib/ui/widgets/reviews/review_widgets.dart");
    expect(reviews).toContain(`const String kRateContractorTitle = '${box.RATE_CONTRACTOR_TITLE}';`);
    expect(reviews).toContain(`const String kRateCustomerTitle = '${box.RATE_CUSTOMER_TITLE}';`);
    // The page's toast once a rating is on record and its box has closed (project_plan_page.dart's `onRated`, with the tanween: the review's
    // F4), the page's word on what the box could not say, and the box's words the cap and the score's word.
    const page = repo("mobile-app/lib/ui/pages/project_plan_page.dart");
    expect(page).toContain(`onRated: () => _said('${card.PLAN_RATED_TOAST}', ok: true),`);
    expect(page).toContain("onNotTaken: (String say) => _said(say, ok: false),");
    expect(page).toContain("ok ? showDoneToast(say, context) : showAlertToast(say, context);");
    const { MAX_RATING_BODY } = await import("@/lib/models/projectPlan");
    expect(repo("mobile-app/lib/data/models/rate__model.dart")).toContain(`const int kMaxReviewBodyChars = ${MAX_RATING_BODY};`);
    for (const n of [1, 2, 3, 4, 5]) expect(reviews).toContain(`if (score >= ${n}) return '${box.scoreLabel(n)}';`);
    expect([box.scoreLabel(0), box.scoreLabel(4.5)]).toEqual(["", "جيد جدًا"]);
    expect(repo("mobile-app/lib/data/models/project_plan_model.dart"))
      .toContain(`const String kPlanPaidAwaitingAcceptance = '${card.PLAN_PAID_AWAITING_ACCEPTANCE}';`);
  });

  it("the card's button: one for each side, outlined with the rate_review mark; it waits while a send is out, and the box is not fetched on the first paint", async () => {
    const card = await vi.importActual<typeof import("@/components/me/PlanCompletionCard")>("@/components/me/PlanCompletionCard");
    const draw = (role: "customer" | "contractor" | "observer", busy: boolean) => renderToStaticMarkup(createElement(card.PlanCompletionCard, {
      role, plan: plan({ myRole: role, completedAt: DONE, canReview: true }) as never, requestId: P, busy, onRate: async () => ({ kind: "taken" as const }), onRated: () => {}, onNotTaken: () => {},
    }));
    const idle = draw("customer", false);
    const button = rateButton(idle)!;
    // Outlined (V's MorphButton, `btn-outline`), the app's 42px button at a finger's 44, at rest and ready: its words on the face.
    expect(button).toMatch(/class="btn btn-outline [^"]*\bmin-h-11\b[^"]*"/);
    expect(button).toContain('data-state="idle"');
    expect(button).not.toContain("disabled");
    expect(idle).toMatch(new RegExp(`<span class="[^"]*"><svg data-icon="rate_review_outlined"[^>]*>[\\s\\S]*?</svg>${card.rateButtonLabel("customer")}</span>`));
    expect(card.rateButtonLabel("customer")).toBe("قيّم المقاول");
    expect(card.rateButtonLabel("contractor")).toBe("قيّم العميل");
    // A rating is out (the board's busy): the button cannot open a second box, and its spinner says so.
    const busyHtml = draw("customer", true);
    const busy = rateButton(busyHtml)!;
    expect(busy).toContain('disabled=""');
    expect(busy).toContain('data-state="busy"');
    expect(busy).toContain('aria-busy="true"');
    // Read out as the app's kBoxSending while the spinner shows.
    const { TILE_WORDS } = await import("@/lib/models/ratings");
    expect(busyHtml).toContain(`aria-live="polite">${TILE_WORDS.sending}</span>`);
    // An onlooker's card has no button, busy or not.
    expect(rateButton(draw("observer", false))).toBeNull();
    // The box is fetched when the button is first pressed, never with the card: its loader is next/dynamic's, and nothing is drawn
    // for it before a press (the card draws no box on the server).
    const source = read("components/me/PlanCompletionCard.tsx");
    expect(source).toMatch(/const RateBox = dynamic<LoadedProps>\(\s*\(\) =>\s*import\("@\/components\/chat\/RateInChat"\)\.then\(\(m\) => \{/);
    expect(source).toContain("return <m.RateBox {...box} />;");
    expect(source).toContain("{ ssr: false },");
    expect(source).toContain("{wanted && (");
    expect(idle).not.toContain("<form");
  });

  it("a rating is filed from the box: the board re-checks the role, the stars and the rated side's four before a byte, and tells the card what it came to — its alert says nothing of it", () => {
    const board = read("components/me/PlanBoard.tsx");
    const rate = board.slice(board.indexOf("async function rate("), board.indexOf("if (!plan) {"));
    expect(rate).toContain("async function rate(stars: number, body: string, criteria: ReviewCriteria): Promise<RatingSent> {");
    expect(rate).toContain("const filing = plan ? ratingToFile(role, plan, rated, stars, body, criteria) : { ok: false as const, say: PLAN_RATING_REFUSED };");
    expect(rate).toContain('if (!filing.ok) return { kind: "refused", say: filing.say };');
    expect(rate).toContain("const came = ratingCameTo(await (await loadPlanEngine()).rate(project, stars, body, filing.criteria));");
    expect(rate).toContain("if (came.rated) {\n        setRated(true);\n        router.refresh();\n      }\n      return came.sent;");
    expect(rate).toContain('return { kind: "retry", say: PLAN_RATING_FAILED };');
    // A rating's failure never goes through the board's own alert (the app: never through `actionError`): the box says a retry itself and
    // the page toasts the rest once. So the board's `rate` sets no error, and clears the old one as the cubit does.
    expect(rate).toContain("setBusy(true);\n    setError(null);\n    try {");
    expect(rate).toContain("} finally {\n      setBusy(false);\n    }");
    expect(rate).not.toMatch(/setError\((?!null)/);
    expect(rate).not.toContain("run(");
    // L4 (the review): a throw anywhere on the way — the engine's chunk failing to load included — is the cubit's catch, «تعذر إتمام العملية،
    // حاول مرة أخرى» (`_describeError`, held to the Dart in planRatingCriteria.test.ts), said once in the box and by the page when the box is
    // gone; the board's «تعذر الحفظ، برجاء المحاولة مرة أخرى» of its other actions (`run`'s catch) is never said beside it.
    expect(rate.indexOf("try {")).toBeGreaterThan(-1);
    expect(rate.indexOf("loadPlanEngine()")).toBeGreaterThan(rate.indexOf("try {"));
    expect(rate.indexOf("} catch {")).toBeGreaterThan(rate.indexOf("loadPlanEngine()"));
    expect(rate.slice(rate.indexOf("} catch {"))).toContain('return { kind: "retry", say: PLAN_RATING_FAILED };');
    expect(rate).not.toContain("تعذر الحفظ");
    expect(board.slice(board.indexOf("async function run("), board.indexOf("async function create(")))
      .toContain('setError("تعذر الحفظ، برجاء المحاولة مرة أخرى");');
    expect(rate).not.toContain("confirm(");
    expect(board).toContain("plan={rated ? { ...plan, canReview: false } : plan}");
    expect(board).toContain("requestId={project.id}");
    expect(board).toContain("onRate={rate}");
    expect(board).toContain("onRated={() => toast(PLAN_RATED_TOAST)}");
    expect(board).toContain('onNotTaken={(say) => toast(say, { tone: "error" })}');
  });

  it("F4: POST the project's reviews with the stars, the words when there are any, and the detailed scores when any is chosen; already on record is no success of this send (G1); refused in the plan's words", async () => {
    const { apiPlanEngine } = await import("@/components/me/apiPlanEngine");
    const { PLAN_REFUSALS } = await import("@/lib/api/planMessages");
    const { apiMessage } = await import("@/lib/api/messages");
    let calls = api({ [`POST /api/v1/requests/${P}/reviews`]: [200, { id: "r1" }] });
    expect(await apiPlanEngine.rate(project, 4)).toEqual({ ok: true });
    expect(await apiPlanEngine.rate(project, 5, "  \n ")).toEqual({ ok: true });
    expect(await apiPlanEngine.rate(project, 3, "  التزم بالموعد\nوالسعر  ")).toEqual({ ok: true });
    expect(await apiPlanEngine.rate(project, 2, "ب".repeat(401))).toEqual({ ok: true });
    // The rated side's four go by the names F4 takes (the app's ApiPlanStore.rate: each criterion by name when any is scored); none
    // chosen is none sent, and the stars alone are a rating.
    expect(await apiPlanEngine.rate(project, 5, "", { workmanship: 4, punctuality: 5 })).toEqual({ ok: true });
    expect(await apiPlanEngine.rate(project, 4, " ممتاز ", { requirementsClarity: 3, agreementCommitment: 1 })).toEqual({ ok: true });
    expect(await apiPlanEngine.rate(project, 3, "", {})).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 4 } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 5 } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 3, body: "التزم بالموعد\nوالسعر" } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 2, body: "ب".repeat(400) } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 5, criteria: { workmanship: 4, punctuality: 5 } } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 4, body: "ممتاز", criteria: { requirementsClarity: 3, agreementCommitment: 1 } } },
      { call: `POST /api/v1/requests/${P}/reviews`, body: { rate: 3 } },
    ]);
    // G1 (the app's a34a521c3): the server's 409 `already_reviewed` is the side's rating being ALREADY on record (the profile's box, another
    // tab, another phone): said once as kPlanRatingAlready («سبق أن قيّمت هذا المشروع»), with no thanks (the words just sent were not kept);
    // `already` tells the board to mark the side rated, so the prompt stops (ratingCameTo, held in planRatingCriteria.test.ts).
    calls = api({ [`POST /api/v1/requests/${P}/reviews`]: [409, { error: { code: "already_reviewed" } }] });
    const { PLAN_RATING_ALREADY } = await import("@/lib/models/projectPlan");
    expect(await apiPlanEngine.rate(project, 5)).toEqual({ ok: false, message: PLAN_RATING_ALREADY, again: false, already: true });
    expect(PLAN_RATING_ALREADY).toBe("سبق أن قيّمت هذا المشروع");
    expect(apiMessage({ code: "already_reviewed" })).toBe(PLAN_RATING_ALREADY);
    // A refusal by name closes the box and the page says it (the app's RatingRefusedException: a 403, a 409 other than already_reviewed, any
    // other 4xx); no answer, the server's own fault and a meter are worth another try, which the box says itself (its StateError).
    for (const [answer, words, again] of [
      [[403, { error: { code: "not_hired" } }], "التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة", false],
      [[403, { error: { code: "forbidden" } }], "لا تملك صلاحية هذا الإجراء", false],
      [[409, { error: { code: "conflict", reason: "finished" } }], PLAN_REFUSALS.finished, false],
      [[400, { error: { code: "validation_failed" } }], "أحد الحقول غير صحيح", false],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود", false],
      [[500, { error: { code: "internal" } }], apiMessage({ code: "internal" }), true],
      [[503, { error: { code: "unavailable" } }], apiMessage({ code: "unavailable" }), true],
      [[429, { error: { code: "rate_limited" } }], apiMessage({ code: "rate_limited" }), true],
    ] as const) {
      api({ [`POST /api/v1/requests/${P}/reviews`]: answer as unknown as Answer });
      expect(await apiPlanEngine.rate(project, 3), words).toEqual({ ok: false, message: words, again });
    }
    // No answer at all: worth another try, in the API's own sentence for it.
    api({ [`POST /api/v1/requests/${P}/reviews`]: "throws" });
    expect(await apiPlanEngine.rate(project, 3)).toEqual({ ok: false, message: apiMessage({ code: "network" }), again: true });
    // The route, and the body it takes: the stars, one to five, nothing naming anybody.
    const routes = repo("backend/api/src/review-routes.ts");
    const f4 = routes.slice(routes.indexOf("app.post('/api/v1/requests/:id/reviews'"));
    expect(f4).toContain("body: { type: 'object', additionalProperties: false, required: ['rate'], properties: DRAFT_PROPERTIES },");
    expect(routes).toContain("rate: { type: 'number', minimum: 1, maximum: 5 },");
    expect(routes).toContain("body: { type: ['string', 'null'], maxLength: 400 },");
    // What the app's API build sends there (plans_api.dart, ApiPlanStore.rate), and how it takes already_reviewed.
    const dart = repo("mobile-app/lib/data/api/plans_api.dart");
    expect(dart).toContain("await _client.postJson('/requests/${Uri.encodeComponent(requestId)}/reviews', <String, dynamic>{\n        'rate': review.rate,");
    expect(dart).toContain("if (review.criteria.isNotEmpty)\n          'criteria': <String, dynamic>{for (final MapEntry<ReviewCriterion, double> e in review.criteria.entries) e.key.name: e.value},");
    expect(dart).toContain("if (e.code == 'already_reviewed') throw const AlreadyReviewedException();");
    // The store's three answers to the plan's page (a34a521c3): on record, refused for good, and the 409 as its own, `already`, which is
    // refused with kPlanRatingAlready and still on record (`onRecord`), so the side is marked and the page does not thank.
    const store = repo("mobile-app/lib/data/api/plan_store.dart");
    expect(store).toContain("const RatingSend.already(String say)\n      : taken = false,\n        already = true,\n        refused = say,\n        retry = null;");
    expect(store).toContain("const RatingSend.refused(String say)\n      : taken = false,\n        already = false,\n        refused = say,\n        retry = null;");
    expect(store).toContain("const RatingSend.retry(String say)\n      : taken = false,\n        already = false,\n        refused = null,\n        retry = say;");
    expect(store).toContain("bool get onRecord => taken || already;");
    expect(dart).toContain("if (!sendMayBeTriedAgain(e)) throw RatingRefusedException(planRefusal(e));\n      throw StateError(planRefusal(e));");
    expect(repo("mobile-app/lib/data/api/api_client.dart"))
      .toContain("bool sendMayBeTriedAgain(Object error) =>\n    error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
    // Firebase's schedule says nothing of reviews: nothing is sent there.
    const { firebasePlanEngine } = await import("@/components/me/firebasePlanEngine");
    calls = api({});
    expect(await firebasePlanEngine.rate(project, 4)).toEqual({ ok: false, message: "لا تملك صلاحية هذا الإجراء", again: false });
    expect(calls).toEqual([]);
    expect(fb.writes).toEqual([]); expect(fb.calls).toEqual([]);
  });
});
