// منصة مقاولون — the contractor's quote sheet asks once before an offer whose cost lines do not add up to its price goes
// (phone's batch B6): «مجموع البنود لا يساوي المبلغ المعلن», «إرسال كما هو» files it, «تعديل» files nothing. One rule
// for the red line and the question, the app's breakdownDisagrees, and the words held to quote_form.dart. The sheet
// (components/quote/QuoteSheet.tsx, opened by «تعديل عرضك» since 243870b0 moved the quote off the project page) runs as
// a function, its state held by stand-ins for React's hooks, so a press is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  BREAKDOWN_EDIT,
  BREAKDOWN_MISMATCH_TITLE,
  BREAKDOWN_SEND_ANYWAY,
  breakdownDisagrees,
  breakdownMismatchText,
} from "@/lib/models/offerBreakdown";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = { current: initial };
    return hooks.states[k];
  },
}));

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
const named = (tree: unknown, name: string) => all(tree, (e) => (e.type as { name?: string })?.name === name);

const QUOTE = (extra: Record<string, unknown> = {}) => ({
  apiId: "q1", contractorPhone: "", contractorName: "", contractorImageUrl: "", message: "نستطيع البدء خلال أسبوع", date: "",
  status: "pending", price: 950000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 0,
  costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, negotiation: "none", rounds: [], proposedStages: [],
  visitAt: "", visitStatus: "none", visitProposedBy: "", visitProposedByMe: false, ...extra,
});
const focused: string[] = [];
const sent: unknown[] = [];

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); focused.length = 0; sent.length = 0;
  vi.stubGlobal("document", { cookie: "", getElementById: (id: string) => ({ focus: () => focused.push(id) }) });
  vi.stubGlobal("window", { confirm: () => { throw new Error("the browser's confirm box was asked"); } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** The sheet, open on an offer whose own lines are the given amounts under a typed total (as «تعديل عرضك» opens it). */
async function form(lines: { labour?: number; materials?: number }, price = 950000) {
  const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
  const { initialValues } = await import("@/components/quote/quoteSheetModel");
  const { applicationFromJson } = await import("@/lib/models/application");
  const priceLines = [["المصنعية", lines.labour], ["المواد", lines.materials]].filter(([, n]) => n).map(([label, amount]) => ({ label, amount }));
  const mine = applicationFromJson({ ...QUOTE({ price }), priceMode: "total", priceLines });
  const props = {
    editing: true, mine, initial: initialValues(mine, ""), context: { today: "2026-11-23", lockLine: null, wasDays: 0 },
    send: async (d: unknown) => { sent.push(d); return { ok: true }; }, onSent: () => {}, onClose: () => {},
  };
  const draw = () => { hooks.i = 0; hooks.e = 0; return QuoteSheetBody(props as never); };
  return draw;
}
const submit = (tree: unknown) => (named(tree, "SendButton")[0].props.onPress as () => Promise<void>)();
const button = (tree: unknown, words: string) => all(tree, (e) => e.type === "button" && text(e.props.children) === words)[0];
const question = (tree: unknown) => all(tree, (e) => e.props.role === "alertdialog")[0];
/** An amount box by its field: «total», «line-0», «line-1». */
const amountBox = (tree: unknown, field: string) => named(tree, "AmountBox").find((e) => e.props.field === field)!;
/** The lines' sum under them, in «سعر إجمالي» (`مجموع البنود …`), or undefined. */
const sumLine = (tree: unknown) => named(tree, "Caption").find((e) => text(e.props.children).startsWith("مجموع البنود"));
const type = (el: El, value: string) => (el.props.onChange as (v: string) => void)(value);

describe("the words and the rule are the app's", () => {
  it("held to quote_form.dart", () => {
    const q = dart("ui/widgets/quotes/quote_form.dart");
    expect(q).toContain("bool breakdownDisagrees(num parts, num stated) => parts > 0 && stated > 0 && (parts - stated).abs() > 1;");
    expect(q).toContain(`const String kBreakdownMismatchTitle = '${BREAKDOWN_MISMATCH_TITLE}';`);
    expect(q).toContain(`const String kBreakdownSendAnyway = '${BREAKDOWN_SEND_ANYWAY}';`);
    expect(q).toContain(`const String kBreakdownEdit = '${BREAKDOWN_EDIT}';`);
    expect(q).toContain("'مجموع البنود ${formatAmount(parts)} ريال، والمبلغ المعلن ${formatAmount(stated)} ريال. سيرى العميل هذا الفرق في عرضك.';");
    // The lines' sum under them in «سعر إجمالي» (945127ae0: no red line any more), and the question asked in _submit.
    expect(q).toContain("if (!parts && v.linesTotal > 0)\n          _caption('مجموع البنود ${formatRiyals(v.linesTotal)}'),");
    // formatAmount: rounded to whole riyals, «,» every three digits.
    const amounts = dart("ui/widgets/project_plan/plan_widgets.dart");
    expect(amounts).toContain("final int rounded = amount.round();");
    expect(amounts).toContain("if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');");
    // The app asks before it sends, and «تعديل» sends nothing.
    expect(q).toMatch(/if \(v\.mode == QuotePriceMode\.total && breakdownDisagrees\(v\.linesTotal, v\.total\)\) \{\s+final bool send = await showConfirmDialog\(/);
    expect(q).toContain("if (!send || !mounted) return;");
  });

  it("written out: the title, the answers, the body with the numbers as the app's formatAmount writes them", () => {
    expect([BREAKDOWN_MISMATCH_TITLE, BREAKDOWN_SEND_ANYWAY, BREAKDOWN_EDIT]).toEqual([
      "مجموع البنود لا يساوي المبلغ المعلن", "إرسال كما هو", "تعديل",
    ]);
    expect(breakdownMismatchText(910000, 950000)).toBe(
      "مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال. سيرى العميل هذا الفرق في عرضك.",
    );
    expect(breakdownMismatchText(1500.6, 1000.4)).toBe("مجموع البنود 1,501 ريال، والمبلغ المعلن 1,000 ريال. سيرى العميل هذا الفرق في عرضك.");
    expect(breakdownMismatchText(1234567, 999)).toBe("مجموع البنود 1,234,567 ريال، والمبلغ المعلن 999 ريال. سيرى العميل هذا الفرق في عرضك.");
  });

  it("disagree: both above zero and more than a riyal apart", () => {
    expect(breakdownDisagrees(910000, 950000)).toBe(true);
    expect(breakdownDisagrees(952, 950)).toBe(true);
    expect(breakdownDisagrees(951, 950)).toBe(false);
    expect(breakdownDisagrees(949, 950)).toBe(false);
    expect(breakdownDisagrees(950, 950)).toBe(false);
    expect(breakdownDisagrees(0, 950)).toBe(false);
    expect(breakdownDisagrees(910000, 0)).toBe(false);
  });
});

describe("the sheet asks before lines that do not add up go", () => {
  it("«إرسال العرض» asks, in the app's words, and nothing is sent; the browser's confirm box is not used", async () => {
    const draw = await form({ labour: 600000, materials: 310000 });
    expect(question(draw())).toBeUndefined();
    await submit(draw());
    expect(sent).toEqual([]);
    const q = question(draw());
    expect(q).toBeDefined();
    expect(all(q, (e) => e.props.id === "offer-breakdown-title").map((e) => text(e.props.children))).toEqual([BREAKDOWN_MISMATCH_TITLE]);
    expect(all(q, (e) => e.props.id === "offer-breakdown-body").map((e) => text(e.props.children))).toEqual([
      "مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال. سيرى العميل هذا الفرق في عرضك.",
    ]);
    expect(q.props["aria-labelledby"]).toBe("offer-breakdown-title");
    expect(q.props["aria-describedby"]).toBe("offer-breakdown-body");
    // In place of the send, «تعديل» focused on arrival.
    expect(named(draw(), "SendButton")).toEqual([]);
    expect(all(q, (e) => e.type === "button").map((e) => [text(e.props.children), Boolean(e.props.autoFocus)])).toEqual([
      [BREAKDOWN_SEND_ANYWAY, false], [BREAKDOWN_EDIT, true],
    ]);
  });

  it("«إرسال كما هو» sends the offer as written, once", async () => {
    const draw = await form({ labour: 600000, materials: 310000 });
    await submit(draw());
    await (button(question(draw()), BREAKDOWN_SEND_ANYWAY).props.onClick as () => Promise<void>)();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ price: 950000, priceMode: "total", priceLines: [{ label: "المصنعية", amount: 600000 }, { label: "المواد", amount: 310000 }] });
    expect(question(draw())).toBeUndefined();
    expect(named(draw(), "SendButton")[0].props.phase).toBe("sent");
  });

  it("«تعديل» sends nothing, puts the question away and the price in hand; Escape is «تعديل»", async () => {
    const draw = await form({ labour: 600000, materials: 310000 });
    await submit(draw());
    (button(question(draw()), BREAKDOWN_EDIT).props.onClick as () => void)();
    expect(sent).toEqual([]);
    expect(question(draw())).toBeUndefined();
    expect(focused).toEqual(["quote-total"]);
    expect(named(draw(), "SendButton")).toHaveLength(1);
    await submit(draw());
    (question(draw()).props.onKeyDown as (e: unknown) => void)({ key: "Escape", stopPropagation: () => {} });
    expect(question(draw())).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("lines that add up go without a question; so do no lines, and no price", async () => {
    let draw = await form({ labour: 600000, materials: 350000 });
    await submit(draw());
    expect(question(draw())).toBeUndefined();
    expect(sent).toHaveLength(1);
    // No price with lines is refused (total_required) rather than asked: «سعر بالبنود» is the way to send the lines alone.
    for (const [lines, price] of [[{ labour: 949999 }, 950000], [{}, 950000]] as const) {
      hooks.states = []; hooks.effects.clear(); sent.length = 0;
      draw = await form(lines, price);
      await submit(draw());
      expect(question(draw())).toBeUndefined();
      expect(sent).toHaveLength(1);
    }
  });

  it("the question stands for the numbers it asked about: a line changed puts it away, and the next press asks again", async () => {
    const draw = await form({ labour: 600000, materials: 310000 });
    await submit(draw());
    expect(question(draw())).toBeDefined();
    // The new sheet never fills a typed total from the lines: the line brought to agree puts the question away.
    type(amountBox(draw(), "line-1"), "350,000");
    expect(question(draw())).toBeUndefined();
    await submit(draw());
    expect(question(draw())).toBeUndefined();
    expect(sent).toHaveLength(1);
    hooks.states = []; hooks.effects.clear(); sent.length = 0;
    const again = await form({ labour: 600000, materials: 310000 });
    await submit(again());
    type(amountBox(again(), "line-1"), "300,000");
    expect(question(again())).toBeUndefined();
    await submit(again());
    expect(text(all(question(again()), (e) => e.props.id === "offer-breakdown-body")[0].props.children)).toContain("مجموع البنود 900,000 ريال");
    expect(sent).toEqual([]);
  });

  it("the lines' sum under them is said in «سعر إجمالي», and the question weighs it against the typed total", async () => {
    const draw = await form({ labour: 951 }, 950);
    expect(text(sumLine(draw())!.props.children)).toBe("مجموع البنود 951 ريال");
    await submit(draw());
    expect(question(draw())).toBeUndefined();
    hooks.states = []; hooks.effects.clear(); sent.length = 0;
    const off = await form({ labour: 952 }, 950);
    expect(text(sumLine(off())!.props.children)).toBe("مجموع البنود 952 ريال");
    await submit(off());
    expect(question(off())).toBeDefined();
    // «سعر بالبنود» is its lines' sum: nothing to ask, and no sum line under them.
    (named(off(), "ChoiceRow")[0].props.onPick as (m: string) => void)("parts");
    expect(sumLine(off())).toBeUndefined();
    await submit(off());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ price: 952, priceMode: "parts" });
  });
});
