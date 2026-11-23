// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — the offer sheet on the project page keeps its draft under the signed-in account and the project
// (`quoteDraft|<account>|<project>`; quote_draft.dart), and opens with the budget and the start the page gave it (4c4af9409). The
// public page is one cached render for everybody, so it cannot hand the form an account: the form asks at the PRESS on «تقديم عرض
// سعر» (B1, GET /me; on Firebase the engine's own number), at every press and never on a look at the page, so a draft is never kept
// under the account of an earlier press (the review of push #6, S4 and L2). No account named, no draft kept. The components run as
// functions, their state held by stand-ins for React's hooks (as offerFormFlow.test.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }) }));
const engine = vi.hoisted(() => ({
  opened: null as null | { me: string; existing: unknown },
  open: vi.fn(), file: vi.fn(),
}));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => engine }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => true }));
const ask = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/api/ownAdvert", () => ({ askIfMine: (...a: unknown[]) => ask.fn(...a) }));

import { initialValues, quoteDraftKey, quoteDraftOf, writeQuoteDraft } from "@/components/quote/quoteSheetModel";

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
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const ACCOUNT = "01a1aaaa-c0c0-7000-8000-000000000001";
const PROPS = {
  customerPhone: "", serviceDate: P, customerName: "", projectSummary: "ترميم حمامين", projectLocation: "الرياض",
  budgetMin: 20000, budgetMax: 40000, startWindow: "خلال أسبوع",
};
const kept = new Map<string, string>();
const storage = {
  get length() { return kept.size; },
  key: (i: number) => [...kept.keys()][i] ?? null,
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
};
const me200 = (id: string) => ({ ok: true, status: 200, data: { id, role: "contractor" } });

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); kept.clear();
  engine.opened = { me: "", existing: null };
  engine.open.mockReset().mockImplementation(async () => engine.opened);
  engine.file.mockReset().mockImplementation(async () => ({ ok: true, isNew: true, quote: null }));
  ask.fn.mockReset().mockImplementation(async () => me200(ACCOUNT));
  vi.stubGlobal("document", { cookie: "" });
  vi.stubGlobal("window", { localStorage: storage, confirm: () => true });
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function form(props: Record<string, unknown> = {}) {
  const { OfferFormLive } = await import("@/components/OfferFormLive");
  const draw = () => { hooks.i = 0; hooks.e = 0; return OfferFormLive({ ...PROPS, ...props } as never); };
  draw();
  await settle();
  return draw;
}
const sheet = (tree: unknown) => all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "QuoteSheet")[0];
async function press(draw: () => unknown) {
  const apply = all(draw(), (e) => e.type !== "a" && e.props.onClick !== undefined && text(e.props.children).includes("تقديم عرض سعر"))[0];
  expect(apply).toBeDefined();
  (apply.props.onClick as () => void)();
  await settle();
  return sheet(draw()).props as { context: Record<string, unknown>; send: (d: unknown) => Promise<unknown> };
}
const DRAFT = { ...initialValues(null, ""), message: "مسودة عرضي على هذا المشروع", total: 12500 };

describe("the sheet opens with the budget and the start the page gave it", () => {
  it("both bounds and «موعد البدء», as the app's sheet is given them", async () => {
    const { context } = await press(await form());
    expect(context).toMatchObject({ budget: { budgetMin: 20000, budgetMax: 40000 }, startWindow: "خلال أسبوع" });
  });
  it("none stated: 0 and 0, and no start", async () => {
    const { context } = await press(await form({ budgetMin: null, budgetMax: null, startWindow: null }));
    expect(context).toMatchObject({ budget: { budgetMin: 0, budgetMax: 0 }, startWindow: null });
  });
});

const OTHER = "01a1bbbb-c0c0-7000-8000-000000000002";

describe("a look at the page asks nobody who is signed in (the press does)", () => {
  // The page is read by everybody who opens a project, a contractor who filed already and a project that takes no offers among
  // them: none of them has pressed anything, so none pays a GET /me (S4 of the review of push #6).
  it("a contractor who only looks at the page: no GET /me", async () => {
    await form();
    expect(ask.fn).not.toHaveBeenCalled();
  });
  it("a contractor whose offer is filed already (the bar says how it stands): no GET /me", async () => {
    engine.opened = { me: "", existing: { status: "pending" } };
    await form();
    expect(ask.fn).not.toHaveBeenCalled();
  });
  it("a project that takes no offers, none filed (the form draws nothing): no GET /me", async () => {
    const draw = await form({ takesOffers: false });
    expect(draw()).toBeNull();
    expect(ask.fn).not.toHaveBeenCalled();
  });
  it("CONTROL: the press on «تقديم عرض سعر» is what asks, once", async () => {
    await press(await form());
    expect(ask.fn).toHaveBeenCalledTimes(1);
  });
});

describe("the draft is the signed-in account's, for this project", () => {
  it("learns the account from B1 at the press: a draft kept for it opens with the sheet, and a change is kept under it", async () => {
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const { context } = await press(await form());
    expect(ask.fn).toHaveBeenCalledTimes(1);
    expect(ask.fn.mock.calls[0][0]).toEqual({ accountId: "" });
    expect(context.draft).toEqual(DRAFT);
    (context.onDraft as (v: unknown) => void)({ ...DRAFT, total: 13000 });
    expect([...kept.keys()]).toEqual([quoteDraftKey(ACCOUNT, P)]);
    expect(JSON.parse(kept.get(quoteDraftKey(ACCOUNT, P))!).values.total).toBe(13000);
  });

  it("another account's draft on the same project is not opened", async () => {
    writeQuoteDraft("01a1bbbb-c0c0-7000-8000-000000000002", P, "", DRAFT);
    const { context } = await press(await form());
    expect(context.draft).toBeNull();
  });

  it("asks at EVERY press: a second press, after another account signed in from another tab, keeps its draft under the NEW account", async () => {
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const draw = await form();
    const first = await press(draw);
    expect(first.context.draft).toEqual(DRAFT);
    // The browser is now OTHER's (a sign-in in a second tab): the first tab's next press asks again.
    ask.fn.mockReset().mockImplementation(async () => me200(OTHER));
    const second = await press(draw);
    expect(ask.fn).toHaveBeenCalledTimes(1);
    // The earlier account's draft is not OTHER's to open, and what OTHER types is kept under OTHER's key alone.
    expect(second.context.draft).toBeNull();
    (second.context.onDraft as (v: unknown) => void)({ ...DRAFT, total: 13000 });
    expect(JSON.parse(kept.get(quoteDraftKey(OTHER, P))!).values.total).toBe(13000);
    expect(JSON.parse(kept.get(quoteDraftKey(ACCOUNT, P))!).values.total).toBe(12500);
    // ...and an offer sent from that sheet forgets OTHER's draft, not the first account's.
    const terms = quoteDraftOf({ ...DRAFT, startsOn: "2026-12-01", endsOn: "2026-12-10" }, null);
    expect(await second.send(terms)).toEqual({ ok: true });
    expect([...kept.keys()]).toEqual([quoteDraftKey(ACCOUNT, P)]);
  });

  it("a read that fails at the press names nobody (no draft read, none kept); the next press asks again and finds the account", async () => {
    ask.fn.mockReset().mockRejectedValueOnce(new Error("offline")).mockImplementation(async () => me200(ACCOUNT));
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const draw = await form();
    const failed = await press(draw);
    expect(failed.context.draft).toBeNull();
    (failed.context.onDraft as (v: unknown) => void)({ ...DRAFT, total: 99 });
    expect(JSON.parse(kept.get(quoteDraftKey(ACCOUNT, P))!).values.total).toBe(12500);
    const again = await press(draw);
    expect(ask.fn).toHaveBeenCalledTimes(2);
    expect(again.context.draft).toEqual(DRAFT);
  });

  it("nobody named — a refusal, a lapsed sign-in: no draft is read and none is kept", async () => {
    ask.fn.mockReset().mockImplementation(async () => ({ ok: false, status: 401, error: { code: "unauthenticated" } }));
    const { context } = await press(await form());
    expect(context.draft).toBeNull();
    (context.onDraft as (v: unknown) => void)(DRAFT);
    expect([...kept.keys()]).toEqual([]);
  });

  it("a Firebase build keys it by the engine's own number and asks nobody", async () => {
    engine.opened = { me: "+966590008011", existing: null };
    writeQuoteDraft("+966590008011", P, "", DRAFT);
    const { context } = await press(await form());
    expect(ask.fn).not.toHaveBeenCalled();
    expect(context.draft).toEqual(DRAFT);
  });

  it("the page hands the form no account (the page is one cached render for everybody): the form takes no `draftAccount`", () => {
    for (const file of ["components/OfferFormLive.tsx", "components/OfferForm.tsx"]) {
      expect(readFileSync(join(__dirname, "..", "..", file), "utf8"), file).not.toMatch(/\bdraftAccount\b/);
    }
  });

  it("an offer sent keeps no draft", async () => {
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const props = await press(await form());
    expect([...kept.keys()]).toEqual([quoteDraftKey(ACCOUNT, P)]);
    const terms = quoteDraftOf({ ...DRAFT, startsOn: "2026-12-01", endsOn: "2026-12-10" }, null);
    expect(await props.send(terms)).toEqual({ ok: true });
    expect([...kept.keys()]).toEqual([]);
  });
});

// «تعديل عرضك» (EditMyOffer) keeps the account's draft over the offer it began on, and forgets it once the offer is sent (the app's
// `QuoteDrafts.forget` after a send; M16 of the review of push #6: keeping a sent offer's draft left every test green, and the
// next press would have opened the offer already sent as an unsent draft).
describe("«تعديل عرضك» forgets its draft once the offer is sent, and not before", () => {
  const edit = async (props: Record<string, unknown> = {}) => {
    const { EditMyOffer } = await import("@/components/quote/EditMyOffer");
    return () => { hooks.i = 0; hooks.e = 0; return EditMyOffer({ requestId: P, filed: false, draftAccount: ACCOUNT, ...props } as never); };
  };
  const terms = () => quoteDraftOf({ ...DRAFT, startsOn: "2026-12-01", endsOn: "2026-12-10" }, null);

  it("the draft kept for the account opens with the sheet (CONTROL: the harness reaches the draft)", async () => {
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const { context } = await press(await edit());
    expect(context.draft).toEqual(DRAFT);
  });

  it("an offer sent keeps no draft", async () => {
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const props = await press(await edit());
    expect([...kept.keys()]).toEqual([quoteDraftKey(ACCOUNT, P)]);
    expect(await props.send(terms())).toEqual({ ok: true });
    expect(engine.file).toHaveBeenCalledTimes(1);
    expect([...kept.keys()]).toEqual([]);
  });

  it("an offer refused keeps its draft: nothing was sent", async () => {
    engine.file.mockReset().mockImplementation(async () => ({ ok: false, message: "رفض الخادم" }));
    writeQuoteDraft(ACCOUNT, P, "", DRAFT);
    const props = await press(await edit());
    expect(await props.send(terms())).toEqual({ ok: false, message: "رفض الخادم" });
    expect([...kept.keys()]).toEqual([quoteDraftKey(ACCOUNT, P)]);
  });
});
