// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — «قيّم العميل»'s box is the same shape as «قيّم هذا المقاول»'s (the app's 00a3833af; the owner, 22 Nov 2026,
// «14-fix it»): the stars, «تقييم تفصيلي (اختياري)» with the customer's four, «اكتب تجربتك (اختياري)», the note, the «أقر…»
// confirmation and «أرسل التقييم». A tap with no star, or with no confirmation, sends nothing and says which inside the box over the
// button; the button is never grey for want of a star. The scores go by the names F4 takes, the customer's four only. The box runs
// as a function, its state held by stand-ins for React's hooks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useId: () => "box",
}));

import { CustomerRatingBox } from "@/components/RateCustomerCard";
import { CUSTOMER_CRITERIA, CONTRACTOR_CRITERIA, RATING_FINAL, RATING_HINT_FOR_CONTRACTOR, REVIEW_COPY } from "@/lib/models/reviewCompose";

// The words the box owns now (the finished plan's card holds none of them: fixH): the words' label and «أرسل التقييم» are the one
// box's REVIEW_COPY, the hint and the note are reviewCompose's own.
const RATING_BODY_LABEL = REVIEW_COPY.bodyLabel;
const RATING_SEND = REVIEW_COPY.send;

const ROOT = join(__dirname, "..", "..", "..", "..");
const widgets = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/reviews/review_widgets.dart"), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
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

/** The box mounted once, with the sends it was asked to make, and a hand for each control. */
function mount(props: { busy?: boolean; error?: string | null } = {}) {
  hooks.states = [];
  const sent: Array<[number, string, Record<string, number>]> = [];
  const draw = () => {
    hooks.i = 0;
    return CustomerRatingBox({ busy: false, error: null, ...props, onRate: (s, b, c) => { sent.push([s, b, { ...c }]); } }) as unknown;
  };
  const star = (n: number) => (all(draw(), (e) => e.type === "button" && e.props["aria-label"] === `${n}`)[0].props.onClick as () => void)();
  const criterion = (label: string, n: number) =>
    (all(draw(), (e) => e.type === "button" && e.props["aria-label"] === `${label}: ${n} من ٥`)[0].props.onClick as () => void)();
  const swear = (yes = true) =>
    (all(draw(), (e) => e.type === "input" && e.props.type === "checkbox")[0].props.onChange as (e: unknown) => void)({ target: { checked: yes } });
  const type = (body: string) => (all(draw(), (e) => e.type === "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value: body } });
  const tap = () => (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => void)({ preventDefault: () => {} });
  const hint = () => all(draw(), (e) => e.props.role === "alert").map(text);
  const button = () => all(draw(), (e) => e.type === "button" && e.props.type === "submit")[0];
  return { draw, star, criterion, swear, type, tap, hint, button, sent };
}

beforeEach(() => { hooks.states = []; hooks.i = 0; });

describe("the words and the shape are the app's", () => {
  it("each word is review_widgets.dart's constant", () => {
    expect(widgets).toContain(`const String kReviewCriteriaLabel = '${REVIEW_COPY.criteria}';`);
    expect(widgets).toContain(`const String kReviewWordsLabel = '${RATING_BODY_LABEL}';`);
    expect(widgets).toContain(`const String kReviewPledge = '${REVIEW_COPY.sworn}';`);
    expect(widgets).toContain(`const String kReviewNeedsStars = '${REVIEW_COPY.noStars}';`);
    expect(widgets).toContain(`const String kReviewNeedsPledge = '${REVIEW_COPY.notSworn}';`);
    expect(widgets).toContain(`const String kRateCustomerHint = '${RATING_HINT_FOR_CONTRACTOR}';`);
    expect(widgets).toContain(`const String kRateCustomerNote = '${RATING_FINAL}';`);
    expect(widgets).toContain(`const String kRateCustomerSend = '${RATING_SEND}';`);
  });

  it("the sheet's order: the stars, the criteria's label and the customer's four, the words' label, the field, the note, the confirmation, the button", () => {
    const html = renderToStaticMarkup(createElement(CustomerRatingBox, { busy: false, error: null, onRate: () => {} }));
    const at = [
      html.indexOf('aria-label="5"'), html.indexOf(REVIEW_COPY.criteria), ...CUSTOMER_CRITERIA.map((c) => html.indexOf(`>${c.label}</span>`)),
      html.indexOf(RATING_BODY_LABEL), html.indexOf("<textarea"), html.indexOf(RATING_FINAL), html.indexOf(REVIEW_COPY.sworn), html.indexOf('type="submit"'),
    ];
    expect(at.every((n) => n > 0), JSON.stringify(at)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(html).toContain(`placeholder="${RATING_HINT_FOR_CONTRACTOR}"`);
    expect(html).toContain('type="checkbox"');
    // The customer's four, never the contractor's.
    for (const c of CONTRACTOR_CRITERIA) expect(html, c.label).not.toContain(c.label);
    // Five stars of the whole, and five of each criterion.
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(5 + 5 * 4);
  });

  it("the button is not grey until a star: idle it is on, and off only while a send is out", () => {
    expect(mount().button().props.disabled).toBe(false);
    const out = mount({ busy: true });
    expect(out.button().props.disabled).toBe(true);
    expect(out.button().props["aria-busy"]).toBe(true);
  });
});

describe("a tap that sends nothing says why, inside the box over the button", () => {
  it("no star: «اختر عدد النجوم أولًا»; a star clears it", () => {
    const box = mount();
    box.tap();
    expect(box.hint()).toEqual(["اختر عدد النجوم أولًا"]);
    expect(box.sent).toEqual([]);
    box.star(4);
    expect(box.hint()).toEqual([]);
  });

  it("a star and no confirmation: «برجاء الموافقة على الإقرار»; the confirmation clears it; then it goes", () => {
    const box = mount();
    box.star(4);
    box.tap();
    expect(box.hint()).toEqual(["برجاء الموافقة على الإقرار"]);
    expect(box.sent).toEqual([]);
    box.swear();
    expect(box.hint()).toEqual([]);
    box.tap();
    expect(box.sent).toEqual([[4, "", {}]]);
    expect(box.hint()).toEqual([]);
  });

  it("the stars come first: neither given says the star, and the confirmation alone still says the star", () => {
    const box = mount();
    box.swear();
    box.tap();
    expect(box.hint()).toEqual(["اختر عدد النجوم أولًا"]);
    expect(box.sent).toEqual([]);
  });

  it("the line is drawn above the button, as the app draws it", () => {
    const box = mount();
    box.tap();
    const order = all(box.draw(), (e) => e.props.role === "alert" || (e.type === "button" && e.props.type === "submit"))
      .map((e) => (e.props.role === "alert" ? "hint" : "button"));
    expect(order).toEqual(["hint", "button"]);
    expect(all(box.draw(), (e) => e.props["data-rating-box-hint"] !== undefined)).toHaveLength(1);
  });

  it("a failure of the last try is the box's line too, and a tap with a hint shows the hint instead", () => {
    const box = mount({ error: "تعذر إضافة التقييم، حاول مرة أخرى" });
    expect(box.hint()).toEqual(["تعذر إضافة التقييم، حاول مرة أخرى"]);
    box.tap();
    expect(box.hint()).toEqual(["اختر عدد النجوم أولًا"]);
  });
});

describe("what the box sends", () => {
  it("the stars, the words trimmed, and the scores chosen by the names F4 takes: the customer's four; a score tapped again is cleared", () => {
    const box = mount();
    box.star(4);
    box.criterion("الالتزام بالدفعات", 5);
    box.criterion("سرعة التجاوب", 3);
    box.criterion("الالتزام بالاتفاق", 2);
    box.criterion("الالتزام بالاتفاق", 2);
    box.type("  تعامل راقٍ  ");
    box.swear();
    box.tap();
    expect(box.sent).toEqual([[4, "تعامل راقٍ", { paymentCommitment: 5, responsiveness: 3 }]]);
    expect(Object.keys(box.sent[0][2]).every((k) => CUSTOMER_CRITERIA.some((c) => c.key === k))).toBe(true);
  });

  it("a send while one is out sends nothing", () => {
    const box = mount({ busy: true });
    box.swear();
    box.tap();
    expect(box.sent).toEqual([]);
  });

  it("the words past 400 code points are refused in the box, by the app's sentence", () => {
    const box = mount();
    box.star(5);
    box.swear();
    box.type("😀".repeat(401));
    box.tap();
    expect(box.hint()).toEqual(["التقييم أطول من 400 حرف"]);
    expect(widgets).toContain("String reviewTooLong() => 'التقييم أطول من $kMaxReviewBodyChars حرف';");
    expect(box.sent).toEqual([]);
  });
});
