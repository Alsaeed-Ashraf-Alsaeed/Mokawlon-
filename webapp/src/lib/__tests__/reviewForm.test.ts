// منصة مقاولون — the review form on a contractor's page on the new backend (W-6a): the page hands the form who is
// reviewed by the build's id (the account on a Postgres page in a build for the new backend, the phone on a Firestore
// page otherwise); the form asks the build's engine; the new backend's names the jobs B7 says may be reviewed now, the
// visitor's as customer only, and files through F1; Firebase's reads and writes as before, moved out of the form word
// for word; and what a build for the new backend downloads with it. The form runs as a function, its state and effects
// held by stand-ins for React's hooks.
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
  // An effect runs when its dependencies change, as React runs it (its cleanup is not modelled: each guards itself).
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
// The page shown again (D's useReadsAgainWhenShown), driven by hand: the form's latest read is kept, a return calls it.
const shown = vi.hoisted(() => ({ read: (() => {}) as () => void }));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: (read: () => void) => { shown.read = read; } }));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as { uid: string } | null, docs: {} as Record<string, Record<string, unknown>>,
  reads: [] as string[], writes: [] as Array<{ path: string; data: unknown }>, failWrite: false, failRead: false,
}));
// Firebase answers who is signed in after the listener is attached, never inside the call.
vi.mock("firebase/auth", () => ({ onAuthStateChanged: (_a: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; } }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: async (ref: { path: string }) => {
    if (fb.failRead) throw new Error("permission-denied");
    fb.reads.push(ref.path);
    const data = fb.docs[ref.path];
    return { exists: () => data !== undefined, get: (k: string) => data?.[k] };
  },
  setDoc: async (ref: { path: string }, data: unknown) => { if (fb.failWrite) throw new Error("permission-denied"); fb.writes.push({ path: ref.path, data }); },
}));
vi.mock("@/lib/firebase/client", () => ({ auth: "the-auth", db: "the-db" }));

// The form's engine, stood in while the form is under test; the chooser's own case imports the real one.
const form = vi.hoisted(() => ({
  calls: [] as string[], projects: [] as Array<{ id: string; label: string }>, filed: { ok: true } as unknown, broken: false,
}));
vi.mock("@/components/reviewForm/reviewFormChoice", () => ({
  loadReviewFormEngine: async () => {
    if (form.broken) throw new Error("chunk failed");
    return {
      open: async (s: { from: string }) => (form.calls.push(`open ${s.from}`), form.projects),
      file: async (s: { from: string }, project: string, rate: number, body: string, criteria: Record<string, number>) =>
        (form.calls.push(`file ${s.from} ${project} ${rate} ${body} ${JSON.stringify(criteria)}`), form.filed),
    };
  },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/reviewForm/reviewFormChoice.ts": ["loadReviewFormEngine"] };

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
/** A new mount: no state, no effect run yet. */
const fresh = () => { hooks.states = []; hooks.deps = []; };

// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = "+966590008011";
const HIM = "+966590008012";
const C = "01890a5d-ac96-774b-bcce-b302099d0001";
const R = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4b${String(n).padStart(2, "0")}`;
const API_SUBJECT = { from: "api" as const, account: C };
const FS_SUBJECT = { from: "firestore" as const, phone: HIM };

beforeEach(() => {
  fresh(); nav.refreshed = 0; cookie.uid = ""; cookie.document = "";
  fb.user = { uid: ME }; fb.docs = {}; fb.reads = []; fb.writes = []; fb.failWrite = false; fb.failRead = false;
  form.calls = []; form.projects = []; form.filed = { ok: true }; form.broken = false;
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
const hire = (n: number, over: Record<string, unknown> = {}) => ({
  engagementId: R(50 + n), requestId: R(n), hiredAt: "2026-10-20T22:30:00.000Z", completedAt: null, cancelledAt: null,
  role: "customer", canReview: true, reviewId: null, projectSummary: `ترميم دورة مياه ${n}`, ...over,
});
const B7 = `GET /api/v1/me/hires/${C}`;

describe("the new backend's engine: the jobs B7 says may be reviewed, and F1", () => {
  it("one B7 by the contractor's account; the visitor's jobs as customer that may be reviewed now, newest first, at most ten, named by their summary", async () => {
    const sent = api(() => ({ status: 200, body: { hired: true, hires: [
      hire(1), hire(2, { role: "contractor" }), hire(3, { canReview: false, reviewId: R(90) }), hire(4, { cancelledAt: "2026-10-21T00:00:00.000Z", canReview: false }),
      hire(5, { projectSummary: "" }), hire(6, { projectSummary: "م".repeat(61) }),
      ...Array.from({ length: 12 }, (_, i) => hire(10 + i)),
    ] } }));
    const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
    const open = await apiReviewFormEngine.open(API_SUBJECT);
    expect(sent).toEqual([B7]);
    expect(open.map((p) => p.id)).toEqual([R(1), R(5), R(6), R(10), R(11), R(12), R(13), R(14), R(15), R(16)]);
    // A gone project's summary is blank: the day it was hired, in Riyadh (22:30 UTC is the next day there).
    expect(open.slice(0, 3).map((p) => p.label)).toEqual(["ترميم دورة مياه 1", "مشروع 2026-10-21", `${"م".repeat(60)}…`]);
  });

  it("nothing for a read that fails, for nobody, for no hire; handed Firestore's subject it asks nothing", async () => {
    for (const answer of [{ status: 401, body: { error: { code: "unauthenticated" } } }, { status: 500, body: { error: { code: "internal" } } }, "no answer" as const,
      { status: 200, body: { hired: false, hires: [] } }]) {
      api((_m, url) => (url.includes("/auth/refresh") ? { status: 401, body: { error: { code: "unauthenticated" } } } : answer));
      const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
      expect(await apiReviewFormEngine.open(API_SUBJECT), JSON.stringify(answer)).toEqual([]);
      vi.resetModules();
    }
    const sent = api(() => ({ status: 200, body: { hired: true, hires: [hire(1)] } }));
    const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
    expect([await apiReviewFormEngine.open(FS_SUBJECT), sent]).toEqual([[], []]);
  });

  it("files F1's exact body: the project, the stars, the text trimmed and cut to 400 by character, none when blank", async () => {
    const sent = api(() => ({ status: 200, body: { id: R(80) } }));
    const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
    expect(await apiReviewFormEngine.file(API_SUBJECT, R(1), 4, "  عمل ممتاز  ", {})).toEqual({ ok: true });
    expect(await apiReviewFormEngine.file(API_SUBJECT, R(2), 5, "   ", {})).toEqual({ ok: true });
    const long = "م".repeat(399) + "😀" + "زائد";
    await apiReviewFormEngine.file(API_SUBJECT, R(3), 3, long, {});
    // The criteria scored, by the names F1 enumerates (reviews_api.dart's reviewToApi); none sent when none is.
    await apiReviewFormEngine.file(API_SUBJECT, R(4), 4, "", { workmanship: 5, priceAccuracy: 3 });
    const url = `POST /api/v1/contractors/${C}/reviews`;
    expect(sent).toEqual([
      `${url} ${JSON.stringify({ projectId: R(1), rate: 4, body: "عمل ممتاز" })}`,
      `${url} ${JSON.stringify({ projectId: R(2), rate: 5 })}`,
      `${url} ${JSON.stringify({ projectId: R(3), rate: 3, body: "م".repeat(399) + "😀" })}`,
      `${url} ${JSON.stringify({ projectId: R(4), rate: 4, criteria: { workmanship: 5, priceAccuracy: 3 } })}`,
    ]);
  });

  it("a refusal as the app's page says it: already written in its own sentence, the rest by the API's table; handed Firestore's subject it sends nothing", async () => {
    const said = async (status: number, error: Record<string, unknown> | "no answer") => {
      api((_m, url) => (url.includes("/auth/refresh") ? { status: 401, body: { error: { code: "unauthenticated" } } }
        : error === "no answer" ? "no answer" : { status, body: { error } }));
      const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
      const out = await apiReviewFormEngine.file(API_SUBJECT, R(1), 5, "", {});
      vi.resetModules();
      return out;
    };
    // Each says whether it is «already», and whether it is worth another try (no answer, the server's own failure, the meter).
    expect(await said(409, { code: "already_reviewed" }))
      .toEqual({ ok: false, message: "سبق أن قيّمت هذا المقاول على هذا المشروع", already: true, again: false });
    expect(await said(403, { code: "not_hired" }))
      .toEqual({ ok: false, message: "التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة", already: false, again: false });
    expect(await said(401, { code: "unauthenticated" })).toEqual({ ok: false, message: "سجّل دخولك للمتابعة", already: false, again: false });
    expect(await said(0, "no answer"))
      .toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت", already: false, again: true });
    expect(await said(503, { code: "internal" })).toMatchObject({ already: false, again: true });
    expect(await said(429, { code: "rate_limited" })).toMatchObject({ already: false, again: true });
    const sent = api(() => ({ status: 200, body: { id: R(80) } }));
    const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
    expect((await apiReviewFormEngine.file(FS_SUBJECT, "2026-01-01", 5, "", {})).ok).toBe(false);
    expect(sent).toEqual([]);
  });

  it("worth another try is the app's rule (sendMayBeTriedAgain), and the chat's (mayBeTriedAgain): the same answer for each failure", async () => {
    const repo = (f: string) => readFileSync(join(__dirname, "..", "..", "..", "..", f), "utf8");
    expect(repo("mobile-app/lib/data/api/api_client.dart"))
      .toContain("error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
    const { sendMayBeTriedAgain } = await import("@/components/reviewForm/apiReviewFormEngine");
    const { mayBeTriedAgain } = await import("@/lib/models/chatAbout");
    const cases = [[0, "network", true], [500, "internal", true], [502, "x", true], [429, "rate_limited", true], [409, "already_reviewed", false],
      [403, "not_hired", false], [401, "unauthenticated", false], [400, "validation_failed", false], [499, "x", false]] as const;
    for (const [status, code, again] of cases) {
      expect([status, code, sendMayBeTriedAgain({ status, error: { code } })]).toEqual([status, code, again]);
      expect(mayBeTriedAgain({ status, error: { code } })).toBe(again);
    }
  });

  it("the sentences are the app's: already written is each_worker_page.dart's own, not_hired kApiMessages'", async () => {
    const repo = (f: string) => readFileSync(join(__dirname, "..", "..", "..", "..", f), "utf8");
    const { ALREADY_REVIEWED } = await import("@/components/reviewForm/apiReviewFormEngine");
    const { SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    expect(repo("mobile-app/lib/ui/pages/each_worker_page.dart")).toContain(`showAlertToast('${ALREADY_REVIEWED}', context);`);
    expect(repo("mobile-app/lib/data/api/api_messages.dart")).toContain(`'not_hired': '${SIGN_IN_MESSAGES.not_hired}',`);
  });
});

describe("Firebase's engine: the form's reads and write, as they were", () => {
  const HIRE = `users/${ME}/hires/${HIM}`;
  it("the hire record, then a known-id read per project; the reviewed left out; at most ten; the older single date", async () => {
    const { firebaseReviewFormEngine } = await import("@/components/reviewForm/firebaseReviewFormEngine");
    const dates = Array.from({ length: 12 }, (_, i) => `2026-0${(i % 9) + 1}-1${i % 10} 10:00:00.000`);
    fb.docs[HIRE] = { serviceDates: [...dates, "", 7] };
    fb.docs[`users/${HIM}/reviews/${ME}|${dates[1]}`] = { rate: 5 };
    const open = await firebaseReviewFormEngine.open(FS_SUBJECT);
    expect(open.map((p) => p.id)).toEqual(dates.slice(0, 10).filter((_, i) => i !== 1));
    expect(open[0].label).toBe(`مشروع ${dates[0].slice(0, 10)}`);
    expect(fb.reads).toEqual([HIRE, ...dates.slice(0, 10).map((d) => `users/${HIM}/reviews/${ME}|${d}`)]);
    fb.docs[HIRE] = { serviceDate: "2025-12-01 09:00:00.000" }; fb.reads = [];
    expect((await firebaseReviewFormEngine.open(FS_SUBJECT)).map((p) => p.id)).toEqual(["2025-12-01 09:00:00.000"]);
  });

  it("nothing for nobody, for one's own profile, for no hire, for a refused read; handed the API's subject nothing is read", async () => {
    const { firebaseReviewFormEngine } = await import("@/components/reviewForm/firebaseReviewFormEngine");
    fb.user = null;
    expect(await firebaseReviewFormEngine.open(FS_SUBJECT)).toEqual([]);
    fb.user = { uid: HIM };
    expect(await firebaseReviewFormEngine.open(FS_SUBJECT)).toEqual([]);
    expect(fb.reads).toEqual([]);
    fb.user = { uid: ME };
    expect(await firebaseReviewFormEngine.open(FS_SUBJECT)).toEqual([]);
    fb.docs[HIRE] = { serviceDates: ["2026-01-01 10:00:00.000"] }; fb.failRead = true;
    expect(await firebaseReviewFormEngine.open(FS_SUBJECT)).toEqual([]);
    fb.failRead = false; fb.reads = [];
    expect([await firebaseReviewFormEngine.open(API_SUBJECT), fb.reads]).toEqual([[], []]);
  });

  it("the review at `{rater}|{project}`, the rater's name and photo along, the text trimmed and cut, no reply; a refusal in the form's sentence", async () => {
    const { firebaseReviewFormEngine, FILE_FAILED } = await import("@/components/reviewForm/firebaseReviewFormEngine");
    fb.docs[`users/${ME}`] = { name: "سالم", imageUrl: "https://x/me.webp" };
    expect(await firebaseReviewFormEngine.file(FS_SUBJECT, "2026-01-01 10:00:00.000", 4, `  ${"م".repeat(405)}  `, {})).toEqual({ ok: true });
    expect(fb.writes).toHaveLength(1);
    const [{ path, data }] = fb.writes as Array<{ path: string; data: Record<string, unknown> }>;
    expect(path).toBe(`users/${HIM}/reviews/${ME}|2026-01-01 10:00:00.000`);
    expect({ ...data, date: typeof data.date }).toEqual({
      raterPhone: ME, subjectPhone: HIM, projectDate: "2026-01-01 10:00:00.000", rate: 4, body: "م".repeat(400),
      raterName: "سالم", raterImageUrl: "https://x/me.webp", date: "string",
    });
    // The criteria scored, by name, as the app's RateModel writes them; none written when none is.
    fb.writes = [];
    await firebaseReviewFormEngine.file(FS_SUBJECT, "2026-01-02 10:00:00.000", 5, "", { cleanliness: 4 });
    expect((fb.writes as Array<{ data: Record<string, unknown> }>)[0].data.criteria).toEqual({ cleanliness: 4 });
    fb.failWrite = true;
    expect(await firebaseReviewFormEngine.file(FS_SUBJECT, "2026-01-01 10:00:00.000", 4, "", {})).toEqual({ ok: false, message: FILE_FAILED });
    expect(FILE_FAILED).toBe("تعذر حفظ التقييم. ربما قيّمت هذا المشروع من قبل — التقييم مرة واحدة لكل مشروع.");
  });
});

describe("the form asks only its engine (ReviewFormLive)", () => {
  async function mount(subject: { from: "api"; account: string } | { from: "firestore"; phone: string } = API_SUBJECT, extra: object = {}) {
    const { ReviewFormLive } = await import("@/components/ReviewFormLive");
    const draw = () => { hooks.i = 0; hooks.e = 0; return ReviewFormLive({ subject, subjectName: "مؤسسة البناء", ...extra }) as unknown; };
    draw(); await settle();
    const submit = async () => {
      const [f] = all(draw(), (e) => e.type === "form");
      await (f.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); draw(); await settle();
    };
    const type = (body: string) => { const [t] = all(draw(), (e) => e.type === "textarea"); (t.props.onChange as (e: unknown) => void)({ target: { value: body } }); };
    const star = (n: number) => { const b = all(draw(), (e) => e.type === "button" && e.props["aria-label"] === `${n} من ٥`)[0]; (b.props.onClick as () => void)(); };
    const pick = (id: string) => { const [s] = all(draw(), (e) => e.type === "select"); (s.props.onChange as (e: unknown) => void)({ target: { value: id } }); };
    const criterion = (label: string, n: number) => { const b = all(draw(), (e) => e.type === "button" && e.props["aria-label"] === `${label}: ${n} من ٥`)[0]; (b.props.onClick as () => void)(); };
    const swear = (yes = true) => { const [c] = all(draw(), (e) => e.type === "input" && e.props.type === "checkbox"); (c.props.onChange as (e: unknown) => void)({ target: { checked: yes } }); };
    const alert = () => all(draw(), (e) => e.props.role === "alert").map(text);
    const status = () => all(draw(), (e) => e.props.role === "status").map(text);
    return { draw, submit, type, star, pick, criterion, swear, alert, status };
  }

  it("draws nothing until the engine answers, nor when it names no job; asked once, with the page's subject", async () => {
    const { ReviewFormLive } = await import("@/components/ReviewFormLive");
    hooks.i = 0; hooks.e = 0;
    expect(ReviewFormLive({ subject: API_SUBJECT, subjectName: "م" }), "before the engine answers").toBeNull();
    await settle(); fresh(); form.calls = [];
    expect((await mount()).draw()).toBeNull();
    expect(form.calls).toEqual(["open api"]);
    fresh(); form.broken = true;
    expect((await mount()).draw(), "an engine that does not load: no form").toBeNull();
  });

  it("one job: no picker; several: a picker of their labels; filed with the job picked, the stars and the words; the page read again", async () => {
    form.projects = [{ id: R(1), label: "ترميم دورة مياه" }];
    const one = await mount();
    expect(all(one.draw(), (e) => e.type === "select")).toEqual([]);
    fresh(); form.calls = [];
    form.projects = [{ id: R(1), label: "ترميم دورة مياه" }, { id: R(2), label: "مشروع 2026-10-21" }];
    const s = await mount();
    expect(all(s.draw(), (e) => e.type === "option").map((o) => [o.props.value, text(o)]))
      .toEqual([[R(1), "ترميم دورة مياه"], [R(2), "مشروع 2026-10-21"]]);
    s.pick(R(2)); s.star(3); s.type("جيد"); s.swear();
    await s.submit();
    expect([form.calls, nav.refreshed]).toEqual([["open api", `file api ${R(2)} 3 جيد {}`], 1]);
    expect(s.status()).toEqual(["شكرًا على تقييمك"]);
  });

  it("a refusal is the engine's sentence, the page not read again; an engine that does not load says the app's catch-all", async () => {
    form.projects = [{ id: R(1), label: "ترميم" }];
    form.filed = { ok: false, message: "سبق أن قيّمت هذا المقاول على هذا المشروع" };
    const s = await mount();
    s.star(5); s.swear();
    await s.submit();
    expect([s.alert(), nav.refreshed]).toEqual([["سبق أن قيّمت هذا المقاول على هذا المشروع"], 0]);
    form.broken = true;
    await s.submit();
    expect(s.alert()).toEqual(["تعذر إضافة التقييم، حاول مرة أخرى"]);
  });

  it("handed its job by its opener (a project's chat): nothing asked, drawn at once with no picker, filed with that job", async () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chat_room_page.dart"), "utf8");
    expect(app).toContain("final AskedService project = AskedService.fromJson(<String, dynamic>{'apiId': page.requestId});");
    form.projects = [{ id: R(1), label: "ترميم" }, { id: R(2), label: "مشروع 2026-10-21" }];
    const { ReviewFormLive } = await import("@/components/ReviewFormLive");
    hooks.i = 0; hooks.e = 0;
    expect(all(ReviewFormLive({ subject: API_SUBJECT, subjectName: "م", projectId: R(7) }), (e) => e.type === "form"), "the first paint").toHaveLength(1);
    fresh();
    const s = await mount(API_SUBJECT, { projectId: R(7) });
    expect(form.calls).toEqual([]);
    expect(all(s.draw(), (e) => e.type === "select")).toEqual([]);
    s.star(4); s.swear();
    await s.submit();
    expect(form.calls).toEqual([`file api ${R(7)} 4  {}`]);
  });

  it("filed: the opener is told and the page is not read again under it; refused by name the opener is told; worth a retry, the form alone says it", async () => {
    const told: unknown[] = [];
    let sent = 0;
    form.filed = { ok: false, message: "سبق أن قيّمت هذا المقاول على هذا المشروع", already: true, again: false };
    const s = await mount(API_SUBJECT, { projectId: R(7), onSent: () => { sent++; }, onRefused: (r: unknown) => told.push(r) });
    s.star(5); s.swear();
    await s.submit();
    expect([told, s.alert(), nav.refreshed]).toEqual([[{ already: true, message: "سبق أن قيّمت هذا المقاول على هذا المشروع" }], ["سبق أن قيّمت هذا المقاول على هذا المشروع"], 0]);
    form.filed = { ok: false, message: "التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة", already: false, again: false };
    await s.submit();
    expect(told).toHaveLength(2);
    expect(told[1]).toEqual({ already: false, message: "التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة" });
    // Worth another try, an engine that does not say (Firebase's), or one that did not load: the form's own, the opener not told.
    for (const filed of [{ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت", already: false, again: true }, { ok: false, message: "تعذر" }]) {
      form.filed = filed;
      await s.submit();
      expect(s.alert()).toEqual([filed.message]);
    }
    form.broken = true;
    await s.submit();
    expect([told.length, s.alert(), sent]).toEqual([2, ["تعذر إضافة التقييم، حاول مرة أخرى"], 0]);
    form.broken = false; form.filed = { ok: true };
    await s.submit();
    expect([sent, nav.refreshed, s.status()]).toEqual([1, 0, ["شكرًا على تقييمك"]]);
  });

  it("while the send is out the button says «جارٍ الإرسال…» and a second tap sends nothing; a failure keeps every word, said above the button", async () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/reviews/review_widgets.dart"), "utf8");
    expect(app).toContain("const String kBoxSending = 'جارٍ الإرسال…';");
    expect(app).toContain("/// nothing), the box closes only on a send that is done, and a failure is said inside the box, above its button, where the");
    form.projects = [{ id: R(1), label: "ترميم" }];
    let answer: (v: unknown) => void = () => {};
    form.filed = new Promise((r) => { answer = r; });
    form.calls = [];
    const s = await mount();
    s.star(4); s.type("عمل متقن"); s.swear();
    const send = () => (all(s.draw(), (e) => e.type === "form")[0].props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    const out = send();
    await settle();
    const button = () => all(s.draw(), (e) => e.type === "button" && e.props.type === "submit")[0];
    const face = (b: { props: Record<string, unknown> }) => all(b.props.children, (e) => typeof e.type === "function" && (e.type as { name: string }).name === "SendFace")[0];
    expect([button().props.disabled, face(button()).props.sending]).toEqual([true, true]);
    void send();
    await settle();
    expect(form.calls.filter((c) => c.startsWith("file"))).toHaveLength(1);
    answer({ ok: false, message: "تعذر إضافة التقييم، حاول مرة أخرى" });
    await out; await settle();
    const tree = s.draw();
    expect(s.alert()).toEqual(["تعذر إضافة التقييم، حاول مرة أخرى"]);
    expect(all(tree, (e) => e.type === "textarea")[0].props.value).toBe("عمل متقن");
    expect(all(tree, (e) => e.type === "input" && e.props.type === "checkbox")[0].props.checked).toBe(true);
    expect(all(tree, (e) => e.props["aria-pressed"] === true).length).toBeGreaterThan(0);
    const order = all(tree, (e) => e.props.role === "alert" || (e.type === "button" && e.props.type === "submit"));
    expect(order.map((e) => (e.props.role === "alert" ? "failure" : "button"))).toEqual(["failure", "button"]);
    expect([button().props.disabled, face(button()).props.sending]).toEqual([false, false]);
    form.filed = { ok: true };
  });

  it("reads which jobs may be reviewed again when the page is shown again, quietly (each_worker_page.dart, 5fbe383d)", async () => {
    const s = await mount();
    expect(s.draw(), "no job yet").toBeNull();
    // A job ended while the visitor was away: drawn on the return.
    form.projects = [{ id: R(1), label: "ترميم دورة مياه" }, { id: R(2), label: "مشروع 2026-10-21" }];
    shown.read(); await settle();
    expect(form.calls).toEqual(["open api", "open api"]);
    expect(all(s.draw(), (e) => e.type === "option").map((o) => o.props.value)).toEqual([R(1), R(2)]);
    // What the visitor picked and wrote stays while the job is still open.
    s.pick(R(2)); s.type("عمل متقن");
    form.projects = [{ id: R(3), label: "مشروع 2026-11-02" }, { id: R(2), label: "مشروع 2026-10-21" }];
    shown.read(); await settle();
    expect(all(s.draw(), (e) => e.type === "select")[0].props.value).toBe(R(2));
    expect(all(s.draw(), (e) => e.type === "textarea")[0].props.value).toBe("عمل متقن");
    // The picked job gone: the first one, as the first read picks.
    form.projects = [{ id: R(3), label: "مشروع 2026-11-02" }, { id: R(4), label: "مشروع 2026-11-03" }];
    shown.read(); await settle();
    expect(all(s.draw(), (e) => e.type === "select")[0].props.value).toBe(R(3));
    // A read again that fails keeps what is drawn.
    form.broken = true;
    shown.read(); await settle();
    expect(all(s.draw(), (e) => e.type === "form"), "a failed read again").toHaveLength(1);
    // Reviewed from its chat while away: the form goes.
    form.broken = false; form.projects = [];
    shown.read(); await settle();
    expect(s.draw()).toBeNull();
  });

  it("an older read's answer that lands after a newer one is dropped", async () => {
    let late: (v: unknown) => void = () => {};
    form.projects = new Promise((r) => { late = r; }) as never;
    const s = await mount();
    form.projects = [{ id: R(2), label: "مشروع 2026-10-21" }];
    shown.read(); await settle();
    late([{ id: R(1), label: "ترميم دورة مياه" }, { id: R(3), label: "مشروع 2026-11-02" }]); await settle();
    expect(form.calls).toEqual(["open api", "open api"]);
    expect(all(s.draw(), (e) => e.type === "form")).toHaveLength(1);
    expect(all(s.draw(), (e) => e.type === "select"), "one job: the newer read's").toEqual([]);
  });

  it("reads nothing again when handed its job, while a send is out, or after the thanks", async () => {
    const box = await mount(API_SUBJECT, { projectId: R(7) });
    shown.read(); await settle();
    expect(form.calls, "a box that knows its job asks nothing").toEqual([]);
    box.draw();
    fresh();
    form.projects = [{ id: R(1), label: "ترميم دورة مياه" }];
    const s = await mount();
    s.star(5); s.swear();
    let release: (v: unknown) => void = () => {};
    form.filed = new Promise((r) => { release = r; });
    const sending = s.submit(); await settle();
    s.draw();
    form.calls = [];
    shown.read(); await settle();
    expect(form.calls, "a send is out").toEqual([]);
    release({ ok: true }); await sending;
    expect(s.status()).toHaveLength(1);
    shown.read(); await settle();
    expect(form.calls.filter((c) => c.startsWith("open")), "the thanks are drawn").toEqual([]);
  });

  it("tells its opener a send has started, with what settles once it is answered, whatever it came to (RatingBoxOutcome)", async () => {
    form.projects = [{ id: R(1), label: "ترميم دورة مياه" }];
    const told: Array<Promise<void>> = [];
    const s = await mount(API_SUBJECT, { onSending: (settled: Promise<void>) => { told.push(settled); } });
    await s.submit();
    expect(told, "a tap with no star sends nothing").toHaveLength(0);
    s.star(4); s.swear();
    let release: (v: unknown) => void = () => {};
    form.filed = new Promise((r) => { release = r; });
    const sending = s.submit(); await settle();
    expect(told).toHaveLength(1);
    let over = false;
    void told[0].then(() => { over = true; });
    await settle();
    expect(over, "still out").toBe(false);
    // A failure worth another try is the form's to say, and the opener's wait still ends.
    release({ ok: false, message: "تعذر إضافة التقييم، حاول مرة أخرى" });
    await sending; await settle();
    expect(over).toBe(true);
    // An engine that does not load ends it too.
    form.broken = true;
    await s.submit();
    expect(told).toHaveLength(2);
    await expect(told[1]).resolves.toBeUndefined();
  });
});

describe("the form by the app's sheet (review_widgets.dart's ReviewComposerSheet; the parity sweep of 9 Nov)", () => {
  async function mount() {
    const { ReviewFormLive } = await import("@/components/ReviewFormLive");
    const draw = () => { hooks.i = 0; hooks.e = 0; return ReviewFormLive({ subject: API_SUBJECT, subjectName: "مؤسسة البناء" }) as unknown; };
    draw(); await settle();
    const press = (label: string) => { const [b] = all(draw(), (e) => e.type === "button" && e.props["aria-label"] === label); (b.props.onClick as () => void)(); };
    const submit = async () => {
      const [f] = all(draw(), (e) => e.type === "form");
      await (f.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); draw(); await settle();
    };
    const swear = () => { const [c] = all(draw(), (e) => e.type === "input" && e.props.type === "checkbox"); (c.props.onChange as (e: unknown) => void)({ target: { checked: true } }); };
    const words = () => all(draw(), (e) => typeof e.type === "string").map(text).filter(Boolean);
    const alert = () => all(draw(), (e) => e.props.role === "alert").map(text);
    return { draw, press, submit, swear, words, alert };
  }
  beforeEach(() => { form.projects = [{ id: R(1), label: "ترميم" }]; form.filed = { ok: true }; });

  it("no stars chosen when it opens; sent without, the app's sentence first, then the declaration's; nothing filed", async () => {
    const s = await mount();
    expect(all(s.draw(), (e) => e.type === "button" && e.props["aria-pressed"] === true)).toEqual([]);
    await s.submit();
    expect(s.alert()).toEqual(["اختر عدد النجوم أولًا"]);
    s.press("4 من ٥");
    await s.submit();
    expect(s.alert()).toEqual(["برجاء الموافقة على الإقرار"]);
    expect(form.calls.filter((c) => c.startsWith("file"))).toEqual([]);
    s.swear();
    await s.submit();
    expect(form.calls.filter((c) => c.startsWith("file"))).toEqual([`file api ${R(1)} 4  {}`]);
  });

  it("each score named as it is chosen, in the app's words", async () => {
    const s = await mount();
    const named = [];
    for (const n of [1, 2, 3, 4, 5]) { s.press(`${n} من ٥`); named.push(s.words().find((w) => ["سيئ", "مقبول", "جيد", "جيد جدًا", "ممتاز"].includes(w))); }
    expect(named).toEqual(["سيئ", "مقبول", "جيد", "جيد جدًا", "ممتاز"]);
  });

  it("four optional criteria in the app's labels, each scored by its stars and cleared by its star tapped again; sent by name", async () => {
    const s = await mount();
    expect(s.words()).toEqual(expect.arrayContaining(["تقييم تفصيلي (اختياري)", "جودة التنفيذ", "الالتزام بالمواعيد", "نظافة الموقع", "مطابقة السعر للعرض"]));
    s.press("جودة التنفيذ: 5 من ٥"); s.press("نظافة الموقع: 2 من ٥"); s.press("نظافة الموقع: 2 من ٥"); s.press("مطابقة السعر للعرض: 3 من ٥");
    s.press("5 من ٥"); s.swear();
    await s.submit();
    expect(form.calls.filter((c) => c.startsWith("file"))).toEqual([`file api ${R(1)} 5  ${JSON.stringify({ workmanship: 5, priceAccuracy: 3 })}`]);
  });

  it("«قيّم هذا المقاول» asks the contractor's four and never the customer's (00a3833af: the server takes each side's four from that side)", async () => {
    const s = await mount();
    const w = s.words();
    for (const mine of ["جودة التنفيذ", "الالتزام بالمواعيد", "نظافة الموقع", "مطابقة السعر للعرض"]) expect(w).toContain(mine);
    for (const theirs of ["وضوح المتطلبات", "الالتزام بالدفعات", "سرعة التجاوب", "الالتزام بالاتفاق"]) expect(w).not.toContain(theirs);
    expect(all(s.draw(), (e) => e.type === "button" && typeof e.props["aria-label"] === "string" && String(e.props["aria-label"]).includes(": "))).toHaveLength(4 * 5);
  });

  it("the sheet's words: its lede, its text's label and hint, its declaration, its button, its toast", async () => {
    const s = await mount();
    const w = s.words();
    for (const said of ["قيّم مؤسسة البناء", "تقييمك يساعد غيرك على اختيار المقاول المناسب", "اكتب تجربتك (اختياري)",
      "أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.", "أرسل التقييم"]) expect(w).toContain(said);
    const [t] = all(s.draw(), (e) => e.type === "textarea");
    expect(t.props.placeholder).toBe("ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟");
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/reviews/review_widgets.dart"), "utf8");
    for (const said of ["'اختر عدد النجوم أولًا'", "'برجاء الموافقة على الإقرار'", "'تقييم تفصيلي (اختياري)'", "'اكتب تجربتك (اختياري)'",
      "'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟'", "const String kReviewPledge = 'أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.';",
      "'أرسل التقييم'", "'تقييمك يساعد غيرك على اختيار المقاول المناسب'", "return 'جيد جدًا';", "return 'سيئ';"]) expect(app).toContain(said);
    const model = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/models/rate__model.dart"), "utf8");
    for (const said of ["return 'جودة التنفيذ';", "return 'الالتزام بالمواعيد';", "return 'نظافة الموقع';", "return 'مطابقة السعر للعرض';",
      "const int kMaxReviewBodyChars = 400;"]) expect(model).toContain(said);
    expect(readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8"))
      .toContain("showDoneToast('شكرًا على تقييمك', context);");
  });
});

describe("the gate in front of the form (ReviewForm)", () => {
  async function gate(built: string | undefined, subject: { from: "api"; account: string } | { from: "firestore"; phone: string }) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.stubGlobal("document", { get cookie() { return cookie.document; } });
    vi.resetModules();
    const { ReviewForm } = await import("@/components/ReviewForm");
    hooks.i = 0;
    return ReviewForm({ subject, subjectName: "م" });
  }
  it("in a build for the new backend, the API's sign-in mark opens it; Firebase's cookie does not", async () => {
    cookie.uid = ME;
    expect(await gate("api", API_SUBJECT)).toBeNull();
    cookie.document = "mk_in=1";
    expect(await gate("api", API_SUBJECT)).not.toBeNull();
  });
  it("in a Firebase build, Firebase's cookie opens it, but not on one's own profile, as before; the mark alone does not", async () => {
    cookie.document = "mk_in=1";
    expect(await gate("", FS_SUBJECT)).toBeNull();
    cookie.uid = ME;
    expect(await gate("", FS_SUBJECT)).not.toBeNull();
    cookie.uid = HIM;
    expect(await gate("", FS_SUBJECT)).toBeNull();
  });
});

describe("the contractor page hands the form who is reviewed, by the build's id", () => {
  const page = { mode: "api" as "api" | "firebase", found: null as unknown };
  beforeEach(() => {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
    vi.doMock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => page.found, relatedContractors: async () => [] }));
  });
  afterEach(() => { for (const m of ["@/lib/auth/signInMode", "@/lib/data/contractorPage"]) vi.doUnmock(m); });
  async function forms(mode: "api" | "firebase", view: unknown) {
    page.mode = mode;
    page.found = { kind: "page", view, similar: [] };
    const { ReviewForm } = await import("@/components/ReviewForm");
    const tree = await (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never);
    return all(tree, (e) => e.type === ReviewForm).map((e) => e.props);
  }
  const contractor = async () => (await import("@/lib/models/contractorDetail")).contractorDetailFromCore({
    id: C, slug: "moassasat-albinaa-7h3k", matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1,
    regionId: 1, verified: false, nafathVerified: false, phone: "", whatsapp: "", joinedAt: "2025-01-02", isAvailable: true,
    ratingCount: 0, ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
    trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
    portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
  } as never, { trades: ["سباك"], city: "الرياض" });
  const firestoreContractor = async () => {
    const { detailFromUser } = await import("@/lib/models/contractorDetail");
    const { userFromJson } = await import("@/lib/models/user");
    return detailFromUser(userFromJson({ name: "مؤسسة البناء", services: ["سباك"], location: "الرياض" }, HIM));
  };

  it("the account on a Postgres page in a build for the new backend, the phone on a Firestore page in a Firebase build; none crosswise", async () => {
    expect(await forms("api", await contractor())).toEqual([{ subject: API_SUBJECT, subjectName: "مؤسسة البناء" }]);
    expect(await forms("api", await firestoreContractor())).toEqual([]);
    expect(await forms("firebase", await firestoreContractor())).toEqual([{ subject: FS_SUBJECT, subjectName: "مؤسسة البناء" }]);
    expect(await forms("firebase", await contractor())).toEqual([]);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the form", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadReviewFormEngine } = await vi.importActual<typeof import("@/components/reviewForm/reviewFormChoice")>("@/components/reviewForm/reviewFormChoice");
      const { apiReviewFormEngine } = await import("@/components/reviewForm/apiReviewFormEngine");
      const { firebaseReviewFormEngine } = await import("@/components/reviewForm/firebaseReviewFormEngine");
      expect(await loadReviewFormEngine(), String(built)).toBe(want === "api" ? apiReviewFormEngine : firebaseReviewFormEngine);
    }
  });

  it("reached by import() alone, and its loader named by the form alone", () => {
    const f = join(SRC, "components/reviewForm/reviewFormChoice.ts");
    const both = ["./apiReviewFormEngine", "./firebaseReviewFormEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/reviewForm/reviewFormChoice.ts"])), engine).not.toContain(engine);
    expect(filesWhere(SRC, (path) => names(path).includes("loadReviewFormEngine")))
      .toEqual(["components/ReviewFormLive.tsx", "components/reviewForm/reviewFormChoice.ts"]);
  });

  it("the form and its gate reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/ReviewFormLive.tsx", "components/ReviewForm.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|setDoc\(|getDoc\(|useSession/);
    }
    const { packages, files } = staticReach(SRC, ["components/ReviewForm.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the gate and the form to the engine.
    expect(files).toEqual(expect.arrayContaining(["components/ReviewFormLive.tsx", "components/reviewForm/apiReviewFormEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/ReviewForm.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("the words' cap counts as the app counts (codePointCount over the trimmed words)", () => {
  it("an emoji is one, a mark is one; spaces round the words are not counted", async () => {
    const { reviewRefusal } = await import("@/lib/models/reviewCompose");
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/reviews/review_widgets.dart"), "utf8");
    expect(app).toContain("final String body = _body.text.trim();");
    expect(app).toContain(": codePointCount(body) > kMaxReviewBodyChars");
    expect(reviewRefusal(5, true, "😀".repeat(400), 400)).toBeNull();
    expect(reviewRefusal(5, true, ` ${"😀".repeat(400)}  `, 400)).toBeNull();
    expect(reviewRefusal(5, true, "😀".repeat(401), 400)).toBe("التقييم أطول من 400 حرف");
    expect(reviewRefusal(5, true, "م".repeat(400), 400)).toBeNull();
  });
});
