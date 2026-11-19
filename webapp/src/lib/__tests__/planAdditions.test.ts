// منصة مقاولون — G6 (owner, 7 Nov, first-hand: "Additions as own phase"; server 0381): on a completed project the
// customer adds work after the handover. The handed-over milestones are drawn as they were and sent back exactly as they
// were; the additions sit under «أعمال إضافية بعد التسليم», take a date, and come off again while unstarted; with no
// schedule yet, the first addition opens one. The board is run as a function, its state held by a stand-in for
// useState, as planDueDate.test.ts runs it.
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const engine = vi.hoisted(() => ({ save: vi.fn(), move: vi.fn(), setPhotos: vi.fn() }));
vi.mock("@/components/me/planChoice", () => ({ loadPlanEngine: async () => engine }));
vi.mock("@/components/ImagePicker", () => ({ ImagePicker: function ImagePicker() { return null; } }));

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const HEADING = "أعمال إضافية بعد التسليم";
// The milestones' own section title, above both groups whenever a schedule is drawn (project_plan_page.dart).
const STAGES = "المراحل";
const stage = (id: string, status: string, afterHandover: boolean, dueAt = "") =>
  ({ id, apiId: `api-${id}`, afterHandover, title: `مرحلة ${id}`, amount: 1000.5, status, updatedAt: "", note: "", dueAt, photos: [] });
const plan = (stages: unknown[]) => ({ contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", myRole: "customer", acceptedByContractor: true, stages });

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
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
const settle = () => new Promise((r) => setTimeout(r, 0));

async function draw(initial: unknown, o: { additions?: boolean; editable?: boolean } = {}) {
  const { PlanBoard, AddWork } = await import("@/components/me/PlanBoard");
  hooks.i = 0;
  const tree = PlanBoard({ customerPhone: "", serviceDate: P, viewer: "", initial: initial as never, editable: o.editable ?? false, additions: o.additions ?? true });
  return {
    tree,
    body: text(tree),
    dates: all(tree, (e) => e.type === "input" && e.props.type === "date"),
    removes: all(tree, (e) => e.type === "button" && text(e.props.children) === "حذف"),
    adds: all(tree, (e) => e.type === AddWork),
    headings: all(tree, (e) => e.type === "h2").map((e) => text(e.props.children)),
    creates: all(tree, (e) => e.type === "button" && text(e.props.children).includes("إنشاء الخطة")),
  };
}
const sent = () => engine.save.mock.calls.map((c) => c[1]);

beforeEach(() => {
  hooks.states = []; router.refresh.mockClear();
  engine.save.mockReset().mockImplementation(async () => ({ ok: true }));
});

describe("a completed project: work after the handover", () => {
  const done = () => plan([stage("s1", "paid", false, "2026-10-01"), stage("x1", "pending", true)]);

  it("the additions under their own heading, after the handover; a date and «حذف» on the addition alone", async () => {
    const d = await draw(done());
    expect(d.headings).toEqual([STAGES, HEADING]);
    expect(d.body.indexOf("مرحلة s1")).toBeLessThan(d.body.indexOf(HEADING));
    expect(d.body.indexOf(HEADING)).toBeLessThan(d.body.indexOf("مرحلة x1"));
    expect(d.dates).toHaveLength(1);
    expect(d.removes).toHaveLength(1);
    expect(d.adds).toHaveLength(1);
  });

  it("an addition is sent after every milestone as it was; removing one sends the rest as they were", async () => {
    const d = await draw(done());
    const work = { id: "s9", title: "مظلة", amount: 15000, dueAt: "" };
    expect(await (d.adds[0].props.onAdd as (w: unknown) => Promise<boolean>)(work)).toBe(true);
    (d.removes[0].props.onClick as () => void)();
    await settle();
    const s1 = { id: "s1", title: "مرحلة s1", amount: 1000.5, dueAt: "2026-10-01" };
    const x1 = { id: "x1", title: "مرحلة x1", amount: 1000.5, dueAt: "" };
    expect(sent()).toEqual([[s1, x1, work], [s1]]);
    expect(engine.save.mock.calls.every((c) => c[2] === null)).toBe(true);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it("a started addition keeps no «حذف»; a handed-over milestone never shows one", async () => {
    const d = await draw(plan([stage("s1", "pending", false), stage("x1", "inProgress", true)]));
    expect(d.removes).toHaveLength(0);
  });

  it("with no schedule yet the first addition opens one, alone; the in-progress «إنشاء الخطة» is not drawn", async () => {
    const d = await draw(null);
    expect(d.creates).toHaveLength(0);
    expect(d.adds).toHaveLength(1);
    const work = { id: "s9", title: "مظلة", amount: 15000, dueAt: "" };
    await (d.adds[0].props.onAdd as (w: unknown) => Promise<boolean>)(work);
    expect(sent()).toEqual([[work]]);
  });

  it("a project still in progress, or on Firebase: no heading, no additions, no «حذف»", async () => {
    const d = await draw(plan([stage("s1", "pending", false)]), { additions: false, editable: true });
    expect(d.headings).toEqual([STAGES]);
    expect(d.adds).toHaveLength(0);
    expect(d.removes).toHaveLength(0);
    const none = await draw(null, { additions: false, editable: false });
    expect(none.adds).toHaveLength(0);
  });

  it("the contractor reads the heading and moves an addition, but adds and removes nothing", async () => {
    const p = { ...done(), myRole: "contractor" };
    const d = await draw(p);
    expect(d.headings).toEqual([STAGES, HEADING]);
    expect(d.adds).toHaveLength(0);
    expect(d.removes).toHaveLength(0);
    expect(d.dates).toHaveLength(0);
  });
});

describe("«إضافة أعمال إضافية»: the form", () => {
  async function form(onAdd: (w: unknown) => Promise<boolean>) {
    const { AddWork } = await import("@/components/me/PlanBoard");
    const render = () => { hooks.i = 0; return AddWork({ busy: false, error: null, onAdd }); };
    return render;
  }
  const button = (t: unknown, label: string) => all(t, (e) => e.type === "button" && text(e.props.children) === label)[0];
  const input = (t: unknown, label: string) => all(t, (e) => e.type === "input" && e.props["aria-label"] === label)[0];
  const alert = (t: unknown) => all(t, (e) => e.props.role === "alert").map((e) => text(e.props.children));
  const submit = async (t: unknown) => {
    ((all(t, (e) => e.type === "form")[0].props.onSubmit) as (e: unknown) => void)({ preventDefault() {} });
    await settle();
  };

  it("a name and a whole amount, in the app editor's words; then the milestone with a key of its own", async () => {
    hooks.states = [];
    const onAdd = vi.fn(async () => true);
    const render = await form(onAdd);
    (button(render(), "إضافة أعمال إضافية").props.onClick as () => void)();
    await submit(render());
    expect(alert(render())).toEqual(["اكتب اسمًا لكل مرحلة"]);
    // The app's caps (project_plan_editor_page.dart and its addition dialog): a name of 80, an amount of 9 digits.
    expect([input(render(), "اسم المرحلة").props.maxLength, input(render(), "المبلغ").props.maxLength]).toEqual([80, 9]);
    (input(render(), "اسم المرحلة").props.onChange as (e: unknown) => void)({ target: { value: "  مظلة  " } });
    await submit(render());
    expect(alert(render())).toEqual(["اكتب مبلغًا صحيحًا لكل مرحلة"]);
    expect(onAdd).not.toHaveBeenCalled();
    (input(render(), "المبلغ").props.onChange as (e: unknown) => void)({ target: { value: "١٥٠٠٠" } });
    await submit(render());
    expect(onAdd).toHaveBeenCalledTimes(1);
    const [work] = onAdd.mock.calls[0] as unknown as [{ id: string; title: string; amount: number; dueAt: string }];
    expect(work).toMatchObject({ title: "مظلة", amount: 15000, dueAt: "" });
    expect(work.id).toMatch(/^s\d+$/);
    // Saved: the form closes, back to its button.
    expect(button(render(), "إضافة أعمال إضافية")).toBeTruthy();
  });
});

describe("the wire and the words", () => {
  it("planFromView carries afterHandover from the API's stage", async () => {
    const { planFromView } = await import("@/lib/data/myPlan");
    const st = (afterHandover: boolean) => ({ id: "i", key: "k", ordinal: 1, title: "t", amount: 1, status: "pending", note: "", dueAt: null, updatedAt: "2026-11-01T00:00:00Z", photos: [], afterHandover });
    const v = { requestId: P, contractorName: "", createdAt: "", myRole: "customer", acceptedAt: null, stages: [st(false), st(true)] };
    expect(planFromView(v as never).stages.map((s) => s.afterHandover)).toEqual([false, true]);
  });

  it("handover_kept reads as its sentence", async () => {
    const { planMessage } = await import("@/lib/api/planMessages");
    expect(planMessage({ status: 409, code: "conflict", reason: "handover_kept" } as never))
      .toBe("لا يمكن تغيير مراحل ما قبل التسليم، تُضاف الأعمال الإضافية بعدها");
  });
});
