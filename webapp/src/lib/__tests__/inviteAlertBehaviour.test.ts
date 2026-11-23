// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The invite sheet's alert (0510, CATCH-UP «## offrw» item 8) driven as a press, not read as source: a 409 `quote_refused` or
// `quote_withdrawn` opens the alertdialog with the app's words over the sheet; the sheet and its row stay, the row is not marked and
// can be pressed again; «حسنًا» and the alert's own close (its Escape, through useModal) close the alert ONLY; the sheet's own Escape
// still closes the sheet (control). inviteClosedQuote.test.ts holds the words and the answer's mapping and reads the source; this
// is what the source does when pressed (the second review of push #6, S1: three ways of breaking the sheet kept the source pins green).
// React's hooks are stood in (as myProjectCancelFromCard.test.ts does); the network is the two API calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ cells: [] as unknown[], at: 0 }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return {
    ...real,
    useState: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = typeof init === "function" ? (init as () => unknown)() : init;
      return [hooks.cells[i], (v: unknown) => { hooks.cells[i] = typeof v === "function" ? (v as (was: unknown) => unknown)(hooks.cells[i]) : v; }];
    },
    useRef: (init: unknown) => {
      const i = hooks.at++;
      if (!(i in hooks.cells)) hooks.cells[i] = { current: init ?? null };
      return hooks.cells[i];
    },
    useCallback: (f: unknown) => f,
    useEffect: () => {},
  };
});
vi.mock("react-dom", async (original) => ({ ...(await original<object>()), createPortal: (c: unknown) => c }));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: function Dialog() { return null; } }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => true }));
const api = vi.hoisted(() => ({ asked: [] as string[], answer: { ok: false, status: 409, error: { code: "conflict", reason: "quote_refused" } } as unknown }));
vi.mock("@/lib/api/invitations", () => ({
  myOpenProjects: async () => ({ ok: true, status: 200, data: { items: [{ id: "p1", details: "ترميم فيلا", budgetMin: 0, budgetMax: 0 }] } }),
  inviteToBid: async (requestId: string, contractorId: string) => { api.asked.push(`${requestId}|${contractorId}`); return api.answer; },
}));

import { Dialog } from "@/components/ui/Dialog";
import { INVITE_CLOSED_QUOTE, INVITE_COPY } from "@/lib/models/inviteToBid";

type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const elements = (node: unknown, out: El[] = []): El[] => {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
};
const texts = (node: unknown): string[] => {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node && typeof node === "object" && "props" in node) return texts((node as El).props.children);
  return [];
};
const flush = () => new Promise((r) => setTimeout(r, 0));

async function view() {
  const { InviteToBidApi } = await import("@/components/InviteToBidApi");
  return () => {
    hooks.at = 0;
    const tree = InviteToBidApi({ contractorId: "c1", contractorName: "مؤسسة البناء" }) as unknown;
    const all = elements(tree);
    const buttons = all.filter((e) => e.type === "button");
    const sheet = all.find((e) => e.props.role === "dialog" && e.props["aria-modal"] === "true");
    const alert = all.find((e) => e.type === Dialog);
    const row = buttons.find((b) => ([INVITE_COPY.invite, INVITE_COPY.invited] as string[]).includes(texts(b.props.children).join("")));
    const said = all.filter((e) => e.type === "p" && e.props.role === "status").map((p) => texts(p.props.children).join(""));
    return { sheet, alert, row, said, opener: buttons.find((b) => texts(b.props.children).join("") === INVITE_COPY.open) };
  };
}

beforeEach(() => {
  Object.assign(hooks, { cells: [], at: 0 });
  api.asked = [];
  vi.stubGlobal("document", { body: {} });
});
afterEach(() => vi.unstubAllGlobals());

async function openedAndAsked() {
  const draw = await view();
  await (draw().opener!.props.onClick as () => Promise<void>)();
  await flush();
  expect(draw().sheet, "the sheet is open").toBeDefined();
  (draw().row!.props.onClick as () => void)();
  await flush();
  return draw;
}

describe("the 409 quote_refused / quote_withdrawn opens the alert over the sheet", () => {
  it("the alert: alertdialog, the app's title and sentence, «حسنًا»; the sheet and its row stay, not marked, pressable again, nothing said in the sheet", async () => {
    const draw = await openedAndAsked();
    const v = draw();
    expect(api.asked).toEqual(["p1|c1"]);
    expect(v.alert?.props.open).toBe(true);
    expect(v.alert?.props.role).toBe("alertdialog");
    expect(v.alert?.props.title).toBe(INVITE_CLOSED_QUOTE.title);
    expect(v.alert?.props.description).toBe(INVITE_CLOSED_QUOTE.refused);
    expect(texts(v.alert?.props.actions)).toEqual([INVITE_CLOSED_QUOTE.ok]);
    expect(v.sheet).toBeDefined();
    expect(texts(v.row!.props.children).join("")).toBe(INVITE_COPY.invite);
    expect(v.row!.props.disabled, "the row can be pressed again").toBe(false);
    expect(v.said).toEqual([]);
  });

  it("«حسنًا» closes the alert and only the alert", async () => {
    const draw = await openedAndAsked();
    const ok = elements(draw().alert!.props.actions).find((e) => e.type === "button")!;
    (ok.props.onClick as () => void)();
    const v = draw();
    expect(v.alert?.props.open).toBe(false);
    expect(v.sheet, "the sheet stays").toBeDefined();
    expect(v.row!.props.disabled).toBe(false);
  });

  it("the alert's own close (its Escape, through useModal) closes the alert and only the alert", async () => {
    const draw = await openedAndAsked();
    (draw().alert!.props.onClose as () => void)();
    const v = draw();
    expect(v.alert?.props.open).toBe(false);
    expect(v.sheet, "the sheet stays").toBeDefined();
  });

  it("a withdrawn quote: its own sentence", async () => {
    api.answer = { ok: false, status: 409, error: { code: "conflict", reason: "quote_withdrawn" } };
    try {
      const draw = await openedAndAsked();
      expect(draw().alert?.props.description).toBe(INVITE_CLOSED_QUOTE.withdrawn);
    } finally {
      api.answer = { ok: false, status: 409, error: { code: "conflict", reason: "quote_refused" } };
    }
  });

  // The alert speaks about the row just pressed; the sheet's own line would still speak about an earlier answer (a failure on row A
  // beside a refused quote on row B), and the app's toasts fade on their own (the second review of push #6, L4).
  it("the sheet's earlier line is cleared when the alert opens, so the alert never speaks beside another row's old failure", async () => {
    api.answer = { ok: false, status: 500, error: { code: "internal" } };
    try {
      const draw = await openedAndAsked();
      expect(draw().said).toEqual(["تعذر إرسال الدعوة، حاول مرة أخرى"]);
      expect(draw().alert?.props.open).toBe(false);
      api.answer = { ok: false, status: 409, error: { code: "conflict", reason: "quote_refused" } };
      (draw().row!.props.onClick as () => void)();
      await flush();
      const v = draw();
      expect(v.alert?.props.open).toBe(true);
      expect(v.said, "the line of the earlier answer is gone").toEqual([]);
      expect(v.sheet, "the sheet stays").toBeDefined();
    } finally {
      api.answer = { ok: false, status: 409, error: { code: "conflict", reason: "quote_refused" } };
    }
  });

  // The row's button was disabled while the ask was out, so the alert may open with focus nowhere, and its modal gives focus back to
  // whatever had it: the body. The sheet's own Escape and Tab are a keydown on the sheet's element, which hears nothing from the
  // body (the second review of push #6, L5). The hooks are stood in, not a DOM (jsdom is not installed here): the elements are
  // fakes that count their focus calls, and what is held is that each closer of the alert asks the sheet for focus, and the opener
  // button once the sheet is gone.
  it("after the alert closes («حسنًا» or Escape), focus goes back into the sheet; to the opener button if the sheet is gone", async () => {
    for (const closer of ["ok", "escape"] as const) {
      hooks.cells = [];
      const draw = await openedAndAsked();
      const sheetEl = { focus: vi.fn() };
      (draw().sheet!.props.ref as (el: unknown) => void)(sheetEl);
      expect(sheetEl.focus, "the sheet's first focus, as it mounts").toHaveBeenCalledTimes(1);
      const closeIt = () => closer === "ok"
        ? (elements(draw().alert!.props.actions).find((e) => e.type === "button")!.props.onClick as () => void)()
        : (draw().alert!.props.onClose as () => void)();
      closeIt();
      expect(sheetEl.focus, `focus back in the sheet (${closer})`).toHaveBeenCalledTimes(2);
    }
    // The sheet closed while the ask was out: the alert opens over the page, and its close focuses the opener.
    hooks.cells = [];
    const draw = await view();
    const opener = { focus: vi.fn() };
    (draw().opener!.props.ref as { current: unknown }).current = opener;
    await (draw().opener!.props.onClick as () => Promise<void>)();
    await flush();
    (draw().row!.props.onClick as () => void)();
    (draw().sheet!.props.onKeyDown as (e: { key: string }) => void)({ key: "Escape" });
    await flush();
    expect(draw().sheet, "the sheet is closed").toBeUndefined();
    opener.focus.mockClear();
    (draw().alert!.props.onClose as () => void)();
    expect(opener.focus).toHaveBeenCalledTimes(1);
  });

  it("CONTROL: the sheet's own Escape still closes the sheet", async () => {
    const draw = await openedAndAsked();
    (draw().alert!.props.onClose as () => void)();
    (draw().sheet!.props.onKeyDown as (e: { key: string }) => void)({ key: "Escape" });
    expect(draw().sheet).toBeUndefined();
  });
});
