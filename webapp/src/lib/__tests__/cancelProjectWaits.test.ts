// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «إلغاء المشروع» while its cancel is out (the app's `_cancelling`, under which «both of the card's exits wait for it»): the
// close card around the button is told when the cancel is sent and when it is refused, never after one that landed (the page
// reads again and the card goes with the hire), and the button itself waits. Pressed with React's hooks stood in.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  cells: [] as unknown[], at: 0, asked: null as unknown, told: [] as boolean[], given: true,
  answer: null as null | (() => Promise<unknown>), sent: 0, refreshed: 0, timers: [] as Array<() => void>,
}));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return {
    ...real,
    useState: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = typeof init === "function" ? (init as () => unknown)() : init;
      return [hooks.cells[i], (v: unknown) => { hooks.cells[i] = typeof v === "function" ? (v as (was: unknown) => unknown)(hooks.cells[i]) : v; }];
    },
    useContext: (context: unknown) => {
      hooks.asked = context;
      return hooks.given ? (sending: boolean) => { hooks.told.push(sending); } : null;
    },
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => { hooks.refreshed++; } }) }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/components/milestones/MilestoneDialog", () => ({
  useDialogId: () => "h",
  MilestoneDialog: function MilestoneDialog(p: { children?: unknown }) { return p.children ?? null; },
}));
vi.mock("@/lib/api/offers", () => ({ cancelProject: () => { hooks.sent++; return hooks.answer!(); } }));

const DART = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8");

type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const elements = (node: unknown, out: El[] = []): El[] => {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
};
const flush = () => new Promise((r) => setTimeout(r, 0));
const REFUSED = { ok: false, status: 409, error: { code: "conflict", reason: "not_cancellable" } };

beforeEach(() => {
  Object.assign(hooks, { cells: [], at: 0, asked: null, told: [], given: true, answer: null, sent: 0, refreshed: 0, timers: [] });
});
afterEach(() => vi.unstubAllGlobals());

/** The button and its two steps, drawn again after each press with their state kept; `yes` the step's red button. */
async function opened() {
  const { CancelProject } = await import("@/components/me/CancelProject");
  const { MilestoneButton } = await import("@/components/milestones/MilestoneButton");
  const draw = () => {
    hooks.at = 0;
    const all = elements(CancelProject({ projectId: "p-1", contractorName: "مؤسسة فوز" }) as unknown as El);
    return {
      trigger: all.find((e) => e.type === "button")!,
      yes: all.find((e) => e.type === MilestoneButton && e.props.tone === "danger")!,
    };
  };
  const press = (el: El) => (el.props.onClick as () => void)();
  // «إلغاء المشروع», then step one's «متابعة الإلغاء»: nothing is sent yet, and nobody is told.
  press(draw().trigger);
  press(draw().yes);
  expect([hooks.sent, hooks.told]).toEqual([0, []]);
  return { draw, press };
}

describe("«إلغاء المشروع» while its cancel is out (the app's `_cancelling`)", () => {
  it("the card around it is told when the cancel is sent and when it is refused; the button waits meanwhile", async () => {
    const { CancelSending } = await import("@/components/me/CancelProject");
    const { draw, press } = await opened();
    expect(hooks.asked).toBe(CancelSending);
    let answer: (v: unknown) => void = () => {};
    hooks.answer = () => new Promise((r) => { answer = r; });
    press(draw().yes);
    expect([hooks.sent, hooks.told]).toEqual([1, [true]]);
    expect(draw().trigger.props.disabled).toBe(true);
    answer(REFUSED);
    await flush();
    expect(hooks.told).toEqual([true, false]);
    expect(draw().trigger.props.disabled).toBe(false);
    // Cancelled or finished elsewhere meanwhile: the page reads again, as before.
    expect(hooks.refreshed).toBe(1);
  });

  it("a cancel that landed is never let go: its ✓, the page read again, and the card goes with the hire", async () => {
    vi.stubGlobal("window", { setTimeout: (run: () => void) => { hooks.timers.push(run); return 0; } });
    const { draw, press } = await opened();
    hooks.answer = async () => ({ ok: true, status: 200, data: null });
    press(draw().yes);
    await flush();
    expect(hooks.told).toEqual([true]);
    expect(draw().trigger.props.disabled).toBe(true);
    for (const run of hooks.timers) run();
    expect(hooks.refreshed).toBe(1);
    expect(hooks.told).toEqual([true]);
    expect(draw().trigger.props.disabled).toBe(true);
  });

  it("with no card around it (no accepted quote: the cancel alone) nobody is told, and the cancel runs the same", async () => {
    hooks.given = false;
    const { draw, press } = await opened();
    hooks.answer = async () => REFUSED;
    press(draw().yes);
    await flush();
    expect([hooks.sent, hooks.told, hooks.refreshed]).toEqual([1, [], 1]);
    expect(draw().trigger.props.disabled).toBe(false);
  });

  it("the app's: both of the card's exits, and the cancel, wait while a cancel is out", () => {
    expect(DART).toContain("/// «إلغاء المشروع» under way: both of the card's exits wait for it.");
    expect(DART).toContain("bool get _hireBusy => _completing || _cancelling || _closing;");
    expect(DART).toContain("final bool busy = _hireBusy;");
    expect(DART).toContain("onPressed: busy ? null : _confirmCancel,");
    expect(DART).toContain("setState(() => _cancelling = true);\n    final bool ok = await _usersCubit.cancelAskedServiceFromCubit(widget.askedService);");
  });
});

describe("the close card waits while «إلغاء المشروع» is out (the app's `_cancelling`: both of the card's exits)", () => {
  const CARD = readFileSync(join(__dirname, "..", "..", "components/me/CompleteProject.tsx"), "utf8");
  it("hands its setter to the button below it, through the neutral cancelSending module, not the button's file", () => {
    expect(CARD).toContain('import { CancelSending } from "@/components/me/cancelSending";');
    expect(CARD).not.toContain('from "@/components/me/CancelProject"');
    expect(CARD).toMatch(/<CancelSending\.Provider value=\{setCancelling\}>\s*<fieldset/);
  });
  it("holds every step and the chat link while a cancel is out", () => {
    expect(CARD).toContain("const waits = (step: Step) => cancelling || (busy !== null && busy !== step);");
    expect(CARD).toContain("aria-disabled={busy !== null || cancelling || undefined}");
    expect(CARD).toContain('${busy !== null || cancelling ? "pointer-events-none opacity-60" : ""}');
  });
});
