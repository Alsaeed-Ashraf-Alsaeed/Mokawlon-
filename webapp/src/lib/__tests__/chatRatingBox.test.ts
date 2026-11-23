// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The chat's rating box has the app's shape (the app's 00a3833af and 55877fb5: `_rate` opens the project's own `CustomerReviewSheet`
// for the contractor, and the customer's `ReviewComposerSheet` for the customer, whichever page asks). The contractor's «قيّم العميل»
// in a project's chat was the old stars-and-words: no detailed scores, no «أقر…» confirmation, the button grey for want of a star.
// Here, the chat's box is the project page's box (RateCustomerCard's CustomerRatingBox):
//  - it is drawn with the stars, «تقييم تفصيلي (اختياري)» and the customer's four, the words, the note, the confirmation;
//  - it sends the customer's four, and only those, to the room (`onRate(stars, body, criteria)`);
//  - a tap with no star, or with no confirmation, says which over the button; a failure worth another try is said there too,
//    once, as the app's SendsFromBox says it in the box;
//  - the customer's side of the same chat is still the contractor's own box (ReviewFormLive, handed the project) and sends only the
//    contractor's four.
// The boxes run as functions, their state held by stand-ins for React's hooks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useId: () => "box",
  // The form's one effect reads the jobs open to review; handed its job it reads nothing, so none is run here.
  useEffect: () => {},
}));
// The customer's form is loaded when its box first opens; the loader is stood in for, so what the box hands it is read as drawn.
vi.mock("next/dynamic", () => ({ default: () => function ReviewFormLiveLoader() { return null; } }));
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

import { RateBoxBody } from "@/components/chat/RateInChat";
import { ReviewFormLive } from "@/components/ReviewFormLive";
import { CustomerRatingBox } from "@/components/RateCustomerCard";
import { rateStart, type RateOn, type RateView } from "@/lib/models/chatAbout";
import { CONTRACTOR_CRITERIA, CUSTOMER_CRITERIA, REVIEW_COPY } from "@/lib/models/reviewCompose";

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

const CONTRACTOR: RateOn = { requestId: "req-1", role: "contractor" };
const CUSTOMER: RateOn = { requestId: "req-1", role: "customer" };
const none = () => {};

/** The chat's box for one side, as the room hands it its view and hands. */
function chatBox(box: RateOn, o: { onRate?: (s: number, b: string, c: Record<string, number>) => void; view?: Partial<RateView> } = {}) {
  const onRate = o.onRate ?? none;
  const tree = RateBoxBody({
    view: { ...rateStart(box), box, ...o.view }, box, headingId: "h", otherId: "acc-b", otherName: "سلطان", projectTitle: "ترميم فيلا",
    onClose: none, onRate, onReviewed: none, onReviewRefused: none, onReviewSending: none,
  });
  return { tree, onRate };
}

/** The box the chat's tree holds, run in place with the sends it was asked to make, and a hand for each control. */
function mountChatBox(o: Parameters<typeof chatBox>[1] = {}) {
  hooks.states = [];
  const sent: Array<[number, string, Record<string, number>]> = [];
  const placed = chatBox(CONTRACTOR, { ...o, onRate: (s, b, c) => { sent.push([s, b, { ...c }]); o.onRate?.(s, b, c); } });
  const [held] = all(placed.tree, (e) => e.type === CustomerRatingBox);
  const draw = () => { hooks.i = 0; return (held.type as Fn)(held.props) as unknown; };
  const press = (label: string) => (all(draw(), (e) => e.type === "button" && e.props["aria-label"] === label)[0].props.onClick as () => void)();
  const swear = () => (all(draw(), (e) => e.type === "input" && e.props.type === "checkbox")[0].props.onChange as (e: unknown) => void)({ target: { checked: true } });
  const type = (body: string) => (all(draw(), (e) => e.type === "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value: body } });
  const tap = () => (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => void)({ preventDefault: () => {} });
  const lines = () => all(draw(), (e) => e.props.role === "alert").map(text);
  const order = () => all(draw(), (e) => e.props.role === "alert" || (e.type === "button" && e.props.type === "submit"))
    .map((e) => (e.props.role === "alert" ? "line" : "button"));
  return { held, draw, press, swear, type, tap, lines, order, sent };
}

beforeEach(() => { hooks.states = []; hooks.i = 0; engine.filed = []; });

describe("the contractor's box in the chat is the project page's «قيّم العميل»", () => {
  it("one CustomerRatingBox, handed the room's send, its wait and its failure; no stars-and-words form of its own", () => {
    const onRate = () => {};
    const { tree } = chatBox(CONTRACTOR, { onRate, view: { sending: true, boxSaid: "تعذر إضافة التقييم، حاول مرة أخرى" } });
    const boxes = all(tree, (e) => e.type === CustomerRatingBox);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].props).toMatchObject({ busy: true, error: "تعذر إضافة التقييم، حاول مرة أخرى" });
    expect(boxes[0].props.onRate).toBe(onRate);
    expect(all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "RatingForm")).toHaveLength(0);
  });

  it("drawn: the title, the stars, the criteria's label and the customer's four, the words, the note and the confirmation", () => {
    hooks.states = [];
    const html = renderToStaticMarkup(createElement(() => { hooks.i = 0; return chatBox(CONTRACTOR).tree as never; }));
    expect(html).toContain('id="h"');
    expect(html).toContain(">قيّم العميل<");
    expect(html).toContain(REVIEW_COPY.criteria);
    for (const c of CUSTOMER_CRITERIA) expect(html, c.label).toContain(`>${c.label}</span>`);
    // The customer's four, never the contractor's: the stars of the whole and five of each criterion.
    for (const c of CONTRACTOR_CRITERIA) expect(html, c.label).not.toContain(c.label);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(5 + 5 * 4);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain(REVIEW_COPY.sworn);
    expect(html).toContain("يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.");
    expect(html).toContain('placeholder="كيف كان التواصل والالتزام بالدفعات؟"');
  });
});

describe("what the chat's box sends to the room", () => {
  it("the stars, the words trimmed and the customer's four by name; a score tapped again is cleared; never the contractor's", () => {
    const box = mountChatBox();
    box.press("4");
    box.press("الالتزام بالدفعات: 5 من ٥");
    box.press("سرعة التجاوب: 3 من ٥");
    box.press("الالتزام بالاتفاق: 2 من ٥");
    box.press("الالتزام بالاتفاق: 2 من ٥");
    box.type("  تعامل راقٍ  ");
    box.swear();
    box.tap();
    expect(box.sent).toEqual([[4, "تعامل راقٍ", { paymentCommitment: 5, responsiveness: 3 }]]);
    const allowed = CUSTOMER_CRITERIA.map((c) => c.key as string);
    expect(Object.keys(box.sent[0][2]).every((k) => allowed.includes(k))).toBe(true);
  });

  it("no score chosen: an empty set, the stars and the words as they were", () => {
    const box = mountChatBox();
    box.press("5");
    box.swear();
    box.tap();
    expect(box.sent).toEqual([[5, "", {}]]);
  });

  it("while a send is out the room's wait holds the box: a tap sends nothing", () => {
    const box = mountChatBox({ view: { sending: true } });
    box.swear();
    box.tap();
    expect(box.sent).toEqual([]);
  });
});

describe("a tap that sends nothing says why over the button, in the chat's box too", () => {
  it("no star: «اختر عدد النجوم أولًا», over the button; the button is not grey; a star clears it", () => {
    const box = mountChatBox();
    expect(box.draw()).toBeTruthy();
    box.tap();
    expect(box.lines()).toEqual(["اختر عدد النجوم أولًا"]);
    expect(box.order()).toEqual(["line", "button"]);
    expect(box.sent).toEqual([]);
    const submit = all(box.draw(), (e) => e.type === "button" && e.props.type === "submit")[0];
    expect(submit.props.disabled).toBe(false);
    box.press("4");
    expect(box.lines()).toEqual([]);
  });

  it("a star and no confirmation: «برجاء الموافقة على الإقرار», over the button; the confirmation clears it, then it goes", () => {
    const box = mountChatBox();
    box.press("4");
    box.tap();
    expect(box.lines()).toEqual(["برجاء الموافقة على الإقرار"]);
    expect(box.order()).toEqual(["line", "button"]);
    expect(box.sent).toEqual([]);
    box.swear();
    expect(box.lines()).toEqual([]);
    box.tap();
    expect(box.sent).toEqual([[4, "", {}]]);
  });

  it("a failure worth another try (the room's `boxSaid`) is the box's one line over the button; a refused tap says its own instead", () => {
    const failed = "تعذر إضافة التقييم، حاول مرة أخرى";
    const box = mountChatBox({ view: { boxSaid: failed } });
    expect(box.lines()).toEqual([failed]);
    expect(box.order()).toEqual(["line", "button"]);
    box.tap();
    expect(box.lines()).toEqual(["اختر عدد النجوم أولًا"]);
    // Drawn once: not again under the form (the old box's own paragraph).
    hooks.states = [];
    const html = renderToStaticMarkup(createElement(() => { hooks.i = 0; return chatBox(CONTRACTOR, { view: { boxSaid: failed } }).tree as never; }));
    expect(html.split(failed)).toHaveLength(2);
  });
});

describe("the customer's side of the chat is still the contractor's own box, and sends only the contractor's four", () => {
  const handed = () => {
    const [form] = all(chatBox(CUSTOMER).tree, (e) => (e.type as { name?: string }).name === "ReviewFormLiveLoader");
    return form.props;
  };

  it("the chat draws the contractor page's form on this project, and no «قيّم العميل» box", () => {
    const { tree } = chatBox(CUSTOMER);
    expect(all(tree, (e) => e.type === CustomerRatingBox)).toHaveLength(0);
    expect(handed()).toMatchObject({ subject: { from: "api", account: "acc-b" }, subjectName: "سلطان", projectId: "req-1" });
  });

  it("that form asks the contractor's four, never the customer's, and files only those by name", async () => {
    hooks.states = [];
    const props = handed();
    const draw = () => { hooks.i = 0; return (ReviewFormLive as unknown as Fn)(props) as unknown; };
    const words = text(draw());
    for (const mine of CONTRACTOR_CRITERIA) expect(words, mine.label).toContain(mine.label);
    for (const theirs of CUSTOMER_CRITERIA) expect(words, theirs.label).not.toContain(theirs.label);
    const press = (label: string) => (all(draw(), (e) => e.type === "button" && e.props["aria-label"] === label)[0].props.onClick as () => void)();
    press("5 من ٥");
    press("جودة التنفيذ: 5 من ٥");
    press("نظافة الموقع: 2 من ٥");
    press("مطابقة السعر للعرض: 3 من ٥");
    (all(draw(), (e) => e.type === "input" && e.props.type === "checkbox")[0].props.onChange as (e: unknown) => void)({ target: { checked: true } });
    await (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    expect(engine.filed).toEqual([{ project: "req-1", rate: 5, body: "", criteria: { workmanship: 5, cleanliness: 2, priceAccuracy: 3 } }]);
    const allowed = CONTRACTOR_CRITERIA.map((c) => c.key as string);
    expect(Object.keys(engine.filed[0].criteria).every((k) => allowed.includes(k))).toBe(true);
  });
});
