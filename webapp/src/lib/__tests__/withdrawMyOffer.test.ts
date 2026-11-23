// منصة مقاولون — «سحب العرض», on «عروضي» (/me/offers) and in «عرضي على هذا المشروع»'s bar, as the app offers it
// (my_offers_page.dart's `_withdraw`, applications_section.dart's `_withdrawMine`): on a pending quote only — on the
// quote's page, only while the project is open — asked first in the app's own dialog («سحب العرض», its sentence, «إلغاء»,
// the red «سحب العرض»), then D14 by the project's id; done, «تم سحب عرضك» and the page drawn again; refused, the API's
// sentence, with the button still there. The button runs as a function, its state held by stand-ins for React's hooks,
// so a tap is the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, refreshed: 0 }));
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
  useRouter: () => ({ refresh: () => { hooks.refreshed++; } }),
}));

const SRC = join(__dirname, "..", "..");
const ROOT = join(SRC, "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const PROJECT = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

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
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node
    : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
const tag = (t: string) => (el: El) => el.type === t;

/** A stand-in for the API: each request recorded as "METHOD path body", answered by `answer`. */
function api(answer: () => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer();
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(a.status === 204 ? null : JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}

const settle = async () => { for (let n = 0; n < 6; n++) await new Promise((r) => setTimeout(r, 0)); };

async function button(status: string, over: { open?: boolean; look?: "row" | "bar" } = {}) {
  const { WithdrawMyOffer, WithdrawDialog } = await import("@/components/me/WithdrawMyOffer");
  const draw = (s = status) => { hooks.i = 0; return WithdrawMyOffer({ requestId: PROJECT, status: s, ...over }); };
  const buttons = (s?: string) => all(draw(s), tag("button"));
  const dialog = (s?: string) => all(draw(s), (el) => el.type === WithdrawDialog)[0] as El | undefined;
  return {
    draw,
    dialog,
    labels: (s?: string) => buttons(s).map((b) => text(b.props.children)),
    said: (s?: string) => all(draw(s), tag("p")).map((p) => text(p.props.children)),
    tap: () => (buttons()[0].props.onClick as () => void)(),
    confirm: async () => { (dialog()!.props.onConfirm as () => void)(); await settle(); },
    cancel: () => (dialog()!.props.onCancel as () => void)(),
  };
}

/** The toasts on screen, from the module registry the button was loaded in (a test that resets modules loads another store). */
const toastsNow = async () => (await import("@/components/ui/toastStore")).toasts;

beforeEach(async () => {
  hooks.states.length = 0; hooks.i = 0; hooks.refreshed = 0;
  const toasts = await toastsNow();
  for (const t of toasts.snapshot()) toasts.dismiss(t.id);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("«سحب العرض» in the app's words and on the app's quotes", () => {
  it("the app's dialog, its toasts, and its `canWithdraw`, word for word, on «عروضي» and on the quote's page", async () => {
    const { WITHDRAW_COPY, canWithdraw } = await import("@/lib/models/withdrawOffer");
    expect(WITHDRAW_COPY).toEqual({
      action: "سحب العرض",
      title: "سحب العرض",
      body: "سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك.",
      cancel: "إلغاء",
      confirm: "سحب العرض",
      done: "تم سحب عرضك",
      failed: "تعذر سحب العرض، حاول مرة أخرى",
    });
    for (const file of ["ui/pages/my_offers_page.dart", "ui/widgets/applications_section.dart"]) {
      // Read as one line: dartfmt breaks the red button's text where the two files' line lengths differ.
      const page = dart(file).replace(/\s+/g, " ");
      // The dialog's sentence is one constant both pages draw (0510: it now says a withdrawn offer cannot be sent again).
      for (const said of ["title: Text('سحب العرض', style: AppTheme.title),", "content: Text( kWithdrawConfirmLine,", "'إلغاء'",
        "child: Text('سحب العرض', style: TextStyle(color: Colors.red.shade700)),", "'تم سحب عرضك'", "'تعذر سحب العرض، حاول مرة أخرى'"]) {
        expect(page, `${file}: ${said}`).toContain(said);
      }
    }
    expect(dart("ui/pages/my_offers_page.dart")).toContain("import '../widgets/applications_section.dart' show kWithdrawConfirmLine;");
    expect(dart("ui/widgets/applications_section.dart").replace(/\s+/g, " ")).toContain(
      "const String kWithdrawConfirmLine = 'سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. ' 'لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك.';");
    expect(dart("data/models/service_application_model.dart")).toContain("bool get canWithdraw => status == ServiceApplicationStatus.pending;");
    expect(["pending", "approved", "rejected", "withdrawn"].map(canWithdraw)).toEqual([true, false, false, false]);
  });

  it("the sentence lives in one place: every withdrawal on the site asks through WITHDRAW_COPY", () => {
    const holders = filesWhere(SRC, (abs) => readFileSync(abs, "utf8").includes("سيظهر للعميل أنك سحبت عرضك"));
    expect(holders).toEqual(["lib/models/withdrawOffer.ts"]);
  });
});

describe("the dialog: the browser's own modal, «إلغاء» first", () => {
  it("its title and sentence, «إلغاء» focused, the red «سحب العرض»; Escape and a press outside are «إلغاء»", async () => {
    const { WithdrawDialog } = await import("@/components/me/WithdrawMyOffer");
    let confirmed = 0;
    let cancelled = 0;
    const d = WithdrawDialog({ onConfirm: () => { confirmed++; }, onCancel: () => { cancelled++; } }) as unknown as El;
    expect(d.type).toBe("dialog");
    expect(all(d, tag("h2")).map((h) => text(h.props.children))).toEqual(["سحب العرض"]);
    expect(all(d, tag("p")).map((p) => text(p.props.children))).toEqual([
      "سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك."]);
    const [no, yes] = all(d, tag("button"));
    expect([text(no.props.children), no.props.autoFocus, text(yes.props.children)]).toEqual(["إلغاء", true, "سحب العرض"]);
    expect(String(yes.props.className)).toContain("bg-red-700");
    (yes.props.onClick as () => void)();
    (no.props.onClick as () => void)();
    expect([confirmed, cancelled]).toEqual([1, 1]);
    // Escape: the dialog's cancel, kept from closing it behind React's back.
    let prevented = false;
    (d.props.onCancel as (e: { preventDefault: () => void }) => void)({ preventDefault: () => { prevented = true; } });
    expect([prevented, cancelled]).toEqual([true, 2]);
    // A press on the backdrop (the dialog itself) cancels; one inside it does not.
    const self = {};
    (d.props.onClick as (e: unknown) => void)({ target: self, currentTarget: self });
    (d.props.onClick as (e: unknown) => void)({ target: {}, currentTarget: self });
    expect(cancelled).toBe(3);
    // Opened modal by its ref, once.
    let opened = 0;
    const node = { open: false, showModal: () => { opened++; node.open = true; } };
    (d.props.ref as (el: unknown) => void)(node);
    (d.props.ref as (el: unknown) => void)(node);
    expect(opened).toBe(1);
  });
});

describe("«سحب العرض» on a row of «عروضي»", () => {
  it("is offered on a pending quote only", async () => {
    const b = await button("pending");
    expect(b.labels()).toEqual(["سحب العرض"]);
    for (const s of ["approved", "rejected", "withdrawn"]) expect(b.draw(s)).toBeNull();
  });

  it("a tap asks first, in the app's dialog; «إلغاء» closes it and nothing is sent", async () => {
    const sent = api(() => ({ status: 204 }));
    const b = await button("pending");
    expect(b.dialog()).toBeUndefined();
    b.tap();
    expect(b.dialog()).toBeDefined();
    expect(sent).toEqual([]);
    b.cancel();
    expect(b.dialog()).toBeUndefined();
    await settle();
    expect([sent, b.labels(), b.said(), hooks.refreshed]).toEqual([[], ["سحب العرض"], [], 0]);
  });

  it("confirmed: D14 by the project's id with no body; done, the app's toast, the page drawn again, and the line stays once the quote reads withdrawn", async () => {
    const sent = api(() => ({ status: 204 }));
    const b = await button("pending");
    b.tap();
    await b.confirm();
    expect(sent).toEqual([`DELETE /api/v1/requests/${PROJECT}/applications/me`]);
    expect(hooks.refreshed).toBe(1);
    expect(b.dialog()).toBeUndefined();
    expect([b.labels(), b.said()]).toEqual([[], ["تم سحب عرضك"]]);
    expect([b.labels("withdrawn"), b.said("withdrawn")]).toEqual([[], ["تم سحب عرضك"]]);
    // On «عروضي» the row stays and its line says it: no toast beside it.
    expect((await toastsNow()).snapshot()).toEqual([]);
  });

  it("refused: the API's sentence for its code, the button still there, the page not drawn again", async () => {
    // As request-routes.ts answers D14: decided on, 409 `conflict` with its reason; too often, 429 `withdraw_limit`.
    for (const [status, error, sentence] of [
      [409, { code: "conflict", reason: "not_undecided" }, "لا يُسحب عرض بعد أن قرّر العميل فيه"],
      [429, { code: "withdraw_limit" }, "سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقاً"],
    ] as const) {
      hooks.states.length = 0;
      api(() => ({ status, body: { error } }));
      const b = await button("pending");
      b.tap();
      await b.confirm();
      expect([b.labels(), b.said(), hooks.refreshed]).toEqual([["سحب العرض"], [sentence], 0]);
    }
  });

  it("a request that throws says the app's own failure, the button still there", async () => {
    vi.doMock("@/lib/api/quotes", () => ({ withdrawMyQuote: async () => { throw new Error("boom"); } }));
    vi.resetModules();
    try {
      const b = await button("pending");
      b.tap();
      await b.confirm();
      expect([b.labels(), b.said(), hooks.refreshed]).toEqual([["سحب العرض"], ["تعذر سحب العرض، حاول مرة أخرى"], 0]);
    } finally {
      vi.doUnmock("@/lib/api/quotes");
      vi.resetModules();
    }
  });
});

describe("«سحب العرض» in the bar of «عرضي على هذا المشروع»", () => {
  it("offered while the quote waits on an open project; on a closed one, nothing (the app's bar door)", async () => {
    expect((await button("pending", { look: "bar", open: true })).labels()).toEqual(["سحب العرض"]);
    expect((await button("pending", { look: "bar", open: false })).draw()).toBeNull();
    expect((await button("pending", { look: "row", open: false })).draw()).toBeNull();
  });

  it("«سحب العرض» stays on one line beside «تعديل عرضك»: its words never wrap, and its side of the bar is never narrower than them (no min-w-0; V11's 390 shot: it broke in two)", async () => {
    const b = await button("pending", { look: "bar", open: true });
    const tree = b.draw() as El;
    expect(tree.type).toBe("div");
    const side = String(tree.props.className).split(" ");
    expect(side).toEqual(expect.arrayContaining(["flex", "flex-[2]", "flex-col"]));
    expect(side).not.toContain("min-w-0");
    const [press] = all(tree, tag("button"));
    expect(String(press.props.className).split(" ")).toEqual(expect.arrayContaining(["whitespace-nowrap", "shrink-0"]));
  });

  it("done: the button gives way to «تم سحب عرضك» with a tick, and it stays when the page reads the quote withdrawn", async () => {
    api(() => ({ status: 204 }));
    const b = await button("pending", { look: "bar" });
    b.tap();
    await b.confirm();
    expect([b.labels("withdrawn"), b.said("withdrawn")]).toEqual([[], ["تم سحب عرضك"]]);
    // The page then draws no bar for a withdrawn quote (0510), so the app's toast says it too, once.
    expect((await toastsNow()).snapshot().filter((t) => t.message === "تم سحب عرضك")).toHaveLength(1);
    const line = all(b.draw("withdrawn"), tag("p"))[0];
    expect(line.props.role).toBe("status");
    expect(all(line, (el) => typeof el.type === "function" && (el.type as { name: string }).name === "Tick")).toHaveLength(1);
  });
});
