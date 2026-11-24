// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «اكتمل المشروع» rates in the app's ONE box, with the four criteria (fixH, the app's 265fc7574 and 3926d9461; the owner, 23 Nov 2026,
// first-hand: «projetc rating anywhere should be the same with the four criteria»). The finished plan's card holds one button,
// «قيّم المقاول» for the customer and «قيّم العميل» for the contractor, which opens the chat's shell (RateBox) round the box the
// project's other pages open: the customer's ReviewFormLive, handed the project and the plan's own door (F4, by the project: the app's
// ApiPlanStore.rate), and the contractor's CustomerRatingBox. What is held here:
//  - the card: its button per side, no box fetched before a press, one box however many presses, the wait while a send is out;
//  - what a send comes to (the app's RatingSend, the review of 23 Nov): on record or refused for good closes the box and the PAGE says it,
//    once, after it; a failure worth another try is the BOX's to say, once, and the page says nothing; a box closed while its send is out
//    still ends in its answer, and the page says a failure the box can no longer say;
//    (what the board files, the rated side's four only, is planRatingCriteria.test.ts);
//  - the form's own door: `file` in place of the engine's F1, and nothing named when it is handed.
// The card and the form run as functions, their state held by stand-ins for React's hooks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], refs: [] as Array<{ current: unknown }>, i: 0, r: 0, effects: [] as Array<() => unknown>, deps: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    if (!(k in hooks.refs)) hooks.refs[k] = { current: initial };
    return hooks.refs[k];
  },
  useId: () => "box",
  // An effect is kept for the test to run by hand (the card's own has none; the loaded shell's tells the card it is up).
  useEffect: (run: () => unknown, deps?: unknown[]) => { hooks.effects.push(run); hooks.deps.push(deps); },
}));
// The box's code is fetched when it is first wanted; the loader is stood in for, so what the card hands it is read as drawn.
vi.mock("next/dynamic", () => ({ default: (loader: unknown) => Object.assign(function DynamicLoader() { return null; }, { loader }) }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: () => {} }));
const engine = vi.hoisted(() => ({ filed: [] as Array<{ project: string; rate: number; body: string; criteria: Record<string, number> }> }));
vi.mock("@/components/reviewForm/reviewFormChoice", () => ({
  loadReviewFormEngine: async () => ({
    open: async () => [],
    file: async (_s: unknown, project: string, rate: number, body: string, criteria: Record<string, number>) => {
      engine.filed.push({ project, rate, body, criteria: { ...criteria } });
      return { ok: true };
    },
  }),
}));

import { PlanCompletionCard, SHELL_LOADING } from "@/components/me/PlanCompletionCard";
import { RateBox as ChatRateBox, RateBoxBody } from "@/components/chat/RateInChat";
import { ReviewFormLive } from "@/components/ReviewFormLive";
import { CustomerRatingBox } from "@/components/RateCustomerCard";
import { RATE_SEND_FAILED, rateStart, type RateOn } from "@/lib/models/chatAbout";
import { PLAN_RATING_ALREADY, PLAN_RATING_FAILED, ratingCameTo, type ProjectPlan, type RatingSent } from "@/lib/models/projectPlan";
import { RATE_CONTRACTOR_TITLE, RATE_CUSTOMER_TITLE } from "@/lib/models/reviewCompose";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
type Fn = (props: Record<string, unknown>) => unknown;
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("")
  : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : node == null || node === false ? "" : String(node));
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const DONE = "2026-11-08T12:00:00.000Z";
const PLAN = (extra: Partial<ProjectPlan> = {}): ProjectPlan => ({
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", completedAt: DONE, canReview: true,
  stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "paid", updatedAt: "", note: "", dueAt: "", photos: [] }], ...extra,
});

beforeEach(() => { hooks.states = []; hooks.refs = []; hooks.i = 0; hooks.r = 0; hooks.effects = []; hooks.deps = []; engine.filed = []; });

type Asked = [number, string, Record<string, number>];

/** The card mounted once, with each send it was asked to make, what the page was told besides the box, the answer a send is given
 *  (a held one comes through `hold`), and a hand for each control. */
function mountCard(over: { role?: "customer" | "contractor" | "observer"; busy?: boolean; plan?: ProjectPlan; customerName?: string; projectLabel?: string } = {}) {
  hooks.states = []; hooks.refs = [];
  const asked: Asked[] = [];
  const told: string[] = [];
  const answer = { next: [] as Array<RatingSent | "throw" | Promise<RatingSent>> };
  const props = {
    role: "customer", plan: PLAN(), requestId: "req-1", busy: false, ...over,
    onRate: async (s: number, b: string, c: Record<string, number>): Promise<RatingSent> => {
      asked.push([s, b, { ...c }]);
      const a = answer.next.shift() ?? { kind: "taken" as const };
      if (a === "throw") throw new Error("boom");
      return a;
    },
    onRated: () => told.push("thanks"),
    onNotTaken: (say: string) => told.push(`not: ${say}`),
  };
  const draw = () => { hooks.i = 0; hooks.r = 0; return (PlanCompletionCard as unknown as Fn)(props) as unknown; };
  const button = () => all(draw(), (e) => "data-plan-rate" in e.props)[0];
  const box = () => all(draw(), (e) => (e.type as { name?: string }).name === "DynamicLoader")[0];
  return { draw, button, box, asked, told, answer, props };
}

const taken: RatingSent = { kind: "taken" };
const retry = (say = RATE_SEND_FAILED): RatingSent => ({ kind: "retry", say });
const refused = (say: string): RatingSent => ({ kind: "refused", say });
type Send = (s: number, b: string, c: Record<string, number>) => void;

describe("the box names the customer and the project from what the page holds (fix 14, the owner, 24 Nov 2026)", () => {
  const opened = (over: Parameters<typeof mountCard>[0]) => {
    const card = mountCard(over);
    (card.button().props.onClick as () => void)();
    return card.box().props;
  };

  it("the contractor's box gets the customer's name and the project's label; the customer's box the label, and no customer's name to speak of", () => {
    expect(opened({ role: "contractor", customerName: "خالد", projectLabel: "ترميم مطبخ" })).toMatchObject({ customerName: "خالد", projectTitle: "ترميم مطبخ" });
    expect(opened({ role: "customer", customerName: "خالد", projectLabel: "ترميم مطبخ" })).toMatchObject({ otherName: "مؤسسة السباكة", projectTitle: "ترميم مطبخ" });
  });

  it("a page opened with neither hands none: the box then says «قيّم العميل» and draws no chip", () => {
    for (const role of ["contractor", "customer"] as const) {
      expect(opened({ role }), role).toMatchObject({ customerName: "", projectTitle: "" });
    }
    // And what that box draws, drawn: the title, the purpose, and no chip.
    const box = { requestId: "req-1", role: "contractor" as const };
    const nop = () => {};
    const html = renderToStaticMarkup(createElement(RateBoxBody, {
      view: { ...rateStart(box), box }, box, headingId: "h", otherName: "مؤسسة السباكة", customerName: "", projectTitle: "",
      onClose: nop, onRate: nop, onReviewed: nop, onReviewRefused: nop, onReviewSending: nop,
    }));
    expect(html).toContain(">قيّم العميل</h2>");
    expect(html).not.toContain('data-rating-box="project"');
  });

  it("the board hands the card what its page gave it; the customer's plan page gives the label of the project it already read; the contractor's page, which holds no project, reads D2 once the box can open and gives both, as the offers page names them", () => {
    expect(repo("webapp/src/components/me/PlanBoard.tsx")).toContain("requestId={project.id}\n        customerName={customerName}\n        projectLabel={projectLabel}\n        busy={busy}");
    const customerPage = repo("webapp/src/app/me/requests/[date]/plan/page.tsx");
    expect(customerPage).toContain("projectLabel: projectLabelOf(v.mine.details),");
    expect(customerPage).toContain("dueWhile={dueWhile}\n        projectLabel={projectLabel}");
    // The contractor's page has no project of its own (its reads are the account, its quote and the schedule): it reads D2's, in the same
    // transaction and only where the card can open a box (the card's own test), and names both with the function the offers page uses
    // (contractorPlanNames.test.ts runs it). Where D2 answers nothing, the names are empty and the box says «قيّم العميل» with no chip.
    const contractorPage = repo("webapp/src/app/me/offers/[id]/plan/page.tsx");
    expect(contractorPage).toContain('import { ratingNamesOf } from "@/components/me/myQuote/myQuotePage";');
    expect(contractorPage).toContain("    const project = plan && owesRating(\"contractor\", plan) ? await requestById(tx, id) : null;\n");
    expect(contractorPage).toContain("names: project ? ratingNamesOf(project) : NO_NAMES");
    expect(contractorPage).toContain("        uploads\n        customerName={found.names.customerName}\n        projectLabel={found.names.projectSummary}\n      />");
    // The app's own door for the plan passes both from the project it holds; the site's plan pages are opened by address alone.
    expect(repo("mobile-app/lib/ui/widgets/project_plan/plan_entry_card.dart")).toContain("customerName: askedService.posterFirstName,");
  });
});

describe("the card: one button per side, and the box is fetched when it is pressed", () => {
  it("the customer's is «قيّم المقاول», the contractor's «قيّم العميل», each at rest and ready; no box is drawn before a press", () => {
    const customer = mountCard();
    expect(text(customer.button())).toBe(RATE_CONTRACTOR_TITLE);
    expect(customer.button().props).toMatchObject({ state: "idle", disabled: false, variant: "outline" });
    expect(customer.box()).toBeUndefined();
    const contractor = mountCard({ role: "contractor" });
    expect(text(contractor.button())).toBe(RATE_CUSTOMER_TITLE);
    expect(contractor.box()).toBeUndefined();
  });

  it("a party who has rated, an onlooker and an unfinished schedule are given no button", () => {
    expect(mountCard({ plan: PLAN({ canReview: false }) }).button()).toBeUndefined();
    expect(mountCard({ role: "observer" }).button()).toBeUndefined();
    expect(mountCard({ plan: PLAN({ completedAt: null }) }).button()).toBeUndefined();
  });

  it("a press opens the box on this project for this side, titled by the contractor it rates, with the plan's own door", () => {
    const card = mountCard();
    (card.button().props.onClick as () => void)();
    const box = card.box();
    expect(box.props).toMatchObject({
      view: { on: null, box: { requestId: "req-1", role: "customer" }, sending: false, boxSaid: null, thanked: false, said: null },
      otherName: "مؤسسة السباكة", projectTitle: "",
    });
    expect(typeof box.props.file).toBe("function");
    // No contractor's account is named: the plan's door reads the other party off the caller's own hire.
    expect(box.props.otherId).toBeUndefined();
    // The button waits while the box is up.
    expect(card.button().props).toMatchObject({ disabled: true });
    const contractor = mountCard({ role: "contractor" });
    (contractor.button().props.onClick as () => void)();
    expect(contractor.box().props.view).toMatchObject({ box: { requestId: "req-1", role: "contractor" } });
  });

  it("a second press finds the box already up and opens no second: what the box said is not wiped", async () => {
    const card = mountCard({ role: "contractor" });
    const press = card.button().props.onClick as () => void;
    press();
    card.answer.next.push(retry());
    (card.box().props.onRate as Send)(4, "", {});
    await settle();
    expect(card.box().props.view).toMatchObject({ boxSaid: RATE_SEND_FAILED });
    // The press the first draw handed out, pressed again: nothing opens, and the sentence is still in the box.
    press();
    expect(card.box().props.view).toMatchObject({ box: { role: "contractor" }, boxSaid: RATE_SEND_FAILED });
  });

  it("the first press shows the button's spinner until the box's code has mounted, not a grey button that reads as dead (the Opus review of hH, L5)", () => {
    const card = mountCard();
    expect(card.button().props).toMatchObject({ state: "idle", disabled: false });
    (card.button().props.onClick as () => void)();
    // Pressed, the shell's code on its way: the spinner, with a loading word read out (not the send's).
    expect(card.button().props).toMatchObject({ state: "busy", disabled: true, busyLabel: SHELL_LOADING });
    expect(SHELL_LOADING).toBe("جارٍ التحميل…");
    // The shell is up: the box is on screen and the button waits behind it, with no spinner of its own.
    (card.box().props.onShellReady as () => void)();
    expect(card.button().props).toMatchObject({ state: "idle", disabled: true, busyLabel: "جارٍ الإرسال…" });
    // Closed and opened again: the code is already fetched, so the spinner is not drawn again.
    (card.box().props.onClose as () => void)();
    expect(card.button().props).toMatchObject({ state: "idle", disabled: false });
    (card.button().props.onClick as () => void)();
    expect(card.button().props).toMatchObject({ state: "idle", disabled: true });
  });

  it("a send that is out with no box up is the send's spinner and the send's word, not the loading one", () => {
    const card = mountCard({ busy: true });
    expect(card.button().props).toMatchObject({ state: "busy", busyLabel: "جارٍ الإرسال…" });
  });

  it("the loaded shell is the chat's own box, handed what the card handed it but its own signal, and it says it is up once, when it mounts", async () => {
    const card = mountCard();
    (card.button().props.onClick as () => void)();
    const handed = card.box();
    const Shell = await (handed.type as unknown as { loader: () => Promise<Fn> }).loader();
    const spy = vi.fn();
    hooks.effects = [];
    hooks.deps = [];
    const tree = Shell({ ...handed.props, onShellReady: spy }) as El;
    expect(tree.type).toBe(ChatRateBox);
    expect(tree.props).not.toHaveProperty("onShellReady");
    expect(tree.props).toMatchObject({ otherName: "مؤسسة السباكة", file: handed.props.file, onClose: handed.props.onClose });
    expect(spy).not.toHaveBeenCalled();
    // One effect, with an empty list of dependencies: it runs when the shell mounts and never again.
    expect(hooks.deps).toEqual([[]]);
    for (const run of hooks.effects) run();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("while a rating is out the button cannot open a box, and a press that gets through (a tap on a disabled button) opens none", () => {
    const card = mountCard({ busy: true });
    expect(card.button().props).toMatchObject({ state: "busy", disabled: true });
    (card.button().props.onClick as () => void)();
    expect(card.box()).toBeUndefined();
  });

  it("a card that owes nothing draws no button to press", () => {
    expect(mountCard({ plan: PLAN({ canReview: false }) }).button()).toBeUndefined();
    expect(mountCard({ plan: PLAN({ canReview: false }) }).box()).toBeUndefined();
  });

  it("the box is told a send is out while the board says busy: the contractor's «أرسل التقييم» waits", () => {
    const card = mountCard({ role: "contractor", busy: false });
    (card.button().props.onClick as () => void)();
    expect(card.box().props.view).toMatchObject({ sending: false });
    card.props.busy = true;
    expect(card.box().props.view).toMatchObject({ sending: true });
    // The box is up (its shell is on screen), so the button waits, and shows no spinner: the box holds the send.
    (card.box().props.onShellReady as () => void)();
    expect(card.button().props).toMatchObject({ state: "idle", disabled: true });
    // Closed with the send still out (the ground, Escape): the button shows the spinner until it settles.
    (card.box().props.onClose as () => void)();
    expect(card.button().props).toMatchObject({ state: "busy", disabled: true });
  });
});

describe("what a send comes to: the box says a retry, the page says the rest, each once", () => {
  const open = (card: ReturnType<typeof mountCard>) => (card.button().props.onClick as () => void)();

  it("on record: the stars, the words and the customer's four go to the board, the box closes, and the page thanks once, after it", async () => {
    const card = mountCard({ role: "contractor" });
    open(card);
    (card.box().props.onRate as Send)(4, "عميل ملتزم", { paymentCommitment: 5, responsiveness: 3 });
    await settle();
    expect(card.asked).toEqual([[4, "عميل ملتزم", { paymentCommitment: 5, responsiveness: 3 }]]);
    expect(card.box().props.view).toMatchObject({ box: null, boxSaid: null });
    expect(card.button().props).toMatchObject({ disabled: false });
    expect(card.told).toEqual(["thanks"]);
  });

  it("worth another try: the box stays open with its sentence and the page says NOTHING; the second try goes through, closes it, and the page thanks", async () => {
    const card = mountCard({ role: "contractor" });
    open(card);
    const send = () => (card.box().props.onRate as Send)(5, "ممتاز", { requirementsClarity: 4 });
    card.answer.next.push(retry("تعذر إضافة التقييم، حاول مرة أخرى"));
    send();
    await settle();
    expect(card.box().props.view).toMatchObject({ box: { role: "contractor" }, boxSaid: "تعذر إضافة التقييم، حاول مرة أخرى" });
    expect(card.told, "the box says it: the page does not say it a second time").toEqual([]);
    send();
    await settle();
    expect(card.asked).toHaveLength(2);
    expect(card.asked[1]).toEqual([5, "ممتاز", { requirementsClarity: 4 }]);
    expect(card.box().props.view).toMatchObject({ box: null, boxSaid: null });
    expect(card.told, "said once, after the box has closed").toEqual(["thanks"]);
  });

  it("a retry that fails again says it again, still once, still in the box", async () => {
    const card = mountCard({ role: "contractor" });
    open(card);
    for (const say of ["الأولى", "الثانية"]) {
      card.answer.next.push(retry(say));
      (card.box().props.onRate as Send)(3, "", {});
      await settle();
      expect(card.box().props.view).toMatchObject({ box: { role: "contractor" }, boxSaid: say });
    }
    expect(card.told).toEqual([]);
  });

  it("refused for good (the store refused it by name, or the schedule no longer owes it): the box closes — a retry could never succeed — and the page says it once", async () => {
    for (const say of ["لا تملك صلاحية هذا الإجراء", "سبق أن قيّمت هذا المشروع", "تعذر إضافة هذا التقييم"]) {
      const card = mountCard({ role: "contractor" });
      open(card);
      card.answer.next.push(refused(say));
      (card.box().props.onRate as Send)(4, "", {});
      await settle();
      expect(card.box().props.view, say).toMatchObject({ box: null, boxSaid: null });
      expect(card.told, say).toEqual([`not: ${say}`]);
      // Nothing was taken: the card is as it was, and its button is back.
      expect(card.button().props, say).toMatchObject({ disabled: false });
    }
  });

  it("the server's 409 «already reviewed» (G1, the app's RatingSend.already): the box closes, the page says «سبق أن قيّمت هذا المشروع» once and does NOT thank, and the side is marked rated", async () => {
    for (const role of ["customer", "contractor"] as const) {
      const card = mountCard({ role });
      open(card);
      // What the board hands the card for the engine's 409: a refusal for good, and the board marks the side rated.
      const came = ratingCameTo({ ok: false, message: PLAN_RATING_ALREADY, again: false, already: true });
      expect(came.rated, role).toBe(true);
      card.answer.next.push(came.sent);
      if (role === "customer") await (card.box().props.file as (s: number, b: string, c: Record<string, number>) => Promise<unknown>)(5, "كلمات جديدة", {});
      else { (card.box().props.onRate as Send)(5, "كلمات جديدة", {}); await settle(); }
      expect(card.box().props.view, role).toMatchObject({ box: null, boxSaid: null });
      expect(card.told, role).toEqual([`not: ${PLAN_RATING_ALREADY}`]);
      expect(card.told, role).not.toContain("thanks");
    }
  });

  it("a send that threw says nothing of its own: it is worth another try, said in the box, and the page says nothing", async () => {
    const card = mountCard({ role: "contractor" });
    open(card);
    card.answer.next.push("throw");
    (card.box().props.onRate as Send)(3, "", {});
    await settle();
    expect(card.box().props.view).toMatchObject({ box: { role: "contractor" }, boxSaid: PLAN_RATING_FAILED });
    expect(card.told).toEqual([]);
  });

  it("a box closed while its send is out still ends in its answer: a retry is said by the page (the box is gone), once; the thanks and a refusal when it answers", async () => {
    for (const [arm, came, wants] of [
      ["retry", retry("تعذر إضافة التقييم، حاول مرة أخرى"), ["not: تعذر إضافة التقييم، حاول مرة أخرى"]],
      ["refused", refused("سبق أن قيّمت هذا المشروع"), ["not: سبق أن قيّمت هذا المشروع"]],
      ["taken", taken, ["thanks"]],
    ] as const) {
      const card = mountCard({ role: "contractor" });
      open(card);
      let answer = (_: RatingSent) => {};
      card.answer.next.push(new Promise<RatingSent>((resolve) => { answer = resolve; }));
      (card.box().props.onRate as Send)(4, "", {});
      // The box is closed (the ground, Escape, its ✕) while the send is out: nothing is said yet.
      (card.box().props.onClose as () => void)();
      await settle();
      expect(card.told, arm).toEqual([]);
      answer(came);
      await settle();
      expect(card.told, arm).toEqual(wants);
      expect(card.box().props.view, arm).toMatchObject({ box: null, boxSaid: null });
    }
  });

  it("the customer's box files by the plan's own door: on record is ok, a retry is the form's to say, a refusal closes it; the page's words are the card's", async () => {
    const card = mountCard();
    open(card);
    const file = card.box().props.file as (s: number, b: string, c: Record<string, number>) => Promise<unknown>;
    expect(await file(5, "ممتاز", { workmanship: 4, cleanliness: 2 })).toEqual({ ok: true });
    expect(card.told).toEqual(["thanks"]);
    expect(card.box().props.view).toMatchObject({ box: null });
    card.answer.next.push(retry("تعذر إضافة التقييم، حاول مرة أخرى"));
    open(card);
    expect(await file(3, "", {})).toEqual({ ok: false, message: "تعذر إضافة التقييم، حاول مرة أخرى", again: true });
    // The form says it inside itself (`again`), the card's box sentence is the contractor's box's: said once, and the page says nothing.
    expect(card.told).toEqual(["thanks"]);
    card.answer.next.push(refused("لا تملك صلاحية هذا الإجراء"));
    // A refusal for good is said by the page, once, so the form is handed no sentence (see «the fading box repeats nothing», below).
    expect(await file(3, "", {})).toEqual({ ok: false, message: "", again: false });
    expect(card.told).toEqual(["thanks", "not: لا تملك صلاحية هذا الإجراء"]);
    expect(card.box().props.view).toMatchObject({ box: null });
    expect(card.asked).toEqual([[5, "ممتاز", { workmanship: 4, cleanliness: 2 }], [3, "", {}], [3, "", {}]]);
  });

  it("the box's own ways out close it, and a sentence it was saying goes with it", async () => {
    for (const way of ["onClose", "onReviewed", "onReviewRefused"] as const) {
      const card = mountCard({ role: "contractor" });
      open(card);
      card.answer.next.push(retry());
      (card.box().props.onRate as Send)(4, "", {});
      await settle();
      (card.box().props[way] as () => void)();
      expect(card.box().props.view, way).toMatchObject({ box: null, boxSaid: null });
      expect(card.button().props, way).toMatchObject({ disabled: false });
      // Opened again, it opens empty of the old sentence.
      open(card);
      expect(card.box().props.view, way).toMatchObject({ box: { role: "contractor" }, boxSaid: null });
    }
  });
});

describe("the form's own door: `file` in place of the engine's F1, nothing named", () => {
  const CUSTOMER: RateOn = { requestId: "req-1", role: "customer" };
  const none = () => {};
  const handed = (extra: Record<string, unknown> = {}) => {
    const tree = RateBoxBody({
      view: { ...rateStart(CUSTOMER), box: CUSTOMER }, box: CUSTOMER, headingId: "h", otherName: "مؤسسة السباكة", projectTitle: "",
      onClose: none, onRate: none, onReviewed: none, onReviewRefused: none, onReviewSending: none, ...extra,
    });
    return all(tree, (e) => (e.type as { name?: string }).name === "DynamicLoader")[0].props;
  };

  it("the chat's box hands the form the project and the opener's door, and names a contractor only when it was given one", () => {
    const file = async () => ({ ok: true as const });
    expect(handed({ file })).toMatchObject({ subjectName: "مؤسسة السباكة", projectId: "req-1", file, subject: undefined });
    // Unchanged for the chat and the hired card: the contractor's account, and no door of its own.
    const chat = handed({ otherId: "acc-b" });
    expect(chat.subject).toEqual({ from: "api", account: "acc-b" });
    expect(chat.file).toBeUndefined();
  });

  /** The form run in place with a hand for each control. */
  function mountForm(props: Record<string, unknown>) {
    hooks.states = [];
    const draw = () => { hooks.i = 0; return (ReviewFormLive as unknown as Fn)(props) as unknown; };
    const press = (label: string) => (all(draw(), (e) => e.type === "button" && e.props["aria-label"] === label)[0].props.onClick as () => void)();
    const swear = () => (all(draw(), (e) => e.type === "input" && e.props.type === "checkbox")[0].props.onChange as (e: unknown) => void)({ target: { checked: true } });
    const type = (body: string) => (all(draw(), (e) => e.type === "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value: body } });
    const tap = () => (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    const lines = () => all(draw(), (e) => e.props.role === "alert").map(text);
    return { draw, press, swear, type, tap, lines };
  }

  it("it files what the box composed — the stars, the words, the contractor's four — by `file`, and the engine is never asked", async () => {
    const filed: Array<[number, string, Record<string, number>]> = [];
    const told: string[] = [];
    const form = mountForm({
      subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined,
      file: async (r: number, b: string, c: Record<string, number>) => (filed.push([r, b, { ...c }]), { ok: true }),
      onSent: () => told.push("sent"), onRefused: () => told.push("refused"),
    });
    form.press("5 من ٥");
    form.press("جودة التنفيذ: 4 من ٥");
    form.press("نظافة الموقع: 2 من ٥");
    form.type("ممتاز");
    form.swear();
    await form.tap();
    expect(filed).toEqual([[5, "ممتاز", { workmanship: 4, cleanliness: 2 }]]);
    expect(engine.filed).toEqual([]);
    expect(told).toEqual(["sent"]);
  });

  it("a failure is said inside the box, over the button, and it stays for another try: nothing is told to the opener as filed or refused", async () => {
    const told: string[] = [];
    let answers = [{ ok: false as const, message: "لا تملك صلاحية هذا الإجراء", again: true }, { ok: true as const }];
    const form = mountForm({
      subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined,
      file: async () => answers.shift()!, onSent: () => told.push("sent"), onRefused: () => told.push("refused"),
    });
    form.press("4 من ٥");
    form.swear();
    await form.tap();
    expect(form.lines()).toEqual(["لا تملك صلاحية هذا الإجراء"]);
    expect(told).toEqual([]);
    await form.tap();
    expect(told).toEqual(["sent"]);
    expect(answers).toEqual([]);
  });

  it("the fading box repeats nothing: a refusal for good is the page's toast alone, and the box says no line of its own while it fades (the Opus review of hH, L1)", async () => {
    for (const say of ["لا تملك صلاحية هذا الإجراء", PLAN_RATING_ALREADY]) {
      const card = mountCard();
      (card.button().props.onClick as () => void)();
      card.answer.next.push(refused(say));
      const file = card.box().props.file as (s: number, b: string, c: Record<string, number>) => Promise<{ ok: boolean; message?: string; again?: boolean }>;
      const filed = await file(4, "", {});
      expect(filed, say).toEqual({ ok: false, message: "", again: false });
      // The form, handed that answer as its own door's: it tells its opener it was refused (which closes the box), and draws no red line.
      const told: Array<[string, string?]> = [];
      const form = mountForm({
        subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined, file: async () => filed,
        onSent: () => told.push(["sent"]), onRefused: (r: { message: string }) => told.push(["refused", r.message]),
      });
      form.press("4 من ٥");
      form.swear();
      await form.tap();
      expect(form.lines(), say).toEqual([]);
      expect(told, say).toEqual([["refused", ""]]);
      // The page says it once.
      expect(card.told, say).toEqual([`not: ${say}`]);
    }
  });

  it("CONTROL: a failure worth another try is still said inside the box, over the button", async () => {
    const card = mountCard();
    (card.button().props.onClick as () => void)();
    card.answer.next.push(retry());
    const file = card.box().props.file as (s: number, b: string, c: Record<string, number>) => Promise<unknown>;
    const filed = await file(4, "", {});
    expect(filed).toEqual({ ok: false, message: RATE_SEND_FAILED, again: true });
    const form = mountForm({ subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined, file: async () => filed });
    form.press("4 من ٥");
    form.swear();
    await form.tap();
    expect(form.lines()).toEqual([RATE_SEND_FAILED]);
    expect(card.told).toEqual([]);
  });

  it("with no door and no contractor named, a send says the app's catch-all and files nothing", async () => {
    const form = mountForm({ subjectName: "مؤسسة السباكة", projectId: "req-1", subject: undefined });
    form.press("4 من ٥");
    form.swear();
    await form.tap();
    expect(form.lines()).toEqual([RATE_SEND_FAILED]);
    expect(engine.filed).toEqual([]);
  });

  it("without `file` the engine's F1 still files, by the contractor's account (the chat and the hired card are unchanged)", async () => {
    const form = mountForm({ subject: { from: "api", account: "acc-b" }, subjectName: "سلطان", projectId: "req-1" });
    form.press("5 من ٥");
    form.press("الالتزام بالمواعيد: 3 من ٥");
    form.swear();
    await form.tap();
    expect(engine.filed).toEqual([{ project: "req-1", rate: 5, body: "", criteria: { punctuality: 3 } }]);
  });

  it("the contractor's box is the project page's own, handed the board's send and its failure", () => {
    const CONTRACTOR: RateOn = { requestId: "req-1", role: "contractor" };
    const onRate = () => {};
    const tree = RateBoxBody({
      view: { ...rateStart(CONTRACTOR), box: CONTRACTOR, sending: true, boxSaid: RATE_SEND_FAILED }, box: CONTRACTOR, headingId: "h",
      otherName: "", projectTitle: "", onClose: none, onRate, onReviewed: none, onReviewRefused: none, onReviewSending: none,
    });
    const [held] = all(tree, (e) => e.type === CustomerRatingBox);
    expect(held.props).toMatchObject({ busy: true, error: RATE_SEND_FAILED });
    expect(held.props.onRate).toBe(onRate);
  });
});
