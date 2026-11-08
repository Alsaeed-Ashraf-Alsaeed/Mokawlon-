// منصة مقاولون — the signup form's two engines and the choice between them: the new backend's steps (the app's
// API build's signup: A2 first says whether the number is new, A3 then the city and the trades, best effort),
// Firebase's kept as the form had it, and the form asking only the engine.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SignupProfile } from "@/components/auth/signupEngine";
import { SIGN_IN_MESSAGES } from "@/lib/api/messages";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";

// Firebase's modules load the Firebase SDK; the engine is tested against these stand-ins instead.
const otp = vi.hoisted(() => ({ requestOtp: vi.fn(), verifyOtp: vi.fn() }));
const session = vi.hoisted(() => ({ signIn: vi.fn() }));
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), getDoc: vi.fn(), setDoc: vi.fn() }));
const sent = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock("@/lib/auth/otp", () => otp);
vi.mock("@/lib/auth/session", () => session);
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/notifications/send", () => sent);
// The SMS half (smsEngine: Firebase's SDK and its reCAPTCHA in the browser), stood in: what it was asked, and the proof
// it answers. The API engine, the API client and the routes below are the real ones.
const sms = vi.hoisted(() => ({ calls: [] as unknown[][], confirm: null as null | { ok: false; message: string } }));
vi.mock("@/components/auth/smsEngine", () => ({
  sendSms: async (phone: string) => (sms.calls.push(["sendSms", phone]), { ok: true }),
  confirmSms: async (code: string) => (sms.calls.push(["confirmSms", code]),
    sms.confirm ?? { ok: true, idToken: async () => "id-token", fresh: async () => "fresh-token" }),
  endSms: async () => { sms.calls.push(["endSms"]); },
}));
vi.mock("@/lib/models/askedService", () => ({ riyadhStamp: () => "2026-10-22 21:00:00" }));

const webapp = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");

const TICKET = "t".repeat(40);
const PLACES = {
  regions: [{ id: 1, name: "منطقة الرياض" }],
  // The name twice: the first row that has it wins, as the app's PlaceNames.cityId reads it.
  cities: [
    { id: 10, name: "الرياض", regionId: 1, isRegion: false },
    { id: 11, name: "جدة", regionId: 2, isRegion: false },
    { id: 12, name: "الرياض", regionId: 1, isRegion: false },
  ],
  districts: [{ id: 100, cityId: 10, name: "العليا" }],
};
const TRADES = { items: [{ id: 3, label: "سباكة" }, { id: 4, label: "كهرباء" }, { id: 5, label: "نجارة" }] };

type Answer = [number, unknown];
/** The global fetch, answering by method and path (in order, for a route asked more than once), recording each call. */
function api(routes: Record<string, Answer | Answer[]>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  const queues = new Map(Object.entries(routes).map(([k, v]) => [k, Array.isArray(v[0]) ? [...(v as Answer[])] : [v as Answer]]));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(init?.body ? { call, body: JSON.parse(String(init.body)) } : { call });
    const queue = queues.get(call);
    const [status, body] = (queue && queue.length > 1 ? queue.shift() : queue?.[0]) ?? [500, null];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const NEW: Record<string, Answer> = {
  "POST /api/v1/auth/otp/verify": [200, { isNew: true, signupToken: TICKET, signupValidUntil: "z" }],
  "POST /api/v1/auth/register": [200, { accountId: "a-1", isNew: true }],
  "GET /api/v1/places": [200, PLACES],
  "GET /api/v1/trades": [200, TRADES],
  "PATCH /api/v1/me": [200, { id: "a-1" }],
  "PUT /api/v1/me/services": [200, { id: "a-1" }],
};
const profile = (over: Partial<SignupProfile> = {}): SignupProfile => ({
  kind: "customer", isCompany: false, name: "  حساب للاختبار  ", city: "الرياض", serial: "", services: [], ...over,
});

beforeEach(() => {
  otp.requestOtp.mockReset(); otp.verifyOtp.mockReset(); session.signIn.mockReset();
  store.getDoc.mockReset(); store.setDoc.mockReset(); store.doc.mockClear(); sent.notify.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the new backend's signup", () => {
  it("sends the code (A1) with no question first, and a refusal reads as the app's sentence", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api({ "POST /api/v1/auth/otp/request": [[200, { expiresInSeconds: 300 }], [429, { error: { code: "cooldown", retryAfterSeconds: 2 } }]] });
    expect(await apiSignupEngine.send("+966")).toEqual({ ok: true });
    expect(await apiSignupEngine.send("+966")).toEqual({ ok: false, message: "برجاء الانتظار ثانيتين قبل طلب كود جديد" });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/auth/otp/request", "POST /api/v1/auth/otp/request"]);
  });

  it("a number that already has an account is signed in to it and told so, in the app's words; nothing is made or written", async () => {
    const { apiSignupEngine, ALREADY_REGISTERED_SIGNED_IN } = await import("@/components/auth/apiSignupEngine");
    const calls = api({ ...NEW, "POST /api/v1/auth/otp/verify": [200, { accountId: "a-0", isNew: false }] });
    expect(await apiSignupEngine.finish("+966", "123456", profile({ kind: "contractor", services: ["سباكة"] })))
      .toEqual({ ok: true, notice: "هذا الرقم مستخدم مسبقاً، تم تسجيل دخولك" });
    expect(ALREADY_REGISTERED_SIGNED_IN).toBe("هذا الرقم مستخدم مسبقاً، تم تسجيل دخولك");
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/auth/otp/verify"]);
  });

  it("a new customer: A3 with the name trimmed and the role, then the city by its catalogue id; no trades", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api(NEW);
    // The form keeps the trades picked before a switch from contractor to customer: a customer sends none.
    expect(await apiSignupEngine.finish("+966", " 123456 ", profile({ services: ["سباكة"] }))).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: "POST /api/v1/auth/otp/verify", body: { phone: "+966", code: "123456" } },
      { call: "POST /api/v1/auth/register", body: { signupToken: TICKET, name: "حساب للاختبار", role: "customer", consents: LEGAL_VERSIONS } },
      { call: "GET /api/v1/places" },
      { call: "PATCH /api/v1/me", body: { cityId: 10 } },
    ]);
  });

  it("a new contractor: the trades too, by id, the labels the catalogue knows, each once, in order", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api(NEW);
    const done = await apiSignupEngine.finish("+966", "123456",
      profile({ kind: "contractor", isCompany: true, serial: "7001", city: "جدة", services: ["سباكة", "غير معروف", " كهرباء ", "سباكة"] }));
    expect(done).toEqual({ ok: true });
    expect(calls.find((c) => c.call === "POST /api/v1/auth/register")?.body)
      .toEqual({ signupToken: TICKET, name: "حساب للاختبار", role: "contractor", consents: LEGAL_VERSIONS });
    expect(calls.find((c) => c.call === "PATCH /api/v1/me")?.body).toEqual({ cityId: 11 });
    expect(calls.find((c) => c.call === "PUT /api/v1/me/services")?.body).toEqual({ tradeIds: [3, 4] });
    // The commercial register number goes nowhere: the new backend has no field for it.
    expect(JSON.stringify(calls)).not.toContain("7001");
  });

  it("a city or trades the catalogue does not know are not sent: a write cannot match nothing", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api(NEW);
    expect(await apiSignupEngine.finish("+966", "123456", profile({ kind: "contractor", city: "مدينة لا يعرفها الكتالوج", services: ["غير معروف"] })))
      .toEqual({ ok: true });
    expect(calls.map((c) => c.call)).not.toContain("PATCH /api/v1/me");
    expect(calls.map((c) => c.call)).not.toContain("PUT /api/v1/me/services");
  });

  it("the profile's writes are best effort, each its own: a refused city does not stop the trades, and neither fails the signup", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api({ ...NEW, "PATCH /api/v1/me": [400, { error: { code: "invalid", field: "cityId" } }], "PUT /api/v1/me/services": [503, null] });
    expect(await apiSignupEngine.finish("+966", "123456", profile({ kind: "contractor", services: ["نجارة"] }))).toEqual({ ok: true });
    expect(calls.map((c) => c.call)).toContain("PUT /api/v1/me/services");
  });

  it("a catalogue that cannot be read leaves its write out, and the signup still succeeds", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api({ ...NEW, "GET /api/v1/places": [503, { error: { code: "not_configured" } }], "GET /api/v1/trades": [200, "<html>"] });
    expect(await apiSignupEngine.finish("+966", "123456", profile({ kind: "contractor", services: ["سباكة"] }))).toEqual({ ok: true });
    expect(calls.map((c) => c.call)).not.toContain("PATCH /api/v1/me");
    expect(calls.map((c) => c.call)).not.toContain("PUT /api/v1/me/services");
  });

  it("a wrong code, a spent ticket and a number registered meanwhile read as the app's sentences, and nothing after them is sent", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    let calls = api({ ...NEW, "POST /api/v1/auth/otp/verify": [400, { error: { code: "wrong_code", attemptsRemaining: 1 } }] });
    expect(await apiSignupEngine.finish("+966", "000000", profile())).toEqual({ ok: false, message: "الكود الذي أدخلته خاطئ، تبقّت لك محاولة واحدة" });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/auth/otp/verify"]);
    calls = api({ ...NEW, "POST /api/v1/auth/register": [401, { error: { code: "signup_token_invalid" } }] });
    expect(await apiSignupEngine.finish("+966", "123456", profile())).toEqual({ ok: false, message: "انتهت صلاحية التسجيل، برجاء طلب كود جديد" });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/auth/otp/verify", "POST /api/v1/auth/register"]);
    api({ ...NEW, "POST /api/v1/auth/register": [409, { error: { code: "conflict", reason: "already_registered" } }] });
    expect(await apiSignupEngine.finish("+966", "123456", profile())).toEqual({ ok: false, message: "هذا الرقم مستخدم مسبقاً" });
  });

  it("by text message (FIREBASE-SMS): Firebase sends and checks the code, its proof is A2's answer, and A3 spends the wall's ticket; the WhatsApp door is never asked", async () => {
    sms.calls.length = 0; sms.confirm = null;
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    expect(apiSignupEngine.sms).toBe(true);
    const calls = api({ ...NEW, "POST /api/v1/auth/firebase": [200, { isNew: true, signupToken: TICKET }] });
    expect(await apiSignupEngine.send("+966", "sms")).toEqual({ ok: true });
    expect(await apiSignupEngine.finish("+966", " 123456 ", profile(), "sms")).toEqual({ ok: true });
    expect(sms.calls).toEqual([["sendSms", "+966"], ["confirmSms", " 123456 "], ["endSms"]]);
    expect(calls).toEqual([
      { call: "POST /api/v1/auth/firebase", body: { idToken: "id-token" } },
      { call: "POST /api/v1/auth/register", body: { signupToken: TICKET, name: "حساب للاختبار", role: "customer", consents: LEGAL_VERSIONS } },
      { call: "GET /api/v1/places" },
      { call: "PATCH /api/v1/me", body: { cityId: 10 } },
    ]);
  });

  it("by text message, a number that has an account is signed in to it and told so, nothing made; a wrong code is the app's sentence and nothing reaches the API", async () => {
    sms.calls.length = 0; sms.confirm = null;
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    let calls = api({ ...NEW, "POST /api/v1/auth/firebase": [200, { isNew: false, accountId: "a-0" }] });
    expect(await apiSignupEngine.finish("+966", "123456", profile(), "sms")).toEqual({ ok: true, notice: "هذا الرقم مستخدم مسبقاً، تم تسجيل دخولك" });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/auth/firebase"]);
    sms.confirm = { ok: false, message: "الكود الذي أدخلته خاطئ" };
    calls = api(NEW);
    expect(await apiSignupEngine.finish("+966", "000000", profile(), "sms")).toEqual({ ok: false, message: "الكود الذي أدخلته خاطئ" });
    expect(calls).toEqual([]);
  });

  it("prepare() starts both catalogues while the code travels, and the signup then reads each once", async () => {
    const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
    const calls = api(NEW);
    apiSignupEngine.prepare!();
    expect(await apiSignupEngine.finish("+966", "123456", profile({ kind: "contractor", services: ["سباكة"] }))).toEqual({ ok: true });
    expect(calls.filter((c) => c.call === "GET /api/v1/places")).toHaveLength(1);
    expect(calls.filter((c) => c.call === "GET /api/v1/trades")).toHaveLength(1);
    // Fetched before A2 was asked: they were in flight while the code travelled.
    const verified = calls.findIndex((c) => c.call === "POST /api/v1/auth/otp/verify");
    expect(calls.findIndex((c) => c.call === "GET /api/v1/places")).toBeLessThan(verified);
    expect(calls.findIndex((c) => c.call === "GET /api/v1/trades")).toBeLessThan(verified);
  });

  it("the trades go as the route takes them: each id once, at most twenty, in the order given", async () => {
    const { putMyTrades } = await import("@/lib/api/me");
    const calls = api({ "PUT /api/v1/me/services": [200, { id: "a-1" }] });
    const picked = [7, 7, ...Array.from({ length: 24 }, (_, i) => 30 - i)];
    expect((await putMyTrades(picked)).ok).toBe(true);
    expect(calls).toEqual([{ call: "PUT /api/v1/me/services", body: { tradeIds: [7, ...Array.from({ length: 19 }, (_, i) => 30 - i)] } }]);
  });
});

describe("the catalogues, matched as the app matches them", () => {
  it("a city by its exact name (trimmed), the first row that has it; an unknown or empty name is no id", async () => {
    const { cityIdFor } = await import("@/lib/api/catalogues");
    const calls = api({ "GET /api/v1/places": [200, PLACES] });
    expect(await cityIdFor(" الرياض ")).toBe(10);
    expect(await cityIdFor("جده")).toBeNull(); // a spelling the catalogue does not hold is not guessed
    expect(await cityIdFor("   ")).toBeNull();
    expect(calls).toHaveLength(1); // fetched once, shared
  });

  it("trades by their exact labels, in the order given, each once, unknown left out", async () => {
    const { tradeIdsFor } = await import("@/lib/api/catalogues");
    api({ "GET /api/v1/trades": [200, TRADES] });
    expect(await tradeIdsFor(["نجارة", "سباكة", "نجارة", "Plumbing", " كهرباء"])).toEqual([5, 3, 4]);
  });

  it("an answer that is not the catalogue's shape is no catalogue, and a failed one is asked again next time", async () => {
    const { cityIdFor } = await import("@/lib/api/catalogues");
    const calls = api({ "GET /api/v1/places": [[200, { cities: "not a list" }], [500, null], [200, PLACES]] });
    expect(await cityIdFor("الرياض")).toBeNull();
    expect(await cityIdFor("الرياض")).toBeNull();
    expect(await cityIdFor("الرياض")).toBe(10);
    expect(calls).toHaveLength(3);
  });

  it("with no catalogue of trades the signup's lookup is none, and the profile's is null: B3 replaces the list, so an unread catalogue must not read as none chosen", async () => {
    const { knownTradeIds, tradeIdsFor } = await import("@/lib/api/catalogues");
    api({ "GET /api/v1/trades": [503, null] });
    expect(await tradeIdsFor(["سباكة"])).toEqual([]);
    expect(await knownTradeIds(["سباكة"])).toBeNull();
  });

  it("with a catalogue that does not know a label the signup's lookup leaves it out, and the profile's is null: a label left out of a list B3 replaces is a trade removed (the W-2b review's F2)", async () => {
    const { knownTradeIds, tradeIdsFor } = await import("@/lib/api/catalogues");
    api({ "GET /api/v1/trades": [200, TRADES] });
    expect(await tradeIdsFor(["سباكة", "Plumbing"])).toEqual([3]);
    expect(await knownTradeIds(["سباكة", "Plumbing"])).toBeNull();
    expect(await knownTradeIds(["نجارة", " سباكة", "نجارة"])).toEqual([5, 3]);
  });

  it("a row that is not a catalogue row is skipped, and the rest still serve", async () => {
    const { cityIdFor } = await import("@/lib/api/catalogues");
    api({ "GET /api/v1/places": [200, { cities: [{ id: "10", name: "الرياض" }, { id: 10.5, name: "جدة" }, null, { id: 12, name: 7 }, { id: 13, name: "تبوك" }] }] });
    expect(await cityIdFor("الرياض")).toBeNull();
    expect(await cityIdFor("جدة")).toBeNull();
    expect(await cityIdFor("تبوك")).toBe(13);
  });
});

describe("Firebase's signup does what the form did before it moved", () => {
  it("send: the server's message; a thrown request its own sentence", async () => {
    const { firebaseSignupEngine } = await import("@/components/auth/firebaseSignupEngine");
    otp.requestOtp.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false, message: "رقم الهاتف غير صحيح" })
      .mockRejectedValueOnce(new Error("NEXT_PUBLIC_REQUEST_OTP_URL is not set"));
    expect(await firebaseSignupEngine.send("+966")).toEqual({ ok: true });
    expect(await firebaseSignupEngine.send("+966")).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await firebaseSignupEngine.send("+966")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(firebaseSignupEngine.prepare).toBeUndefined();
  });

  it("finish: the code's copy, no session, an existing account signed in and not overwritten, any throw its own sentence", async () => {
    const { firebaseSignupEngine, SIGNUP_OTP_FALLBACK } = await import("@/components/auth/firebaseSignupEngine");
    otp.verifyOtp
      .mockResolvedValueOnce({ success: false, errorCode: "wrong_code" })
      .mockResolvedValueOnce({ success: false, errorCode: "ip_daily_limit" })
      .mockResolvedValueOnce({ success: true, token: "custom" })
      .mockResolvedValueOnce({ success: true, token: "custom" })
      .mockRejectedValueOnce(new Error("no endpoint"));
    session.signIn.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    store.getDoc.mockResolvedValueOnce({ exists: () => true });
    expect(await firebaseSignupEngine.finish("+966", "1", profile())).toEqual({ ok: false, message: "الكود الذي أدخلته خاطئ" });
    expect(await firebaseSignupEngine.finish("+966", "1", profile())).toEqual({ ok: false, message: SIGNUP_OTP_FALLBACK });
    expect(await firebaseSignupEngine.finish("+966", "1", profile())).toEqual({ ok: false, message: "تعذر إنشاء الجلسة، برجاء المحاولة مرة أخرى" });
    expect(await firebaseSignupEngine.finish("+966", "1", profile())).toEqual({ ok: true });
    expect(store.setDoc).not.toHaveBeenCalled();
    expect(await firebaseSignupEngine.finish("+966", "1", profile())).toEqual({ ok: false, message: "تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى" });
  });

  it("writes UserModel.toJson() at signup, field for field, for a company contractor, then the welcome", async () => {
    const { firebaseSignupEngine } = await import("@/components/auth/firebaseSignupEngine");
    const { welcome } = await import("@/lib/notifications/events");
    otp.verifyOtp.mockResolvedValueOnce({ success: true, token: "custom" });
    session.signIn.mockResolvedValueOnce(true);
    store.getDoc.mockResolvedValueOnce({ exists: () => false });
    expect(await firebaseSignupEngine.finish("+966590008017", "1",
      profile({ kind: "contractor", isCompany: true, serial: " 7001 ", city: " جدة ", services: ["سباكة"] }))).toEqual({ ok: true });
    expect(store.setDoc).toHaveBeenCalledWith("users/+966590008017", {
      name: "حساب للاختبار", location: "جدة", date: "2026-10-22 21:00:00", serial: "7001", services: ["سباكة"],
      phone: "+966590008017", stars: "", wasCustomer: false, jobsDone: [], imageUrl: "", hourlyRate: "", goods: [],
      aboutMe: "", projects: [], isAvailable: true, quoteResponses: 0, quoteResponseMinutes: 0,
    });
    expect(sent.notify).toHaveBeenCalledWith("+966590008017", welcome({ name: "حساب للاختبار", isCustomer: false }));
  });

  it("a customer's document carries no serial and no trades, whatever the form held", async () => {
    const { firebaseSignupEngine } = await import("@/components/auth/firebaseSignupEngine");
    otp.verifyOtp.mockResolvedValueOnce({ success: true, token: "custom" });
    session.signIn.mockResolvedValueOnce(true);
    store.getDoc.mockResolvedValueOnce({ exists: () => false });
    await firebaseSignupEngine.finish("+966", "1", profile({ isCompany: true, serial: "7001", services: ["سباكة"] }));
    expect(store.setDoc.mock.calls[0][1]).toMatchObject({ serial: "", services: [], wasCustomer: true });
  });

  it("its copy is the form's, entry for entry, as it read before the move (SignupForm.tsx at W-1d)", async () => {
    const { SIGNUP_OTP_COPY, SIGNUP_OTP_FALLBACK } = await import("@/components/auth/firebaseSignupEngine");
    expect(SIGNUP_OTP_COPY).toEqual({
      wrong_code: "الكود الذي أدخلته خاطئ",
      expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
      too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
      no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
    });
    expect(SIGNUP_OTP_FALLBACK).toBe("تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل");
  });
});

describe("the signup engine is the build's, and the form asks only it", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadSignupEngine } = await import("@/components/auth/signupChoice");
      const { apiSignupEngine } = await import("@/components/auth/apiSignupEngine");
      const { firebaseSignupEngine } = await import("@/components/auth/firebaseSignupEngine");
      expect(await loadSignupEngine(), String(built)).toBe(want === "api" ? apiSignupEngine : firebaseSignupEngine);
    }
  });

  it("chosen from builtSignIn, as the sign-in's engine is, in its own module: the sign-in form does not import it, nor this form the sign-in's", () => {
    const choice = webapp("src/components/auth/signupChoice.ts");
    expect(choice).toContain('import { builtSignIn } from "@/lib/auth/builtSignIn";');
    expect(choice).toMatch(/builtSignIn === "api"\s+\? import\("\.\/apiSignupEngine"\)\.then\(\(m\) => m\.apiSignupEngine\)\s+: import\("\.\/firebaseSignupEngine"\)\.then\(\(m\) => m\.firebaseSignupEngine\);/);
    expect(webapp("src/components/auth/engine.ts")).not.toMatch(/Signup/);
    expect(webapp("src/components/auth/PhoneOtpFlow.tsx")).not.toMatch(/signupChoice|Signup/);
  });

  it("the form's requests are the engine's: no Firebase, no Firestore, no notifications, no API call of its own", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    expect(form).toContain('import { loadSignupEngine } from "./signupChoice";');
    for (const gone of ["firebase/firestore", "@/lib/firebase/client", "@/lib/auth/otp", "@/lib/auth/session", "@/lib/notifications", "@/lib/api/auth", "./engine\""]) {
      expect(form, gone).not.toContain(gone);
    }
    // And the engine's preparation starts before the code is sent, so it runs while the code travels.
    const start = form.slice(form.indexOf("async function start()"));
    expect(start.indexOf("engine.prepare?.();")).toBeGreaterThan(0);
    expect(start.indexOf("engine.prepare?.();")).toBeLessThan(start.indexOf("await engine.send(phone, channel)"));
  });

  it("«رجوع» is disabled while a step is under way, and a signup that answers after the form has left the page does not move the tab (the W-1 round-5 review's Z2)", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    const back = form.match(/<button[^>]*onClick=\{\(\) => setStage\("form"\)\}[^>]*>/g) ?? [];
    expect(back).toHaveLength(1);
    expect(back[0]).toContain("disabled={busy}");
    expect(form).toMatch(/useEffect\(\(\) => \{\s+open\.current = true;\s+return \(\) => \{\s+open\.current = false;\s+\};\s+\}, \[\]\);/);
    const start = form.indexOf("async function finish()");
    const finish = form.slice(start, form.indexOf("\n  }\n", start));
    expect(finish.match(/router\.replace\(/g)).toHaveLength(1);
    expect(finish).toContain('if (open.current) router.replace("/me/profile");');
  });

  it("no step leaves the button dead: both handlers catch what the engine did not, with the generic line", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    for (const handler of ["async function start()", "async function finish()"]) {
      const start = form.indexOf(handler);
      expect(start, handler).toBeGreaterThanOrEqual(0);
      const body = form.slice(start, form.indexOf("\n  }\n", start));
      expect(body, handler).toMatch(/\} catch \{[\s\S]*?setError\(GENERIC_MESSAGE\);[\s\S]*?\} finally \{\s+setBusy\(false\);/);
    }
  });

  it("the code screen has the button the code's refusals name, «إعادة إرسال الرمز», which sends a new code for the same form (X3)", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    const named = [SIGN_IN_MESSAGES.expired, SIGN_IN_MESSAGES.no_pending_code].map((m) => m.match(/«([^«»]+)»/)?.[1]);
    expect(named).toEqual(["إعادة إرسال الرمز", "إعادة إرسال الرمز"]);
    const code = form.slice(form.indexOf('if (stage === "code") {'), form.indexOf("\n  return (", form.indexOf('if (stage === "code") {')));
    expect(code).toMatch(/onClick=\{\(\) => void start\(\)\}[^<]*>\s*إعادة إرسال الرمز\s*<\/button>/);
  });

  it("the name is checked by the new backend's rule before the code is sent (X2)", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    expect(form).toContain("const nameError = validateAccountName(name, contractor && isCompany);");
    const validate = form.slice(form.indexOf("function validate()"), form.indexOf("async function start()"));
    expect(validate).not.toContain("validateName(");
  });

  it("its row is the wall's, word for word and link for link: each text opens in a new tab, so the form stays as it was (L4)", () => {
    const row = (src: string) => {
      const start = src.indexOf('<span className="text-sm">\n');
      return src.slice(start, src.indexOf("</span>", start)).replace(/\s+/g, " ");
    };
    const join = row(webapp("src/components/auth/SignupForm.tsx"));
    expect(join).toContain('<a href="/terms" target="_blank" className="text-accent"> الشروط والأحكام </a>');
    expect(join).toContain('<a href="/privacy" target="_blank" className="text-accent"> سياسة الخصوصية </a>');
    expect(join).toBe(row(webapp("src/components/auth/PhoneOtpFlow.tsx")));
  });

  it("a sentence to read first waits for the person, with the way on", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    expect(form).toMatch(/if \(done\.notice\) \{\s+setSignedInNotice\(done\.notice\);\s+setStage\("signed-in"\);/);
    expect(form).toContain('<p role="status" className="text-sm text-accent">');
    expect(form).toMatch(/onClick=\{\(\) => router\.replace\("\/me\/profile"\)\}[\s\S]{0,80}متابعة/);
  });
});
