// منصة مقاولون — the contractor's quote sheet (components/quote/QuoteSheet.tsx) as the app's QuoteFormSheet behaves: its
// five sections in order with no tax and no validity asked, the total and the days filled from the lines and the
// milestones, the send's morph (label → spinner → ✓ «تم إرسال عرضك», held 1.3 s, then closed), a refusal opening it back
// up in the API's sentence, the question before lines that do not add up; «عرضي على هذا المشروع»'s «تعديل عرضك»
// (EditMyOffer) reading the quote and filing D13; the frame's Tab trap. The components run as functions, their state
// held by stand-ins for React's hooks, so a press is the handler the browser calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuoteFields } from "@/components/quote/quoteSheetModel";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
const engine = vi.hoisted(() => ({ opened: null as unknown, filed: null as unknown, open: vi.fn(), file: vi.fn() }));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => engine }));
vi.mock("@/lib/prefs", () => ({ readBidDefaults: () => ({ message: "رسالتي الافتراضية للعملاء", validDays: 7, materials: "excluded" }) }));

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
const settle = () => new Promise((r) => setTimeout(r, 0));

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const QUOTE = (extra: Record<string, unknown> = {}) => ({
  apiId: "q1", contractorPhone: "", contractorName: "", contractorImageUrl: "", message: "نستطيع البدء خلال أسبوع", date: "",
  status: "pending", price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 15,
  costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, negotiation: "none", rounds: [], proposedStages: [],
  visitAt: "", visitStatus: "none", visitProposedBy: "", projectSummary: "", projectLocation: "", customerName: "", ...extra,
});

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); router.refresh.mockClear();
  engine.opened = { me: "", existing: null }; engine.filed = { ok: true, isNew: true, quote: QUOTE() };
  engine.open.mockReset().mockImplementation(async () => engine.opened);
  engine.file.mockReset().mockImplementation(async () => engine.filed);
  vi.stubGlobal("document", { cookie: "", getElementById: (id: string) => ({ focus: () => focused.push(id) }) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });
const focused: string[] = [];

/** The sheet's body, run as a function over its own state; `send` answers as the test says. */
async function sheet(opts: { mine?: unknown; initial?: Record<string, unknown>; editing?: boolean } = {}) {
  const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
  const { fieldsFor } = await import("@/components/quote/quoteSheetModel");
  const calls = { send: [] as unknown[], sent: 0, closed: 0 };
  const answers: Array<(v: unknown) => void> = [];
  const initial = { ...fieldsFor((opts.mine ?? null) as never, { message: "", materials: "unspecified" }), ...(opts.initial ?? {}) };
  const props = {
    editing: opts.editing ?? false, mine: (opts.mine ?? null) as never, initial: initial as never,
    send: (d: unknown) => { calls.send.push(d); return new Promise((r) => answers.push(r)); },
    onSent: () => { calls.sent += 1; }, onClose: () => { calls.closed += 1; },
  };
  const draw = () => { hooks.i = 0; hooks.e = 0; return QuoteSheetBody(props as never); };
  return { draw, calls, answer: (v: unknown) => answers.shift()!(v) };
}
const box = (tree: unknown, hint: string) => named(tree, "NumberBox").find((e) => e.props.hint === hint)!;
const type = (el: El, value: string) => (el.props.onChange as (v: string) => void)(value);
const choice = (tree: unknown, name: string) => named(tree, "ChoiceRow").find((e) => e.props.name === name)!;
const sum = (tree: unknown, name: string) => named(tree, "LockedSum").find((e) => e.props.name === name);
const sendButton = (tree: unknown) => named(tree, "SendButton")[0];
const press = (tree: unknown) => (sendButton(tree).props.onPress as () => Promise<void>)();
const buttonByText = (tree: unknown, words: string) => all(tree, (e) => e.type === "button" && text(e.props.children).includes(words))[0];
const WORDS = "نستطيع البدء خلال أسبوع";

describe("the sheet is the app's QuoteFormSheet", () => {
  it("its title, its five sections in order, and no tax or validity anywhere", async () => {
    const { draw } = await sheet();
    const tree = draw();
    expect(text(named(tree, "SheetHeader").map((h) => h.props.editing ? "edit" : "new"))).toBe("new");
    expect(named(tree, "Section").map((s) => s.props.title)).toEqual(["السعر والمدة", "شروط السعر", "تفصيل التكلفة (اختياري)", "طريقة العرض", "رسالتك للعميل"]);
    expect(named(tree, "Section")[2].props.note).toBe("العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه");
    expect(named(tree, "NumberBox").map((b) => b.props.hint)).toEqual([
      "اتركه فارغًا إذا كان السعر بعد المعاينة", "اختياري", "المصنعية", "المواد", "المعدات", "أخرى (نقل، تصاريح)", "اكتب سعر المشروع كاملًا",
    ]);
    expect(choice(tree, "materials").props.options).toEqual(["unspecified", "included", "excluded"]);
    expect(choice(tree, "shape").props.options).toEqual([false, true]);
    const everything = JSON.stringify(tree) + text(tree);
    for (const gone of ["الضريبة", "ضريبة", "سريان", "ساري", "صالح", "offer-valid", "offer-vat"]) expect(everything, gone).not.toContain(gone);
    const { SheetHeader } = { SheetHeader: named(tree, "SheetHeader")[0].type as (p: unknown) => unknown };
    expect(text(SheetHeader({ editing: true, onClose: () => {} }))).toContain("تعديل عرضك");
    expect(text(SheetHeader({ editing: false, onClose: () => {} }))).toContain("تقديم عرض سعر");
    expect(text(SheetHeader({ editing: false, onClose: () => {} }))).toContain("العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.");
  });

  it("a cost line typed fills the total, and «سعر المشروع كاملًا» is the same number", async () => {
    const { draw } = await sheet();
    type(box(draw(), "المصنعية"), "600000");
    type(box(draw(), "المواد"), "310000");
    expect(box(draw(), "اتركه فارغًا إذا كان السعر بعد المعاينة").props.value).toBe("910000");
    expect(box(draw(), "اكتب سعر المشروع كاملًا").props.value).toBe("910000");
    type(box(draw(), "اكتب سعر المشروع كاملًا"), "950000");
    expect(box(draw(), "اتركه فارغًا إذا كان السعر بعد المعاينة").props.value).toBe("950000");
    const red = all(draw(), (e) => e.props["data-breakdown"] !== undefined)[0];
    expect([red.props["data-breakdown"], text(red.props.children)]).toEqual(["disagrees", "مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال"]);
  });

  it("with milestones the total and «مدة التنفيذ» are their sums, locked, counting as milestones are added, edited and removed", async () => {
    const { draw } = await sheet({ initial: { price: "40000", duration: "20" } });
    (choice(draw(), "shape").props.onPick as (o: boolean) => void)(true);
    expect([sum(draw(), "total")?.props.value, sum(draw(), "days")?.props.value]).toEqual([40000, 20]);
    expect(named(draw(), "NumberBox").map((b) => b.props.hint)).toEqual(["المصنعية", "المواد", "المعدات", "أخرى (نقل، تصاريح)"]);
    (buttonByText(draw(), "أضف مرحلة").props.onClick as () => void)();
    const stage = (key: string) => all(draw(), (e) => e.props["data-stage"] === key)[0];
    (stage("amount-1").props.onChange as (e: unknown) => void)({ target: { value: "5000" } });
    (stage("durationDays-1").props.onChange as (e: unknown) => void)({ target: { value: "4" } });
    expect([sum(draw(), "total")?.props.value, sum(draw(), "days")?.props.value]).toEqual([45000, 24]);
    expect(text(all(draw(), (e) => e.props["data-stages-line"] !== undefined)[0].props.children)).toBe("المجموع 45,000 ريال · 24 يوم");
    expect(all(draw(), (e) => e.type === "span" && /^المرحلة \d$/.test(text(e.props.children))).map((e) => text(e.props.children))).toEqual(["المرحلة 1", "المرحلة 2"]);
    (all(draw(), (e) => e.props["aria-label"] === "حذف")[0].props.onClick as () => void)();
    expect([sum(draw(), "total")?.props.value, sum(draw(), "days")?.props.value]).toEqual([5000, 4]);
    expect(sum(draw(), "total")?.props).toMatchObject({ empty: "يظهر هنا مجموع أسعار المراحل", caption: "يُحسب تلقائيًا من مجموع أسعار المراحل" });
    expect(sum(draw(), "days")?.props).toMatchObject({ empty: "يظهر هنا مجموع أيام المراحل", caption: "يُحسب تلقائيًا من مجموع أيام المراحل" });
    // Back to a lump sum keeps the sums.
    (choice(draw(), "shape").props.onPick as (o: boolean) => void)(false);
    expect(box(draw(), "اتركه فارغًا إذا كان السعر بعد المعاينة").props.value).toBe("5000");
    expect(box(draw(), "اختياري").props.value).toBe("4");
  });
});

describe("«إرسال العرض»", () => {
  it("label → spinner → ✓: sending, then sent with «تم إرسال عرضك» held 1.3 s, the page read again, then closed", async () => {
    vi.useFakeTimers();
    const { draw, calls, answer } = await sheet({ initial: { message: WORDS, price: "12500" } });
    expect(sendButton(draw()).props.phase).toBe("idle");
    const going = press(draw());
    expect(sendButton(draw()).props.phase).toBe("sending");
    expect(calls.send).toEqual([expect.objectContaining({ message: WORDS, price: 12500, validDays: 0, vat: "unspecified" })]);
    // Nothing takes a keystroke while it goes.
    expect(box(draw(), "المصنعية").props.disabled).toBe(true);
    answer({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(sendButton(draw()).props.phase).toBe("sent");
    expect(calls.sent).toBe(1);
    await vi.advanceTimersByTimeAsync(1299);
    expect(calls.closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await going;
    expect(calls.closed).toBe(1);
    // A second press while it is round sends nothing more.
    await press(draw());
    expect(calls.send).toHaveLength(1);
  });

  it("a refusal opens the button back up with the API's sentence; nothing is said sent", async () => {
    const { draw, calls, answer } = await sheet({ initial: { message: WORDS, price: "12500" } });
    const going = press(draw());
    answer({ ok: false, message: "تم الاتفاق على السعر، ولا يمكن تغييره" });
    await going;
    expect(sendButton(draw()).props.phase).toBe("idle");
    expect(all(draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["تم الاتفاق على السعر، ولا يمكن تغييره"]);
    expect([calls.sent, calls.closed]).toEqual([0, 0]);
  });

  it("a check refused before a byte, in the app's sentence: a short message, a milestone with no name", async () => {
    let s = await sheet({ initial: { message: "قصيرة", price: "12500" } });
    await press(s.draw());
    expect(all(s.draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["اكتب رسالة أوضح للعميل"]);
    hooks.states = [];
    s = await sheet({ initial: { message: WORDS, stages: [{ id: "p1", title: "  ", amount: 5000, durationDays: 3, note: "" }] } });
    await press(s.draw());
    expect(all(s.draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["اكتب اسمًا لكل مرحلة في عرضك"]);
    expect(s.calls.send).toEqual([]);
  });

  it("the morph's three faces: the label, the spinner, the ✓ with its words", async () => {
    const { SendButton } = await import("@/components/quote/SendButton");
    const onPress = vi.fn();
    const face = (phase: string) => SendButton({ phase, onPress } as never) as unknown;
    const btn = (t: unknown) => all(t, (e) => e.props["data-phase"] !== undefined)[0];
    const idle = btn(face("idle"));
    expect([idle.props.disabled, idle.props.onClick, text(idle.props.children)]).toEqual([false, onPress, "إرسال العرض"]);
    const sending = btn(face("sending"));
    expect([sending.props.disabled, sending.props["aria-busy"], sending.props.onClick, text(sending.props.children)]).toEqual([true, true, undefined, ""]);
    expect(all(sending, (e) => String(e.props.className ?? "").includes("animate-spin"))).toHaveLength(1);
    const sent = btn(face("sent"));
    expect([sent.props.disabled, sent.props["aria-label"]]).toEqual([true, "تم إرسال عرضك"]);
    expect(all(face("sent"), (e) => e.type !== undefined && text(e.props.children) === "تم إرسال عرضك").length).toBeGreaterThan(0);
    expect(text(face("idle"))).not.toContain("تم إرسال عرضك");
    // Round while it goes and once it went, full width otherwise.
    expect([idle, sending, sent].map((b) => String(b.props.className).includes("w-[52px]"))).toEqual([false, true, true]);
  });
});

describe("lines that do not add up are asked about first", () => {
  const disagreeing = { message: WORDS, labour: "600000", materialsCost: "310000", price: "950000" };
  it("asked in the app's words, the sections out of reach, nothing sent; «إرسال كما هو» sends it once", async () => {
    const { draw, calls } = await sheet({ initial: disagreeing });
    await press(draw());
    expect(calls.send).toEqual([]);
    const q = all(draw(), (e) => e.props.role === "alertdialog")[0];
    expect(text(all(q, (e) => e.props.id === "offer-breakdown-title")[0].props.children)).toContain("مجموع البنود لا يساوي المبلغ المعلن");
    expect(text(all(q, (e) => e.props.id === "offer-breakdown-body")[0].props.children)).toBe("مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال. سيرى العميل هذا الفرق في عرضك.");
    expect(all(q, (e) => e.type === "button").map((b) => [text(b.props.children), Boolean(b.props.autoFocus)])).toEqual([["إرسال كما هو", false], ["تعديل", true]]);
    expect(all(draw(), (e) => e.props.inert === true)).toHaveLength(1);
    expect(named(draw(), "SendButton")).toEqual([]);
    void (buttonByText(q, "إرسال كما هو").props.onClick as () => Promise<void>)();
    expect(calls.send).toEqual([expect.objectContaining({ price: 950000, costLabour: 600000, costMaterials: 310000 })]);
  });
  it("«تعديل» and Escape send nothing and put the price in hand", async () => {
    const { draw, calls } = await sheet({ initial: disagreeing });
    await press(draw());
    (buttonByText(draw(), "تعديل").props.onClick as () => void)();
    expect(all(draw(), (e) => e.props.role === "alertdialog")).toEqual([]);
    expect(focused.at(-1)).toBe("offer-price");
    await press(draw());
    const stop = vi.fn();
    (all(draw(), (e) => e.props.role === "alertdialog")[0].props.onKeyDown as (e: unknown) => void)({ key: "Escape", stopPropagation: stop });
    expect(stop).toHaveBeenCalled();
    expect(all(draw(), (e) => e.props.role === "alertdialog")).toEqual([]);
    expect(calls.send).toEqual([]);
  });
  it("lines that add up, no lines, no price: no question", async () => {
    for (const initial of [{ message: WORDS, labour: "949999", price: "950000" }, { message: WORDS, price: "950000" }, { message: WORDS, labour: "910000" }]) {
      hooks.states = [];
      const { draw, calls } = await sheet({ initial });
      void press(draw());
      expect(all(draw(), (e) => e.props.role === "alertdialog")).toEqual([]);
      expect(calls.send).toHaveLength(1);
    }
  });
});

describe("the sheet's frame", () => {
  it("waits on an edit's read with the sections' shapes; a failed read says so with «إعادة المحاولة», no form", async () => {
    const { QuoteSheet } = await import("@/components/quote/QuoteSheet");
    const base = { open: true, opening: 3, editing: true, mine: null, send: vi.fn(), onSent: vi.fn(), onClose: vi.fn() };
    const waiting = QuoteSheet({ ...base, initial: null } as never) as El;
    const body = all(waiting, (e) => (e.type as { name?: string })?.name === "QuoteSheetWaiting")[0];
    expect(body.props).toMatchObject({ editing: true, failed: false });
    const retry = vi.fn();
    const failed = (body.type as (p: unknown) => unknown)({ editing: true, failed: true, onRetry: retry, onClose: () => {} });
    expect(text(failed)).toContain("تعذر تحميل الطلبات، حاول مرة أخرى");
    (buttonByText(failed, "إعادة المحاولة").props.onClick as () => void)();
    expect(retry).toHaveBeenCalled();
    expect(named(failed, "NumberBox")).toEqual([]);
    const ready = QuoteSheet({ ...base, initial: { message: "" } } as never) as El;
    const sheetBody = all(ready, (e) => (e.type as { name?: string })?.name === "QuoteSheetBody")[0] as El & { key: string };
    expect(sheetBody.key).toBe("3");
    expect(ready.props).toMatchObject({ open: true, labelledBy: "quote-sheet-title" });
  });
  it("Tab stays inside: past the last control to the first, and back", async () => {
    const { trapTab } = await import("@/components/quote/SheetFrame");
    const focus = vi.fn();
    const first = { focus: () => focus("first"), hasAttribute: () => false };
    const last = { focus: () => focus("last"), hasAttribute: () => false };
    const panel = { querySelectorAll: () => [first, { hasAttribute: () => false }, last], focus: () => focus("panel") } as never;
    const key = (shiftKey: boolean) => ({ key: "Tab", shiftKey, preventDefault: vi.fn() });
    const fwd = key(false);
    trapTab(fwd, panel, last as never);
    expect([fwd.preventDefault.mock.calls.length, focus.mock.calls.at(-1)?.[0]]).toEqual([1, "first"]);
    const back = key(true);
    trapTab(back, panel, first as never);
    expect(focus.mock.calls.at(-1)?.[0]).toBe("last");
    const middle = key(false);
    trapTab(middle, panel, {} as never);
    expect(middle.preventDefault).not.toHaveBeenCalled();
  });
});

describe("«تعديل عرضك» on «عرضي على هذا المشروع» (EditMyOffer)", () => {
  async function edit(filed: boolean) {
    const { EditMyOffer } = await import("@/components/quote/EditMyOffer");
    const draw = () => { hooks.i = 0; hooks.e = 0; return EditMyOffer({ requestId: P, filed }); };
    return draw;
  }
  const theSheet = (tree: unknown) => named(tree, "QuoteSheet")[0];
  it("the app's _editBar words: «تعديل عرضك» over a filed quote, «تقديم عرض سعر» before one", async () => {
    expect(text(all((await edit(true))(), (e) => e.props.className !== undefined && String(e.props.className).includes("btn-primary"))[0].props.children)).toBe("تعديل عرضك");
    hooks.states = [];
    expect(text(all((await edit(false))(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.children)).toBe("تقديم عرض سعر");
  });
  it("pressed: the quote read by the project's id, the sheet opened on it, D13 filed with no validity and the stored VAT, the page read again", async () => {
    engine.opened = { me: "", existing: QUOTE({ costLabour: 9000 }) };
    const draw = await edit(true);
    expect(theSheet(draw()).props).toMatchObject({ open: false });
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    expect(theSheet(draw()).props).toMatchObject({ open: true, editing: true, initial: null, opening: 1 });
    await settle(); await settle();
    expect(engine.open.mock.calls[0][0]).toEqual({ customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" });
    expect(theSheet(draw()).props.initial).toMatchObject({ message: "نستطيع البدء خلال أسبوع", price: "15000", duration: "10", labour: "9000", materials: "included" });
    const { checkQuote } = await import("@/components/quote/quoteSheetModel");
    const c = checkQuote({ ...(theSheet(draw()).props.initial as QuoteFields), price: "12500" }, theSheet(draw()).props.mine as never);
    if (!c.ok) throw new Error(c.problem);
    expect(await (theSheet(draw()).props.send as (d: unknown) => Promise<unknown>)(c.draft)).toEqual({ ok: true });
    const [project, me, draft, mine] = engine.file.mock.calls[0];
    expect([project.id, me, (mine as { apiId: string }).apiId]).toEqual([P, "", "q1"]);
    expect(draft).toMatchObject({ message: "نستطيع البدء خلال أسبوع", price: 12500, durationDays: 10, validDays: 0, materials: "included", vat: "excluded", costLabour: 9000, proposedStages: [] });
    (theSheet(draw()).props.onSent as () => void)();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // «تم إرسال عرضك للعميل» once the sheet is closed, not over it.
    expect(named(draw(), "SentNote")).toEqual([]);
    (theSheet(draw()).props.onClose as () => void)();
    expect(named(draw(), "SentNote")).toHaveLength(1);
  });
  it("a refusal comes back in the engine's words; a filed quote the read did not bring back opens no form", async () => {
    engine.opened = { me: "", existing: QUOTE() };
    engine.filed = { ok: false, message: "قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله" };
    let draw = await edit(true);
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    await settle(); await settle();
    expect(await (theSheet(draw()).props.send as (d: unknown) => Promise<unknown>)({})).toEqual({ ok: false, message: "قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله" });
    hooks.states = []; hooks.effects.clear();
    engine.opened = { me: "", existing: null };
    draw = await edit(true);
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    await settle(); await settle();
    expect(theSheet(draw()).props).toMatchObject({ open: true, initial: null, loadFailed: true });
    // Before a quote, none to lose: the sheet opens on the standing answers.
    hooks.states = []; hooks.effects.clear();
    draw = await edit(false);
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    await settle(); await settle();
    expect(theSheet(draw()).props).toMatchObject({ editing: false, loadFailed: false, initial: { message: "رسالتي الافتراضية للعملاء", materials: "excluded", price: "" } });
  });
});
