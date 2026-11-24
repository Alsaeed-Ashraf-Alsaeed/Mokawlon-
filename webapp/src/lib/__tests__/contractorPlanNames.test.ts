// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HIRED CONTRACTOR'S PLAN PAGE NAMES THE CUSTOMER AND THE PROJECT IN ITS RATING BOX (/me/offers/[id]/plan; the owner, 24 Nov 2026: every
// project rating box the same; round 18 batch P, item 5, round 2).
//
// The page's three reads (the account, the contractor's own quote, the schedule) carry neither name, so the box there said «قيّم العميل» with no
// chip while the chat's, the offers page's and the customer's plan page's named them. Now the page makes one more read in the same transaction:
// D2's requestById, the read the offers page makes for its project card, and names the two with the offers page's own function
// (`ratingNamesOf`). It reads only where the box can open (the schedule finished and its rating still owed to this side: the card's own test),
// so a schedule in progress or already rated costs nothing more than before. Where D2 answers nothing (a project whose customer has since been
// deleted or suspended) the box says «قيّم العميل» with no chip, as it does where a page was opened with neither.
//
// Run as the page runs, with its server reads stood in (the plan flow's harness): what the board is handed, what the box then draws as its head,
// that D2 answers for a finished project (the view and the backend's own test, read), and that the two pages name them in the same words.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const server = vi.hoisted(() => ({
  asked: [] as string[],
  visitor: true,
  tx: null as unknown,
  statements: [] as string[],
  answer: (() => []) as (text: string) => unknown[],
  /** D2's answer: a project, or null where the project is not the visitor's to open. */
  detail: null as null | Record<string, unknown>,
  detailAskedWith: [] as Array<{ tx: unknown; id: string }>,
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = { query: async (text: string) => (server.statements.push(text), { rows: server.answer(text) }) };
    server.tx = tx;
    return { value: await read(tx) };
  },
}));
vi.mock("../../../../backend/core/src/request-detail.ts", async (original) => ({
  ...(await original<object>()),
  requestById: async (tx: unknown, id: string) => {
    server.detailAskedWith.push({ tx, id });
    return server.detail;
  },
}));
vi.mock("@/components/me/PlanBoard", async (original) => ({ ...(await original<object>()), PlanBoard: function PlanBoard() { return null; } }));
vi.mock("@/components/me/MeShell", () => ({ MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

const WEBAPP = join(__dirname, "..", "..", "..");
const REPO = join(WEBAPP, "..");
const read = (path: string) => readFileSync(join(REPO, path), "utf8");

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const Q1 = "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
const ST1 = "01a16820-1111-7e4f-8a9b-0c1d2e3f4a5b";
const CONTRACTOR = "01a1aaaa-c0c0-7000-8000-000000000001";
const DONE = "2026-11-20T10:00:00Z";
const planRow = (over: Record<string, unknown> = {}) => ({
  request_id: P, contractor_id: CONTRACTOR, contractor_name: "مؤسسة السباكة", structure_version: "3",
  accepted_by_contractor_at: "2026-10-23T11:00:00Z", accepted_total: "15000", total_amount: "15000", paid_amount: "15000",
  completed_at: DONE, created_at: "2026-10-23T10:30:00Z", updated_at: DONE, my_role: "contractor", can_review: true, ...over,
});
const STAGES = [{ id: ST1, stage_key: "s1", ordinal: 1, title: "الهدم", amount: "15000", status: "paid", note: "", due_at: "2026-10-28", updated_at: DONE, photos: [] }];
const QUOTE = (status: string) => ({
  id: Q1, request_id: P, contractor_id: CONTRACTOR, message: "نستطيع البدء خلال أسبوع", price: "15000", duration_days: 10, valid_days: 14,
  materials: "included", vat: "excluded", vat_rate: "15", status, negotiation: "none", visit_at: null, visit_status: "none", visit_mine: false,
  filed_at: "2026-10-23T08:00:00Z", decided_at: null, proposed_stages: [], cost_labour: "0", cost_materials: "0", cost_equipment: "0", cost_other: "0",
});
/** D2's body as the page reads it of a finished project: its details run over two lines and past 80 units, its poster's name padded. */
const LONG_DETAILS = "ترميم فيلا من طابقين\nتغيير السباكة والكهرباء وأعمال الدهان والأرضيات في الدور الأرضي والأول مع تجديد المطبخ والحمامات كاملة";
const DETAIL = (over: Record<string, unknown> = {}) => ({
  id: P, details: LONG_DETAILS, posterFirstName: "  سلطان  ", status: "completed", ...over,
});
function hired({ plan = true, quote = "approved", ...over }: { plan?: boolean; quote?: string; [k: string]: unknown } = {}) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: CONTRACTOR, phone: "+966590008001", name: "مؤسسة السباكة", nafath: false, has_profile: true, verification_status: "none" }];
    if (text.includes("FROM applications a")) return [QUOTE(quote)];
    if (text.includes("FROM project_plans p")) return plan ? [planRow(over)] : [];
    if (text.includes("FROM plan_stages s")) return plan ? STAGES : [];
    return [];
  };
}

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
async function run(id = P) {
  const { default: Page } = await import("@/app/me/offers/[id]/plan/page");
  const { PlanBoard } = await import("@/components/me/PlanBoard");
  const page = await Page({ params: Promise.resolve({ id }) });
  return all(page, PlanBoard)[0].props as { customerName?: string; projectLabel?: string; initial: unknown };
}
/** The head of the box as the card opens it: PlanCompletionCard hands the box `customerName={customerName}` and `projectTitle={projectLabel}`. */
async function head(board: { customerName?: string; projectLabel?: string }) {
  const { RateBoxBody } = await import("@/components/chat/RateInChat");
  const { rateStart } = await import("@/lib/models/chatAbout");
  const box = { requestId: P, role: "contractor" as const };
  return renderToStaticMarkup(createElement(RateBoxBody, {
    view: { ...rateStart(box), box }, box, headingId: "h", otherId: "acc-b", otherName: "مؤسسة السباكة",
    customerName: board.customerName, projectTitle: board.projectLabel,
    onClose: () => {}, onRate: () => {}, onReviewed: () => {}, onReviewRefused: () => {}, onReviewSending: () => {},
  } as never));
}
const CHIP = 'data-rating-box="project"';

beforeEach(() => {
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
  server.detail = DETAIL(); server.detailAskedWith.length = 0; server.tx = null;
});

describe("a finished schedule whose rating the contractor owes: the board is handed the customer and the project, and the box heads itself with them", () => {
  it("D2 is read once, for this project, in the SAME transaction as the quote and the schedule, and nothing is signed in for a second time", async () => {
    hired();
    await run();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.detailAskedWith).toHaveLength(1);
    expect(server.detailAskedWith[0].id).toBe(P);
    expect(server.detailAskedWith[0].tx).toBe(server.tx);
  });

  it("the board gets the poster's first name, trimmed, and the details on one line cut at 80 with «...»", async () => {
    hired();
    const board = await run();
    expect(board.customerName).toBe("سلطان");
    expect(board.projectLabel).toBe(`${LONG_DETAILS.replace(/\s+/g, " ").slice(0, 80)}...`);
    expect(board.projectLabel).toMatch(/^ترميم فيلا من طابقين تغيير السباكة/);
    expect(board.projectLabel).not.toContain("\n");
    expect(board.initial).not.toBeNull();
  });

  it("the box's title is «قيّم سلطان» and its chip is the project's line; the purpose is the contractor's", async () => {
    hired();
    const html = await head(await run());
    const { RATE_CUSTOMER_PURPOSE } = await import("@/lib/models/reviewCompose");
    expect(html).toContain(">قيّم سلطان</h2>");
    expect(html).not.toContain(">قيّم العميل</h2>");
    expect(html).toContain(CHIP);
    expect(html).toContain("ترميم فيلا من طابقين تغيير السباكة");
    expect(html).toContain(`>${RATE_CUSTOMER_PURPOSE}</p>`);
  });

  it("the offers page names them in the same words: for one project both pages are handed the same two strings, from one function", async () => {
    hired();
    const board = await run();
    const { myQuotePageOf, ratingNamesOf } = await import("@/components/me/myQuote/myQuotePage");
    const project = {
      id: P, slug: null, details: LONG_DETAILS, status: "completed" as const, applicationsCount: 1, budgetMin: 0, budgetMax: 0, projectTypeKey: null,
      contractScope: null, posterFirstName: "  سلطان  ", sitePhotos: [], specs: {}, siteLocation: null, city: null, district: null, trades: [],
    };
    const offers = myQuotePageOf(project, null, { contractor: true, own: false, accountId: CONTRACTOR });
    expect([board.customerName, board.projectLabel]).toEqual([offers.customerName, offers.projectSummary]);
    expect(ratingNamesOf(project)).toEqual({ customerName: offers.customerName, projectSummary: offers.projectSummary });
  });

  it("a nameless poster: the title is «قيّم العميل» and the chip is still the project's; a blank project line draws no chip", async () => {
    hired();
    server.detail = DETAIL({ posterFirstName: "" });
    const nameless = await head(await run());
    expect(nameless).toContain(">قيّم العميل</h2>");
    expect(nameless).toContain(CHIP);
    server.detail = DETAIL({ details: "   " });
    const blank = await head(await run());
    expect(blank).toContain(">قيّم سلطان</h2>");
    expect(blank).not.toContain(CHIP);
  });
});

describe("where D2 answers nothing for the project (its customer deleted or suspended since): the box says «قيّم العميل» with no chip, and the page stands", () => {
  it("the schedule is drawn, the board is handed no names, and the box's head is the generic one", async () => {
    hired();
    server.detail = null;
    const board = await run();
    expect(server.detailAskedWith).toHaveLength(1);
    expect(board.initial).not.toBeNull();
    expect([board.customerName, board.projectLabel]).toEqual(["", ""]);
    const html = await head(board);
    expect(html).toContain(">قيّم العميل</h2>");
    expect(html).not.toContain(CHIP);
    expect(html).not.toContain("قيّم سلطان");
  });
});

describe("it reads only where the box can open: nothing more is asked of a schedule in progress, one already rated, one not drawn, or a project not hired on", () => {
  it("in progress (not finished): no D2, and the board is handed no names", async () => {
    hired({ completed_at: null, paid_amount: "5000" });
    const board = await run();
    expect(server.detailAskedWith).toEqual([]);
    expect([board.customerName, board.projectLabel]).toEqual(["", ""]);
  });

  it("finished, and this side has rated (E1's canReview is false): no D2", async () => {
    hired({ can_review: false });
    const board = await run();
    expect(server.detailAskedWith).toEqual([]);
    expect([board.customerName, board.projectLabel]).toEqual(["", ""]);
  });

  it("hired with no schedule yet: no D2", async () => {
    hired({ plan: false });
    const board = await run();
    expect(server.detailAskedWith).toEqual([]);
    expect(board.initial).toBeNull();
  });

  it("not hired (a quote that is not approved), or the schedule is the customer's side: not found, and D2 is never read", async () => {
    for (const quote of ["pending", "rejected", "withdrawn"]) {
      hired({ quote });
      await expect(run(), quote).rejects.toThrow("NEXT_NOT_FOUND");
    }
    hired({ my_role: "customer" });
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.detailAskedWith).toEqual([]);
  });
});

describe("D2 answers for a finished project, and the card hands the box what the board gave it (read from the sources)", () => {
  it("D2 reads `request_shown`, whose latest definition (0340) holds completed projects and hides only deleted ones and those of a customer who is gone", () => {
    expect(read("backend/core/src/request-detail.ts")).toContain("       FROM request_shown r\n      CROSS JOIN LATERAL request_poster_rating(r.id) pr");
    const dir = join(REPO, "backend/db/migrations");
    const defining = readdirSync(dir).filter((f) => f.endsWith(".sql") && /CREATE (OR REPLACE )?VIEW request_shown\b/.test(readFileSync(join(dir, f), "utf8"))).sort();
    expect(defining.at(-1)).toBe("0340_a_hidden_customers_project_is_in_neither_view.sql");
    const view = read(`backend/db/migrations/${defining.at(-1)}`);
    expect(view).toContain("WHERE r.status IN ('open', 'closed', 'inProgress', 'completed') AND r.deleted_at IS NULL AND r.owner_visible;");
  });

  it("the backend's own test reads a hired-then-finished project as `completed` through D2's door (read here, not run: it needs a database)", () => {
    const test = read("backend/api/test/request-shown.db.test.ts");
    expect(test).toContain("HIRED, THEN FINISHED: everyone reads `inProgress`, then `completed`");
    expect(test).toContain("assert.deepEqual([done.statusCode, done.json().status], [200, 'completed']);");
  });

  it("the card hands the box the board's two names, under the titles the box reads them by", () => {
    const card = read("webapp/src/components/me/PlanCompletionCard.tsx");
    expect(card).toContain("            customerName={customerName}\n            projectTitle={projectLabel}\n");
  });
});
