// منصة مقاولون — «عقاراتي»'s sheet, dialog and toasts are the site's own (V's ui/ primitives), as the app's are its
// own: the deal opens in the site's Sheet titled «حالة الصفقة» (my_properties_page.dart's showModalBottomSheet), the
// delete asks in the site's Dialog, a danger question, «حذف الإعلان العقاري» / «سيتم حذف الإعلان نهائيًا ولا يمكن
// التراجع.» with «حذف نهائي» and «إلغاء» (showConfirmDialog), and a write that did not land says why in the site's
// toast, an error, for the app's four seconds (showAlertToast). MyPropertyActions runs as a function, its state held by
// stand-ins for React's hooks, so a press is the handler the browser calls; the Sheet and the Dialog are read off the
// tree by their props, as React would draw them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
const engine = vi.hoisted(() => ({
  calls: [] as string[],
  answer: { ok: true } as { ok: boolean; message?: string; reload?: boolean },
}));
const router = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useId: () => "id",
  useEffect: () => {},
}));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => void router.refreshed++, push: () => {} }) }));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: () => null }));
vi.mock("@/components/properties/myPropertyChoice", () => ({
  loadMyPropertyEngine: async () => ({
    setFlags: async (id: string, flags: object) => (engine.calls.push(`flags ${id} ${JSON.stringify(flags)}`), engine.answer),
    remove: async (id: string) => (engine.calls.push(`remove ${id}`), engine.answer),
  }),
}));

import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import { APP_TOAST_MS, sayAlert, sayDone } from "@/components/properties/sayToast";
import { REMOVE_FAILED, UPDATE_FAILED, type MyPropertyRow } from "@/components/properties/myPropertyEngine";
import { Dialog } from "@/components/ui/Dialog";
import { Sheet } from "@/components/ui/Sheet";
import { toasts } from "@/components/ui/toastStore";
import { DEAL_STATUS_LABEL } from "@/lib/models/property";
import { MY_PROPERTY_WORDS as W } from "@/lib/models/myProperty";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, match, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  all(el.props.children, match, out);
  // The Dialog's answers are a prop of its own, not its children.
  if (el.props.actions) all(el.props.actions, match, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const row = (over: Partial<MyPropertyRow> = {}): MyPropertyRow => ({
  id: "p-1", status: "approved", isActive: true, dealStatus: "available", views: null, runOver: false, falHidden: false, editLabel: "تعديل", ...over,
});
let shown = row();
const draw = () => {
  hooks.i = 0;
  return MyPropertyActions({ property: shown }) as unknown;
};
const press = (match: (el: El) => boolean) => {
  const b = all(draw(), (el) => el.props.type === "button" && match(el))[0];
  expect(b, "the button is drawn").toBeDefined();
  (b.props.onClick as () => void)();
};
const pressText = (word: string) => press((el) => text(el) === word);
const openMenu = () => press((el) => el.props["aria-label"] === W.actions);
const sheetOf = () => all(draw(), (el) => el.type === Sheet)[0];
const dialogOf = () => all(draw(), (el) => el.type === Dialog)[0];
const lastToast = () => toasts.snapshot().at(-1);

beforeEach(() => {
  hooks.states = [];
  engine.calls = [];
  engine.answer = { ok: true };
  router.refreshed = 0;
  shown = row();
});
afterEach(() => {
  for (const t of toasts.snapshot()) toasts.dismiss(t.id);
});

describe("the delete asks in the site's Dialog, in the app's words", () => {
  it("shut until «حذف», then a danger question: «حذف الإعلان العقاري», its line, «حذف نهائي» then «إلغاء»", () => {
    expect(dialogOf().props.open).toBe(false);
    openMenu();
    pressText(W.remove);
    const d = dialogOf();
    expect([d.props.open, d.props.title, d.props.description, d.props.tone, d.props.role]).toEqual([true, W.removeTitle, W.removeBody, "danger", undefined]);
    expect(all(d.props.actions, (el) => el.props.type === "button").map(text)).toEqual([W.removeConfirm, W.cancel]);
    expect(W.removeTitle).toBe("حذف الإعلان العقاري");
  });

  it("«إلغاء» and the dialog's own close remove nothing; «حذف نهائي» removes this ad, once", async () => {
    openMenu();
    pressText(W.remove);
    pressText(W.cancel);
    expect(dialogOf().props.open).toBe(false);
    openMenu();
    pressText(W.remove);
    (dialogOf().props.onClose as () => void)();
    expect(dialogOf().props.open).toBe(false);
    await settle();
    expect(engine.calls).toEqual([]);
    openMenu();
    pressText(W.remove);
    pressText(W.removeConfirm);
    expect(dialogOf().props.open).toBe(false);
    await settle();
    expect(engine.calls).toEqual(["remove p-1"]);
    expect(router.refreshed).toBe(1);
  });
});

describe("the deal opens in the site's Sheet", () => {
  it("titled «حالة الصفقة», the app's three states, the one now pressed", () => {
    expect(sheetOf().props.open).toBe(false);
    openMenu();
    pressText(W.deal);
    const s = sheetOf();
    expect([s.props.open, s.props.title]).toEqual([true, W.dealTitle]);
    const states = all(s.props.children, (el) => el.props.type === "button");
    expect(states.map((b) => b.props["data-deal"])).toEqual(Object.keys(DEAL_STATUS_LABEL));
    expect(states.map((b) => b.props["aria-pressed"])).toEqual(Object.keys(DEAL_STATUS_LABEL).map((k) => k === "available"));
  });

  it("a pick closes it and writes the deal; the state it already has writes nothing", async () => {
    openMenu();
    pressText(W.deal);
    press((el) => el.props["data-deal"] === "available");
    expect(sheetOf().props.open).toBe(false);
    await settle();
    expect(engine.calls).toEqual([]);
    openMenu();
    pressText(W.deal);
    press((el) => el.props["data-deal"] === "reserved");
    await settle();
    expect(engine.calls).toEqual(['flags p-1 {"dealStatus":"reserved"}']);
  });
});

describe("a write that did not land says why in the site's toast", () => {
  it("the server's own sentence, an error, for the app's four seconds — and a reload when the server asks", async () => {
    // The server's sentence, not the action's own fallback line.
    const said = "انتهى ترخيص الإعلان، جدّده ثم أعد الإرسال";
    expect(said).not.toBe(UPDATE_FAILED);
    engine.answer = { ok: false, message: said, reload: true };
    openMenu();
    pressText("إيقاف مؤقت");
    await settle();
    expect(lastToast()).toMatchObject({ message: said, tone: "error", duration: 4000 });
    expect(router.refreshed).toBe(1);
  });

  it("a refused delete says the server's sentence too, and the list is not read again", async () => {
    const said = "لا يمكن حذف هذا الإعلان الآن";
    expect(said).not.toBe(REMOVE_FAILED);
    engine.answer = { ok: false, message: said };
    openMenu();
    pressText(W.remove);
    pressText(W.removeConfirm);
    await settle();
    expect(engine.calls).toEqual(["remove p-1"]);
    expect(lastToast()).toMatchObject({ message: said, tone: "error", duration: 4000 });
    expect(router.refreshed).toBe(0);
  });

  it("a write that threw says the line of the action: the deal's, the switch's, the delete's", async () => {
    for (const [open, pick, line] of [
      [() => { openMenu(); pressText(W.deal); }, () => press((el) => el.props["data-deal"] === "reserved"), W.dealFailed],
      [() => openMenu(), () => pressText("إيقاف مؤقت"), UPDATE_FAILED],
      [() => { openMenu(); pressText(W.remove); }, () => pressText(W.removeConfirm), REMOVE_FAILED],
    ] as const) {
      hooks.states = [];
      // A refusal without its sentence is a throw at the engine's door: stand one in.
      engine.answer = new Proxy({}, { get: () => { throw new Error("down"); } }) as never;
      open();
      pick();
      await settle();
      expect(lastToast(), line).toMatchObject({ message: line, tone: "error", duration: APP_TOAST_MS });
    }
  });

  it("a write that landed shows no toast", async () => {
    openMenu();
    pressText("إيقاف مؤقت");
    await settle();
    expect(toasts.snapshot()).toEqual([]);
    expect(router.refreshed).toBe(1);
  });
});

describe("the app's two toasts, four seconds each", () => {
  const shared = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/shared.dart"), "utf8");
  it("showDoneToast and showAlertToast both stay `Duration(seconds: 4)`: APP_TOAST_MS", () => {
    for (const fn of ["showDoneToast", "showAlertToast"]) {
      expect(shared, fn).toMatch(new RegExp(`void ${fn}\\(String message, context\\) \\{[^}]*duration: const Duration\\(seconds: 4\\)`));
    }
    expect(APP_TOAST_MS).toBe(4 * 1000);
  });

  it("sayDone is a confirmation, sayAlert a refusal, each pushed once with the app's duration", () => {
    sayDone(W.falRenewed);
    expect(lastToast()).toMatchObject({ message: "تم التحقق من رخصة فال — عادت إعلاناتك المخفية", tone: "success", duration: 4000 });
    sayAlert("تعذر حذف الإعلان");
    expect(lastToast()).toMatchObject({ message: "تعذر حذف الإعلان", tone: "error", duration: 4000 });
    expect(toasts.snapshot()).toHaveLength(2);
  });
});
