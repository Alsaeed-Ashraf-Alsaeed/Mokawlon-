// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «رد على التقييم»'s box (ReplySheet), as A16 drove it in a real browser at 390 and 1440 (20 Nov 2026), held here: ✕ answers a
// 44px finger (it measured 36px); focus stays in the box the whole time (the button that sends stays focusable while it is out, a
// press on the box's words gives the box the focus and Tab goes from there to its first or last control, a press on the dim takes
// nothing); a refusal the page says itself closes the box at once and never says «تم نشر ردك» (a box opened again inside the hold
// said it, and could not be closed); «تم نشر ردك» is held with reduced motion too (the box faded out saying «جارٍ الإرسال…»); and
// the answer just given can take the focus. The box runs as a function, React's state held by stand-ins. Expectations are written
// out.
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[], i: 0, refs: [] as { current: unknown }[], r: 0, effects: [] as (() => unknown)[], reduced: false,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    hooks.refs[k] ??= { current: initial };
    return hooks.refs[k];
  },
  useEffect: (fn: () => unknown) => { hooks.effects.push(fn); },
  useId: () => "t",
}));
vi.mock("react-dom", async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => hooks.reduced }));

import { CLOSE_HIT, CLOSED_BY_PAGE, DONE_HOLD_MS, keepTabInside, ReplySheet } from "@/components/ratings/ReplySheet";
import { RatingTile } from "@/components/ratings/RatingTile";
import type { RatingView } from "@/lib/models/ratings";

type El = { type: unknown; key?: string | null; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

type Props = Parameters<typeof ReplySheet>[0];
type Said = string | null | typeof CLOSED_BY_PAGE;
const seen = { closed: 0, sent: [] as string[] };
let answer: () => Promise<Said> = async () => null;
const props = (): Props => ({
  open: true, raterName: "سارة", rate: 4, body: "جيد", max: 400,
  send: (text) => { seen.sent.push(text); return answer(); },
  onClose: () => { seen.closed++; },
});
/** One render, the hooks counted afresh, then the effects it asked for (the first mounts the box: it draws nothing before). */
function draw(): El {
  hooks.i = 0; hooks.r = 0; hooks.effects = [];
  const tree = ReplySheet(props()) as unknown as El;
  for (const fn of hooks.effects) fn();
  return tree;
}
const timers: [() => void, number][] = [];
const doc = { body: { style: { overflow: "" } }, activeElement: null as unknown };

const closeButton = (t: El) => all(t, (e) => e.props["aria-label"] === "إغلاق")[0];
const sendButton = (t: El) => all(t, (e) => e.props["data-state"] !== undefined)[0];
const box = (t: El) => all(t, (e) => e.props["data-reply-sheet"] !== undefined)[0];
const field = (t: El) => all(t, (e) => e.type === "textarea")[0];
const alerts = (t: El) => all(t, (e) => e.props.role === "alert");
const type = (t: El, value: string) => (field(t).props.onChange as (e: unknown) => void)({ target: { value } });
const press = (t: El) => (sendButton(t).props.onClick as () => Promise<void>)();

beforeEach(() => {
  hooks.states = []; hooks.refs = []; hooks.reduced = false;
  seen.closed = 0; seen.sent = [];
  timers.length = 0;
  doc.activeElement = null;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { setTimeout: (fn: () => void, ms: number) => timers.push([fn, ms]) });
});

/** The box open with «رد» typed in it. */
function typed(): El {
  draw();
  type(draw(), "رد");
  return draw();
}

describe("«رد على التقييم»'s box", () => {
  it("✕ answers a 44px finger: its 36px circle keeps its look, its hit area runs 4px round it", () => {
    const cls = String(closeButton(typed()).props.className).split(/\s+/);
    expect(CLOSE_HIT).toBe("before:absolute before:-inset-1 before:rounded-full before:content-['']");
    expect(cls).toEqual(expect.arrayContaining(["absolute", "size-9", ...CLOSE_HIT.split(" ")]));
  });

  it("while the send is out the button keeps the focus (aria-disabled, never disabled), and pressed again sends nothing", async () => {
    let t = typed();
    let release!: (s: Said) => void;
    answer = () => new Promise<Said>((r) => { release = r; });
    const out = press(t);
    t = draw();
    expect(sendButton(t).props).toMatchObject({ "aria-disabled": true, "aria-busy": true, "data-state": "sending" });
    expect(sendButton(t).props.disabled).toBeUndefined();
    expect(field(t).props.readOnly).toBe(true);
    await press(t);
    expect(seen.sent).toEqual(["رد"]);
    release(null);
    await out;
    expect(sendButton(draw()).props).toMatchObject({ "aria-disabled": true, "data-state": "done" });
  });

  it("a press on the box's words gives the box the focus, and Tab goes from there to its first or last control", () => {
    const t = typed();
    expect(box(t).props.tabIndex).toBe(-1);
    (box(t).props.onKeyDown as (e: unknown) => void)({ key: "Escape" });
    expect(seen.closed).toBe(1);

    const went: string[] = [];
    const controls = ["✕", "field", "send"].map((name) => ({ name, focus: () => went.push(name) }));
    const panel = { querySelectorAll: () => controls };
    const tab = (shiftKey: boolean, on: unknown) => {
      doc.activeElement = on;
      let held = false;
      keepTabInside({ key: "Tab", shiftKey, currentTarget: panel as never, preventDefault: () => { held = true; } });
      return held;
    };
    expect([tab(false, panel), tab(true, panel)]).toEqual([true, true]);
    expect(went).toEqual(["✕", "send"]);
    expect([tab(false, controls[2]), tab(true, controls[0])]).toEqual([true, true]);
    expect(went).toEqual(["✕", "send", "✕", "send"]);
    // Between its first and its last, the browser's own Tab.
    expect(tab(false, controls[1])).toBe(false);
    expect(went).toHaveLength(4);
  });

  it("a press on the dim takes no focus out of the box", () => {
    const scrim = all(typed(), (e) => e.key === "scrim")[0];
    let held = 0;
    (scrim.props.onMouseDown as (e: unknown) => void)({ preventDefault: () => { held++; } });
    expect(held).toBe(1);
  });

  it("a refusal the page says itself closes the box at once, its words gone, and never says «تم نشر ردك»", async () => {
    let t = typed();
    answer = async () => "تعذر نشر الرد، حاول مرة أخرى";
    await press(t);
    t = draw();
    expect(alerts(t).map((a) => a.props.children)).toEqual(["تعذر نشر الرد، حاول مرة أخرى"]);
    expect(seen.closed).toBe(0);
    answer = async () => CLOSED_BY_PAGE;
    await press(t);
    expect(seen.closed).toBe(1);
    expect(timers).toEqual([]);
    t = draw();
    expect(sendButton(t).props["data-state"]).toBe("idle");
    expect(field(t).props.value).toBe("");
    expect(alerts(t)).toEqual([]);
  });

  it("taken: «تم نشر ردك» is held 650ms before the box closes, with reduced motion too", async () => {
    expect(DONE_HOLD_MS).toBe(650);
    for (const reduced of [false, true]) {
      hooks.states = []; seen.closed = 0; timers.length = 0; hooks.reduced = reduced;
      answer = async () => null;
      await press(typed());
      expect(sendButton(draw()).props["data-state"]).toBe("done");
      expect(timers.map(([, ms]) => ms)).toEqual([650]);
      expect(seen.closed).toBe(0);
      timers[0][0]();
      expect(seen.closed).toBe(1);
    }
  });
});

describe("the answer just given can take the focus", () => {
  const ANSWERED: RatingView = {
    kind: "property", id: "a", kindLabel: "عقار", title: "شقة", rate: 4, body: "جيد", writtenAt: "2026-11-14T10:00:00.000Z",
    day: "2026-11-14", reply: "شكرًا", replyDay: "2026-11-15", raterName: "سارة", raterImageUrl: "", criteria: [],
  };
  const answerBlock = (answerRef?: { current: HTMLDivElement | null }) =>
    all(RatingTile({ r: ANSWERED, replyLabel: "ردّك", replierImageUrl: "", answerRef }) as unknown as El, (e) => e.props["data-reply"] !== undefined)[0];

  it("given a ref, the answer block is focusable but never in the Tab order; without one, as before", () => {
    expect(answerBlock({ current: null }).props.tabIndex).toBe(-1);
    expect(answerBlock().props.tabIndex).toBeUndefined();
  });
});
