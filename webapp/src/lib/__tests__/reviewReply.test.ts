// منصة مقاولون — the reply under a review on a contractor's page on the new backend (W-6b): the page hands the review
// list whom the reply answers for by the build's id (the account on a Postgres page in a build for the new backend, the
// phone and name on a Firestore page otherwise); the widget asks the build's engine; the new backend's tells the
// reviewed contractor by B1's id and answers through F3, which tells the reviewer itself; Firebase's checks the
// session, writes and tells the reviewer as before, moved out of the widget word for word; and what a build for the new
// backend downloads with it. The widget runs as a function, its state and effects held by stand-ins for React's hooks.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, deps: [] as Array<unknown[] | undefined>, e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (effect: () => void, deps?: unknown[]) => {
    const k = hooks.e++;
    const prev = hooks.deps[k];
    if (prev && deps && deps.length === prev.length && deps.every((d, j) => Object.is(d, prev[j]))) return;
    hooks.deps[k] = deps;
    effect();
  },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
const cookie = vi.hoisted(() => ({ uid: "", document: "" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => cookie.uid }));
const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));
vi.mock("server-only", () => ({}));

// Firebase's engine, against stand-ins for every SDK call it makes, and the notice it sends.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008012" } as { uid: string } | null, writes: [] as Array<{ path: string; data: unknown }>, fail: false,
  told: [] as Array<{ to: string; event: unknown }>,
}));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: (_a: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; } }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  updateDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw new Error("permission-denied"); fb.writes.push({ path: ref.path, data }); },
}));
vi.mock("@/lib/firebase/client", () => ({ auth: "the-auth", db: "the-db" }));
vi.mock("@/lib/notifications/send", () => ({ notify: async (to: string, event: unknown) => { fb.told.push({ to, event }); } }));

// The widget's engine, stood in while the widget is under test; the chooser's own case imports the real one.
const eng = vi.hoisted(() => ({ calls: [] as string[], may: true, sent: { ok: true } as unknown, broken: false }));
vi.mock("@/components/reviewReply/replyChoice", () => ({
  loadReplyEngine: async () => {
    if (eng.broken) throw new Error("chunk failed");
    return {
      mayReply: async (s: { from: string }) => (eng.calls.push(`may ${s.from}`), eng.may),
      reply: async (s: { from: string }, r: { id: string; raterKey: string | null }, t: string) => (eng.calls.push(`reply ${s.from} ${r.id} ${r.raterKey} ${t}`), eng.sent),
    };
  },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/reviewReply/replyChoice.ts": ["loadReplyEngine"] };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("")
  : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : node == null || node === false ? "" : String(node));
const settle = () => new Promise((r) => setTimeout(r, 0));
const fresh = () => { hooks.states = []; hooks.deps = []; };

// Declared in backend/etl/fixtures/known-numbers.txt.
const RATER = "+966590008011";
const HIM = "+966590008012";
const C = "01890a5d-ac96-774b-bcce-b302099d0001";
const REV = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4c01";
const API_SUBJECT = { from: "api" as const, account: C };
const FS_SUBJECT = { from: "firestore" as const, phone: HIM, name: "مؤسسة البناء" };

beforeEach(() => {
  fresh(); nav.refreshed = 0; cookie.uid = ""; cookie.document = "";
  fb.user = { uid: HIM }; fb.writes = []; fb.fail = false; fb.told = [];
  eng.calls = []; eng.may = true; eng.sent = { ok: true }; eng.broken = false;
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); vi.restoreAllMocks(); });

function api(answer: (method: string, url: string) => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer(method, url);
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}
const REFUSED = { status: 401, body: { error: { code: "unauthenticated" } } };

describe("the new backend's engine: B1 tells the contractor, F3 answers", () => {
  it("B1 once for every widget on the page, asked again by the next; the contractor's own page only; a failed ask is not kept; Firestore's subject asks nothing", async () => {
    let me: { status: number; body?: unknown } = { status: 200, body: { id: C, phone: HIM, name: "مؤسسة البناء" } };
    const sent = api((_m, url) => (url.includes("/auth/refresh") ? REFUSED : me));
    const { apiReplyEngine } = await import("@/components/reviewReply/apiReplyEngine");
    expect(await Promise.all([apiReplyEngine.mayReply(API_SUBJECT), apiReplyEngine.mayReply(API_SUBJECT), apiReplyEngine.mayReply({ from: "api", account: "someone-else" })]))
      .toEqual([true, true, false]);
    expect(sent).toEqual(["GET /api/v1/me"]);
    expect(await apiReplyEngine.mayReply(FS_SUBJECT)).toBe(false);
    expect(sent).toHaveLength(1);
    // Another page, after somebody else signed in in the same tab (sign-in navigates in place, so this module lives on):
    // asked again, and answered for the account signed in now.
    me = { status: 200, body: { id: "someone-else" } };
    expect(await apiReplyEngine.mayReply(API_SUBJECT), "the first account's answer kept").toBe(false);
    expect(sent).toEqual(["GET /api/v1/me", "GET /api/v1/me"]);
    vi.resetModules(); sent.length = 0;
    me = REFUSED;
    const again = (await import("@/components/reviewReply/apiReplyEngine")).apiReplyEngine;
    expect(await again.mayReply(API_SUBJECT)).toBe(false);
    me = { status: 200, body: { id: C } };
    expect(await again.mayReply(API_SUBJECT)).toBe(true);
    // The refused ask is two (the door refreshes once and asks again, as for any 401 it may renew), the next one more.
    expect(sent.filter((s) => s === "GET /api/v1/me")).toHaveLength(3);
  });

  it("F3 by the review's id, escaped, the words trimmed and cut to 300 by character; no notice sent here; blank or Firestore's subject sends nothing", async () => {
    const sent = api(() => ({ status: 200, body: { repliedAt: "2026-10-26T10:00:00.000Z" } }));
    const { apiReplyEngine } = await import("@/components/reviewReply/apiReplyEngine");
    expect(await apiReplyEngine.reply(API_SUBJECT, { id: REV, raterKey: null }, "  شكراً لك  ")).toEqual({ ok: true });
    await apiReplyEngine.reply(API_SUBJECT, { id: REV, raterKey: null }, "م".repeat(299) + "😀" + "زائد");
    expect((await apiReplyEngine.reply(API_SUBJECT, { id: REV, raterKey: null }, "   ")).ok).toBe(false);
    expect((await apiReplyEngine.reply(FS_SUBJECT, { id: REV, raterKey: RATER }, "رد")).ok).toBe(false);
    // An id is one path segment whatever it holds: escaped, never read as more of the address.
    await apiReplyEngine.reply(API_SUBJECT, { id: "a/b|c d", raterKey: null }, "رد");
    expect(sent).toEqual([
      `POST /api/v1/reviews/${REV}/reply ${JSON.stringify({ reply: "شكراً لك" })}`,
      `POST /api/v1/reviews/${REV}/reply ${JSON.stringify({ reply: "م".repeat(299) + "😀" })}`,
      `POST /api/v1/reviews/a%2Fb%7Cc%20d/reply ${JSON.stringify({ reply: "رد" })}`,
    ]);
    expect(fb.told).toEqual([]);
  });

  it("any refusal, in the app's sentence for an answer that failed (my_ratings_api.dart's kRatingReplyFailed)", async () => {
    const { REPLY_NOT_SENT } = await import("@/components/reviewReply/apiReplyEngine");
    for (const a of [{ status: 409, body: { error: { code: "conflict", reason: "already_replied" } } }, { status: 403, body: { error: { code: "forbidden", reason: "not_the_subject" } } },
      { status: 404, body: { error: { code: "not_found" } } }, "no answer" as const]) {
      vi.resetModules();
      api((_m, url) => (url.includes("/auth/refresh") ? REFUSED : a));
      const { apiReplyEngine } = await import("@/components/reviewReply/apiReplyEngine");
      expect(await apiReplyEngine.reply(API_SUBJECT, { id: REV, raterKey: null }, "رد"), JSON.stringify(a)).toEqual({ ok: false, message: REPLY_NOT_SENT });
    }
    // The contractor's page no longer answers (the app's 15 Nov header): every answer is given on «تقييماتي», whose words these are.
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/api/my_ratings_api.dart"), "utf8");
    expect(app).toContain(`const String kRatingReplyFailed = '${REPLY_NOT_SENT}';`);
  });
});

describe("Firebase's engine: the widget's session check, write and notice, as they were", () => {
  it("the reviewed contractor alone: the session's phone against the page's; nobody, another, or the API's subject is not them", async () => {
    const { firebaseReplyEngine } = await import("@/components/reviewReply/firebaseReplyEngine");
    expect(await firebaseReplyEngine.mayReply(FS_SUBJECT)).toBe(true);
    fb.user = { uid: RATER };
    expect(await firebaseReplyEngine.mayReply(FS_SUBJECT)).toBe(false);
    fb.user = null;
    expect(await firebaseReplyEngine.mayReply(FS_SUBJECT)).toBe(false);
    fb.user = { uid: HIM };
    expect(await firebaseReplyEngine.mayReply(API_SUBJECT)).toBe(false);
  });

  it("the reply and its date into the contractor's own review, cut to 300; the reviewer told; a refusal in the widget's sentence and nobody told", async () => {
    const { firebaseReplyEngine, REPLY_FAILED } = await import("@/components/reviewReply/firebaseReplyEngine");
    const { reviewReplied } = await import("@/lib/notifications/events");
    expect(await firebaseReplyEngine.reply(FS_SUBJECT, { id: `${RATER}|2026-01-01`, raterKey: RATER }, `  ${"م".repeat(305)}  `)).toEqual({ ok: true });
    const [{ path, data }] = fb.writes as Array<{ path: string; data: Record<string, unknown> }>;
    expect([path, data.reply, typeof data.replyDate]).toEqual([`users/${HIM}/reviews/${RATER}|2026-01-01`, "م".repeat(300), "string"]);
    expect(fb.told).toEqual([{ to: RATER, event: reviewReplied({ contractorName: "مؤسسة البناء", contractorPhone: HIM, reply: "م".repeat(305) }) }]);
    fb.fail = true; fb.told = [];
    expect(await firebaseReplyEngine.reply(FS_SUBJECT, { id: "x", raterKey: RATER }, "رد")).toEqual({ ok: false, message: REPLY_FAILED });
    expect([fb.told, REPLY_FAILED]).toEqual([[], "تعذر نشر الرد. الرد مسموح مرة واحدة فقط."]);
  });
});

describe("the widget asks only its engine (ReviewReplyLive)", () => {
  async function mount(subject: typeof API_SUBJECT | typeof FS_SUBJECT = API_SUBJECT) {
    const { ReviewReplyLive } = await import("@/components/ReviewReplyLive");
    const draw = () => { hooks.i = 0; hooks.e = 0; return ReviewReplyLive({ subject, review: { id: REV, raterKey: null } }) as unknown; };
    draw(); await settle();
    const press = async (label: string) => { const b = all(draw(), (e) => e.type === "button" && text(e).includes(label))[0]; (b.props.onClick as () => void)(); await settle(); };
    const type = (t: string) => { const [a] = all(draw(), (e) => e.type === "textarea"); (a.props.onChange as (e: unknown) => void)({ target: { value: t } }); };
    const submit = async () => { const [f] = all(draw(), (e) => e.type === "form"); await (f.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); };
    const alert = () => all(draw(), (e) => e.props.role === "alert").map(text);
    return { draw, press, type, submit, alert };
  }

  it("nothing until the engine says the visitor is the contractor, nor when it says not; then the button, and the form behind it", async () => {
    const { ReviewReplyLive } = await import("@/components/ReviewReplyLive");
    hooks.i = 0; hooks.e = 0;
    expect(ReviewReplyLive({ subject: API_SUBJECT, review: { id: REV, raterKey: null } }), "before the engine answers").toBeNull();
    await settle(); fresh(); eng.calls = [];
    eng.may = false;
    expect((await mount()).draw()).toBeNull();
    expect(eng.calls).toEqual(["may api"]);
    fresh(); eng.broken = true;
    expect((await mount()).draw(), "an engine that does not load: nothing").toBeNull();
    fresh(); eng.broken = false; eng.may = true;
    const w = await mount();
    expect(all(w.draw(), (e) => e.type === "button").map(text)).toEqual(["الرد على هذا التقييم"]);
    await w.press("الرد على هذا التقييم");
    expect(all(w.draw(), (e) => e.type === "form")).toHaveLength(1);
  });

  it("blank words not sent; sent with the subject, the review and the words; the page read again; a refusal in the engine's words; an engine that does not load in the app's", async () => {
    const w = await mount();
    await w.press("الرد على هذا التقييم");
    w.type("   ");
    await w.submit();
    expect([eng.calls, w.alert()], "blank words: nothing sent, nothing said").toEqual([["may api"], []]);
    w.type("شكراً على تقييمك");
    await w.submit();
    expect([eng.calls, nav.refreshed]).toEqual([["may api", `reply api ${REV} null شكراً على تقييمك`], 1]);
    fresh(); eng.calls = []; nav.refreshed = 0; eng.sent = { ok: false, message: "تعذر نشر الرد، حاول مرة أخرى" };
    const r = await mount();
    await r.press("الرد على هذا التقييم"); r.type("رد"); await r.submit();
    expect([r.alert(), nav.refreshed]).toEqual([["تعذر نشر الرد، حاول مرة أخرى"], 0]);
    eng.broken = true;
    await r.submit();
    expect(r.alert()).toEqual(["تعذر نشر الرد، حاول مرة أخرى"]);
  });

  it("an answer that landed is drawn in place, as stored: a review «عرض المزيد» added is not redrawn by the refresh (B2's walk)", async () => {
    const { ContractorReply } = await import("@/components/ContractorReply");
    const w = await mount();
    await w.press("الرد على هذا التقييم");
    w.type(`  ${"ب".repeat(305)}  `);
    await w.submit();
    const shown = all(w.draw(), (e) => e.type === ContractorReply);
    expect(shown.map((e) => e.props.text)).toEqual(["ب".repeat(300)]);
    expect([all(w.draw(), (e) => e.type === "form").length, all(w.draw(), (e) => e.type === "button").length]).toEqual([0, 0]);
    fresh(); eng.calls = []; eng.sent = { ok: false, message: "تعذر نشر الرد، حاول مرة أخرى" };
    const r = await mount();
    await r.press("الرد على هذا التقييم"); r.type("رد"); await r.submit();
    expect(all(r.draw(), (e) => e.type === ContractorReply), "a refusal draws no answer").toEqual([]);
    expect(all(r.draw(), (e) => e.type === "form")).toHaveLength(1);
  });
});

describe("the gate in front of the widget (ReviewReply)", () => {
  async function gate(built: string | undefined, subject: typeof API_SUBJECT | typeof FS_SUBJECT) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.stubGlobal("document", { get cookie() { return cookie.document; } });
    vi.resetModules();
    const { ReviewReply } = await import("@/components/ReviewReply");
    hooks.i = 0;
    return ReviewReply({ subject, review: { id: REV, raterKey: null } });
  }
  it("in a build for the new backend, the API's sign-in mark opens it; Firebase's cookie does not", async () => {
    cookie.uid = HIM;
    expect(await gate("api", API_SUBJECT)).toBeNull();
    cookie.document = "mk_in=1";
    expect(await gate("api", API_SUBJECT)).not.toBeNull();
  });
  it("in a Firebase build, only the contractor's own cookie opens it, as before; the mark alone does not", async () => {
    cookie.document = "mk_in=1";
    expect(await gate("", FS_SUBJECT)).toBeNull();
    cookie.uid = RATER;
    expect(await gate("", FS_SUBJECT)).toBeNull();
    cookie.uid = HIM;
    expect(await gate("", FS_SUBJECT)).not.toBeNull();
  });
});

describe("the review list and the page hand the widget whom it answers for, by the build's id", () => {
  const review = (id: string, over: Record<string, unknown> = {}) => ({ id, raterName: "عميل", raterImageUrl: "", rate: 5, body: "", when: null, reply: null, raterKey: null, ...over });

  it("on the new backend, every review not yet answered; on Firebase, those that carry their reviewer's phone; none once answered", async () => {
    const { Reviews, ReviewItem } = await import("@/components/Reviews");
    const { ReviewReply } = await import("@/components/ReviewReply");
    // Each review is drawn by ReviewItem (the profile's, and the list of every review's, B2): run it, then read its widget.
    const widgets = (replyAs: unknown, reviews: unknown[]) => all(Reviews({ reviews, replyAs } as never), (e) => e.type === ReviewItem)
      .flatMap((item) => all(ReviewItem(item.props as never), (e) => e.type === ReviewReply)).map((e) => e.props);
    const list = [review("r1"), review("r2", { raterKey: RATER }), review("r3", { reply: "شكراً", raterKey: RATER })];
    expect(widgets(API_SUBJECT, list)).toEqual([
      { subject: API_SUBJECT, review: { id: "r1", raterKey: null } }, { subject: API_SUBJECT, review: { id: "r2", raterKey: RATER } }]);
    expect(widgets(FS_SUBJECT, list)).toEqual([{ subject: FS_SUBJECT, review: { id: "r2", raterKey: RATER } }]);
    expect(widgets(null, list)).toEqual([]);
  });

  const page = { mode: "api" as "api" | "firebase", found: null as unknown };
  async function replyAs(mode: "api" | "firebase", view: unknown) {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
    vi.doMock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => page.found, relatedContractors: async () => [] }));
    try {
      page.mode = mode;
      page.found = { kind: "page", view, similar: [] };
      const { Reviews } = await import("@/components/Reviews");
      const tree = await (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never);
      return all(tree, (e) => e.type === Reviews).map((e) => e.props.replyAs);
    } finally {
      for (const m of ["@/lib/auth/signInMode", "@/lib/data/contractorPage"]) vi.doUnmock(m);
    }
  }
  it("the contractor page hands no review list a subject in any build: answering moved to «تقييماتي» (/me/ratings)", async () => {
    const pg = async () => (await import("@/lib/models/contractorDetail")).contractorDetailFromCore({
      id: C, slug: "moassasat-albinaa-7h3k", matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1,
      regionId: 1, verified: false, nafathVerified: false, phone: "", whatsapp: "", joinedAt: "2025-01-02", isAvailable: true,
      ratingCount: 0, ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
      trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
      portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
    } as never, [], { trades: ["سباك"], city: "الرياض" });
    const fs = async () => {
      const { detailFromUser } = await import("@/lib/models/contractorDetail");
      const { userFromJson } = await import("@/lib/models/user");
      return detailFromUser(userFromJson({ name: "مؤسسة البناء", services: ["سباك"], location: "الرياض" }, HIM), []);
    };
    for (const [mode, view] of [["api", await pg()], ["api", await fs()], ["firebase", await fs()], ["firebase", await pg()]] as const) {
      expect(await replyAs(mode, view), mode).toEqual([]);
    }
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(app).not.toContain("ReviewReplySheet");
    expect(app).toContain("RatingsPage(seed: seed, replierImageUrl: eachWorker!.imageUrl)");
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the widget", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadReplyEngine } = await vi.importActual<typeof import("@/components/reviewReply/replyChoice")>("@/components/reviewReply/replyChoice");
      const { apiReplyEngine } = await import("@/components/reviewReply/apiReplyEngine");
      const { firebaseReplyEngine } = await import("@/components/reviewReply/firebaseReplyEngine");
      expect(await loadReplyEngine(), String(built)).toBe(want === "api" ? apiReplyEngine : firebaseReplyEngine);
    }
  });

  it("reached by import() alone, and its loader named by the widget alone", () => {
    const f = join(SRC, "components/reviewReply/replyChoice.ts");
    const both = ["./apiReplyEngine", "./firebaseReplyEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/reviewReply/replyChoice.ts"])), engine).not.toContain(engine);
    expect(filesWhere(SRC, (path) => names(path).includes("loadReplyEngine")))
      .toEqual(["components/ReviewReplyLive.tsx", "components/reviewReply/replyChoice.ts"]);
  });

  it("the widget and its gate reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/ReviewReplyLive.tsx", "components/ReviewReply.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|updateDoc\(|useSession|notifications\/send/);
    }
    const { packages, files } = staticReach(SRC, ["components/ReviewReply.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the gate and the widget to the engine.
    expect(files).toEqual(expect.arrayContaining(["components/ReviewReplyLive.tsx", "components/reviewReply/apiReplyEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/ReviewReply.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

// «تقييماتي» answers every kind of rating (S-R; ratings_page.dart's answerRating): the route by the rating's kind, the words trimmed,
// counted as the server counts them; a send worth another try stays in the box with the words, a refusal closes it and is said by the
// page, which reads the ratings again when the rating moved under it.
describe("the answer from «تقييماتي», as my_ratings_api.dart sends it and ratings_cubit.dart reads what came back", () => {
  const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

  it("held to the Dart", () => {
    const api = dart("data/api/my_ratings_api.dart");
    for (const path of ["'/reviews/$id/reply'", "'/property-reviews/$id/reply'", "'/good-reviews/$id/reply'"]) expect(api).toContain(`path = ${path};`);
    expect(api).toContain("final String id = Uri.encodeComponent(item.id);");
    expect(api).toContain("<String, dynamic>{'reply': text.trim()}");
    expect(dart("data/api/api_client.dart")).toContain(
      "error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
    const cubit = dart("logic/ratings_cubit/ratings_cubit.dart");
    expect(cubit).toContain("final bool moved = e is ApiException && (e.code == 'conflict' || e.code == 'not_found');");
    expect(cubit).toContain("if (max == null || clean.isEmpty || codePointCount(clean) > max) return (done: false, retry: null);");
  });

  it("the route by the kind, the id escaped, the words trimmed", async () => {
    const sent = api(() => ({ status: 200, body: { repliedAt: "2026-11-19T10:00:00.000Z" } }));
    const { replyToRating } = await import("@/lib/api/reviewReplies");
    for (const kind of ["project", "property", "good"] as const) expect((await replyToRating(kind, "a/b c", "  شكرا  ")).ok).toBe(true);
    expect(sent).toEqual([
      `POST /api/v1/reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
      `POST /api/v1/property-reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
      `POST /api/v1/good-reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
    ]);
  });

  it("what is sent: blank nothing, the kind's most in code points (a mark and an emoji are one each), and the field stops there", async () => {
    const { replyToSend, cutTo, codePoints } = await import("@/components/ratings/replyBox");
    expect(replyToSend("project", "   ")).toBeNull();
    expect(replyToSend("project", " نعم ")).toBe("نعم");
    const at300 = "م".repeat(298) + "😀" + "ً";
    expect(codePoints(at300)).toBe(300);
    expect(replyToSend("project", at300)).toBe(at300);
    expect(replyToSend("project", `${at300}ز`)).toBeNull();
    expect(replyToSend("property", `${at300}${"ز".repeat(100)}`)).not.toBeNull();
    expect(replyToSend("good", `${at300}${"ز".repeat(101)}`)).toBeNull();
    expect(cutTo(`${"م".repeat(299)}😀😀`, 300)).toBe(`${"م".repeat(299)}😀`);
  });

  it("what came back: taken; no answer, the server's fault or too many tries said in the box; a refusal said by the page", async () => {
    const { replyOutcome } = await import("@/components/ratings/replyBox");
    const failed = (status: number, code: string, reason?: string) => ({ ok: false as const, status, error: { code, ...(reason ? { reason } : {}) } });
    expect(replyOutcome("شكرا", { ok: true, status: 200, data: { repliedAt: "2026-11-19T10:00:00.000Z" } }))
      .toEqual({ kind: "done", text: "شكرا", at: "2026-11-19T10:00:00.000Z" });
    expect(replyOutcome("x", failed(0, "network"))).toEqual({ kind: "retry", say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(replyOutcome("x", failed(503, "internal"))).toEqual({ kind: "retry", say: "تعذر نشر الرد، حاول مرة أخرى" });
    expect(replyOutcome("x", failed(429, "rate_limited"))).toEqual({ kind: "retry", say: "تعذر نشر الرد، حاول مرة أخرى" });
    expect(replyOutcome("x", failed(409, "conflict", "already_replied"))).toEqual({ kind: "refused", say: "سبق أن رددت على هذا التقييم", moved: true });
    expect(replyOutcome("x", failed(404, "not_found"))).toEqual({ kind: "refused", say: "لم يعد هذا التقييم متاحًا", moved: true });
    expect(replyOutcome("x", failed(403, "forbidden", "not_the_subject"))).toEqual({ kind: "refused", say: "تعذر نشر الرد، حاول مرة أخرى", moved: false });
    expect(replyOutcome("x", failed(422, "invalid"))).toEqual({ kind: "refused", say: "تعذر نشر الرد، حاول مرة أخرى", moved: false });
  });
});
