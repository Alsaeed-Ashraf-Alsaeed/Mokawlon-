// منصة مقاولون — a milestone's due date is sent when the customer commits it, never on each change (the W-2p review's
// F1): typed by keyboard, a date input reads as a whole date the moment the year's first digit lands, and the board
// saved 20/12/2026 as year 0002 — and on the new backend every save also clears the contractor's acceptance and tells
// them. The board is run here as a function, its state held by a stand-in for useState, so a change, a key and a press
// are each the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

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
const engine = vi.hoisted(() => ({
  answer: { ok: true } as { ok: true } | { ok: false; message: string },
  save: vi.fn(), move: vi.fn(), setPhotos: vi.fn(),
}));
vi.mock("@/components/me/planChoice", () => ({ loadPlanEngine: async () => engine }));
vi.mock("@/components/ImagePicker", () => ({ ImagePicker: function ImagePicker() { return null; } }));

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const stage = (id: string, status: string, dueAt = "") =>
  ({ id, apiId: `api-${id}`, title: `مرحلة ${id}`, amount: 1000, status, updatedAt: "", note: "", dueAt, photos: [] });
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

let initial = plan([stage("s1", "pending"), stage("s2", "pending", "2026-11-01")]);
async function draw() {
  const { PlanBoard } = await import("@/components/me/PlanBoard");
  hooks.i = 0;
  const tree = PlanBoard({ customerPhone: "", serviceDate: P, viewer: "", initial: initial as never });
  const dates = all(tree, (e) => e.type === "input" && e.props.type === "date");
  const saves = all(tree, (e) => e.type === "button" && text(e.props.children) === "حفظ الموعد");
  const alert = all(tree, (e) => e.props.role === "alert").map((e) => text(e.props.children));
  return { dates, saves, alert };
}
const type = async (n: number, value: string) => ((await draw()).dates[n].props.onChange as (e: unknown) => void)({ target: { value } });
const settle = () => new Promise((r) => setTimeout(r, 0));
const sentDays = () => engine.save.mock.calls.map((c) => (c[1] as Array<{ dueAt: string }>).map((s) => s.dueAt));

beforeEach(() => {
  hooks.states = []; engine.answer = { ok: true }; router.refresh.mockClear();
  engine.save.mockReset().mockImplementation(async () => engine.answer);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-23T09:00:00Z"));
  initial = plan([stage("s1", "pending"), stage("s2", "pending", "2026-11-01")]);
});
afterEach(() => { vi.useRealTimers(); });

describe("a milestone's due date, as the customer types it", () => {
  it("typed by keyboard it sends nothing; «حفظ الموعد» sends the whole date, once, then the page is read again", async () => {
    // What Chromium reports as 20, 12, 2026 are typed in ar-SA: a whole date from the year's first digit on.
    for (const value of ["0002-12-20", "0020-12-20", "0202-12-20", "2026-12-20"]) await type(0, value);
    expect(engine.save).not.toHaveBeenCalled();
    const { dates, saves } = await draw();
    expect(dates[0].props.value).toBe("2026-12-20");
    expect(saves).toHaveLength(1);
    (saves[0].props.onClick as () => void)();
    await settle();
    // Every milestone as the page read it, the one typed into changed; no first-draft identity.
    expect(sentDays()).toEqual([["2026-12-20", "2026-11-01"]]);
    expect(engine.save.mock.calls[0][2]).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("Enter commits as the button does; any other key does nothing", async () => {
    await type(0, "2026-12-20");
    const keyed = async (key: string) => {
      const preventDefault = vi.fn();
      ((await draw()).dates[0].props.onKeyDown as (e: unknown) => void)({ key, preventDefault });
      await settle();
      return preventDefault;
    };
    expect((await keyed("Tab")).mock.calls).toHaveLength(0);
    expect(engine.save).not.toHaveBeenCalled();
    expect((await keyed("Enter")).mock.calls).toHaveLength(1);
    expect(sentDays()).toEqual([["2026-12-20", "2026-11-01"]]);
  });

  it("a day before today in Riyadh refused before a byte, in its sentence; today and a blank are sent", async () => {
    // 00:30 on the 24th in Riyadh, still the 23rd in UTC: the 23rd is yesterday.
    vi.setSystemTime(new Date("2026-10-23T21:30:00Z"));
    const commit = async (n: number, value: string) => {
      await type(n, value);
      ((await draw()).saves[0].props.onClick as () => void)();
      await settle();
      return (await draw()).alert;
    };
    expect(await commit(0, "2026-10-23")).toEqual(["لا يمكن أن يكون موعد المرحلة قبل اليوم"]);
    expect(await commit(0, "0002-12-20")).toEqual(["لا يمكن أن يكون موعد المرحلة قبل اليوم"]);
    expect(await commit(0, "20262-12-20")).toEqual(["اختر تاريخًا صحيحًا"]);
    expect(engine.save).not.toHaveBeenCalled();
    expect(await commit(0, "2026-10-24")).toEqual([]);
    // A blank clears the milestone's date.
    initial = plan([stage("s1", "pending"), stage("s2", "pending", "2026-11-01")]);
    hooks.states = [];
    await commit(1, "");
    expect(sentDays()).toEqual([["2026-10-24", "2026-11-01"], ["", ""]]);
  });

  it("the button only while the typed date differs from the page's, and gone once the page reads the saved one", async () => {
    expect((await draw()).saves).toHaveLength(0);
    await type(1, "2026-11-01");
    expect((await draw()).saves).toHaveLength(0);
    await type(1, "2026-11-05");
    expect((await draw()).saves).toHaveLength(1);
    ((await draw()).saves[0].props.onClick as () => void)();
    await settle();
    initial = plan([stage("s1", "pending"), stage("s2", "pending", "2026-11-05")]);
    const after = await draw();
    expect(after.saves).toHaveLength(0);
    expect(after.dates[1].props.value).toBe("2026-11-05");
  });

  it("a refused save keeps the typed date, says why, and offers the button again", async () => {
    engine.answer = { ok: false, message: "لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها" };
    await type(0, "2026-12-20");
    ((await draw()).saves[0].props.onClick as () => void)();
    await settle();
    const after = await draw();
    expect(after.alert).toEqual(["لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها"]);
    expect(after.dates[0].props.value).toBe("2026-12-20");
    expect(after.saves).toHaveLength(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
