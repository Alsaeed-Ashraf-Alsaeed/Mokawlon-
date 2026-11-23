// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «إلغاء المشروع» from «مشاريعي»'s card (the app's b061ffde3, my_requests_page.dart `_actions` and `_cancel`; the owner, 22 Nov 2026,
// «3-fix it»): while the work is under way the menu's last row is «إلغاء المشروع» in place of the «حذف» the server refuses for a
// hired project (`request_hired`). It is the project page's two steps, the first naming the hired contractor read once on the tap
// («المقاول» if that read fails), the cancel door, «تم إلغاء المشروع», and the list read again; a refusal says its own words and the
// card stays as it was. Pressed with React's hooks stood in, as cancelProjectWaits.test.ts presses the project page's button.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ cells: [] as unknown[], at: 0, refreshed: 0 }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return {
    ...real,
    useState: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = typeof init === "function" ? (init as () => unknown)() : init;
      return [hooks.cells[i], (v: unknown) => { hooks.cells[i] = typeof v === "function" ? (v as (was: unknown) => unknown)(hooks.cells[i]) : v; }];
    },
    useEffect: () => {},
    // A ref keeps its object between draws, as React's does: a latch set by one tap is seen by the next.
    useRef: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = { current: init };
      return hooks.cells[i];
    },
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => { hooks.refreshed++; } }) }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: () => null }));
// The build's engine, for the close and the delete (the cancel's door is the API's own, stood in for by `fetch` below).
const engine = vi.hoisted(() => ({ calls: [] as string[], answer: { ok: true } as { ok: boolean; message?: string } }));
vi.mock("@/components/me/requestChoice", () => ({
  loadRequestEngine: async () => ({
    setOpen: async (p: { id: string }, open: boolean) => { engine.calls.push(`setOpen ${p.id} ${open}`); return engine.answer; },
    withdraw: async (p: { id: string }) => { engine.calls.push(`withdraw ${p.id}`); return engine.answer; },
  }),
}));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const LIST = `GET /api/v1/requests/${P}/applications?limit=1`;
const CANCEL = `POST /api/v1/requests/${P}/cancel`;
type Answer = [number, unknown] | "throws";

/** Stands in for the network: each call by its `METHOD url`, an answer by status and body; any other is a 500. */
function api(routes: Record<string, Answer>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(call);
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => {
  Object.assign(hooks, { cells: [], at: 0, refreshed: 0 });
  engine.calls = [];
  engine.answer = { ok: true };
});
afterEach(() => vi.unstubAllGlobals());

type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const elements = (node: unknown, out: El[] = []): El[] => {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
};
/** Every string a subtree draws, in order. */
const texts = (node: unknown): string[] => {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node && typeof node === "object" && "props" in node) return texts((node as El).props.children);
  return [];
};
const flush = () => new Promise((r) => setTimeout(r, 0));

/** The card for one project, drawn again after each press with its state kept. */
async function card(status: string, over: { cancelled?: boolean } = {}) {
  const { MyRequestActions } = await import("@/components/me/MyRequestActions");
  // A fresh card: its state starts empty, whatever card was drawn before.
  hooks.cells = [];
  hooks.at = 0;
  const draw = () => {
    hooks.at = 0;
    return MyRequestActions({ phone: "", date: P, status: status as never, cancelled: over.cancelled ?? false, applicationsCount: 2 }) as unknown as El;
  };
  const press = (el: El) => (el.props.onClick as () => void)();
  const button = (label: string) => elements(draw()).find((e) => e.type === "button" && texts(e).join("") === label);
  /** «إجراءات», pressed: the menu's rows, as drawn. */
  const menu = () => {
    press(elements(draw()).find((e) => e.props["aria-label"] === "إجراءات")!);
    return elements(draw()).filter((e) => e.props.role === "menuitem" && e.type === "button").map((e) => texts(e).join(""));
  };
  const sheet = () => elements(draw()).find((e) => e.props["data-cancel-step"] !== undefined);
  const said = () => texts(draw()).join("|");
  return { draw, press, button, menu, sheet, said };
}

describe("the menu's last row: «إلغاء المشروع» while the work is under way, else «حذف»", () => {
  it("under way is `inProgress` alone: a cancelled project is closed, and its «حذف» is back", async () => {
    const { workUnderWay } = await import("@/lib/models/myProject");
    expect(workUnderWay("inProgress")).toBe(true);
    for (const s of ["open", "closed", "pending", "rejected", "completed"]) expect(workUnderWay(s), s).toBe(false);
    // The app's: `final bool underWay = askedService.isInProgress;`, `isInProgress => status == AskedServiceStatus.inProgress`.
    const page = dart("mobile-app/lib/ui/pages/my_requests_page.dart");
    expect(page).toContain("final bool underWay = askedService.isInProgress;");
    expect(dart("mobile-app/lib/data/models/asked_service_model.dart")).toContain("bool get isInProgress => status == AskedServiceStatus.inProgress;");
  });

  it("in progress the menu says «إلغاء المشروع» and not «حذف»; in every other state «حذف» and not «إلغاء المشروع»", async () => {
    const under = await (await card("inProgress")).menu();
    expect(under.at(-1)).toBe("إلغاء المشروع");
    expect(under).not.toContain("حذف");
    for (const [status, cancelled] of [["open", false], ["closed", false], ["pending", false], ["rejected", false], ["completed", false], ["closed", true]] as const) {
      const rows = await (await card(status, { cancelled })).menu();
      expect(rows.at(-1), `${status} ${cancelled}`).toBe("حذف");
      expect(rows, `${status} ${cancelled}`).not.toContain("إلغاء المشروع");
    }
  });

  it("the app's words and rows: kCancelProjectButton in the menu, the project page's two steps, the toasts", () => {
    const page = dart("mobile-app/lib/ui/pages/my_requests_page.dart");
    const section = dart("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("const String kCancelProjectButton = 'إلغاء المشروع';");
    expect(section).toContain("const String kCancelProjectDone = 'تم إلغاء المشروع';");
    expect(page).toContain("child: Text(kCancelProjectButton, style: TextStyle(fontSize: 12.5.r, color: const Color(0xFFB3261E))),");
    expect(page).toContain("child: Text('حذف', style: TextStyle(fontSize: 12.5.r, color: const Color(0xFFB3261E))),");
    // The steps and the toasts are ONE helper since ba3d5395d (the board's own card runs it too: boardOwn.test.ts), which the
    // menu's `_cancel` runs with its spinner.
    expect(page).toContain("Future<void> _cancel() => cancelProjectFromCard(context, askedService, busy: (bool on) {");
    const helper = section.slice(section.indexOf("Future<bool> cancelProjectFromCard("), section.indexOf("/// The profile a quote from the API opens"));
    expect(helper).toContain("final bool confirmed = await confirmCancelProject(context, contractorName: contractor);");
    expect(helper).toContain("showDoneToast(kCancelProjectDone, context);");
    expect(helper).toContain("showAlertToast(writeFailureText(cubit.lastRequestFailure, otherwise: kCancelProjectFailed), context);");
  });
});

describe("the two steps, from the card", () => {
  const FIRST = (who: string) => `انتبه: قبلت عرض ${who}. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.`;
  const HIRE = { approved: { contractor: { name: "مؤسسة السباكة" } }, items: [], nextCursor: null };

  /** The tap on «إلغاء المشروع», and the first step once the contractor is read. */
  async function opened(routes: Record<string, Answer>) {
    const calls = api(routes);
    const c = await card("inProgress");
    expect(c.menu().at(-1)).toBe("إلغاء المشروع");
    c.press(c.draw() && elements(c.draw()).find((e) => e.props.role === "menuitem" && texts(e).join("") === "إلغاء المشروع")!);
    await flush();
    return { c, calls };
  }

  it("the hired contractor is read once, on the tap, and the first step names them; «المقاول» when the read fails or names nobody", async () => {
    const { c, calls } = await opened({ [LIST]: [200, HIRE] });
    expect(calls).toEqual([LIST]);
    const first = c.sheet()!;
    expect(first.props["data-cancel-step"]).toBe(1);
    expect(texts(first)).toEqual(expect.arrayContaining(["إلغاء المشروع؟", FIRST("مؤسسة السباكة"), "يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.", "متابعة الإلغاء", "تراجع"]));
    for (const routes of [{ [LIST]: [500, null] }, { [LIST]: [404, { error: { code: "not_found" } }] }, { [LIST]: "throws" }, { [LIST]: [200, { approved: null, items: [], nextCursor: null }] }] as Record<string, Answer>[]) {
      hooks.cells = []; hooks.at = 0;
      const { c: again } = await opened(routes);
      expect(texts(again.sheet()), JSON.stringify(routes)).toContain(FIRST("المقاول"));
    }
  });

  it("«متابعة الإلغاء» goes on to the last word and sends nothing; the cancel is sent by its yes alone, then «تم إلغاء المشروع» and the list read again", async () => {
    const { c, calls } = await opened({ [LIST]: [200, HIRE], [CANCEL]: [200, { status: "closed" }] });
    c.press(c.button("متابعة الإلغاء")!);
    const last = c.sheet()!;
    expect(last.props["data-cancel-step"]).toBe(2);
    expect(texts(last)).toEqual(expect.arrayContaining(["إلغاء المشروع نهائيًا؟", "لا يمكن التراجع عن هذا.", "نعم، ألغِ المشروع", "تراجع"]));
    expect(calls).toEqual([LIST]);
    expect(hooks.refreshed).toBe(0);
    c.press(c.button("نعم، ألغِ المشروع")!);
    await flush();
    expect(calls).toEqual([LIST, CANCEL]);
    expect(c.sheet()).toBeUndefined();
    expect(c.said()).toContain("تم إلغاء المشروع");
    expect(hooks.refreshed).toBe(1);
  });

  it("«تراجع» at either step closes the sheet and sends nothing", async () => {
    for (const step of [1, 2]) {
      hooks.cells = []; hooks.at = 0;
      const { c, calls } = await opened({ [LIST]: [200, HIRE], [CANCEL]: [200, { status: "closed" }] });
      if (step === 2) c.press(c.button("متابعة الإلغاء")!);
      expect(c.sheet()!.props["data-cancel-step"]).toBe(step);
      c.press(c.button("تراجع")!);
      await flush();
      expect(c.sheet(), `step ${step}`).toBeUndefined();
      expect(calls, `step ${step}`).toEqual([LIST]);
      expect(hooks.refreshed).toBe(0);
    }
  });

  it("a refusal says its own words, the card stays as it was (no read again), and the sheet is gone", async () => {
    const { c, calls } = await opened({
      [LIST]: [200, HIRE], [CANCEL]: [409, { error: { code: "conflict", reason: "not_cancellable" } }],
    });
    c.press(c.button("متابعة الإلغاء")!);
    c.press(c.button("نعم، ألغِ المشروع")!);
    await flush();
    expect(calls).toEqual([LIST, CANCEL]);
    expect(c.said()).toContain("لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن");
    expect(c.said()).not.toContain("تم إلغاء المشروع");
    expect(c.sheet()).toBeUndefined();
    expect(hooks.refreshed).toBe(0);
  });

  // The sheet that closes on the last «نعم» keeps its button while it leaves (MEDIUM, 260 ms), and that button's closure holds the
  // step it was drawn at: a double tap reaches the same answer twice. The cancel is irreversible, so it goes once, and the
  // refusal of a second one never overwrites «تم إلغاء المشروع» (fix FX7, from the review of push #6, S1).
  it("a double tap on the last step's yes sends the cancel ONCE, and the card says it was cancelled", async () => {
    const { c, calls } = await opened({ [LIST]: [200, HIRE], [CANCEL]: [200, { status: "closed" }] });
    c.press(c.button("متابعة الإلغاء")!);
    const yes = c.button("نعم، ألغِ المشروع")!;
    c.press(yes);
    c.press(yes);
    await flush();
    expect(calls.filter((x) => x === CANCEL)).toHaveLength(1);
    expect(hooks.refreshed).toBe(1);
    expect(c.said()).toContain("تم إلغاء المشروع");
  });

  it("a tap on that button after the cancel has landed, while the sheet is still leaving, sends nothing more (a fast answer does not reopen the door)", async () => {
    const { c, calls } = await opened({ [LIST]: [200, HIRE], [CANCEL]: [200, { status: "closed" }] });
    c.press(c.button("متابعة الإلغاء")!);
    const yes = c.button("نعم، ألغِ المشروع")!;
    c.press(yes);
    await flush();
    expect(c.said()).toContain("تم إلغاء المشروع");
    c.press(yes);
    await flush();
    expect(calls.filter((x) => x === CANCEL)).toHaveLength(1);
    expect(hooks.refreshed).toBe(1);
    expect(c.said()).toContain("تم إلغاء المشروع");
  });

  it("the latch belongs to ONE question: after a refusal the cancel asked again is sent again", async () => {
    const routes: Record<string, Answer> = { [LIST]: [200, HIRE], [CANCEL]: [409, { error: { code: "conflict", reason: "not_cancellable" } }] };
    const { c, calls } = await opened(routes);
    c.press(c.button("متابعة الإلغاء")!);
    c.press(c.button("نعم، ألغِ المشروع")!);
    await flush();
    expect(c.said()).toContain("لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن");
    // Asked again from the menu: the first step, the last word, and the second send goes.
    routes[CANCEL] = [200, { status: "closed" }];
    c.menu();
    c.press(elements(c.draw()).find((e) => e.props.role === "menuitem" && texts(e).join("") === "إلغاء المشروع")!);
    await flush();
    c.press(c.button("متابعة الإلغاء")!);
    c.press(c.button("نعم، ألغِ المشروع")!);
    await flush();
    expect(calls.filter((x) => x === CANCEL)).toHaveLength(2);
    expect(c.said()).toContain("تم إلغاء المشروع");
    expect(hooks.refreshed).toBe(1);
  });

  it("the page's own words and steps are the ones used: the project page's cancelSteps, and the same door (no second copy of either)", () => {
    const actions = readFileSync(join(__dirname, "..", "..", "components/me/MyRequestActions.tsx"), "utf8");
    expect(actions).toContain('} from "@/components/me/CancelProject";');
    expect(actions).toContain("const step = cancelSteps(hired)[cancelStep - 1];");
    expect(actions).toContain("const answer = cancelAnswer(cancelStep, yes);");
    // The same door, told a taken-down project is read-only (0384, 0511): `sendCancel` sends none for it.
    expect(actions).toContain("const done = await sendCancel(date, { takenDown });");
    expect(actions).toContain("const name = await hiredContractor(date);");
  });
});

// «إغلاق المشروع؟» and «حذف المشروع» are asked in the same sheet, and their yes is the same stale button for the sheet's exit: a double
// tap sends the write twice (the second of a delete is refused, and its failure line would replace «تم حذف المشروع»). Each is
// answered once per question, as the cancel is (fix FX7, from the review of push #6, S1: «the older delete and close sheets»).
describe("«إغلاق المشروع؟» and «حذف المشروع»: the yes of each is answered once", () => {
  const ASKS = [
    { name: "close", row: "إغلاق المشروع", yes: "نعم", write: `setOpen ${P} false`, said: "تم إغلاق الطلب" },
    { name: "delete", row: "حذف", yes: "حذف نهائي", write: `withdraw ${P}`, said: "تم حذف المشروع" },
  ];
  const ask = async (row: string) => {
    const c = await card("open");
    c.menu();
    c.press(elements(c.draw()).find((e) => e.props.role === "menuitem" && texts(e).join("") === row)!);
    return c;
  };

  for (const a of ASKS) {
    it(`${a.name}: a double tap on «${a.yes}» sends the write ONCE`, async () => {
      const c = await ask(a.row);
      const yes = c.button(a.yes)!;
      c.press(yes);
      c.press(yes);
      await flush();
      expect(engine.calls).toEqual([a.write]);
      expect(hooks.refreshed).toBe(1);
      expect(c.said()).toContain(a.said);
    });

    it(`${a.name}: a tap on «${a.yes}» after the write has landed, the sheet still leaving, sends nothing more`, async () => {
      const c = await ask(a.row);
      const yes = c.button(a.yes)!;
      c.press(yes);
      await flush();
      expect(c.said()).toContain(a.said);
      c.press(yes);
      await flush();
      expect(engine.calls).toEqual([a.write]);
      expect(hooks.refreshed).toBe(1);
      expect(c.said()).toContain(a.said);
    });

    it(`${a.name}: the latch belongs to ONE question: after a refusal, asked again, it is sent again`, async () => {
      engine.answer = { ok: false, message: "رفض الخادم" };
      const c = await ask(a.row);
      c.press(c.button(a.yes)!);
      await flush();
      expect(c.said()).toContain("رفض الخادم");
      engine.answer = { ok: true };
      c.menu();
      c.press(elements(c.draw()).find((e) => e.props.role === "menuitem" && texts(e).join("") === a.row)!);
      c.press(c.button(a.yes)!);
      await flush();
      expect(engine.calls).toEqual([a.write, a.write]);
      expect(c.said()).toContain(a.said);
    });
  }
});

describe("hiredContractor: GET …/applications?limit=1, the accepted quote's name, never a throw", () => {
  it("the name of `approved`, trimmed; '' for none, for a failed read and for a name that is no string", async () => {
    const { hiredContractor } = await import("@/lib/api/offers");
    api({ [LIST]: [200, { approved: { contractor: { name: "  مؤسسة السباكة " } } }] });
    expect(await hiredContractor(P)).toBe("مؤسسة السباكة");
    api({ [LIST]: [200, { approved: null }] });
    expect(await hiredContractor(P)).toBe("");
    api({ [LIST]: [200, { approved: { contractor: { name: 7 } } }] });
    expect(await hiredContractor(P)).toBe("");
    api({ [LIST]: [403, { error: { code: "forbidden" } }] });
    expect(await hiredContractor(P)).toBe("");
    api({ [LIST]: "throws" });
    expect(await hiredContractor(P)).toBe("");
    // The project's id is one path segment.
    const calls = api({});
    await hiredContractor("a/b");
    expect(calls).toEqual(["GET /api/v1/requests/a%2Fb/applications?limit=1"]);
  });
});
