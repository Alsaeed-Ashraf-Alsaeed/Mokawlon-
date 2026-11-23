// منصة مقاولون — the contractor's door on a project's public page, in a build for the new backend (W-2s; 243870b0): the
// gate reading the API's sign-in mark; the quote bar asking only its engine — a quote filed says how it stands and opens
// «عرضي على هذا المشروع» («تفاصيل عرضك»), with no quote card, price talk, visit or withdrawal left on the page; none
// filed opens the quote sheet («تقديم عرض سعر») and files what it holds; the bar read again when the tab comes back;
// and the page handing the form the project's id there and Firebase's key otherwise. The
// components run as functions, their state held by stand-ins for React's hooks, so a press is the handler the browser
// calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Each effect runs once, on the first render, as a mount effect does.
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));
const engine = vi.hoisted(() => ({
  opened: null as null | { me: string; existing: unknown },
  filed: { ok: true, isNew: true, quote: null } as Record<string, unknown>,
  step: { ok: true } as { ok: true } | { ok: false; message: string },
  open: vi.fn(), file: vi.fn(), withdraw: vi.fn(), respond: vi.fn(),
}));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => engine }));
const cookie = vi.hoisted(() => ({ uid: "", document: "" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => cookie.uid }));
const page = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", found: null as unknown }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));
// Nafath before the sheet (requireNafath, c4013f8db): what the gate answers, and how many times it was asked.
const nafath = vi.hoisted(() => ({ yes: true, asked: 0 }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => { nafath.asked++; return nafath.yes; } }));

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
const settle = () => new Promise((r) => setTimeout(r, 0));

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const QUOTE = (extra: Record<string, unknown> = {}) => ({
  apiId: "q1", contractorPhone: "", contractorName: "", contractorImageUrl: "", message: "نستطيع البدء خلال أسبوع", date: "",
  status: "pending", price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 0,
  costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, negotiation: "none", rounds: [], proposedStages: [],
  visitAt: "", visitStatus: "none", visitProposedBy: "", visitProposedByMe: false, ...extra,
});

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); router.refresh.mockClear();
  engine.opened = { me: "", existing: null }; engine.filed = { ok: true, isNew: true, quote: QUOTE() }; engine.step = { ok: true };
  engine.open.mockReset().mockImplementation(async () => engine.opened);
  engine.file.mockReset().mockImplementation(async () => engine.filed);
  engine.withdraw.mockReset().mockImplementation(async () => engine.step);
  engine.respond.mockReset().mockImplementation(async () => engine.step);
  cookie.uid = ""; cookie.document = "";
  vi.stubGlobal("document", { get cookie() { return cookie.document; } });
  vi.stubGlobal("window", { confirm: () => true });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

const PROPS = { customerPhone: "", serviceDate: P, customerName: "", projectSummary: "ترميم حمامين", projectLocation: "الرياض" };
async function form(props: Record<string, unknown> = {}) {
  const { OfferFormLive } = await import("@/components/OfferFormLive");
  const draw = () => { hooks.i = 0; hooks.e = 0; return OfferFormLive({ ...PROPS, ...props } as never); };
  draw();
  await settle(); await settle();
  return draw;
}
const field = (tree: unknown, id: string) => all(tree, (e) => e.props.id === id)[0];
const sheetOf = (tree: unknown) => all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "QuoteSheet")[0];
const button = (tree: unknown, words: string) => all(tree, (e) => e.type === "button" && text(e.props.children).includes(words))[0];

describe("the gate in front of the form (OfferForm)", () => {
  async function gate(built: string | undefined, takesOffers?: boolean) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.resetModules();
    const { OfferForm } = await import("@/components/OfferForm");
    hooks.i = 0;
    const tree = OfferForm({ ...PROPS, slug: "sabaka-riyadh", takesOffers });
    return { tree, html: JSON.stringify(tree) };
  }
  it("nobody signed in, on a project closed to offers: nothing, not the sign-in — the bar says it takes none", async () => {
    expect((await gate("api", false)).tree).toBeNull();
    expect((await gate("api", true)).html).toContain("سجّل الدخول وقدّم عرضك");
    expect((await gate("api", true)).html).toContain("/login?next=%2Frequests%2Fsabaka-riyadh");
  });
  it("in a build for the new backend, the API's sign-in mark opens it; Firebase's cookie does not", async () => {
    cookie.uid = "+966590008011";
    expect((await gate("api")).html).toContain("سجّل الدخول وقدّم عرضك");
    cookie.document = "mk_in=1";
    expect((await gate("api")).html).not.toContain("سجّل الدخول وقدّم عرضك");
  });
  it("in a Firebase build, Firebase's cookie opens it, as before; the mark alone does not", async () => {
    cookie.document = "mk_in=1";
    expect((await gate("")).html).toContain("سجّل الدخول وقدّم عرضك");
    cookie.uid = "+966590008011";
    expect((await gate("")).html).not.toContain("سجّل الدخول وقدّم عرضك");
  });
});

describe("the project page's quote bar asks only its engine (243870b0: the quote LEFT the page)", () => {
  const named = (tree: unknown, name: string) => all(tree, (e) => (e.type as { name?: string })?.name === name);
  const sheet = (tree: unknown) => named(tree, "QuoteSheet")[0];
  it("opens the project by its id; nobody signed in draws nothing; Firebase's own project draws nothing", async () => {
    await form();
    expect(engine.open.mock.calls[0][0]).toMatchObject({ customerPhone: "", id: P });
    engine.opened = null;
    hooks.states = []; hooks.effects.clear();
    expect((await form())()).toBeNull();
    engine.opened = { me: "+966590008020", existing: null };
    hooks.states = []; hooks.effects.clear();
    expect((await form({ customerPhone: "+966590008020" }))()).toBeNull();
  });

  it("a quote on file: how it stands, its price and «تفاصيل عرضك» to its own page — no card, no talk, no visit, no withdrawal here", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    engine.opened = { me: "", existing: QUOTE({ negotiation: "countered", rounds: [{ by: "customer", kind: "counter", price: 13000, durationDays: 0, note: "أقل", at: "" }] }) };
    const tree = (await form())();
    expect(all(tree, (e) => e.props["data-standing"] !== undefined).map((e) => [e.props["data-standing"], text(e.props.children)])).toEqual([["waiting", "عرضك قيد المراجعة"]]);
    expect(text(tree)).toContain("15,000 ريال");
    const details = all(tree, (e) => e.props.href !== undefined);
    expect(details.map((e) => [e.props.href, text(e.props.children)])).toEqual([[`/me/offers/${P}`, "تفاصيل عرضك"]]);
    const { NegotiationThread } = await import("@/components/offers/NegotiationThread");
    const { ContractorRoundActions } = await import("@/components/offers/ContractorRoundActions");
    const { SiteVisitCard } = await import("@/components/offers/SiteVisitCard");
    for (const gone of [NegotiationThread, ContractorRoundActions, SiteVisitCard]) expect(all(tree, (e) => e.type === gone)).toEqual([]);
    for (const words of ["سحب العرض", "تحديث العرض", "تقديم عرض سعر", "إرسال العرض"]) expect(text(tree)).not.toContain(words);
    expect(sheet(tree).props.open).toBe(false);
    // The bar's other standings, by the quote's state.
    for (const [extra, tone, words] of [
      [{ status: "approved" }, "accepted", "تم قبول عرضك"], [{ status: "withdrawn" }, "withdrawn", "سحبت هذا العرض"],
      [{ status: "rejected" }, "refused", "لم يتم قبول عرضك"], [{ status: "rejected", lostToHire: true }, "notPicked", "لم يتم اختيار عرضك"],
    ] as const) {
      hooks.states = []; hooks.effects.clear();
      engine.opened = { me: "", existing: QUOTE(extra) };
      const t = (await form())();
      expect(all(t, (e) => e.props["data-standing"] !== undefined).map((e) => [e.props["data-standing"], text(e.props.children)])).toEqual([[tone, words]]);
    }
    // An unpriced quote shows no price.
    hooks.states = []; hooks.effects.clear();
    engine.opened = { me: "", existing: QUOTE({ price: 0 }) };
    expect(text((await form())())).not.toContain("ريال");
  });

  it("no quote: «تقديم عرض سعر» opens the sheet on the standing answers; the terms filed as the sheet holds them; «تم إرسال عرضك للعميل» after it closes", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    const draw = await form();
    const apply = all(draw(), (e) => e.type !== "a" && e.props.onClick !== undefined && text(e.props.children).includes("تقديم عرض سعر"))[0];
    expect(apply).toBeDefined();
    nafath.asked = 0;
    (apply.props.onClick as () => void)();
    await settle();
    expect(nafath.asked).toBe(1);
    expect(sheet(draw()).props).toMatchObject({ open: true, editing: false, mine: null, opening: 1 });
    // The new sheet (945127ae0) opens on the standing message and the two first lines' names, today in Riyadh, no lock.
    const { initialValues, quoteDraftOf } = await import("@/components/quote/quoteSheetModel");
    expect(sheet(draw()).props.initial).toEqual(initialValues(null, ""));
    expect(sheet(draw()).props.context).toMatchObject({ lockLine: null, wasDays: 0, budget: { budgetMin: 0, budgetMax: 0 }, startWindow: null, draft: null });
    const terms = quoteDraftOf({ ...initialValues(null, ""), message: "نستطيع البدء خلال أسبوع", total: 12500, startsOn: "2026-12-01", endsOn: "2026-12-10" }, null);
    expect(await (sheet(draw()).props.send as (d: unknown) => Promise<unknown>)(terms)).toEqual({ ok: true });
    const [project, me, draft, existing] = engine.file.mock.calls[0];
    expect(project).toMatchObject({ id: P, projectSummary: "ترميم حمامين", projectLocation: "الرياض" });
    expect(me).toBe("");
    expect(existing).toBeNull();
    expect(draft).toEqual({ message: "نستطيع البدء خلال أسبوع", price: 12500, priceMode: "total", priceLines: [], startsOn: "2026-12-01", endsOn: "2026-12-10", durationDays: 10, warranty: "", proposedStages: [] });
    (sheet(draw()).props.onSent as () => void)();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The bar is the quote's standing now; the line waits for the sheet to close.
    expect(text(draw())).toContain("عرضك قيد المراجعة");
    expect(all(draw(), (e) => (e.type as { name?: string })?.name === "SentNote")).toEqual([]);
    (sheet(draw()).props.onClose as () => void)();
    expect(all(draw(), (e) => (e.type as { name?: string })?.name === "SentNote")).toHaveLength(1);
  });

  it("Nafath first (c4013f8db): closed unverified, «تقديم عرض سعر» opens no sheet and files nothing", async () => {
    nafath.yes = false;
    try {
      const draw = await form();
      (all(draw(), (e) => e.type !== "a" && e.props.onClick !== undefined && text(e.props.children).includes("تقديم عرض سعر"))[0].props.onClick as () => void)();
      await settle();
      expect(sheet(draw()).props).toMatchObject({ open: false, opening: 0 });
      expect(engine.file).not.toHaveBeenCalled();
    } finally {
      nafath.yes = true;
    }
  });

  it("a refusal said in the engine's words, the page not read again", async () => {
    engine.filed = { ok: false, message: "لا يمكنك تقديم عرض على مشروعك" };
    const draw = await form();
    (all(draw(), (e) => e.props.onClick !== undefined && text(e.props.children).includes("تقديم عرض سعر"))[0].props.onClick as () => void)();
    expect(await (sheet(draw()).props.send as (d: unknown) => Promise<unknown>)({})).toEqual({ ok: false, message: "لا يمكنك تقديم عرض على مشروعك" });
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("reads the quote again when the tab comes back: a quote withdrawn on its own page shows on the bar", async () => {
    engine.opened = { me: "", existing: QUOTE() };
    const draw = await form();
    expect(text(draw())).toContain("عرضك قيد المراجعة");
    engine.opened = { me: "", existing: QUOTE({ status: "withdrawn" }) };
    // D's useReadsAgainWhenShown, in the form's own mount: its `read` is what a return calls.
    (all(draw(), (e) => (e.type as { name?: string })?.name === "ReadsQuoteAgain")[0].props.read as () => void)();
    await settle(); await settle();
    expect(engine.open).toHaveBeenCalledTimes(2);
    expect(text(draw())).toContain("سحبت هذا العرض");
  });
});

// The contractor's answer to the customer's price (ContractorRoundActions) is no longer on this page (243870b0) and no
// longer in the pre-0489 words this file held («أوافق على …», «اقترح سعراً آخر», «لا أستطيع»): 7ae3a4f6 replaced them with
// «قبول السعر X ريال», «رفض السعر», «سعر آخر» and «سعر جديد», pinned with the round actions themselves in
// priceTalkActions.test.ts («the two older doors» and the «سعر جديد» describe).

describe("it tells the project page's bar what its one read found (barStanding)", () => {
  it("a quote filed: «mine», said with its door even on a project closed to offers; none: «none», and nothing drawn on a closed one", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    engine.opened = { me: "", existing: QUOTE() };
    const closedWithMine = await form({ takesOffers: false });
    const bar = await import("@/components/project/barStanding");
    const key = bar.standingKey(PROPS);
    expect(bar.standingOf(key)).toBe("mine");
    const tree = closedWithMine();
    expect(all(tree, (e) => e.props["data-standing"] !== undefined)).toHaveLength(1);
    expect(all(tree, (e) => e.props.href === `/me/offers/${P}`)).toHaveLength(1);
    expect(sheetOf(tree)).toBeUndefined();

    hooks.states = []; hooks.effects.clear();
    engine.opened = { me: "", existing: null };
    const closed = await form({ takesOffers: false });
    expect(bar.standingOf(key)).toBe("none");
    expect(closed()).toBeNull();

    hooks.states = []; hooks.effects.clear();
    const open = await form();
    expect(bar.standingOf(key)).toBe("none");
    expect(all(open(), (e) => e.type !== "a" && e.props.onClick !== undefined && text(e.props.children).includes("تقديم عرض سعر"))).toHaveLength(1);
    // One read per mount: the bar reads nothing of its own.
    expect(engine.open).toHaveBeenCalledTimes(3);
  });
});

describe("a read that failed is said, with «إعادة المحاولة» (the app's section), never taken for «no quote»", () => {
  it("the first read: the app's sentence and its retry, no door, and the bar told; the retry reads again and draws the door", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    engine.open.mockReset().mockRejectedValueOnce(new Error("D12 503 unavailable")).mockImplementation(async () => engine.opened);
    engine.opened = { me: "", existing: null };
    const draw = await form();
    const bar = await import("@/components/project/barStanding");
    const key = bar.standingKey(PROPS);
    const failed = draw();
    expect(text(failed)).toContain("تعذر تحميل الطلبات، حاول مرة أخرى");
    expect(text(failed)).not.toContain("تقديم عرض سعر");
    expect(bar.standingOf(key)).toBe("failed");
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("_error = 'تعذر تحميل الطلبات، حاول مرة أخرى';");
    expect(section).toContain("child: Text('إعادة المحاولة',");
    const retry = all(failed, (e) => e.type === "button" && text(e.props.children) === "إعادة المحاولة");
    expect(retry).toHaveLength(1);
    (retry[0].props.onClick as () => void)();
    await settle(); await settle();
    expect(engine.open).toHaveBeenCalledTimes(2);
    expect(bar.standingOf(key)).toBe("none");
    expect(text(draw())).toContain("تقديم عرض سعر");
  });

  it("a read again on return that fails: the same, over a quote that was drawn", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    engine.opened = { me: "", existing: QUOTE() };
    const draw = await form();
    expect(all(draw(), (e) => e.props["data-standing"] !== undefined)).toHaveLength(1);
    engine.open.mockRejectedValueOnce(new Error("D12 500 internal"));
    const back = all(draw(), (e) => (e.type as { name?: string })?.name === "ReadsQuoteAgain")[0];
    (back.props.read as () => void)();
    await settle(); await settle();
    const tree = draw();
    expect(text(tree)).toContain("تعذر تحميل الطلبات، حاول مرة أخرى");
    expect(all(tree, (e) => e.props["data-standing"] !== undefined)).toHaveLength(0);
    const bar = await import("@/components/project/barStanding");
    expect(bar.standingOf(bar.standingKey(PROPS))).toBe("failed");
  });
});

describe("the public page hands the form its key", () => {
  async function run(mode: "api" | "firebase", view: unknown) {
    // A server page: no document (next/image reads the real one's dataset when it sees one).
    vi.unstubAllGlobals();
    page.mode = mode;
    page.found = { kind: "page", view };
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    const { OfferForm } = await import("@/components/OfferForm");
    const tree = await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never);
    return all(tree, (e) => e.type === OfferForm).map((e) => e.props);
  }
  const core = async (status: string) => (await import("@/lib/models/requestDetail")).requestDetailFromCore({
    id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
    contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status, applicationsCount: 0, views: 0,
    publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: [], inspirationPhotos: [], posterFirstName: "",
    posterRating: { average: null, count: 0 },
    posterReviews: { items: [], nextCursor: null },
  } as never, { trades: ["سباك"], city: "الرياض" });

  it("in a build for the new backend, an open project's id and no number; a closed one, the form that only says a quote filed", async () => {
    expect(await run("api", await core("open"))).toEqual([expect.objectContaining({ customerPhone: "", serviceDate: P, slug: "sabaka-riyadh", takesOffers: true })]);
    // The app's bar says a filed quote whatever the project's state (`mine` before `apply`); it offers none on a closed one.
    expect(await run("api", await core("closed"))).toEqual([expect.objectContaining({ serviceDate: P, takesOffers: false })]);
  });
  it("in a Firebase build, Firebase's number and date as before, and no form on a Postgres page", async () => {
    const { detailFromRequest } = await import("@/lib/models/requestDetail");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const fs = detailFromRequest(askedServiceFromJson({ customerPhone: "+966590008020", date: "2026-10-23 09:00:00.000000", status: "open", serviceDetails: "ترميم دورة مياه", customerName: "أبو محمد" }) as never);
    expect(await run("firebase", fs)).toEqual([expect.objectContaining({ customerPhone: "+966590008020", serviceDate: "2026-10-23 09:00:00.000000", customerName: "أبو محمد" })]);
    expect(await run("firebase", await core("open"))).toEqual([]);
  });
});
