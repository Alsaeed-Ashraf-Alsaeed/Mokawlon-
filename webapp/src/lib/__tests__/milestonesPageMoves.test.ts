// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «مراحل المشروع», pressed, with React's hooks stood in: «إعادة المحاولة» under a first read that found no page reads the page
// again (MilestonesFailed), Enter in the add and edit sheet sends nothing and does what the app's field does (MilestoneSheetForm),
// the sheet's two days open a month on the app's day, offer the app's days and refuse an end before the start only when sent,
// and the page takes the clock each time it is drawn anew (MilestonesPageView). Each against the app's Dart.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MorphButton } from "@/components/ui/MorphButton";

const hooks = vi.hoisted(() => ({ cells: [] as unknown[], at: 0, pending: false, transitions: 0, refreshed: 0 }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return {
    ...real,
    useState: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = typeof init === "function" ? (init as () => unknown)() : init;
      return [hooks.cells[i], (v: unknown) => { hooks.cells[i] = typeof v === "function" ? (v as (was: unknown) => unknown)(hooks.cells[i]) : v; }];
    },
    useRef: (v: unknown) => ({ current: v }),
    useEffect: () => {},
    useTransition: () => [hooks.pending, (run: () => void) => { hooks.transitions++; run(); }],
  };
});
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: () => {}, refresh: () => { hooks.refreshed++; } }),
}));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: () => {} }));
vi.mock("@/components/milestones/ConfirmStep", () => ({ useConfirmStep: () => [async () => true, null] }));
const api = vi.hoisted(() => ({ page: null as unknown }));
vi.mock("@/lib/api/milestones", () => ({
  readMilestones: async () => ({ ok: true, status: 200, data: api.page }),
  proposeMilestone: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  changeMilestone: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  askMilestoneDone: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  askMilestoneRemove: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  answerProjectAsk: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  withdrawProjectAsk: async () => ({ ok: false, status: 0, error: { code: "network" } }),
}));

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");

type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const elements = (node: unknown, out: El[] = []): El[] => {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
};
const fresh = () => { hooks.cells = []; hooks.at = 0; };

beforeEach(() => { fresh(); hooks.pending = false; hooks.transitions = 0; hooks.refreshed = 0; });

describe("«إعادة المحاولة» under a first read that found no page", () => {
  it("reads the page again as opening it does, its spinner turning while that runs, as the app's page does", async () => {
    const { MilestonesFailed, MILESTONES_RETRY } = await import("@/components/milestones/MilestonesFailed");
    const tree = MilestonesFailed({ text: "تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى" }) as unknown as El;
    const [button] = elements(tree).filter((e) => e.type === MorphButton);
    expect(button.props).toMatchObject({ state: "idle", children: MILESTONES_RETRY, busyLabel: MILESTONES_RETRY });
    expect(elements(tree).some((e) => e.type === "p" && e.props.children === "تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى")).toBe(true);
    (button.props.onClick as () => void)();
    expect([hooks.transitions, hooks.refreshed]).toEqual([1, 1]);
    hooks.pending = true;
    fresh();
    const busy = elements(MilestonesFailed({ text: "x" }) as unknown as El).filter((e) => e.type === MorphButton)[0];
    expect(busy.props.state).toBe("busy");
    expect(dart("ui/pages/project_milestones_page.dart")).toContain(`child: const Text('${MILESTONES_RETRY}'),`);
  });
});

describe("Enter in the add and edit sheet (the app's fields' actions)", () => {
  const keyed = (key = "Enter", isComposing = false) => {
    const did: string[] = [];
    return {
      did,
      e: {
        key, nativeEvent: { isComposing },
        preventDefault: () => did.push("held"),
        currentTarget: { blur: () => did.push("let go"), showPicker: () => did.push("picker") },
      },
    };
  };
  const form = async () => {
    const { MilestoneSheetForm } = await import("@/components/milestones/MilestoneSheet");
    const { CalendarPopover } = await import("@/components/ui/CalendarPopover");
    const sent: unknown[] = [];
    const tree = MilestoneSheetForm({
      mode: "add", otherName: "مؤسسة فوز", initial: null, today: "2026-12-01", headingId: "h",
      onSubmit: async (v) => (sent.push(v), null), onClose: () => {},
    }) as unknown as El;
    const all = elements(tree);
    const inputs = all.filter((e) => e.type === "input");
    return {
      sent,
      title: inputs.find((e) => e.props.enterKeyHint === "next")!,
      amount: inputs.find((e) => e.props.inputMode === "decimal")!,
      days: all.filter((e) => e.type === CalendarPopover),
      details: all.find((e) => e.type === "textarea")!,
    };
  };

  it("the title's moves on to the details; the amount's lets the field go; a day's is its button's press — none sends", async () => {
    const f = await form();
    const focused: string[] = [];
    (f.details.props.ref as { current: unknown }).current = { focus: () => focused.push("details") };
    const press = (field: El, k = keyed()) => { (field.props.onKeyDown as (e: unknown) => void)(k.e); return k.did; };
    expect(press(f.title)).toEqual(["held"]);
    expect(focused).toEqual(["details"]);
    expect(press(f.amount)).toEqual(["held", "let go"]);
    expect(f.amount.props.enterKeyHint).toBe("done");
    expect(f.days).toHaveLength(2);
    // A day is the calendar's trigger, a button: Enter is its own press, which opens the month (the trigger is drawn in
    // projectMilestonesSheets.test.ts), so the sheet hands it no key of its own.
    for (const day of f.days) expect(day.props.onKeyDown).toBeUndefined();
    expect(f.sent).toEqual([]);
    // The details' Enter is a new line: no hand on it.
    expect(f.details.props.onKeyDown).toBeUndefined();
  });

  it("another key, and an Enter still composing a word, are left alone", async () => {
    const f = await form();
    for (const field of [f.title, f.amount]) {
      for (const k of [keyed("a"), keyed("Enter", true)]) {
        (field.props.onKeyDown as (e: unknown) => void)(k.e);
        expect(k.did).toEqual([]);
      }
    }
  });

  it("the app's: the title moves on, and no field of the sheet sends it", () => {
    const sheet = dart("ui/widgets/milestones/milestone_sheets.dart");
    const title = sheet.slice(sheet.indexOf("key: const ValueKey<String>('milestoneTitle'),"), sheet.indexOf("key: const ValueKey<String>('milestoneDetails'),"));
    expect(title).toContain("textInputAction: TextInputAction.next,");
    expect(sheet).not.toContain("onSubmitted");
    expect(sheet).not.toContain("onEditingComplete");
    const amount = sheet.slice(sheet.indexOf("key: const ValueKey<String>('milestoneAmount'),"), sheet.indexOf("if (_failure != null)"));
    expect(amount).not.toContain("textInputAction");
    expect(sheet).toContain("onPressed: _sending ? null : () => _pick(start: start),");
  });
});

describe("the sheet's days: each a button that opens a month (V11's CalendarPopover; the app's `_dayButton` and `_pick`)", () => {
  const TODAY = "2026-12-01";
  // Today ∓ 3650 days (kMilestoneDaysAway 3660, less ten), counted on the calendar: two leap days fall between.
  const FIRST = "2016-12-03", LAST = "2036-11-28";
  const WAS = { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 4500 };
  const sheet = dart("ui/widgets/milestones/milestone_sheets.dart");
  const pickDart = sheet.slice(sheet.indexOf("Future<void> _pick({required bool start}) async {"), sheet.indexOf("Widget build(BuildContext context)"));

  /** The sheet's form, drawn again after each change with its state kept (the hooks stood in above). */
  const opened = async (initial: typeof WAS | null = null, onSubmit: (v: unknown) => Promise<unknown> = async () => null) => {
    const { MilestoneSheetForm } = await import("@/components/milestones/MilestoneSheet");
    const { CalendarPopover } = await import("@/components/ui/CalendarPopover");
    return () => {
      hooks.at = 0;
      const all = elements(MilestoneSheetForm({
        mode: initial ? "change" : "add", otherName: "مؤسسة فوز", initial, today: TODAY, headingId: "h",
        onSubmit: onSubmit as never, onClose: () => {},
      }) as unknown as El);
      const days = all.filter((e) => e.type === CalendarPopover);
      return { all, days, from: days[0], to: days[1], form: all.find((e) => e.type === "form")! };
    };
  };
  const pick = (day: El, on: string) => (day.props.onChange as (d: string) => void)(on);
  const type = (field: El | undefined, value: string) => (field!.props.onChange as (e: unknown) => void)({ target: { value } });
  const submit = (s: { form: El }) => (s.form.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
  const alerts = (all: El[]) => all.filter((e) => e.type === "p" && e.props.role === "alert").map((p) => [p.props.id, p.props.children]);

  it("each says its word, its month's heading and «اختر اليوم», as the app's day button and picker", async () => {
    const s = (await opened())();
    expect(s.days).toHaveLength(2);
    expect(s.days.map((d) => [d.props.label, d.props.heading, d.props.placeholder, d.props.value])).toEqual([
      ["من", "تاريخ البداية", "اختر اليوم", ""], ["إلى", "تاريخ النهاية", "اختر اليوم", ""],
    ]);
    expect(sheet).toContain("Text(start ? 'من' : 'إلى', style:");
    expect(sheet).toContain("final String words = day == null ? 'اختر اليوم' :");
    expect(pickDart).toContain("helpText: start ? 'تاريخ البداية' : 'تاريخ النهاية',");
  });

  it("both offer the same days, today ∓ (kMilestoneDaysAway − 10): «إلى» is not held after «من», as the app's pickers are not", async () => {
    const draw = await opened();
    let s = draw();
    for (const d of s.days) expect([d.props.today, d.props.min, d.props.max]).toEqual([TODAY, FIRST, LAST]);
    pick(s.from, "2026-12-20");
    s = draw();
    // A start picked moves where «إلى» opens, never its first day.
    expect([s.to.props.min, s.to.props.max]).toEqual([FIRST, LAST]);
    expect(pickDart).toContain("final DateTime first = today.subtract(const Duration(days: kMilestoneDaysAway - 10));");
    expect(pickDart).toContain("final DateTime last = today.add(const Duration(days: kMilestoneDaysAway - 10));");
    expect(pickDart).toContain("firstDate: first,\n      lastDate: last,");
  });

  it("a press on a day lets the field typed in last go first, so its keyboard does not rise again when the month closes (1e18f6ba2)", async () => {
    const { letGoOfTyping } = await import("@/components/milestones/MilestoneSheet");
    const field = (tag: string) => {
      const el = { blurred: 0, blur() { el.blurred++; }, matches: (sel: string) => sel.split(",").map((x) => x.trim()).includes(tag) };
      return el;
    };
    const s = (await opened())();
    // The two days sit in one row whose press, caught before the day's own, lets the focus go.
    const row = s.all.find((e) => e.type === "div" && typeof e.props.onClickCapture === "function")!;
    expect(elements(row.props.children).filter((e) => s.days.includes(e))).toHaveLength(2);
    const amount = field("input"), details = field("textarea"), dayButton = field("button");
    const was = (globalThis as { document?: unknown }).document;
    try {
      for (const held of [amount, details, dayButton]) {
        (globalThis as { document?: unknown }).document = { activeElement: held };
        (row.props.onClickCapture as () => void)();
      }
    } finally {
      (globalThis as { document?: unknown }).document = was;
    }
    expect([amount.blurred, details.blurred, dayButton.blurred]).toEqual([1, 1, 0]);
    letGoOfTyping(null);
    // The app's: the focus is let go before the picker opens.
    expect(pickDart).toContain("FocusManager.instance.primaryFocus?.unfocus();");
    expect(pickDart.indexOf("FocusManager.instance.primaryFocus?.unfocus();")).toBeLessThan(pickDart.indexOf("showDatePicker("));
  });

  it("each month opens on the day picked, else (for «إلى») the start, else today — the app's `initial`", async () => {
    const { opensOn } = await import("@/components/ui/calendar");
    const opens = (d: El) => opensOn({
      value: d.props.value as string, fallback: d.props.opensOn as string | undefined, today: TODAY, min: d.props.min as string, max: d.props.max as string,
    });
    let draw = await opened();
    let s = draw();
    expect([opens(s.from), opens(s.to)]).toEqual([TODAY, TODAY]);
    // The start picked: «إلى», with no day of its own, opens on it.
    pick(s.from, "2027-03-10");
    s = draw();
    expect(s.to.props.opensOn).toBe("2027-03-10");
    expect([opens(s.from), opens(s.to)]).toEqual(["2027-03-10", "2027-03-10"]);
    // The end picked first: «من» still opens on today (the app's `start ? null`), «إلى» on its own day.
    fresh();
    draw = await opened();
    s = draw();
    pick(s.to, "2026-12-24");
    s = draw();
    expect(s.from.props.opensOn).toBeUndefined();
    expect([opens(s.from), opens(s.to)]).toEqual([TODAY, "2026-12-24"]);
    // An edit: each on its own day.
    fresh();
    s = (await opened(WAS))();
    expect([opens(s.from), opens(s.to)]).toEqual(["2026-12-10", "2026-12-20"]);
    expect(pickDart).toContain("DateTime initial = (start ? _starts : _ends) ?? (start ? null : _starts) ?? today;");
  });

  it("«إلى» before «من» is picked as the app's picker lets it be, and refused when sent, under the days; a day picked again lets it go", async () => {
    const sent: unknown[] = [];
    // Each send is answered «no network», so the sheet stays open with what was typed (the app's refusal path).
    const draw = await opened(null, async (v) => { sent.push(v); return { code: "network" }; });
    let s = draw();
    type(s.all.find((e) => e.type === "input" && e.props.enterKeyHint === "next"), "التبليط");
    s = draw();
    type(s.all.find((e) => e.type === "input" && e.props.inputMode === "decimal"), "4500");
    s = draw();
    pick(s.from, "2026-12-20");
    s = draw();
    pick(s.to, "2026-12-10");
    s = draw();
    expect([s.from.props.value, s.to.props.value]).toEqual(["2026-12-20", "2026-12-10"]);
    expect(s.days.map((d) => d.props.invalid)).toEqual([false, false]);
    await submit(s);
    s = draw();
    expect(sent).toEqual([]);
    expect(s.days.map((d) => [d.props.invalid, d.props.describedBy])).toEqual([[true, "h-dates"], [true, "h-dates"]]);
    expect(alerts(s.all)).toEqual([["h-dates", "تاريخ النهاية قبل تاريخ البداية"]]);
    // The app's: `_check` refuses it on send; `_pick` lets the dates' refusal go.
    expect(sheet).toContain("} else if (ends.isBefore(starts)) {\n      errors['dates'] = kMilestoneFieldMessages['dates_reversed']!;");
    expect(pickDart).toContain("_errors = Map<String, String>.of(_errors)..remove('dates');");
    pick(s.to, "2026-12-25");
    s = draw();
    expect(s.days.map((d) => [d.props.invalid, d.props.describedBy])).toEqual([[false, undefined], [false, undefined]]);
    expect(alerts(s.all)).toEqual([]);
    await submit(s);
    expect(sent).toEqual([{ title: "التبليط", details: "", startsOn: "2026-12-20", endsOn: "2026-12-25", amount: 4500 }]);
  });

  it("while the sheet sends, both days are held, and let go when it answers (the app's `onPressed: _sending ? null`)", async () => {
    let answer: (v: unknown) => void = () => {};
    const draw = await opened(WAS, () => new Promise((r) => { answer = r; }));
    let s = draw();
    expect(s.days.map((d) => d.props.disabled)).toEqual([false, false]);
    type(s.all.find((e) => e.type === "input" && e.props.enterKeyHint === "next"), "التبليط والجدران");
    s = draw();
    const out = submit(s);
    s = draw();
    expect(s.days.map((d) => d.props.disabled)).toEqual([true, true]);
    answer({ code: "network" });
    await out;
    s = draw();
    expect(s.days.map((d) => d.props.disabled)).toEqual([false, false]);
    expect(sheet).toContain("onPressed: _sending ? null : () => _pick(start: start),");
  });
});

describe("the page's clock (MilestonesPageView)", () => {
  afterEach(() => vi.useRealTimers());

  it("the server's moment first, then the clock again each time the page is drawn anew — here a read — as the app's build takes it", async () => {
    const { milestonesPage } = await import("@/lib/models/projectMilestones");
    const page = milestonesPage({ requestId: "r", role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false, milestones: [] })!;
    api.page = page;
    const { MilestonesPageView } = await import("@/components/milestones/MilestonesPageView");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    MilestonesPageView({ chatId: "c-1", initial: page, otherName: "مؤسسة فوز", agreedPrice: null, now: "2026-12-01T09:00:00.000Z" });
    const now = () => (hooks.cells[1] as Date).toISOString();
    expect(now()).toBe("2026-12-01T09:00:00.000Z");
    const engine = hooks.cells[2] as { read(): Promise<void> };
    vi.setSystemTime(new Date("2026-12-01T11:30:00Z"));
    await engine.read();
    expect(now()).toBe("2026-12-01T11:30:00.000Z");
    // The app's: `_today` and «منذ …» take the clock in the build itself; `_today` is Riyadh's day (fc7315bbe's riyadhDate).
    const app = dart("ui/pages/project_milestones_page.dart");
    expect(app).toContain("DateTime get _today => riyadhDate((widget.clock ?? DateTime.now)());");
    expect(app).toContain("arabicRelativeTime(m.createdAt, now: (widget.clock ?? DateTime.now)())");
  });

  it("its day is Riyadh's, never the runtime's: 21:00 UTC is already the next day there, for the sheet and for every chip", async () => {
    const { milestonesPage } = await import("@/lib/models/projectMilestones");
    const page = milestonesPage({ requestId: "r", role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false,
      hiredOn: "2026-11-20", milestones: [] })!;
    const { MilestonesPageView } = await import("@/components/milestones/MilestonesPageView");
    const { MilestoneSheet } = await import("@/components/milestones/MilestoneSheet");
    const dayAt = (iso: string) => {
      fresh();
      const tree = MilestonesPageView({ chatId: "c-1", initial: page, otherName: "مؤسسة فوز", agreedPrice: null, now: iso });
      return elements(tree).find((e) => e.type === MilestoneSheet)!.props.today;
    };
    expect(dayAt("2026-12-01T20:59:00.000Z")).toBe("2026-12-01");
    expect(dayAt("2026-12-01T21:00:00.000Z")).toBe("2026-12-02");
  });
});
