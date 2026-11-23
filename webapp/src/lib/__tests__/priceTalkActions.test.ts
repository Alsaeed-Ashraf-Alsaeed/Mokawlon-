// منصة مقاولون — a side's moves on an offer's price talk (the app's 7ae3a4f6: applications_section.dart's answers and
// price_talk_sheets.dart's three sheets), driven as the browser drives them: the components run as functions under
// stand-ins for React's hooks, every component in the tree drawn with its own state, so a press is the handler the
// browser calls and a field's change is its onChange. What is offered to each side in each state, what each sheet refuses
// before a byte and in which words, and what reaches the engine — the round, its message and the contractor's milestones.
import { afterEach, beforeEach, describe, it, expect, vi, type Mock } from "vitest";
import { createElement } from "react";

const H = vi.hoisted(() => ({ store: new Map<string, unknown>(), key: "", i: 0 }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  const slot = <T,>(init: () => T): [string, T] => {
    const k = `${H.key}#${H.i++}`;
    if (!H.store.has(k)) H.store.set(k, init());
    return [k, H.store.get(k) as T];
  };
  return {
    ...real,
    useState: (initial: unknown) => {
      // The store the slot lives in, held: a timer a test left behind writes to that test's store, never the next one's.
      const store = H.store;
      const [k, value] = slot(() => (typeof initial === "function" ? (initial as () => unknown)() : initial));
      return [value, (next: unknown) => store.set(k, typeof next === "function" ? (next as (p: unknown) => unknown)(store.get(k)) : next)];
    },
    useRef: (initial: unknown) => slot(() => ({ current: initial }))[1],
    useEffect: () => {},
  };
});
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// The frame stood in by a plain element that keeps what it was handed: whether it is open, and its close.
vi.mock("@/components/offers/PriceSheet", async () => {
  const { createElement: h } = await vi.importActual<typeof import("react")>("react");
  return {
    PriceSheet: function PriceSheet(p: { open: boolean; onClose?: () => void; labelledBy: string; children: unknown }) {
      return p.open ? h("price-sheet", { onClose: p.onClose, labelledBy: p.labelledBy }, p.children as never) : null;
    },
  };
});
const engines = vi.hoisted(() => ({
  quote: { respond: vi.fn() } as Record<string, unknown> & { respond: ReturnType<typeof vi.fn> },
  offers: { respond: vi.fn(), counter: vi.fn() } as Record<string, unknown> & { respond?: ReturnType<typeof vi.fn>; counter: ReturnType<typeof vi.fn> },
  failLoad: false,
}));
vi.mock("@/components/offers/quoteChoice", () => ({
  loadQuoteEngine: async () => { if (engines.failLoad) throw new Error("chunk"); return engines.quote; },
}));
vi.mock("@/components/offers/offersChoice", () => ({
  loadOffersEngine: async () => { if (engines.failLoad) throw new Error("chunk"); return engines.offers; },
}));
// Nafath before every price answer (requireNafath, c4013f8db): what the gate answers, and how many times it was asked.
const nafath = vi.hoisted(() => ({ yes: true, asked: 0 }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => { nafath.asked++; return nafath.yes; } }));

import { applicationFromJson, type Application, type QuoteRound } from "@/lib/models/application";
import { PriceTalkActions } from "@/components/offers/PriceTalkActions";
import { CounterOfferForm } from "@/components/offers/CounterOfferForm";
import { ContractorRoundActions } from "@/components/offers/ContractorRoundActions";

type El = { type: unknown; key: string | null; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => typeof n === "object" && n !== null && "props" in n && "type" in n;

/** Draws `node` all the way down: each function component run with its own hook slots, keyed by its place in the tree. */
function expand(node: unknown, path: string): unknown {
  if (Array.isArray(node)) return node.map((n, i) => expand(n, `${path}.${i}`));
  if (!isEl(node)) return node;
  if (typeof node.type === "function") {
    const saved = { key: H.key, i: H.i };
    const key = `${path}<${(node.type as { name: string }).name}:${node.key ?? ""}>`;
    H.key = key;
    H.i = 0;
    const out = (node.type as (p: unknown) => unknown)(node.props);
    H.key = saved.key;
    H.i = saved.i;
    return expand(out, key);
  }
  return { ...node, props: { ...node.props, children: expand(node.props.children, `${path}/${String(node.type)}`) } };
}
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!isEl(node)) return out;
  if (pick(node)) out.push(node);
  all(node.props.children, pick, out);
  return out;
}
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node) : isEl(node) ? text(node.props.children) : "";
const buttons = (tree: unknown) => all(tree, (e) => e.type === "button");
const button = (tree: unknown, words: string) => {
  const found = buttons(tree).filter((b) => text(b).includes(words));
  if (found.length !== 1) throw new Error(`${found.length} buttons say «${words}»: ${buttons(tree).map(text).join(" | ")}`);
  return found[0];
};
const press = (tree: unknown, words: string) => (button(tree, words).props.onClick as () => unknown)();
const sheetOf = (tree: unknown) => all(tree, (e) => e.type === "price-sheet")[0];
const fields = (tree: unknown) => all(tree, (e) => e.type === "input" || e.type === "textarea");
const type = (el: El, value: string) => (el.props.onChange as (e: unknown) => void)({ target: { value } });
const fieldNamed = (tree: unknown, id: string) => fields(tree).filter((f) => String(f.props.id).endsWith(id))[0];
const alerts = (tree: unknown) => all(tree, (e) => e.props.role === "alert").map(text);

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const AT = "2026-11-18T10:00:00.000Z";
const round = (by: QuoteRound["by"], kind: QuoteRound["kind"], price = 0, note = ""): QuoteRound => ({ by, kind, price, durationDays: 0, note, at: AT });
const stage = (id: string, title: string, amount: number) => ({ id, title, amount, durationDays: 10, note: "يشمل المواد" });
const offer = (rounds: QuoteRound[], extra: Record<string, unknown> = {}): Application => ({
  ...applicationFromJson({ status: "pending", price: 200000, durationDays: 45, customerName: "أبو محمد", date: AT, rounds, ...extra }, ""),
  apiId: "q1",
});
/** The customer's 190,000 then the contractor's 195,000: the customer's turn. */
const theirsWaits = (extra: Record<string, unknown> = {}) => offer([round("customer", "counter", 190000, "أقل قليلاً"), round("contractor", "counter", 195000, "آخر سعر")], extra);
/** The customer's 190,000 on the contractor's offer: the contractor's turn. */
const customersWaits = (extra: Record<string, unknown> = {}) => offer([round("customer", "counter", 190000, "أقل قليلاً")], extra);
const STAGES = [stage("k-hadm", "الهدم", 100000), stage("k-bena", "البناء", 100000)];

let onDone: Mock<() => void>;
const settle = () => new Promise((r) => setTimeout(r, 0));
function actions(side: "customer" | "contractor", o: Application) {
  return () => expand(createElement(PriceTalkActions, { side, requestId: P, offer: o, onDone }), "root");
}

beforeEach(() => {
  H.store = new Map();
  router.refresh.mockReset();
  onDone = vi.fn<() => void>();
  engines.failLoad = false;
  nafath.yes = true;
  nafath.asked = 0;
  engines.quote = { respond: vi.fn(async () => ({ ok: true })) };
  engines.offers = { respond: vi.fn(async () => ({ ok: true })), counter: vi.fn(async () => ({ ok: true })) };
});
afterEach(() => { vi.useRealTimers(); });

describe("what each side is offered, by the offer's state", () => {
  it("a price waiting on the viewer: «قبول السعر X ريال» naming the price on the table, «رفض السعر», «سعر آخر» — either side", () => {
    expect(buttons(actions("customer", theirsWaits())()).map(text)).toEqual(["قبول السعر 195,000 ريال", "رفض السعر", "سعر آخر"]);
    expect(buttons(actions("contractor", customersWaits())()).map(text)).toEqual(["قبول السعر 190,000 ريال", "رفض السعر", "سعر آخر"]);
  });

  it("«رفض السعر» and «سعر آخر» each on one line: one under the other below 400px, side by side from it (V11's 390 shot: «رفض السعر» broke in two at ~90px)", () => {
    const tree = actions("contractor", customersWaits())();
    const own = (el: El) => [el.props.children].flat().filter((c): c is El => isEl(c) && c.type === "button");
    const rows = all(tree, (el) => el.type === "div" && own(el).length === 2);
    expect(rows).toHaveLength(1);
    expect(own(rows[0]).map(text)).toEqual(["رفض السعر", "سعر آخر"]);
    expect(String(rows[0].props.className).split(" ")).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "min-[400px]:grid-cols-2"]));
    for (const b of own(rows[0])) expect(String(b.props.className).split(" "), text(b)).toContain("whitespace-nowrap");
  });

  it("nobody's price waiting: the customer's «سعر مقابل» before any price and after a refusal; the contractor's «سعر جديد» after a refusal only", () => {
    expect(buttons(actions("customer", offer([]))()).map(text)).toEqual(["سعر مقابل"]);
    const refused = offer([round("customer", "counter", 190000), round("contractor", "declined")]);
    expect(buttons(actions("customer", refused)()).map(text)).toEqual(["سعر مقابل"]);
    expect(buttons(actions("contractor", refused)()).map(text)).toEqual(["سعر جديد"]);
    // The contractor names a new price only after a refusal: before any, their offer IS their price.
    expect(actions("contractor", offer([]))()).toBeNull();
    const theyRefused = offer([round("contractor", "counter", 195000), round("customer", "declined")]);
    expect(buttons(actions("contractor", theyRefused)()).map(text)).toEqual(["سعر جديد"]);
    expect(buttons(actions("customer", theyRefused)()).map(text)).toEqual(["سعر مقابل"]);
  });

  it("nothing while the other side's answer is awaited, once agreed, at twenty rounds, or on a decided offer", () => {
    expect(actions("customer", customersWaits())()).toBeNull();
    expect(actions("contractor", theirsWaits())()).toBeNull();
    const agreed = offer([round("customer", "counter", 190000), round("contractor", "accepted", 190000)]);
    expect([actions("customer", agreed)(), actions("contractor", agreed)()]).toEqual([null, null]);
    const twenty = offer(Array.from({ length: 20 }, (_, i) => round(i % 2 ? "contractor" : "customer", "counter", 100000 + i)));
    expect([actions("customer", twenty)(), actions("contractor", twenty)()]).toEqual([null, null]);
    expect(actions("contractor", customersWaits({ status: "approved" }))()).toBeNull();
    expect(actions("customer", offer([], { status: "withdrawn" }))()).toBeNull();
  });
});

describe("«قبول السعر»", () => {
  it("the customer's: the contractor's price taken through the customer's engine by the project's id — no number of its own on the wire, the page read again, the holder told", async () => {
    const o = theirsWaits();
    const draw = actions("customer", o);
    await press(draw(), "قبول السعر 195,000 ريال");
    expect(engines.offers.respond).toHaveBeenCalledTimes(1);
    expect(engines.offers.respond!.mock.calls[0]).toEqual([{ customerPhone: "", id: P, customerName: "أبو محمد" }, o, { kind: "accepted", price: 195000, durationDays: 0, note: "" }]);
    expect(engines.quote.respond).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    // Until the page has read the talk again, every answer is down: a second press sends nothing.
    expect(buttons(draw()).map((b) => b.props.disabled)).toEqual([true, true, true]);
    await press(draw(), "قبول السعر 195,000 ريال");
    expect(engines.offers.respond).toHaveBeenCalledTimes(1);
  });

  it("the contractor's on milestones that add up to the price: taken at once, no milestones sent", async () => {
    const o = customersWaits({ proposedStages: [stage("k-hadm", "الهدم", 95000), stage("k-bena", "البناء", 95000)] });
    await press(actions("contractor", o)(), "قبول السعر 190,000 ريال");
    expect(engines.quote.respond.mock.calls[0]).toEqual([
      { customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" }, o, { kind: "accepted", price: 190000, durationDays: 0, note: "" },
    ]);
  });

  it("the contractor's on milestones that do not: «عدّل مبالغ المراحل» first, «حفظ وقبول السعر» only once they add up, sent WITH the acceptance", async () => {
    const o = customersWaits({ proposedStages: STAGES });
    const draw = actions("contractor", o);
    await press(draw(), "قبول السعر 190,000 ريال");
    expect(engines.quote.respond).not.toHaveBeenCalled();
    let sheet = sheetOf(draw());
    expect(text(sheet)).toContain("عدّل مبالغ المراحل");
    expect(text(sheet)).toContain("عدّل مبالغ المراحل لتطابق السعر الجديد: 190,000 ريال");
    // Grouped as the offer's sheet shows an amount (a86f48bd7's quoteAmountText).
    expect(fields(sheet).map((f) => f.props.value)).toEqual(["100,000", "100,000"]);
    expect(text(sheet)).toContain("المجموع 200,000 من 190,000 ريال");
    expect(button(sheet, "حفظ وقبول السعر").props.disabled).toBe(true);
    // The answers wait behind the open sheet.
    expect(buttons(draw()).filter((b) => ["رفض السعر", "سعر آخر"].includes(text(b))).map((b) => b.props.disabled)).toEqual([true, true]);
    // Typed on an Arabic keyboard: the digits folded to ASCII, and grouped as typed.
    type(fields(sheet)[1], "٩٠٠٠٠");
    expect(fields(sheetOf(draw()))[1].props.value).toBe("90,000");
    sheet = sheetOf(draw());
    expect(text(sheet)).toContain("المجموع 190,000 من 190,000 ريال");
    expect(button(sheet, "حفظ وقبول السعر").props.disabled).toBe(false);
    await press(sheet, "حفظ وقبول السعر");
    expect(engines.quote.respond.mock.calls[0][2]).toEqual({
      kind: "accepted", price: 190000, durationDays: 0, note: "",
      proposedStages: [{ ...STAGES[0], amount: 100000 }, { ...STAGES[1], amount: 90000 }],
    });
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([1, 1]);
  });

  it("the customer's on a staged offer never opens the milestones: they are the contractor's", async () => {
    await press(actions("customer", theirsWaits({ proposedStages: STAGES }))(), "قبول السعر 195,000 ريال");
    expect(engines.offers.respond!.mock.calls[0][2]).toEqual({ kind: "accepted", price: 195000, durationDays: 0, note: "" });
  });

  it("a refusal said in the engine's words under the answers, the page not read again (the app's toast); the answers stay", async () => {
    engines.offers.respond = vi.fn(async () => ({ ok: false, message: "تم الاتفاق على السعر، ولا يمكن تغييره" }));
    const draw = actions("customer", theirsWaits());
    await press(draw(), "قبول السعر 195,000 ريال");
    expect(alerts(draw())).toEqual(["تم الاتفاق على السعر، ولا يمكن تغييره"]);
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([0, 0]);
    expect(buttons(draw()).map((b) => b.props.disabled)).toEqual([false, false, false]);
  });

  it("Nafath first, whichever of the three answers (c4013f8db): closed unverified, nothing is filed and no sheet opens", async () => {
    nafath.yes = false;
    const draw = actions("customer", theirsWaits());
    for (const words of ["قبول السعر 195,000 ريال", "رفض السعر", "سعر آخر"]) await press(draw(), words);
    expect(nafath.asked).toBe(3);
    expect(sheetOf(draw())).toBeUndefined();
    expect([engines.offers.respond?.mock.calls.length, engines.offers.counter.mock.calls.length]).toEqual([0, 0]);
    expect(buttons(draw()).map((b) => b.props.disabled ?? false)).toEqual([false, false, false]);
    // «سعر مقابل», with nobody's price waiting, asks too.
    await press(actions("customer", offer([]))(), "سعر مقابل");
    expect(nafath.asked).toBe(4);
  });

  it("the contractor's acceptance asks once, though it opens «عدّل مبالغ المراحل» first", async () => {
    const draw = actions("contractor", customersWaits({ proposedStages: STAGES }));
    await press(draw(), "قبول السعر 190,000 ريال");
    expect(sheetOf(draw())).toBeDefined();
    expect(nafath.asked).toBe(1);
  });

  it("an engine that never arrived: the app's own line, nothing sent", async () => {
    engines.failLoad = true;
    const draw = actions("contractor", customersWaits());
    await press(draw(), "قبول السعر 190,000 ريال");
    expect(alerts(draw())).toEqual(["تعذر إرسال ردك، حاول مرة أخرى"]);
  });
});

// a86f48bd7: a round is about the price. The sheet asks no days and the round sends none (durationDays 0, which the
// round's body leaves out), whatever days the offer has (45 here).
describe("«سعر جديد», either side's", () => {
  it("asks the door's rules first, in the app's order and words, sending nothing until all hold; then the round with its message and the contractor's milestones re-split", async () => {
    const o = customersWaits({ proposedStages: STAGES });
    const draw = actions("contractor", o);
    await press(draw(), "سعر آخر");
    let sheet = sheetOf(draw());
    expect(text(sheet)).toContain("سعر جديد");
    expect(text(sheet)).toContain("السعر الحالي 190,000 ريال");
    // No days field: a round is about the price (a86f48bd7).
    expect(fieldNamed(sheet, "-days")).toBeUndefined();
    expect(text(sheet)).not.toContain("مدة التنفيذ");
    expect(text(sheet)).toContain("عدّل مبالغ المراحل لتساوي السعر الجديد");
    const said: string[] = [];
    const send = async () => {
      await press(sheetOf(draw()), "إرسال السعر");
      said.push(alerts(sheetOf(draw()))[0] ?? "");
    };
    await send();
    type(fieldNamed(sheetOf(draw()), "-price"), "190000");
    await send();
    type(fieldNamed(sheetOf(draw()), "-price"), "195000");
    expect(fieldNamed(sheetOf(draw()), "-price").props.value).toBe("195,000");
    type(fieldNamed(sheetOf(draw()), "-note"), "  \n ");
    await send();
    // Blank by the app's trim, which takes U+0085 as JavaScript's does not.
    type(fieldNamed(sheetOf(draw()), "-note"), "\u0085");
    await send();
    // 281 code points, the last an emoji (two UTF-16 units): one past the door's 280.
    type(fieldNamed(sheetOf(draw()), "-note"), `${"ب".repeat(280)}😀`);
    sheet = sheetOf(draw());
    expect(text(sheet)).toContain("281 / 280");
    await send();
    type(fieldNamed(sheetOf(draw()), "-note"), "آخر سعر لدي");
    await send();
    expect(said).toEqual([
      "اكتب سعرًا صحيحًا بالأرقام",
      "هذا هو السعر الحالي، اكتب سعرًا مختلفًا",
      "اكتب رسالة مع السعر",
      "اكتب رسالة مع السعر",
      "الرسالة أطول من 280 حرفًا",
      "عدّل مبالغ المراحل لتساوي السعر الجديد",
    ]);
    expect(engines.quote.respond).not.toHaveBeenCalled();
    expect(text(sheetOf(draw()))).toContain("المجموع 200,000 من 195,000 ريال");
    type(fields(sheetOf(draw())).filter((f) => String(f.props.id).includes("-stage-"))[1], "95000");
    await send();
    expect(engines.quote.respond).toHaveBeenCalledTimes(1);
    expect(engines.quote.respond.mock.calls[0][2]).toEqual({
      kind: "counter", price: 195000, durationDays: 0, note: "آخر سعر لدي",
      proposedStages: [{ ...STAGES[0], amount: 100000 }, { ...STAGES[1], amount: 95000 }],
    });
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([1, 1]);
  });

  it("a message of 280 code points with an emoji goes; its count reads «280 / 280»", async () => {
    const draw = actions("customer", theirsWaits());
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "192000");
    type(fieldNamed(sheetOf(draw()), "-note"), `${"ب".repeat(279)}😀`);
    expect(text(sheetOf(draw()))).toContain("280 / 280");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(engines.offers.respond!.mock.calls[0][2]).toEqual({ kind: "counter", price: 192000, durationDays: 0, note: `${"ب".repeat(279)}😀` });
  });

  it("the customer's «سعر مقابل»: no milestones on their sheet, even on a staged offer, and none sent", async () => {
    const draw = actions("customer", offer([], { proposedStages: STAGES }));
    await press(draw(), "سعر مقابل");
    const sheet = sheetOf(draw());
    expect(text(sheet)).toContain("سعر جديد");
    expect(text(sheet)).not.toContain("عدّل مبالغ المراحل");
    expect(fields(sheet).map((f) => String(f.props.id).replace(/^price-talk-new-q1/, ""))).toEqual(["-price", "-note"]);
    type(fieldNamed(sheet, "-price"), "180000");
    type(fieldNamed(sheetOf(draw()), "-note"), "ميزانيتي أقل");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(engines.offers.respond!.mock.calls[0][2]).toEqual({ kind: "counter", price: 180000, durationDays: 0, note: "ميزانيتي أقل" });
  });

  it("the contractor's «سعر جديد» after a refusal sends their own engine's counter", async () => {
    const draw = actions("contractor", offer([round("customer", "counter", 190000), round("contractor", "declined")]));
    await press(draw(), "سعر جديد");
    type(fieldNamed(sheetOf(draw()), "-price"), "197000");
    type(fieldNamed(sheetOf(draw()), "-note"), "بعد مراجعة الكميات");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(engines.quote.respond.mock.calls[0][2]).toEqual({ kind: "counter", price: 197000, durationDays: 0, note: "بعد مراجعة الكميات" });
  });

  it("filed: the sheet's check, then it closes after a beat; the answers stay down with the check on «سعر آخر» until the page reads again", async () => {
    vi.useFakeTimers();
    const o = theirsWaits();
    const draw = actions("customer", o);
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "193000");
    type(fieldNamed(sheetOf(draw()), "-note"), "نلتقي في المنتصف");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(sheetOf(draw())).toBeDefined();
    expect(button(sheetOf(draw()), "إرسال السعر").props.disabled).toBe(true);
    vi.advanceTimersByTime(520);
    expect(sheetOf(draw())).toBeUndefined();
    expect(buttons(draw()).map((b) => b.props.disabled)).toEqual([true, true, true]);
    // The page read the talk again: the customer's own price now waits on the contractor, and nothing is offered.
    const after = { ...o, rounds: [...o.rounds, round("customer", "counter", 193000, "نلتقي في المنتصف")] };
    expect(expand(createElement(PriceTalkActions, { side: "customer", requestId: P, offer: after, onDone }), "root")).toBeNull();
  });

  it("a refusal from the door stays in the sheet; closed, the page reads again, as the app's list does after its sheet", async () => {
    engines.offers.respond = vi.fn(async () => ({ ok: false, message: "هذا هو السعر الحالي، اكتب سعرًا مختلفًا" }));
    const draw = actions("customer", theirsWaits());
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "191000");
    type(fieldNamed(sheetOf(draw()), "-note"), "عرضي الأخير");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(alerts(sheetOf(draw()))).toEqual(["هذا هو السعر الحالي، اكتب سعرًا مختلفًا"]);
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([0, 0]);
    (sheetOf(draw()).props.onClose as () => void)();
    expect(sheetOf(draw())).toBeUndefined();
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([1, 1]);
  });

  it("closed with nothing sent: nothing read again; opened again, a fresh sheet", async () => {
    const draw = actions("customer", theirsWaits());
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "191000");
    (sheetOf(draw()).props.onClose as () => void)();
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([0, 0]);
    await press(draw(), "سعر آخر");
    expect(fieldNamed(sheetOf(draw()), "-price").props.value).toBe("");
  });

  it("while its round is in flight the sheet cannot be closed", async () => {
    let answer!: (v: unknown) => void;
    engines.offers.respond = vi.fn(() => new Promise((r) => { answer = r; }));
    const draw = actions("customer", theirsWaits());
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "191000");
    type(fieldNamed(sheetOf(draw()), "-note"), "عرضي الأخير");
    const sent = press(sheetOf(draw()), "إرسال السعر") as Promise<void>;
    await settle();
    expect(engines.offers.respond).toHaveBeenCalledTimes(1);
    expect(sheetOf(draw()).props.onClose).toBeUndefined();
    expect(button(sheetOf(draw()), "إرسال السعر").props["aria-busy"]).toBe(true);
    answer({ ok: true });
    await sent;
    expect(sheetOf(draw()).props.onClose).toBeTypeOf("function");
  });
});

describe("«رفض السعر»", () => {
  it("a reason past 280 code points refused before a byte; none at all is a refusal with no message; the reason sent as typed", async () => {
    const draw = actions("customer", theirsWaits());
    await press(draw(), "رفض السعر");
    let sheet = sheetOf(draw());
    expect(text(sheet)).toContain("رفض السعر المقترح 195,000 ريال");
    expect(text(sheet)).toContain("سبب الرفض (اختياري)");
    expect(text(sheet)).toContain("0 / 280");
    type(fieldNamed(sheet, "-note"), `${"ب".repeat(280)}😀`);
    await press(sheetOf(draw()), "رفض السعر");
    expect(alerts(sheetOf(draw()))).toEqual(["الرسالة أطول من 280 حرفًا"]);
    expect(engines.offers.respond).not.toHaveBeenCalled();
    type(fieldNamed(sheetOf(draw()), "-note"), "");
    await press(sheetOf(draw()), "رفض السعر");
    expect(engines.offers.respond!.mock.calls[0][2]).toEqual({ kind: "declined", price: 0, durationDays: 0, note: "" });
    // Another, with its reason, on the contractor's side.
    H.store = new Map();
    const theirs = actions("contractor", customersWaits({ proposedStages: STAGES }));
    await press(theirs(), "رفض السعر");
    sheet = sheetOf(theirs());
    type(fieldNamed(sheet, "-note"), "السعر أقل من التكلفة");
    await press(sheetOf(theirs()), "رفض السعر");
    // A refusal never carries milestones, a staged offer's included.
    expect(engines.quote.respond.mock.calls[0][2]).toEqual({ kind: "declined", price: 0, durationDays: 0, note: "السعر أقل من التكلفة" });
  });

  it("the door's refusal said in the sheet", async () => {
    engines.quote.respond = vi.fn(async () => ({ ok: false, message: "لا يوجد سعر مقابل للرد عليه" }));
    const draw = actions("contractor", customersWaits());
    await press(draw(), "رفض السعر");
    await press(sheetOf(draw()), "رفض السعر");
    expect(alerts(sheetOf(draw()))).toEqual(["لا يوجد سعر مقابل للرد عليه"]);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("a Firebase build's engine, which has the customer's counter only", () => {
  it("the customer's new price goes by its counter; an acceptance has no door there, said in the app's line", async () => {
    const counter = vi.fn(async () => ({ ok: true }));
    engines.offers = { counter };
    const draw = actions("customer", theirsWaits());
    await press(draw(), "سعر آخر");
    type(fieldNamed(sheetOf(draw()), "-price"), "191000");
    type(fieldNamed(sheetOf(draw()), "-note"), "عرضي الأخير");
    await press(sheetOf(draw()), "إرسال السعر");
    expect(counter.mock.calls[0]).toEqual([{ customerPhone: "", id: P, customerName: "أبو محمد" }, expect.anything(), { kind: "counter", price: 191000, durationDays: 0, note: "عرضي الأخير" }]);
    H.store = new Map();
    await press(draw(), "قبول السعر 195,000 ريال");
    expect(alerts(draw())).toEqual(["تعذر إرسال ردك، حاول مرة أخرى"]);
  });
});

describe("the two older doors, with their props as they were", () => {
  it("CounterOfferForm: the customer's moves by the project's id, Firebase's number handed on; the holder reads the page again, not a second time here", async () => {
    const o = theirsWaits();
    const draw = () => expand(createElement(CounterOfferForm, { customerPhone: "", serviceDate: P, offer: o, onDone }), "root");
    expect(buttons(draw()).map(text)).toEqual(["قبول السعر 195,000 ريال", "رفض السعر", "سعر آخر"]);
    await press(draw(), "قبول السعر 195,000 ريال");
    expect(engines.offers.respond!.mock.calls[0][0]).toEqual({ customerPhone: "", id: P, customerName: "أبو محمد" });
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([0, 1]);
    // Nobody's price waiting: «سعر مقابل».
    H.store = new Map();
    expect(buttons(expand(createElement(CounterOfferForm, { customerPhone: "", serviceDate: P, offer: offer([]), onDone }), "root")).map(text)).toEqual(["سعر مقابل"]);
  });

  it("ContractorRoundActions: the contractor's three answers to the customer's price, and «سعر جديد» after a refusal", async () => {
    const o = customersWaits();
    const draw = () => expand(createElement(ContractorRoundActions, { customerPhone: "", serviceDate: P, offer: o, onDone }), "root");
    expect(buttons(draw()).map(text)).toEqual(["قبول السعر 190,000 ريال", "رفض السعر", "سعر آخر"]);
    await press(draw(), "قبول السعر 190,000 ريال");
    expect(engines.quote.respond.mock.calls[0][0]).toMatchObject({ id: P });
    expect(engines.quote.respond.mock.calls[0][2]).toEqual({ kind: "accepted", price: 190000, durationDays: 0, note: "" });
    expect([router.refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([0, 1]);
    H.store = new Map();
    const refused = offer([round("customer", "counter", 190000), round("contractor", "declined")]);
    expect(buttons(expand(createElement(ContractorRoundActions, { customerPhone: "", serviceDate: P, offer: refused, onDone }), "root")).map(text)).toEqual(["سعر جديد"]);
  });
});

