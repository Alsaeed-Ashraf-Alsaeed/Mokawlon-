// منصة مقاولون — «سحب العرض» on «عروضي» (/me/offers), as the app's my_offers_page.dart offers it (the parity sweep of
// 9 Nov): on a pending quote only, asked first in the app's dialog's words, then D14 by the project's id; done, the
// app's toast and the list drawn again; refused, the API's sentence, with the button still there. The button runs as a
// function, its state held by stand-ins for React's hooks, so a tap is the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
const APP = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app", p), "utf8");
const PROJECT = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
const text = (el: El) => [el.props.children].flat().filter((c) => typeof c === "string").join("");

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

/** The browser's confirm, answering `yes`, recording what it was asked. */
function confirmer(yes: boolean) {
  const asked: string[] = [];
  vi.stubGlobal("window", { confirm: (q: string) => (asked.push(q), yes) });
  return asked;
}

async function button(status: string) {
  const { WithdrawMyOffer } = await import("@/components/me/WithdrawMyOffer");
  const draw = (s = status) => { hooks.i = 0; return WithdrawMyOffer({ requestId: PROJECT, status: s }); };
  const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };
  const tap = async () => {
    const [b] = all(draw(), "button");
    (b.props.onClick as () => void)();
    await settle();
  };
  return { draw, tap, buttons: (s?: string) => all(draw(s), "button").map(text), said: (s?: string) => all(draw(s), "p").map(text) };
}

beforeEach(() => { hooks.states.length = 0; hooks.i = 0; hooks.refreshed = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe("«سحب العرض» in the app's words and on the app's quotes", () => {
  it("the app's dialog, its toasts, and its `canWithdraw`, word for word", async () => {
    const { WITHDRAW_COPY, canWithdraw } = await import("@/lib/models/withdrawOffer");
    expect(WITHDRAW_COPY).toEqual({
      action: "سحب العرض",
      body: "سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا.",
      done: "تم سحب عرضك",
      failed: "تعذر سحب العرض، حاول مرة أخرى",
    });
    const page = APP("lib/ui/pages/my_offers_page.dart");
    for (const said of ["'سحب العرض'", "'سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. '",
      "'يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا.'", "'تم سحب عرضك'", "'تعذر سحب العرض، حاول مرة أخرى'"]) {
      expect(page).toContain(said);
    }
    expect(APP("lib/data/models/service_application_model.dart")).toContain("bool get canWithdraw => status == ServiceApplicationStatus.pending;");
    expect(["pending", "approved", "rejected", "withdrawn"].map(canWithdraw)).toEqual([true, false, false, false]);
  });

  it("the project's page asks the same question and says the same toasts", () => {
    const form = readFileSync(join(SRC, "components/OfferFormLive.tsx"), "utf8");
    expect(form).toContain("if (!window.confirm(WITHDRAW_COPY.body)) return;");
    expect(form).toContain("setDone(WITHDRAW_COPY.done);");
    expect(form).toContain("setError(WITHDRAW_COPY.failed);");
    expect(form).not.toContain("سيتم سحب عرضك من هذا المشروع");
  });
});

describe("«سحب العرض» on a row of «عروضي»", () => {
  it("is offered on a pending quote only", async () => {
    const b = await button("pending");
    expect(b.buttons()).toEqual(["سحب العرض"]);
    for (const s of ["approved", "rejected", "withdrawn"]) expect(b.draw(s)).toBeNull();
  });

  it("asks first in the app's words; declined, nothing is sent", async () => {
    const asked = confirmer(false);
    const sent = api(() => ({ status: 204 }));
    const b = await button("pending");
    await b.tap();
    expect(asked).toEqual(["سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا."]);
    expect(sent).toEqual([]);
    expect([b.buttons(), b.said(), hooks.refreshed]).toEqual([["سحب العرض"], [], 0]);
  });

  it("confirmed: D14 by the project's id with no body; done, the app's toast, the list drawn again, and the line stays once the row reads withdrawn", async () => {
    confirmer(true);
    const sent = api(() => ({ status: 204 }));
    const b = await button("pending");
    await b.tap();
    expect(sent).toEqual([`DELETE /api/v1/requests/${PROJECT}/applications/me`]);
    expect(hooks.refreshed).toBe(1);
    expect([b.buttons(), b.said()]).toEqual([[], ["تم سحب عرضك"]]);
    expect([b.buttons("withdrawn"), b.said("withdrawn")]).toEqual([[], ["تم سحب عرضك"]]);
  });

  it("refused: the API's sentence for its code, the button still there, the list not drawn again", async () => {
    confirmer(true);
    // As request-routes.ts answers D14: decided on, 409 `conflict` with its reason; too often, 429 `withdraw_limit`.
    for (const [status, error, sentence] of [
      [409, { code: "conflict", reason: "not_undecided" }, "لا يُسحب عرض بعد أن قرّر العميل فيه"],
      [429, { code: "withdraw_limit" }, "سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقاً"],
    ] as const) {
      hooks.states.length = 0;
      api(() => ({ status, body: { error } }));
      const b = await button("pending");
      await b.tap();
      expect([b.buttons(), b.said(), hooks.refreshed]).toEqual([["سحب العرض"], [sentence], 0]);
    }
  });

  it("a request that throws says the app's own failure, the button still there", async () => {
    confirmer(true);
    vi.doMock("@/lib/api/quotes", () => ({ withdrawMyQuote: async () => { throw new Error("boom"); } }));
    vi.resetModules();
    try {
      const b = await button("pending");
      await b.tap();
      expect([b.buttons(), b.said(), hooks.refreshed]).toEqual([["سحب العرض"], ["تعذر سحب العرض، حاول مرة أخرى"], 0]);
    } finally {
      vi.doUnmock("@/lib/api/quotes");
      vi.resetModules();
    }
  });
});
