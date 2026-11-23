// منصة مقاولون — a contractor's own quote on the new backend (W-2s): D12's quote read as the app's API build reads it, a
// draft sent to D13 key for key as the app sends one, a withdrawal (D14) and the contractor's answer to a counter (D15),
// each refusal in the app's words; Firebase's writes moved out of the offer form and the round actions word for word;
// the app's check of a staged bid's milestones; the choice between the engines, and what a build for the new backend
// downloads with the form.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as null | { uid: string },
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  reads: [] as string[], writes: [] as Array<{ path: string; data: unknown; options: unknown }>,
  fail: null as null | Error, notified: [] as unknown[][],
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; },
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: async (ref: { path: string }) => {
    fb.reads.push(ref.path);
    if (fb.fail) throw fb.fail;
    const data = fb.docs[ref.path];
    return { exists: () => data !== undefined, data: () => data, get: (k: string) => data?.[k] };
  },
  setDoc: async (ref: { path: string }, data: unknown, options: unknown) => {
    if (fb.fail) throw fb.fail;
    fb.writes.push({ path: ref.path, data, options });
  },
  writeBatch: () => {
    const queued: Array<{ path: string; data: unknown; options: unknown }> = [];
    return {
      set: (ref: { path: string }, data: unknown, options: unknown) => { queued.push({ path: ref.path, data, options }); },
      commit: async () => { if (fb.fail) throw fb.fail; fb.writes.push(...queued); },
    };
  },
  increment: (n: number) => ({ increment: n }),
  arrayUnion: (...v: unknown[]) => ({ arrayUnion: v }),
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));
vi.mock("@/lib/notifications/send", () => ({ notify: async (...a: unknown[]) => { fb.notified.push(a); } }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = {
  "components/offers/quoteChoice.ts": ["loadQuoteEngine"],
  "components/offers/offersChoice.ts": ["loadOffersEngine"],
  "components/ImagePicker.tsx": ["uploadToFirebase"],
};

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const Q = "01a16910-aaaa-7e4f-8a9b-0c1d2e3f4a5b";
/** D12's answer, every field the route's schema names. */
const MINE = (extra: Record<string, unknown> = {}) => ({
  id: Q, requestId: P, message: "نستطيع البدء خلال أسبوع", price: 15000, durationDays: 10, validDays: 14,
  materials: "included", vat: "excluded", vatRate: 15, costLabour: 9000, costMaterials: 6000, costEquipment: 0, costOther: 0,
  status: "pending", negotiation: "countered", visitAt: null, visitStatus: "none", visitProposedByMe: false,
  thread: [{ byRole: "customer", kind: "counter", price: 13000, durationDays: 0, note: "السعر مرتفع", at: "2026-10-23T08:00:00.000Z" }],
  filedAt: "2026-10-22T08:00:00.000Z", decidedAt: null,
  proposedStages: [{ stageKey: "k-hadm", title: "الهدم", amount: 5000, durationDays: 3, note: "مع الترحيل" }],
  ...extra,
});
/** The sheet's terms as it sends them (945127ae0): no tax, validity, materials or fixed cost lines. */
const DRAFT = () => ({
  message: "نستطيع البدء خلال أسبوع", price: 15000, priceMode: "parts" as const,
  priceLines: [{ label: "المصنعية", amount: 9000 }, { label: "المواد", amount: 6000 }],
  startsOn: "2026-12-01", endsOn: "2026-12-10", durationDays: 10, warranty: "سنة على السباكة",
  proposedStages: [{ id: "p1", title: "  الهدم  ", amount: 5000, durationDays: 3, note: "مع   الترحيل", endsOn: "2026-12-03" }, { id: "p1", title: "التمديدات", amount: 10000, durationDays: 7, note: "", endsOn: "2026-12-10" }],
});
const PROJECT = { customerPhone: "", id: P, customerName: "", projectSummary: "", projectLocation: "" };

// The API, stood in: each request recorded as the browser sends it, each answered from the queue.
const api = vi.hoisted(() => ({ sent: [] as Array<{ method: string; url: string; body: unknown; credentials: unknown }>, answers: [] as Array<{ status: number; body?: unknown; network?: boolean }> }));
beforeEach(() => {
  api.sent.length = 0; api.answers.length = 0;
  fb.user = { uid: "+966590008011" }; fb.docs = {}; fb.reads.length = 0; fb.writes.length = 0; fb.fail = null; fb.notified.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string; credentials?: string }) => {
    api.sent.push({ method: init.method, url, body: init.body === undefined ? undefined : JSON.parse(init.body), credentials: init.credentials });
    const a = api.answers.shift() ?? { status: 500, body: { error: { code: "internal" } } };
    // A dropped connection: no answer at all.
    if (a.network) throw new TypeError("Failed to fetch");
    return new Response(a.status === 204 ? null : JSON.stringify(a.body ?? {}), { status: a.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const refusal = (status: number, code: string, reason?: string) => ({ status, body: { error: { code, ...(reason ? { reason } : {}) } } });

describe("D12's quote as the site's offer (applicationFromMine)", () => {
  it("the app's quoteJsonFromApi: the quote's address, the terms, the standing, the visit relative to the reader, the rounds by role, the milestones by key", async () => {
    const { applicationFromMine } = await import("@/lib/api/quotes");
    const a = applicationFromMine(MINE());
    expect(a).toMatchObject({
      apiId: Q, contractorPhone: "", message: "نستطيع البدء خلال أسبوع", date: "2026-10-22T08:00:00.000Z", status: "pending",
      price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 15,
      costLabour: 9000, costMaterials: 6000, negotiation: "countered", visitAt: "", visitStatus: "none", visitProposedByMe: false,
      proposedStages: [{ id: "k-hadm", title: "الهدم", amount: 5000, durationDays: 3, note: "مع الترحيل" }],
    });
    expect(a.rounds).toMatchObject([{ by: "customer", kind: "counter", price: 13000, note: "السعر مرتفع" }]);
    // The proposer is said only relative to the reader, and only when the API says it.
    expect("visitProposedByMe" in applicationFromMine(MINE({ visitProposedByMe: undefined }))).toBe(false);
    expect(applicationFromMine(MINE({ visitAt: "2026-10-30T07:00:00.000Z", visitStatus: "proposed", visitProposedByMe: true })))
      .toMatchObject({ visitAt: "2026-10-30T07:00:00.000Z", visitStatus: "proposed", visitProposedByMe: true });
  });

  it("0501's terms read as the app's quoteJsonFromApi reads them: the mode, the lines, the period (both days or neither), the warranty, each milestone's end", async () => {
    const { applicationFromMine } = await import("@/lib/api/quotes");
    const a = applicationFromMine(MINE({
      priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 9000 }], startsOn: "2026-12-01", endsOn: "2026-12-10", warranty: " سنة ",
      proposedStages: [{ stageKey: "k-hadm", title: "الهدم", amount: 5000, durationDays: 3, note: "", endsOn: "2026-12-03" }],
    }));
    expect(a).toMatchObject({ priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 9000 }], startsOn: "2026-12-01", endsOn: "2026-12-10", warranty: "سنة" });
    expect(a.proposedStages[0].endsOn).toBe("2026-12-03");
    // One day alone is no period; an older quote is «سعر إجمالي» with no lines of its own.
    expect(applicationFromMine(MINE({ startsOn: "2026-12-01", endsOn: null }))).toMatchObject({ startsOn: "", endsOn: "" });
    expect(applicationFromMine(MINE())).toMatchObject({ priceMode: "total", priceLines: [], startsOn: "", endsOn: "", warranty: "" });
    expect(repo("mobile-app/lib/data/api/quotes_api.dart")).toContain("'priceMode': q['priceMode'] ?? 'total',");
  });

  it("the body D13 takes is the app's quoteDraftToApi — the route's keys and no other, each milestone by its key, its end only when dated", async () => {
    const { quoteBody } = await import("@/lib/api/quotes");
    const body = quoteBody({ ...DRAFT(), proposedStages: [{ id: "p1", title: "الهدم", amount: 5000, durationDays: 3, note: "", endsOn: "2026-12-03" }, { id: "p2", title: "التشطيب", amount: 10000, durationDays: 7, note: "" }] });
    // The body is `additionalProperties: false`: a key more is a 400. Its keys read from the route itself.
    const route = repo("backend/api/src/request-routes.ts");
    const d13 = route.slice(route.indexOf("// D13 — file it"), route.indexOf("// D14 — take it back"));
    const declared = [...d13.slice(d13.indexOf("body: {"), d13.indexOf("response: {")).matchAll(/^ {10}(\w+): /gm)].map((m) => m[1]);
    expect(declared.length).toBe(17);
    expect(Object.keys(body).every((k) => declared.includes(k))).toBe(true);
    // The app's keys, in its order: no days with a period; nothing of tax, validity, materials or the four cost lines.
    expect(Object.keys(body)).toEqual(["message", "price", "priceMode", "priceLines", "startsOn", "endsOn", "warranty", "proposedStages"]);
    expect(body).toMatchObject({ priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 9000 }, { label: "المواد", amount: 6000 }], startsOn: "2026-12-01", endsOn: "2026-12-10", warranty: "سنة على السباكة" });
    expect(body.proposedStages).toEqual([
      { stageKey: "p1", title: "الهدم", amount: 5000, durationDays: 3, note: "", endsOn: "2026-12-03" },
      { stageKey: "p2", title: "التشطيب", amount: 10000, durationDays: 7, note: "" },
    ]);
    // No period: null and null (a stored one cleared), and the days of an older offer sent as its length.
    const none = quoteBody({ ...DRAFT(), startsOn: "", endsOn: "", durationDays: 14, proposedStages: [] });
    expect(none).toMatchObject({ startsOn: null, endsOn: null, durationDays: 14 });
    const dart = repo("mobile-app/lib/data/api/quotes_api.dart");
    expect(dart).toContain("'startsOn': a.hasPeriod ? a.startsOn : null,");
    expect(dart).toContain("if (!a.hasPeriod) 'durationDays': a.durationDays,");
    expect(dart).toContain("if (s.hasEnd) 'endsOn': s.endsOn,");
    expect(repo("backend/api/src/quote-schema.ts")).toMatch(/required: \['stageKey', 'title'\]/);
  });
});

describe("the new backend's engine, as the app's API build sends each", () => {
  it("opens with D12 on the session's cookies: a quote, none (404), nobody (401), and a failure thrown — not «no quote» (the app's fetchMyQuote rethrows)", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    // Nobody: D12's 401, the door's one refresh refused (W-2z), D12 asked once more and refused again.
    api.answers.push({ status: 200, body: MINE() }, refusal(404, "not_found"),
      refusal(401, "unauthenticated"), refusal(401, "token_invalid"), refusal(401, "unauthenticated"), refusal(500, "internal"));
    expect((await apiQuoteEngine.open(PROJECT))?.existing).toMatchObject({ apiId: Q, message: "نستطيع البدء خلال أسبوع" });
    expect(await apiQuoteEngine.open(PROJECT)).toEqual({ me: "", existing: null });
    expect(await apiQuoteEngine.open(PROJECT)).toBeNull();
    await expect(apiQuoteEngine.open(PROJECT)).rejects.toThrow("D12 500 internal");
    expect(repo("mobile-app/lib/data/api/quotes_api.dart")).toContain("      if (e.status == 404) return null;\n      rethrow;");
    const d12 = `GET /api/v1/requests/${P}/applications/me same-origin`;
    expect(api.sent.map((r) => `${r.method} ${r.url} ${String(r.credentials)}`)).toEqual(
      [d12, d12, d12, "POST /api/v1/auth/refresh same-origin", d12, d12]);
  });

  it("a contractor whose access token lapsed (the mark there, mk_at gone): the door refreshes once and D12 opens the form (W-2z)", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    api.answers.push(refusal(401, "unauthenticated"), { status: 200, body: { accountId: "a-1" } }, refusal(404, "not_found"));
    expect(await apiQuoteEngine.open(PROJECT)).toEqual({ me: "", existing: null });
    expect(api.sent.map((r) => `${r.method} ${r.url}`)).toEqual(
      [`GET /api/v1/requests/${P}/applications/me`, "POST /api/v1/auth/refresh", `GET /api/v1/requests/${P}/applications/me`]);
  });

  it("files with D13 — the milestones' keys made unique, titles trimmed, notes clamped — then reads the quote again; isNew is the server's", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    api.answers.push({ status: 200, body: { id: Q, isNew: true, status: "pending" } }, { status: 200, body: MINE() });
    const filed = await apiQuoteEngine.file(PROJECT, "", DRAFT(), null);
    expect(filed).toMatchObject({ ok: true, isNew: true, quote: { apiId: Q } });
    expect(api.sent.map((r) => `${r.method} ${r.url}`)).toEqual([`PUT /api/v1/requests/${P}/applications/me`, `GET /api/v1/requests/${P}/applications/me`]);
    expect((api.sent[0].body as { proposedStages: unknown[] }).proposedStages).toEqual([
      { stageKey: "p1", title: "الهدم", amount: 5000, durationDays: 3, note: "مع الترحيل", endsOn: "2026-12-03" },
      { stageKey: "p2", title: "التمديدات", amount: 10000, durationDays: 7, note: "", endsOn: "2026-12-10" },
    ]);
    api.answers.push({ status: 200, body: { id: Q, isNew: false, status: "pending" } }, { status: 200, body: MINE() });
    expect(await apiQuoteEngine.file(PROJECT, "", DRAFT(), null)).toMatchObject({ ok: true, isNew: false });
  });

  it("a quote D13 filed is filed though its read-back fails: ok, the server's isNew, the terms as sent, and what a re-file keeps (the W-2s review's N1)", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    api.answers.push({ status: 200, body: { id: Q, isNew: true, status: "pending" } }, refusal(500, "internal"));
    const first = await apiQuoteEngine.file(PROJECT, "", DRAFT(), null);
    expect(first).toMatchObject({ ok: true, isNew: true, quote: { apiId: Q, status: "pending", price: DRAFT().price, message: DRAFT().message, negotiation: "none", rounds: [], visitStatus: "none" } });
    expect((first as { quote: { proposedStages: Array<{ id: string }> } }).quote.proposedStages.map((st) => st.id)).toEqual(["p1", "p2"]);
    // A re-file keeps the date, the negotiation, the rounds and the visit of the quote there, as D13 keeps them.
    const there = (await import("@/lib/api/quotes")).applicationFromMine(MINE({
      negotiation: "countered", visitAt: "2026-10-30T07:00:00.000Z", visitStatus: "proposed", visitProposedByMe: true,
      thread: [{ byRole: "customer", kind: "counter", price: 13000, durationDays: 0, note: "", at: "2026-10-22T08:00:00.000Z" }],
    }));
    api.answers.push({ status: 200, body: { id: Q, isNew: false, status: "pending" } }, { status: 0, network: true });
    const again = await apiQuoteEngine.file(PROJECT, "", DRAFT(), there);
    expect(again).toMatchObject({ ok: true, isNew: false, quote: {
      apiId: Q, date: there.date, negotiation: "countered", rounds: there.rounds, visitAt: there.visitAt, visitStatus: "proposed", visitProposedByMe: true,
    } });
  });

  it("D13's refusals in the app's words — the offer's, never the plan's thirty — and D14's", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const cases: Array<[{ status: number; body: unknown }, string]> = [
      [refusal(409, "conflict", "not_open"), "لم يعد هذا الطلب يستقبل عروضًا"],
      [refusal(409, "conflict", "own_project"), "لا يمكنك تقديم عرض على مشروعك"],
      [refusal(409, "conflict", "not_a_contractor"), "هذه الخدمة للمقاولين فقط"],
      [refusal(409, "conflict", "already_approved"), "قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله"],
      // 0489's D13: an agreed price stands, and a staged offer's milestones add up to it (7ae3a4f6's sentences).
      [refusal(409, "conflict", "already_agreed"), "تم الاتفاق على السعر، ولا يمكن تغييره"],
      [refusal(409, "conflict", "stages_mismatch"), "مبالغ المراحل لا تساوي السعر، عدّلها أولًا"],
      [refusal(409, "conflict", "not_picked"), "اختار العميل عرضًا آخر، ولا يمكن تعديل هذا العرض"],
      [refusal(422, "duplicate_stage"), "تكررت إحدى مراحل العرض — راجع المراحل ثم أرسل مرة أخرى"],
      [refusal(422, "too_many_stages"), "يمكن تقسيم العرض إلى 12 مرحلة كحد أقصى"],
      [refusal(404, "not_found"), "العنصر غير موجود"],
    ];
    for (const [answer, words] of cases) {
      api.answers.push(answer);
      expect(await apiQuoteEngine.file(PROJECT, "", DRAFT(), null)).toEqual({ ok: false, message: words });
    }
    api.answers.push({ status: 204 }, refusal(409, "conflict", "not_undecided"), refusal(429, "withdraw_limit"));
    const existing = (await import("@/lib/api/quotes")).applicationFromMine(MINE());
    expect(await apiQuoteEngine.withdraw(PROJECT, "", existing)).toEqual({ ok: true });
    expect(await apiQuoteEngine.withdraw(PROJECT, "", existing)).toEqual({ ok: false, message: "لا يُسحب عرض بعد أن قرّر العميل فيه" });
    expect(await apiQuoteEngine.withdraw(PROJECT, "", existing)).toEqual({ ok: false, message: "سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقاً" });
    expect(api.sent.slice(-3).map((r) => `${r.method} ${r.url} ${String(r.body)}`)).toEqual(Array(3).fill(`DELETE /api/v1/requests/${P}/applications/me undefined`));
  });

  it("answers a counter with D15 by the quote's own address: an acceptance with no number, a counter with its own, a refusal; one with no address sends nothing", async () => {
    const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
    const offer = (await import("@/lib/api/quotes")).applicationFromMine(MINE());
    api.answers.push({ status: 200, body: { negotiation: "agreed" } }, { status: 200, body: { negotiation: "countered" } }, { status: 200, body: { negotiation: "declined" } });
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "accepted", price: 13000, durationDays: 0, note: "" })).toEqual({ ok: true });
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "counter", price: 14000, durationDays: 12, note: "  أقل   سعر " })).toEqual({ ok: true });
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "declined", price: 0, durationDays: 0, note: "" })).toEqual({ ok: true });
    expect(api.sent.map((r) => [`${r.method} ${r.url}`, r.body])).toEqual([
      [`POST /api/v1/requests/${P}/applications/${Q}/rounds`, { kind: "accepted" }],
      [`POST /api/v1/requests/${P}/applications/${Q}/rounds`, { kind: "counter", price: 14000, durationDays: 12, note: "أقل سعر" }],
      [`POST /api/v1/requests/${P}/applications/${Q}/rounds`, { kind: "declined" }],
    ]);
    api.answers.push(refusal(409, "conflict", "rounds_full"), refusal(409, "conflict", "nothing_to_accept"));
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "counter", price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "بلغ التفاوض على هذا العرض حدّه من الجولات" });
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "accepted", price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "لا يوجد سعر مقابل لقبوله" });
    // 0356's two (rev11's FR17 note 6a, and T-b): a contractor's page drawn before its own last round reaches both.
    api.answers.push(refusal(409, "conflict", "not_your_turn"), refusal(409, "conflict", "nothing_to_decline"));
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "counter", price: 1, durationDays: 0, note: "" })).toEqual({ ok: false, message: "لا يمكنك تقديم سعر مقابل قبل رد الطرف الآخر على سعرك الأخير" });
    expect(await apiQuoteEngine.respond(PROJECT, offer, { kind: "declined", price: 0, durationDays: 0, note: "" })).toEqual({ ok: false, message: "لا يوجد سعر مقابل للرد عليه" });
    api.sent.length = 0;
    expect(await apiQuoteEngine.respond(PROJECT, { ...offer, apiId: "" }, { kind: "declined", price: 0, durationDays: 0, note: "" }))
      .toEqual({ ok: false, message: "لم يعد هذا العرض متاحًا" });
    expect(api.sent).toEqual([]);
  });
});

describe("Firebase's engine is the form's and the round actions' writes, moved", () => {
  const FB = { customerPhone: "+966590008020", id: "2026-10-23 09:00:00.000000", customerName: "أبو محمد", projectSummary: "ترميم حمامين", projectLocation: "الرياض" };
  const AT = "users/+966590008020/askedServices/2026-10-23 09:00:00.000000";

  it("opens as the session hook read it: the signed-in number and its offer document; nobody, null; a failed read, an empty form", async () => {
    const { firebaseQuoteEngine } = await import("@/components/offers/firebaseQuoteEngine");
    fb.docs[`${AT}/applications/+966590008011`] = { message: "عرض قائم", status: "pending", price: 9000 };
    expect(await firebaseQuoteEngine.open(FB)).toMatchObject({ me: "+966590008011", existing: { message: "عرض قائم", price: 9000, contractorPhone: "+966590008011" } });
    expect(fb.reads).toEqual([`${AT}/applications/+966590008011`]);
    fb.fail = new Error("permission-denied");
    expect(await firebaseQuoteEngine.open(FB)).toEqual({ me: "+966590008011", existing: null });
    fb.user = null;
    expect(await firebaseQuoteEngine.open(FB)).toBeNull();
  });

  it("files as the form did: the contractor's name read once, the offer merged with the counter on a new one, the customer told of a new one alone", async () => {
    const { firebaseQuoteEngine } = await import("@/components/offers/firebaseQuoteEngine");
    fb.docs["users/+966590008011"] = { name: "مؤسسة السباكة", imageUrl: "https://x/me.webp" };
    const filed = await firebaseQuoteEngine.file(FB, "+966590008011", DRAFT(), null);
    expect(filed).toMatchObject({ ok: true, isNew: true, quote: { contractorName: "مؤسسة السباكة", status: "pending", rounds: [] } });
    expect(fb.writes.map((w) => [w.path, w.options])).toEqual([
      [`${AT}/applications/+966590008011`, { merge: true }],
      [AT, { merge: true }],
    ]);
    expect(fb.writes[0].data).toMatchObject({
      contractorPhone: "+966590008011", contractorName: "مؤسسة السباكة", contractorImageUrl: "https://x/me.webp", status: "pending",
      price: 15000, vatRate: 0, projectSummary: "ترميم حمامين", projectLocation: "الرياض", customerName: "أبو محمد",
      visitAt: "", visitStatus: "none", visitProposedBy: "",
      proposedStages: [{ id: "p1", title: "الهدم", note: "مع الترحيل" }, { id: "p2", title: "التمديدات" }],
    });
    expect(fb.writes[1].data).toEqual({ applicationsCount: { increment: 1 } });
    expect(fb.notified).toHaveLength(1);
    expect(fb.notified[0][0]).toBe("+966590008020");
    // A re-file edits the same document: no counter, nobody told, the visit and the date kept.
    fb.writes.length = 0; fb.notified.length = 0;
    const existing = (filed as { quote: import("@/lib/models/application").Application }).quote;
    const again = await firebaseQuoteEngine.file(FB, "+966590008011", DRAFT(), { ...existing, date: "2026-10-22 08:00:00.000", visitStatus: "proposed", visitAt: "2026-10-30 10:00" });
    expect(again).toMatchObject({ ok: true, isNew: false });
    expect(fb.writes.map((w) => w.path)).toEqual([`${AT}/applications/+966590008011`]);
    expect(fb.writes[0].data).toMatchObject({ date: "2026-10-22 08:00:00.000", visitStatus: "proposed", visitAt: "2026-10-30 10:00" });
    expect(fb.notified).toEqual([]);
    fb.fail = new Error("permission-denied");
    expect(await firebaseQuoteEngine.file(FB, "+966590008011", DRAFT(), null)).toEqual({ ok: false, message: "تعذر إرسال العرض. تأكد من تسجيل دخولك وحاول مرة أخرى." });
  });

  it("withdraws and answers a counter as before, each failure in its own line", async () => {
    const { firebaseQuoteEngine } = await import("@/components/offers/firebaseQuoteEngine");
    const { applicationFromJson } = await import("@/lib/models/application");
    const offer = applicationFromJson({ contractorName: "مؤسسة السباكة", status: "pending" }, "+966590008011");
    expect(await firebaseQuoteEngine.withdraw(FB, "+966590008011", offer)).toEqual({ ok: true });
    expect(fb.writes[0]).toEqual({ path: `${AT}/applications/+966590008011`, data: { status: "withdrawn" }, options: { merge: true } });
    expect(await firebaseQuoteEngine.respond(FB, offer, { kind: "counter", price: 14000, durationDays: 12, note: "أقل سعر" })).toEqual({ ok: true });
    expect(fb.writes[1].data).toMatchObject({ negotiation: "countered", price: 14000, rounds: { arrayUnion: [{ by: "contractor", kind: "counter", price: 14000, durationDays: 12, note: "أقل سعر" }] } });
    expect(await firebaseQuoteEngine.respond(FB, offer, { kind: "declined", price: 0, durationDays: 0, note: "" })).toEqual({ ok: true });
    expect(fb.writes[2].data).toMatchObject({ negotiation: "declined" });
    expect(fb.writes[2].data).not.toHaveProperty("price");
    // The withdrawal, the counter and the refusal each told to the customer.
    expect(fb.notified.map((n) => n[0])).toEqual(["+966590008020", "+966590008020", "+966590008020"]);
    fb.fail = new Error("unavailable");
    expect(await firebaseQuoteEngine.withdraw(FB, "+966590008011", offer)).toEqual({ ok: false, message: "تعذر سحب العرض، حاول مرة أخرى" });
    expect(await firebaseQuoteEngine.respond(FB, offer, { kind: "accepted", price: 9000, durationDays: 0, note: "" })).toEqual({ ok: false, message: "تعذر إرسال ردك، حاول مرة أخرى." });
  });
});

describe("the quote's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadQuoteEngine } = await import("@/components/offers/quoteChoice");
      const { apiQuoteEngine } = await import("@/components/offers/apiQuoteEngine");
      const { firebaseQuoteEngine } = await import("@/components/offers/firebaseQuoteEngine");
      expect(await loadQuoteEngine(), String(built)).toBe(want === "api" ? apiQuoteEngine : firebaseQuoteEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader", () => {
    const f = join(SRC, "components/offers/quoteChoice.ts");
    const both = ["./apiQuoteEngine", "./firebaseQuoteEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/offers/quoteChoice.ts"])), engine).not.toContain(engine);
  });

  it("the form, its gate, the sheet and the round actions ask only the engines, and reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/OfferFormLive.tsx", "components/OfferForm.tsx", "components/quote/QuoteSheet.tsx", "components/quote/EditMyOffer.tsx", "components/offers/ContractorRoundActions.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|@\/lib\/notifications\/send|useSession|setDoc|getDoc/);
    }
    for (const entry of ["components/OfferForm.tsx", "components/quote/EditMyOffer.tsx"]) {
      const { packages, files } = staticReach(SRC, [entry], ON_DEMAND, "api");
      expect([...packages.keys()].filter(isFirebase), entry).toEqual([]);
      // CONTROL: the walk went through the door to the quote sheet and its engine.
      expect(files, entry).toEqual(expect.arrayContaining(["components/quote/QuoteSheet.tsx", "components/quote/quoteSheetModel.ts", "components/offers/apiQuoteEngine.ts"]));
      // The quote LEFT the project page (243870b0): no price talk and no visit reached from its bar, nor from the sheet.
      for (const gone of ["components/offers/ContractorRoundActions.tsx", "components/offers/NegotiationThread.tsx", "components/offers/SiteVisitCard.tsx"]) {
        expect(files, `${entry} → ${gone}`).not.toContain(gone);
      }
      // And with its loaders undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
      expect([...staticReach(SRC, [entry]).packages.keys()].filter(isFirebase), entry).toContain("firebase/firestore");
    }
    expect(staticReach(SRC, ["components/OfferForm.tsx"], ON_DEMAND, "api").files).toContain("components/OfferFormLive.tsx");
  });
});
