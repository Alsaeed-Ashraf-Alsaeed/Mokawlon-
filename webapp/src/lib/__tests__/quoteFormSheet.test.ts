// منصة مقاولون — the contractor's quote sheet (components/quote/QuoteSheet.tsx) as the app's QuoteFormSheet behaves: its
// five sections in order with no tax and no validity asked, the total and the days filled from the lines and the
// milestones, the send's morph (label → spinner → ✓ «تم إرسال عرضك», held 1.3 s, then closed), a refusal opening it back
// up in the API's sentence, the question before lines that do not add up; «عرضي على هذا المشروع»'s «تعديل عرضك»
// (EditMyOffer) reading the quote and filing D13; the frame's Tab trap. The components run as functions, their state
// held by stand-ins for React's hooks, so a press is the handler the browser calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = { current: initial };
    return hooks.states[k];
  },
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
const engine = vi.hoisted(() => ({ opened: null as unknown, filed: null as unknown, open: vi.fn(), file: vi.fn() }));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => engine }));
vi.mock("@/lib/prefs", () => ({ readBidDefaults: () => ({ message: "رسالتي الافتراضية للعملاء", validDays: 7, materials: "excluded" }) }));
// Nafath before the sheet (requireNafath, c4013f8db): the gate's answer, a promise the test may hold.
const nafath = vi.hoisted(() => ({ next: Promise.resolve(true) as Promise<boolean> }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: () => nafath.next }));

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
  nafath.next = Promise.resolve(true);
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
  const { initialValues } = await import("@/components/quote/quoteSheetModel");
  const calls = { send: [] as unknown[], sent: 0, closed: 0 };
  const answers: Array<(v: unknown) => void> = [];
  const initial = { ...initialValues((opts.mine ?? null) as never, ""), ...(opts.initial ?? {}) };
  const props = {
    editing: opts.editing ?? false, mine: (opts.mine ?? null) as never, initial: initial as never,
    context: { today: "2026-11-23", lockLine: null, wasDays: 0 },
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

describe("«إرسال العرض»", () => {
  it("label → spinner → ✓: sending, then sent with «تم إرسال عرضك» held 1.3 s, the page read again, then closed", async () => {
    vi.useFakeTimers();
    const { draw, calls, answer } = await sheet({ initial: { message: WORDS, total: 12500 } });
    expect(sendButton(draw()).props.phase).toBe("idle");
    const going = press(draw());
    expect(sendButton(draw()).props.phase).toBe("sending");
    expect(calls.send).toEqual([expect.objectContaining({ message: WORDS, price: 12500, priceMode: "total", priceLines: [], startsOn: "", endsOn: "" })]);
    // Nothing takes a keystroke while it goes.
    expect(named(draw(), "AmountBox").find((e) => e.props.field === "total")!.props.disabled).toBe(true);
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
    const { draw, calls, answer } = await sheet({ initial: { message: WORDS, total: 12500 } });
    const going = press(draw());
    answer({ ok: false, message: "تم الاتفاق على السعر، ولا يمكن تغييره" });
    await going;
    expect(sendButton(draw()).props.phase).toBe("idle");
    expect(all(draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["تم الاتفاق على السعر، ولا يمكن تغييره"]);
    expect([calls.sent, calls.closed]).toEqual([0, 0]);
  });

  it("a check refused before a byte, in the app's sentence: a short message, a milestone with no name", async () => {
    let s = await sheet({ initial: { message: "قصيرة", total: 12500 } });
    await press(s.draw());
    expect(all(s.draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["اكتب رسالة أوضح للعميل"]);
    hooks.states = [];
    s = await sheet({ initial: { message: WORDS, total: 5000, startsOn: "2026-12-01", endsOn: "2026-12-31", stages: [{ id: "p1", title: "  ", amount: 5000, durationDays: 0, note: "", endsOn: "2026-12-10" }] } });
    await press(s.draw());
    expect(all(s.draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["اكتب اسمًا لكل مرحلة"]);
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

describe("the message box holds D13's 500 code points, not 500 UTF-16 units (0512, offrw B1)", () => {
  const EMOJI = "\u{1F600}", MARKED = "\u0628\u064E\u0651", PLAIN = "\u0633";
  const messageBox = (tree: unknown) => all(tree, (e) => e.type === "textarea")[0];
  const typeIn = (tree: unknown, value: string) => (messageBox(tree).props.onChange as (e: { target: { value: string } }) => void)({ target: { value } });
  const counter = (tree: unknown) => all(tree, (e) => e.type === "p" && /^\d+\/500$/.test(text(e.props.children))).map((e) => text(e.props.children));
  const points = (t: string) => Array.from(t).length;

  it("no `maxLength` on the box (the browser counts UTF-16 units), and the count under it is in code points", async () => {
    const { draw } = await sheet({ initial: { message: WORDS, total: 12500 } });
    const box = messageBox(draw());
    expect(box.props.maxLength).toBeUndefined();
    expect(box.props.value).toBe(WORDS);
    expect(counter(draw())).toEqual([`${points(WORDS)}/500`]);
  });

  it("300 emoji are kept whole (a `maxLength` of 500 stopped at 250), 600 stop at 500, and the send carries what the box kept", async () => {
    const { draw, calls, answer } = await sheet({ initial: { message: WORDS, total: 12500 } });
    typeIn(draw(), EMOJI.repeat(300));
    expect(messageBox(draw()).props.value).toBe(EMOJI.repeat(300));
    expect(counter(draw())).toEqual(["300/500"]);
    typeIn(draw(), EMOJI.repeat(600));
    expect(messageBox(draw()).props.value).toBe(EMOJI.repeat(500));
    expect(counter(draw())).toEqual(["500/500"]);
    const going = press(draw());
    expect(calls.send).toEqual([expect.objectContaining({ message: EMOJI.repeat(500) })]);
    expect(points((calls.send[0] as { message: string }).message)).toBe(500);
    answer({ ok: false, message: "x" });
    await going;
  });

  it("a letter with its marks is kept whole or left out: 200 of them stop at 166, 498 code points", async () => {
    const { draw } = await sheet({ initial: { message: WORDS, total: 12500 } });
    typeIn(draw(), MARKED.repeat(200));
    expect(messageBox(draw()).props.value).toBe(MARKED.repeat(166));
    expect(counter(draw())).toEqual(["498/500"]);
  });

  it("an older offer's message over 500 opens as it was, a delete leaves the rest of it, and a letter added to it adds nothing; the count shows the excess", async () => {
    const { draw } = await sheet({ initial: { message: PLAIN.repeat(700), total: 12500 } });
    expect(messageBox(draw()).props.value).toBe(PLAIN.repeat(700));
    expect(counter(draw())).toEqual(["700/500"]);
    typeIn(draw(), PLAIN.repeat(699));
    expect(messageBox(draw()).props.value).toBe(PLAIN.repeat(699));
    expect(counter(draw())).toEqual(["699/500"]);
    typeIn(draw(), PLAIN.repeat(700));
    expect(messageBox(draw()).props.value).toBe(PLAIN.repeat(699));
    expect(counter(draw())).toEqual(["699/500"]);
  });

  it("a box already full takes no letter typed in its middle, at its end or pasted: it keeps its text, and its last letter (S1)", async () => {
    const full = PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A";
    const { draw } = await sheet({ initial: { message: full, total: 12500 } });
    expect(counter(draw())).toEqual(["500/500"]);
    const chars = Array.from(full);
    typeIn(draw(), [...chars.slice(0, 250), "\u0635", ...chars.slice(250)].join(""));
    expect(messageBox(draw()).props.value === full).toBe(true);
    typeIn(draw(), full + "\u0635");
    expect(messageBox(draw()).props.value === full).toBe(true);
    typeIn(draw(), [...chars.slice(0, 100), ...Array.from(PLAIN.repeat(30)), ...chars.slice(100)].join(""));
    expect(messageBox(draw()).props.value === full).toBe(true);
    expect(counter(draw())).toEqual(["500/500"]);
    // A delete in the middle is taken; then the one letter typed back in its place is taken too.
    const shorter = [...chars.slice(0, 250), ...chars.slice(251)].join("");
    typeIn(draw(), shorter);
    expect(messageBox(draw()).props.value === shorter).toBe(true);
    typeIn(draw(), [...chars.slice(0, 250), "\u0635", ...chars.slice(251)].join(""));
    expect(messageBox(draw()).props.value).toBe([...chars.slice(0, 250), "\u0635", ...chars.slice(251)].join(""));
  });

  it("the full-box rule counts code points, not UTF-16 units: a letter swapped for an emoji is taken, an emoji swapped for two letters is refused, a marked letter's neighbour too (S1, R2-L2)", async () => {
    const letters = Array.from(PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A");
    const full = letters.join("");
    const emojiIn = [...letters.slice(0, 250), EMOJI, ...letters.slice(251)].join("");
    const { draw } = await sheet({ initial: { message: full, total: 12500 } });
    // 500 code points either way, one more UTF-16 unit: taken.
    typeIn(draw(), emojiIn);
    expect(messageBox(draw()).props.value === emojiIn).toBe(true);
    expect(counter(draw())).toEqual(["500/500"]);
    // The box now holds an emoji (501 units): the emoji swapped for two letters is 501 code points on the same units: refused, the emoji stays.
    typeIn(draw(), [...letters.slice(0, 250), "\u0635\u0635", ...letters.slice(251)].join(""));
    expect(messageBox(draw()).props.value === emojiIn).toBe(true);
    expect(counter(draw())).toEqual(["500/500"]);
    // A marked letter (3 code points) typed into the middle of the full box is refused whole, none of it kept.
    typeIn(draw(), Array.from(emojiIn).slice(0, 100).join("") + MARKED + Array.from(emojiIn).slice(100).join(""));
    expect(messageBox(draw()).props.value === emojiIn).toBe(true);
  });

  it("an older message over 500 takes no letter in its middle either (700 stays 700)", async () => {
    const old = PLAIN.repeat(400) + "\u0628".repeat(299) + "\u062A";
    const { draw } = await sheet({ initial: { message: old, total: 12500 } });
    const chars = Array.from(old);
    typeIn(draw(), [...chars.slice(0, 350), "\u0635", ...chars.slice(350)].join(""));
    expect(messageBox(draw()).props.value === old).toBe(true);
    expect(counter(draw())).toEqual(["700/500"]);
  });

  it("the count turns the error red over the limit, as the app's field does, and is the grey of the rest at it and under it (L1)", async () => {
    const GREY = "text-black/40", RED = "text-[#B3261E]";
    const counterClass = (tree: unknown) => String(all(tree, (e) => e.type === "p" && /^\d+\/500$/.test(text(e.props.children)))[0].props.className);
    const { draw } = await sheet({ initial: { message: WORDS, total: 12500 } });
    expect([counterClass(draw()).includes(GREY), counterClass(draw()).includes(RED)]).toEqual([true, false]);
    typeIn(draw(), PLAIN.repeat(500));
    expect(counter(draw())).toEqual(["500/500"]);
    expect([counterClass(draw()).includes(GREY), counterClass(draw()).includes(RED)]).toEqual([true, false]);
    // Counted in code points, not UTF-16 units: 400 emoji are 800 units and not over.
    typeIn(draw(), EMOJI.repeat(400));
    expect(counter(draw())).toEqual(["400/500"]);
    expect([counterClass(draw()).includes(GREY), counterClass(draw()).includes(RED)]).toEqual([true, false]);
    // An older message of 700 opens red (Flutter's `characters.length > maxLength`: strictly over); a delete that leaves it over keeps it red.
    hooks.states = [];
    const old = await sheet({ initial: { message: PLAIN.repeat(700), total: 12500 } });
    expect(counter(old.draw())).toEqual(["700/500"]);
    expect([counterClass(old.draw()).includes(GREY), counterClass(old.draw()).includes(RED)]).toEqual([false, true]);
    hooks.states = [];
    const one = await sheet({ initial: { message: PLAIN.repeat(501), total: 12500 } });
    expect(counterClass(one.draw()).includes(RED)).toBe(true);
    // Deleted back to 500, it is grey again.
    typeIn(one.draw(), PLAIN.repeat(500));
    expect(counter(one.draw())).toEqual(["500/500"]);
    expect(counterClass(one.draw()).includes(RED)).toBe(false);
  });
});

describe("a refused keystroke leaves the caret where it was, as the app's field does (R3)", () => {
  const PLAIN = "\u0633";
  const messageBox = (tree: unknown) => all(tree, (e) => e.type === "textarea")[0];
  const full = PLAIN.repeat(250) + "\u0628".repeat(249) + "\u062A";
  /** A textarea as the browser has it: its text, its caret, `setSelectionRange`, and the document's focus. */
  function fakeBox(value: string, caret: number, focused = true) {
    const box = {
      value, selectionStart: caret, selectionEnd: caret, set: [] as number[],
      setSelectionRange(a: number, b: number) { box.selectionStart = a; box.selectionEnd = b; box.set.push(a); },
      ownerDocument: { activeElement: null as unknown },
    };
    box.ownerDocument.activeElement = focused ? box : null;
    return box;
  }
  /** What the person did: typed `put` after the `n`th letter of what the box showed, the caret after it. */
  function typeAt(box: ReturnType<typeof fakeBox>, shown: string, n: number, put: string) {
    const chars = Array.from(shown);
    box.value = [...chars.slice(0, n), put, ...chars.slice(n)].join("");
    box.selectionStart = box.selectionEnd = chars.slice(0, n).join("").length + put.length;
  }
  /** What the person did: DROPPED `put` into the box after the `n`th letter of what it showed. The browser leaves the dropped text SELECTED: the selection
   *  starts at the drop point and ends where what came in ends (Chrome and Firefox; the review of round 17's B1, R2-L1). */
  function dropAt(box: ReturnType<typeof fakeBox>, shown: string, n: number, put: string) {
    const chars = Array.from(shown);
    box.value = [...chars.slice(0, n), put, ...chars.slice(n)].join("");
    box.selectionStart = chars.slice(0, n).join("").length;
    box.selectionEnd = box.selectionStart + put.length;
  }
  /** What React and the browser do when the box's text is not what was typed: the textarea is set back to the drawn text, which
   *  moves the caret to its end. */
  function reactResets(box: ReturnType<typeof fakeBox>, drawn: string) {
    if (box.value !== drawn) { box.value = drawn; box.selectionStart = box.selectionEnd = drawn.length; }
  }
  const change = (tree: unknown, box: unknown) => (messageBox(tree).props.onChange as (e: { target: unknown }) => void)({ target: box });

  it("a letter typed in the middle of a full box is refused and the caret is back after the 250th letter, not at the end", async () => {
    const frame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frame);
    const { draw } = await sheet({ initial: { message: full, total: 12500 } });
    const box = fakeBox(full, 250);
    typeAt(box, full, 250, "\u0635");
    change(draw(), box);
    reactResets(box, messageBox(draw()).props.value as string);
    await settle();
    expect(box.value === full).toBe(true);
    expect([box.selectionStart, box.selectionEnd]).toEqual([250, 250]);
    // The page had drawn the text by the microtask: no frame is waited for.
    expect(frame).not.toHaveBeenCalled();
  });

  it("a paste in the middle, a letter at the start, and a letter in an older message of 700: each caret back where it was", async () => {
    for (const [shown, n, put, caret] of [
      [full, 100, PLAIN.repeat(30), 100], [full, 0, "\u0635", 0], [full, 500, "\u0635", 500],
      [PLAIN.repeat(400) + "\u0628".repeat(299) + "\u062A", 350, "\u0635", 350],
    ] as Array<[string, number, string, number]>) {
      hooks.states = [];
      const { draw } = await sheet({ initial: { message: shown, total: 12500 } });
      const box = fakeBox(shown, n);
      typeAt(box, shown, n, put);
      change(draw(), box);
      reactResets(box, messageBox(draw()).props.value as string);
      await settle();
      expect(box.value === shown, `${Array.from(shown).length} code points, ${put.length} typed at ${n}`).toBe(true);
      expect([box.selectionStart, box.selectionEnd], `caret after typing at ${n}`).toEqual([caret, caret]);
    }
  });

  it("text DROPPED into a full box is refused and the caret goes back to the drop point, not to the start of the selection less what came in (the caret is read at selectionEnd)", async () => {
    const old = PLAIN.repeat(400) + "\u0628".repeat(299) + "\u062A";
    for (const [shown, n, put, caret] of [
      [full, 250, "\u0635\u0635", 250], [full, 100, "\u{1F600}", 100], [full, 0, PLAIN.repeat(30), 0], [old, 350, "\u0635\u0635\u0635", 350],
    ] as Array<[string, number, string, number]>) {
      hooks.states = [];
      const { draw } = await sheet({ initial: { message: shown, total: 12500 } });
      const box = fakeBox(shown, n);
      dropAt(box, shown, n, put);
      // The drop leaves a SELECTION (start at the drop point, end after the dropped text): the two offsets differ, as the browser's do.
      expect(box.selectionEnd - box.selectionStart).toBe(put.length);
      change(draw(), box);
      reactResets(box, messageBox(draw()).props.value as string);
      await settle();
      expect(box.value === shown, `${put.length} units dropped at ${n}`).toBe(true);
      expect(box.set, `the caret after a drop at ${n}`).toEqual([caret]);
      expect([box.selectionStart, box.selectionEnd]).toEqual([caret, caret]);
    }
  });

  it("a paste on a box one short is cut at 500 and the caret stays where it landed; a change taken whole is left to the browser", async () => {
    const short = Array.from(full).slice(0, 499).join("");
    const { draw } = await sheet({ initial: { message: short, total: 12500 } });
    const box = fakeBox(short, 100);
    typeAt(box, short, 100, PLAIN.repeat(10));
    change(draw(), box);
    reactResets(box, messageBox(draw()).props.value as string);
    await settle();
    expect(Array.from(box.value).length).toBe(500);
    expect(box.selectionStart).toBe(110);
    // A delete (taken whole): `setSelectionRange` is not touched.
    hooks.states = [];
    const next = await sheet({ initial: { message: full, total: 12500 } });
    const del = fakeBox(full.slice(0, 249) + full.slice(250), 249);
    change(next.draw(), del);
    reactResets(del, messageBox(next.draw()).props.value as string);
    await settle();
    expect(del.set).toEqual([]);
    expect(del.value).toBe(full.slice(0, 249) + full.slice(250));
  });

  it("a box that is no longer the focused one, or whose text changed meanwhile, is left alone", async () => {
    const { draw } = await sheet({ initial: { message: full, total: 12500 } });
    const away = fakeBox(full, 250, false);
    typeAt(away, full, 250, "\u0635");
    change(draw(), away);
    reactResets(away, messageBox(draw()).props.value as string);
    await settle();
    expect(away.set).toEqual([]);
    hooks.states = [];
    const again = await sheet({ initial: { message: full, total: 12500 } });
    const moved = fakeBox(full, 250);
    typeAt(moved, full, 250, "\u0635");
    change(again.draw(), moved);
    reactResets(moved, messageBox(again.draw()).props.value as string);
    moved.value = full + "x";
    await settle();
    expect(moved.set).toEqual([]);
  });

  it("if the page has not drawn the kept text by the microtask, the caret is put at the next frame; not before, and not twice", async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { frames.push(f); return frames.length; });
    const { draw } = await sheet({ initial: { message: full, total: 12500 } });
    const box = fakeBox(full, 250);
    typeAt(box, full, 250, "\u0635");
    change(draw(), box);
    await settle();
    expect(frames).toHaveLength(1);
    expect(box.set).toEqual([]);
    reactResets(box, messageBox(draw()).props.value as string);
    frames[0]();
    expect(box.set).toEqual([250]);
    expect(frames).toHaveLength(1);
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
  it("Nafath first (c4013f8db): closed unverified, «تعديل عرضك» opens no sheet and reads nothing", async () => {
    nafath.next = Promise.resolve(false);
    const draw = await edit(true);
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    await settle(); await settle();
    expect(theSheet(draw()).props).toMatchObject({ open: false, opening: 0 });
    expect(engine.open).not.toHaveBeenCalled();
  });

  it("pressed: the quote read by the project's id, the sheet opened on it, D13 filed with no validity and the stored VAT, the page read again", async () => {
    engine.opened = { me: "", existing: QUOTE({ costLabour: 9000 }) };
    const draw = await edit(true);
    expect(theSheet(draw()).props).toMatchObject({ open: false });
    let pass!: (yes: boolean) => void;
    nafath.next = new Promise<boolean>((r) => { pass = r; });
    (all(draw(), (e) => String(e.props.className ?? "").includes("btn-primary"))[0].props.onClick as () => void)();
    // Nafath first: nothing opens, and nothing is read, before the gate answers.
    expect(theSheet(draw()).props).toMatchObject({ open: false, opening: 0 });
    expect(engine.open).not.toHaveBeenCalled();
    pass(true);
    await nafath.next;
    expect(theSheet(draw()).props).toMatchObject({ open: true, editing: true, initial: null, opening: 1 });
    await settle(); await settle();
    expect(engine.open.mock.calls[0][0]).toEqual({ customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" });
    // An older quote opens with its cost line as a line, its total, and its days said under the empty period.
    expect(theSheet(draw()).props.initial).toMatchObject({ message: "نستطيع البدء خلال أسبوع", total: 15000, mode: "total", lines: [{ label: "المصنعية", amount: 9000 }], startsOn: "" });
    expect(theSheet(draw()).props.context).toMatchObject({ lockLine: null, wasDays: 10 });
    const { quoteDraftOf } = await import("@/components/quote/quoteSheetModel");
    const opened = theSheet(draw()).props.initial as Parameters<typeof quoteDraftOf>[0];
    const terms = quoteDraftOf({ ...opened, total: 12500 }, theSheet(draw()).props.mine as never);
    expect(await (theSheet(draw()).props.send as (d: unknown) => Promise<unknown>)(terms)).toEqual({ ok: true });
    const [project, me, draft, mine] = engine.file.mock.calls[0];
    expect([project.id, me, (mine as { apiId: string }).apiId]).toEqual([P, "", "q1"]);
    expect(draft).toEqual({ message: "نستطيع البدء خلال أسبوع", price: 12500, priceMode: "total", priceLines: [{ label: "المصنعية", amount: 9000 }], startsOn: "", endsOn: "", durationDays: 10, warranty: "", proposedStages: [] });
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
    expect(theSheet(draw()).props).toMatchObject({ editing: false, loadFailed: false, initial: { message: "رسالتي الافتراضية للعملاء", total: 0, lines: [{ label: "المصنعية", amount: 0 }, { label: "المواد", amount: 0 }] } });
  });
});
