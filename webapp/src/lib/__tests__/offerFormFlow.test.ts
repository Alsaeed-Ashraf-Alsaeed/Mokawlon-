// منصة مقاولون — the contractor's offer form on a project's public page, in a build for the new backend (W-2s): the gate
// reading the API's sign-in mark, the form asking only its engine — what it sends, what it says, what it refuses before
// sending — the round actions' answers, and the page handing the form the project's id there and Firebase's key
// otherwise. The components run as functions, their state held by stand-ins for React's hooks, so a press is the handler
// the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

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
const button = (tree: unknown, words: string) => all(tree, (e) => e.type === "button" && text(e.props.children).includes(words))[0];

describe("the gate in front of the form (OfferForm)", () => {
  async function gate(built: string | undefined) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.resetModules();
    const { OfferForm } = await import("@/components/OfferForm");
    hooks.i = 0;
    const tree = OfferForm({ ...PROPS, slug: "sabaka-riyadh" });
    return { html: JSON.stringify(tree) };
  }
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

describe("the form asks only its engine", () => {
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

  it("a quote on file opens as an edit; the terms sent as the form holds them, clamped; the server's isNew says which sentence", async () => {
    engine.opened = { me: "", existing: QUOTE({ message: "عرض سابق للمشروع" }) };
    const draw = await form();
    let tree = draw();
    expect(field(tree, "offer-message").props.value).toBe("عرض سابق للمشروع");
    (field(tree, "offer-price").props.onChange as (e: unknown) => void)({ target: { value: "12500" } });
    tree = draw();
    await (all(tree, (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    const [project, me, draft, existing] = engine.file.mock.calls[0];
    expect(project).toMatchObject({ id: P, projectSummary: "ترميم حمامين", projectLocation: "الرياض" });
    expect(me).toBe("");
    expect(draft).toMatchObject({ message: "عرض سابق للمشروع", price: 12500, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", proposedStages: [] });
    expect(existing).toMatchObject({ apiId: "q1" });
    expect(text(draw())).toContain("تم إرسال عرضك");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    engine.filed = { ok: true, isNew: false, quote: QUOTE() };
    await (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    expect(text(draw())).toContain("تم تحديث عرضك");
  });

  it("a refusal said in the engine's words, the page not read again", async () => {
    engine.opened = { me: "", existing: QUOTE() };
    engine.filed = { ok: false, message: "لا يمكنك تقديم عرض على مشروعك" };
    const draw = await form();
    await (all(draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    expect(all(draw(), (e) => e.props.role === "alert").map((e) => text(e.props.children))).toEqual(["لا يمكنك تقديم عرض على مشروعك"]);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("a milestone with no name refused before a byte, in the app's sentence", async () => {
    engine.opened = { me: "", existing: QUOTE({ proposedStages: [{ id: "p1", title: "  ", amount: 5000, durationDays: 3, note: "" }] }) };
    const draw = await form();
    const tree = draw();
    expect(text(tree)).toContain("اكتب اسمًا لكل مرحلة في عرضك");
    expect(all(tree, (e) => e.type === "button" && e.props.type === "submit")[0].props.disabled).toBe(true);
    await (all(tree, (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    expect(engine.file).not.toHaveBeenCalled();
  });

  it("withdraws through the engine once asked, and says so; a refusal in its words; the visit card asks by the API's word, no phone", async () => {
    engine.opened = { me: "", existing: QUOTE() };
    const draw = await form();
    const { SiteVisitCard } = await import("@/components/offers/SiteVisitCard");
    expect(all(draw(), (e) => e.type === SiteVisitCard)[0].props).toMatchObject({ myPhone: "", serviceDate: P, customerPhone: "" });
    vi.stubGlobal("window", { confirm: () => false });
    await (button(draw(), "سحب العرض").props.onClick as () => Promise<void>)();
    expect(engine.withdraw).not.toHaveBeenCalled();
    vi.stubGlobal("window", { confirm: () => true });
    await (button(draw(), "سحب العرض").props.onClick as () => Promise<void>)();
    expect(engine.withdraw.mock.calls[0][0]).toMatchObject({ id: P });
    expect(text(draw())).toContain("تم سحب عرضك");
    // A withdrawn quote holds no visit to arrange: the app's rule (isActionableAt) takes the card away with it.
    expect(all(draw(), (e) => e.type === SiteVisitCard)).toHaveLength(0);
  });
});

describe("the contractor's answer to a counter (ContractorRoundActions)", () => {
  async function actions() {
    const { ContractorRoundActions } = await import("@/components/offers/ContractorRoundActions");
    const offer = QUOTE({ negotiation: "countered", rounds: [{ by: "customer", kind: "counter", price: 13000, durationDays: 0, note: "", at: "" }] });
    const onDone = vi.fn();
    const draw = () => { hooks.i = 0; return ContractorRoundActions({ customerPhone: "", serviceDate: P, offer: offer as never, onDone }); };
    return { draw, onDone };
  }
  it("takes the standing price through the engine by the project's id", async () => {
    const { draw, onDone } = await actions();
    await (button(draw(), "أوافق على").props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.respond.mock.calls[0][0]).toMatchObject({ id: P });
    expect(engine.respond.mock.calls[0][2]).toEqual({ kind: "accepted", price: 13000, durationDays: 0, note: "" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it("a counter's days held to D15's bound in the sheet's words, nothing sent; a counter within it sent with its days", async () => {
    const { draw } = await actions();
    (button(draw(), "اقترح سعراً آخر").props.onClick as () => void)();
    const inputs = () => all(draw(), (e) => e.type === "input");
    (inputs()[0].props.onChange as (e: unknown) => void)({ target: { value: "14000" } });
    (inputs()[1].props.onChange as (e: unknown) => void)({ target: { value: "5000" } });
    (button(draw(), "إرسال").props.onClick as () => void)();
    await settle();
    expect(engine.respond).not.toHaveBeenCalled();
    expect(text(draw())).toContain("اكتب مدة صحيحة بالأيام");
    (inputs()[1].props.onChange as (e: unknown) => void)({ target: { value: "12" } });
    (button(draw(), "إرسال").props.onClick as () => void)();
    await settle();
    expect(engine.respond.mock.calls[0][2]).toEqual({ kind: "counter", price: 14000, durationDays: 12, note: "" });
  });
  it("a refusal said in the engine's words", async () => {
    engine.step = { ok: false, message: "بلغ التفاوض على هذا العرض حدّه من الجولات" };
    const { draw, onDone } = await actions();
    await (button(draw(), "لا أستطيع").props.onClick as () => Promise<void>)();
    await settle();
    expect(text(draw())).toContain("بلغ التفاوض على هذا العرض حدّه من الجولات");
    expect(onDone).not.toHaveBeenCalled();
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

  it("in a build for the new backend, an open project's id and no number; a closed one, no form", async () => {
    expect(await run("api", await core("open"))).toEqual([expect.objectContaining({ customerPhone: "", serviceDate: P, slug: "sabaka-riyadh" })]);
    expect(await run("api", await core("closed"))).toEqual([]);
  });
  it("in a Firebase build, Firebase's number and date as before, and no form on a Postgres page", async () => {
    const { detailFromRequest } = await import("@/lib/models/requestDetail");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const fs = detailFromRequest(askedServiceFromJson({ customerPhone: "+966590008020", date: "2026-10-23 09:00:00.000000", status: "open", serviceDetails: "ترميم دورة مياه", customerName: "أبو محمد" }) as never);
    expect(await run("firebase", fs)).toEqual([expect.objectContaining({ customerPhone: "+966590008020", serviceDate: "2026-10-23 09:00:00.000000", customerName: "أبو محمد" })]);
    expect(await run("firebase", await core("open"))).toEqual([]);
  });
});
