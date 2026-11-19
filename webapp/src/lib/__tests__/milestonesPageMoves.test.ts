// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «مراحل المشروع», pressed, with React's hooks stood in: «إعادة المحاولة» under a first read that found no page reads the page
// again (MilestonesFailed), Enter in the add and edit sheet sends nothing and does what the app's field does (MilestoneSheetForm),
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
      days: inputs.filter((e) => e.props.type === "date"),
      details: all.find((e) => e.type === "textarea")!,
    };
  };

  it("the title's moves on to the details; the amount's lets the field go; a day's opens its picker — none sends", async () => {
    const f = await form();
    const focused: string[] = [];
    (f.details.props.ref as { current: unknown }).current = { focus: () => focused.push("details") };
    const press = (field: El, k = keyed()) => { (field.props.onKeyDown as (e: unknown) => void)(k.e); return k.did; };
    expect(press(f.title)).toEqual(["held"]);
    expect(focused).toEqual(["details"]);
    expect(press(f.amount)).toEqual(["held", "let go"]);
    expect(f.amount.props.enterKeyHint).toBe("done");
    expect(f.days).toHaveLength(2);
    for (const day of f.days) expect(press(day)).toEqual(["held", "picker"]);
    expect(f.sent).toEqual([]);
    // The details' Enter is a new line: no hand on it.
    expect(f.details.props.onKeyDown).toBeUndefined();
  });

  it("another key, and an Enter still composing a word, are left alone", async () => {
    const f = await form();
    for (const field of [f.title, f.amount, f.days[0]]) {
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
    // The app's: `_today` and «منذ …» take the clock in the build itself.
    const app = dart("ui/pages/project_milestones_page.dart");
    expect(app).toContain("final DateTime now = (widget.clock ?? DateTime.now)();");
    expect(app).toContain("arabicRelativeTime(m.createdAt, now: (widget.clock ?? DateTime.now)())");
  });
});
