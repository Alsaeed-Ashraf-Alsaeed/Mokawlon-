// منصة مقاولون — «حذف» at the top of a customer's own project page, as the app's full_asked_service_page.dart asks it
// (`_confirmDelete`): the question first, in the app's words and V's Dialog, never the browser's own box; «إلغاء», nothing
// sent; «حذف», the build's request engine's delete and the customer back on «مشاريعي», as the app pops the page; a
// refusal the engine's sentence, a failure the app's «تعذر حذف الطلب، حاول مرة أخرى». ProjectOwnerActions runs as a
// function, its state held by stand-ins for React's hooks, so a tap is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, pushed: [] as string[] }));
const engine = vi.hoisted(() => ({ asked: [] as unknown[], answer: { ok: true } as unknown, throws: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: (href: string) => { hooks.pushed.push(href); } }),
}));
vi.mock("@/components/me/requestChoice", () => ({
  loadRequestEngine: async () => ({
    withdraw: async (args: unknown) => {
      engine.asked.push(args);
      if (engine.throws) throw new Error("chunk");
      return engine.answer;
    },
  }),
}));

import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import { Dialog } from "@/components/ui/Dialog";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  // The Dialog's answers are a prop of its own, not its children.
  if (el.props.actions) all(el.props.actions, type, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const draw = () => {
  hooks.i = 0;
  return ProjectOwnerActions({ phone: "", projectId: P, editHref: `/me/requests/${P}/edit` }) as unknown;
};
const dialog = () => {
  const d = all(draw(), Dialog);
  expect(d).toHaveLength(1);
  return d[0];
};
const question = () => {
  const d = dialog();
  return {
    open: d.props.open, role: d.props.role, tone: d.props.tone, title: d.props.title, body: d.props.description,
    answers: all(d.props.actions, "button").map(text),
  };
};
/** The «حذف» pill at the top: outside the question, the button that says «حذف». */
const tapDelete = async () => {
  const pill = all((draw() as El).props.children, "button").find((b) => text(b).includes("حذف") && !all(dialog().props.actions, "button").includes(b));
  expect(pill, "«حذف»").toBeDefined();
  (pill!.props.onClick as () => void)();
  await settle();
};
async function answer(yes: boolean) {
  await tapDelete();
  const b = all(dialog().props.actions, "button").find((x) => text(x) === (yes ? "حذف" : "إلغاء"));
  expect(b).toBeDefined();
  (b!.props.onClick as () => void)();
  await settle();
}
/** The words said with role="alert" (the error under the doors), wherever they are drawn. */
const alerts = () => {
  const out: string[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const el = node as El;
    if (el.props.role === "alert") out.push(text(el.props.children));
    visit(el.props.children);
  };
  visit(draw());
  return out;
};

beforeEach(() => {
  Object.assign(hooks, { states: [], i: 0, pushed: [] });
  Object.assign(engine, { asked: [], answer: { ok: true }, throws: false });
  vi.stubGlobal("window", { confirm: () => { throw new Error("the browser's confirm box was asked"); } });
});
afterEach(() => vi.unstubAllGlobals());

describe("«حذف» on a customer's own project, as the app's `_confirmDelete`", () => {
  it("the question's words are the app's AlertDialog's, word for word", () => {
    const page = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/full_asked_service_page.dart"), "utf8");
    const asked = page.slice(page.indexOf("Future<void> _confirmDelete() async {"), page.indexOf("if (confirmed != true || !mounted) return;"));
    expect(asked.length).toBeGreaterThan(0);
    for (const w of ["حذف المشروع", "هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.", "إلغاء"]) expect(asked).toContain(`'${w}'`);
    // «حذف» in red: the app's TextButton paints it Colors.red.shade700.
    expect(asked).toContain("child: Text('حذف', style: TextStyle(color: Colors.red.shade700)),");
    expect(page).toContain("otherwise: 'تعذر حذف الطلب، حاول مرة أخرى'");
  });

  it("asked first in V's Dialog (never the browser's box), nothing sent; «إلغاء» closes it and sends nothing", async () => {
    expect(question().open).toBe(false);
    await tapDelete();
    expect(question()).toEqual({
      open: true, role: "alertdialog", tone: "danger", title: "حذف المشروع",
      body: "هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.", answers: ["حذف", "إلغاء"],
    });
    expect(engine.asked).toEqual([]);
    Object.assign(hooks, { states: [], i: 0 });
    await answer(false);
    expect([question().open, engine.asked, hooks.pushed, alerts()]).toEqual([false, [], [], []]);
  });

  it("«حذف»: the question closes, the engine deletes this project, and the customer is back on «مشاريعي»", async () => {
    await answer(true);
    expect([question().open, engine.asked, hooks.pushed, alerts()]).toEqual([false, [{ phone: "", id: P }], ["/me/requests"], []]);
  });

  it("a refusal is the engine's sentence, a failure the app's «تعذر حذف الطلب، حاول مرة أخرى»; the customer stays", async () => {
    engine.answer = { ok: false, message: "لا يمكن حذف مشروع قبلت فيه عرضًا. ألغِ المشروع أولًا." };
    await answer(true);
    expect([hooks.pushed, alerts()]).toEqual([[], ["لا يمكن حذف مشروع قبلت فيه عرضًا. ألغِ المشروع أولًا."]]);
    Object.assign(hooks, { states: [], i: 0, pushed: [] });
    engine.throws = true;
    await answer(true);
    expect([hooks.pushed, alerts()]).toEqual([[], ["تعذر حذف الطلب، حاول مرة أخرى"]]);
  });
});
