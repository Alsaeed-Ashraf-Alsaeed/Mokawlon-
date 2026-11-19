// منصة مقاولون — the profile (W-2b, its photo W-2d): the editor's two engines and the choice between them, the editor
// asking only its engine, for the photo too, in either build, and the page's two branches.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProfileDraft } from "@/components/me/profileEngine";
import type { MeView } from "../../../../backend/core/src/me.ts";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes Firestore; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), updateDoc: vi.fn() }));
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
// The photo's two pipelines, stood in: Firebase's upload, and the canvas ladder a browser runs (photoLadder.test.ts
// holds the ladder itself). Each records what it was handed.
const photos = vi.hoisted(() => ({
  firebase: vi.fn(async (file: File): Promise<{ url: string }> => ({ url: `https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2F${file.name}?alt=media` })),
  ladder: vi.fn(async (_file: Blob): Promise<unknown> => ({
    ok: true, contentType: "image/webp", full: new Blob(["FULL"], { type: "image/webp" }),
    rungs: { medium: new Blob(["MED"], { type: "image/webp" }), small: new Blob(["S"], { type: "image/webp" }) },
  })),
}));
vi.mock("@/lib/uploadImage", () => ({ uploadPublicImage: photos.firebase }));
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: photos.ladder }));
// The profile page's server reads, stood in: the sign-in the build runs, the account as currentMe answers it,
// Firebase's two doors (which a build for the new backend must not open), and redirect, which ends the render as
// Next's does. Each records that it was asked.
const server = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", me: null as unknown, asked: [] as string[] }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({ currentMe: async () => (server.asked.push("currentMe"), server.me) }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { server.asked.push("adminDb"); throw new Error("adminDb"); } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => { server.asked.push("refresh"); } }),
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/**
 * The functions whose import()s run only when asked (codeScan's walk, W-1g): the chooser's fetch of the build's engine,
 * which a save and a picked photo ask for. Every other import() the walk meets is followed.
 */
const ON_DEMAND: Record<string, string[]> = {
  "components/me/profileChoice.ts": ["loadProfileEngine"],
};
/** What a build for the new backend adds to a file's walk: its declared functions' import()s on their api side (W-1g-b). */
function apiSide(file: string): string[] {
  const path = join(SRC, file);
  const added = staticSpecifiers(path, new Set(ON_DEMAND[file]), { src: SRC });
  for (const spec of staticSpecifiers(path, new Set(ON_DEMAND[file]))) {
    const at = added.indexOf(spec);
    expect(at, `${file}: ${spec}`).toBeGreaterThanOrEqual(0);
    added.splice(at, 1);
  }
  return added;
}
const PLACES = {
  regions: [{ id: 1, name: "منطقة الرياض" }],
  cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }, { id: 11, name: "جدة", regionId: 2, isRegion: false }],
  districts: [],
};
const TRADES = { items: [{ id: 3, label: "سباكة" }, { id: 4, label: "كهرباء" }] };
type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call with its body. */
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    // A JSON body as sent; a store PUT's Blob by its size.
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : init?.body ? { call, body: `${(init.body as Blob).size} bytes` } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const writes = (calls: Array<{ call: string; body?: unknown }>) => calls.filter((c) => !c.call.startsWith("GET "));
const draft = (over: Partial<ProfileDraft> = {}): ProfileDraft => ({
  phone: "+966590008006", name: "  حساب للاختبار  ", location: "جدة", aboutMe: "  نبذة  ", hourlyRate: "  150 ريال  ",
  isAvailable: false, services: ["كهرباء", "سباكة", "كهرباء", "تخصص لا يعرفه الدليل"], imageUrl: "https://x/y.jpg",
  photo: { kind: "kept" }, contractor: false, ...over,
});
const apiEngine = async () => (await import("@/components/me/apiProfileEngine")).apiProfileEngine;

beforeEach(() => { store.updateDoc.mockReset(); store.doc.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the new backend's profile save", () => {
  it("a customer: B2 with the name and the about trimmed and the city by its catalogue id, and nothing else", async () => {
    const calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [200, { id: "a-1" }] });
    expect(await (await apiEngine()).save(draft())).toEqual({ ok: true });
    expect(writes(calls)).toEqual([{ call: "PATCH /api/v1/me", body: { name: "حساب للاختبار", cityId: 11, aboutMe: "نبذة" } }]);
  });

  it("a contractor: B2 with the availability and the rate's words as well, then B3 with the trades chosen, each once, in order", async () => {
    const calls = api({
      "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, TRADES],
      "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/services": [200, { id: "a-1" }],
    });
    expect(await (await apiEngine()).save(draft({ contractor: true, services: ["كهرباء", "سباكة", "كهرباء"] }))).toEqual({ ok: true });
    expect(writes(calls)).toEqual([
      { call: "PATCH /api/v1/me", body: { name: "حساب للاختبار", cityId: 11, aboutMe: "نبذة", contractor: { isAvailable: false, hourlyRateText: "150 ريال" } } },
      { call: "PUT /api/v1/me/services", body: { tradeIds: [4, 3] } },
    ]);
  });

  it("a rate left empty is sent as none, and no trades at all is a contractor with none, which the route takes", async () => {
    const calls = api({
      "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, TRADES],
      "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/services": [200, { id: "a-1" }],
    });
    expect(await (await apiEngine()).save(draft({ contractor: true, hourlyRate: "   ", services: [] }))).toEqual({ ok: true });
    expect((writes(calls)[0].body as { contractor: unknown }).contractor).toEqual({ isAvailable: false, hourlyRateText: null });
    expect(writes(calls)[1]).toEqual({ call: "PUT /api/v1/me/services", body: { tradeIds: [] } });
  });

  it("a city the catalogue does not know, or no catalogue at all, is not sent as another: nothing is written, and the save says so", async () => {
    let calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [200, { id: "a-1" }] });
    expect(await (await apiEngine()).save(draft({ location: "مدينة لا يعرفها الدليل" }))).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
    expect(writes(calls)).toEqual([]);
    vi.resetModules();
    calls = api({ "GET /api/v1/places": [503, null], "PATCH /api/v1/me": [200, { id: "a-1" }] });
    expect(await (await apiEngine()).save(draft())).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
    expect(writes(calls)).toEqual([]);
  });

  it("a contractor's trades with no catalogue to read them by are not sent as none, which would clear the account's: nothing is written, B2 included", async () => {
    for (const trades of [[503, null], [200, { items: "not a list" }], "throws"] as const) {
      vi.resetModules();
      const calls = api({
        "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": trades as Answer,
        "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/services": [200, { id: "a-1" }],
      });
      expect(await (await apiEngine()).save(draft({ contractor: true })), JSON.stringify(trades)).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
      expect(writes(calls), JSON.stringify(trades)).toEqual([]);
    }
  });

  it("a trade the catalogue does not know, or more trades than B3 takes, is not left out of a save that says it was made: nothing is written, B2 included (the W-2b review's F1 and F2)", async () => {
    const all = (trades: unknown) => api({
      "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, trades],
      "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/services": [200, { id: "a-1" }],
    });
    // One of the trades chosen is not in the catalogue (the draft's last).
    let calls = all(TRADES);
    expect(await (await apiEngine()).save(draft({ contractor: true }))).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
    expect(writes(calls)).toEqual([]);
    // Twenty-one, each a trade the catalogue knows: one more than B3 takes.
    const many = Array.from({ length: 21 }, (_, i) => ({ id: i + 1, label: `تخصص ${i + 1}` }));
    vi.resetModules();
    calls = all({ items: many });
    expect(await (await apiEngine()).save(draft({ contractor: true, services: many.map((t) => t.label) }))).toEqual({ ok: false, message: "يمكن اختيار 20 تخصصًا كحد أقصى" });
    expect(writes(calls)).toEqual([]);
    // Twenty go, every one of them, in the order chosen.
    vi.resetModules();
    calls = all({ items: many });
    expect(await (await apiEngine()).save(draft({ contractor: true, services: many.slice(0, 20).map((t) => t.label) }))).toEqual({ ok: true });
    expect(writes(calls)[1]).toEqual({ call: "PUT /api/v1/me/services", body: { tradeIds: many.slice(0, 20).map((t) => t.id) } });
  });

  it("the cap is B3's own: MAX_TRADES is the route's maxItems, twenty", async () => {
    const { MAX_TRADES } = await import("@/lib/api/me");
    const route = readFileSync(join(SRC, "..", "..", "backend/api/src/me-routes.ts"), "utf8");
    expect(Number(route.match(/tradeIds: \{ type: 'array', maxItems: (\d+),/)?.[1])).toBe(MAX_TRADES);
    expect(MAX_TRADES).toBe(20);
  });

  it("a refusal reads as the app's sentence: a name with no letter or digit, no answer, and the trades refused after a taken B2", async () => {
    let calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [400, { error: { code: "invalid", field: "name" } }] });
    expect(await (await apiEngine()).save(draft({ name: "!!!" }))).toEqual({ ok: false, message: "الاسم غير صالح، اكتبه بحروف أو أرقام" });
    vi.resetModules();
    calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": "throws" });
    expect(await (await apiEngine()).save(draft())).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    vi.resetModules();
    calls = api({
      "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, TRADES], "PATCH /api/v1/me": [200, { id: "a-1" }],
      "PUT /api/v1/me/services": [409, { error: { code: "conflict", reason: "not_a_contractor" } }],
    });
    // The reason in the app's conflict table, as its apiMessage reads it (kApiConflictMessages' not_a_contractor, which the
    // site's table gained with a contractor's own quote, W-2s); the generic line until then.
    expect(await (await apiEngine()).save(draft({ contractor: true, services: ["كهرباء", "سباكة"] }))).toEqual({ ok: false, message: "هذه الخدمة للمقاولين فقط" });
    expect(writes(calls).map((c) => c.call)).toEqual(["PATCH /api/v1/me", "PUT /api/v1/me/services"]);
  });
});

describe("the new backend's photo (W-2d)", () => {
  const STORE = "https://files.mokawlon.com";
  const SIGNED = {
    id: "0f6c2d6e-1b1a-4c55-9a51-3f7d7f5b9c10",
    upload: { url: `${STORE}/private/incoming/a?X-Amz-Signature=1`, headers: { "Content-Type": "image/webp" } },
    rungs: { medium: { url: `${STORE}/private/incoming/a_m?X-Amz-Signature=2` }, small: { url: `${STORE}/private/incoming/a_s?X-Amz-Signature=3` } },
  };
  const PUBLIC = `${STORE}/public/images/t2_0f6c2d6e-1b1a-4c55-9a51-3f7d7f5b9c10.webp`;
  const uploads = (over: Record<string, Answer> = {}) => api({
    "POST /api/v1/uploads/sign": [200, SIGNED],
    [`PUT ${SIGNED.upload.url}`]: [200, null], [`PUT ${SIGNED.rungs.medium.url}`]: [200, null], [`PUT ${SIGNED.rungs.small.url}`]: [200, null],
    [`POST /api/v1/uploads/${SIGNED.id}/complete`]: [200, { done: true, url: PUBLIC }],
    ...over,
  });
  const file = () => new File(["picked"], "picked.jpg", { type: "image/jpeg" });

  it("a picked photo goes up at the ladder's three sizes, U1, the store and U2, and answers its address and upload", async () => {
    const calls = uploads();
    expect(await (await apiEngine()).upload(file())).toEqual({ ok: true, url: PUBLIC, upload: SIGNED.id });
    expect(photos.ladder).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.call)).toEqual([
      "POST /api/v1/uploads/sign", `PUT ${SIGNED.upload.url}`, `PUT ${SIGNED.rungs.medium.url}`, `PUT ${SIGNED.rungs.small.url}`,
      `POST /api/v1/uploads/${SIGNED.id}/complete`,
    ]);
    expect(calls[0].body).toEqual({ kind: "public_image", contentType: "image/webp", bytes: 4, rungs: { medium: 3, small: 1 } });
  });

  it("a refusal on the way reads as the app's sentence, and nothing after it is sent", async () => {
    photos.ladder.mockResolvedValueOnce({ ok: false, code: "unsupported_type" });
    let calls = uploads();
    expect(await (await apiEngine()).upload(file())).toEqual({ ok: false, message: "نوع الملف غير مدعوم، اختر صورة" });
    expect(calls).toEqual([]);
    vi.resetModules();
    calls = uploads({ "POST /api/v1/uploads/sign": [429, { error: { code: "daily_limit" } }] });
    expect(await (await apiEngine()).upload(file())).toEqual({ ok: false, message: "وصلت إلى الحد اليومي لرفع الصور، حاول غدًا" });
    expect(calls.map((c) => c.call)).toEqual(["POST /api/v1/uploads/sign"]);
    vi.resetModules();
    calls = uploads({ [`PUT ${SIGNED.rungs.small.url}`]: [403, null] });
    expect(await (await apiEngine()).upload(file())).toEqual({ ok: false, message: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى" });
    expect(calls.map((c) => c.call)).not.toContain(`POST /api/v1/uploads/${SIGNED.id}/complete`);
  });

  it("the save attaches the upload picked by its own route after the profile's writes, removes a photo, and keeps one untouched", async () => {
    let calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/photo": [200, { id: "a-1" }] });
    expect(await (await apiEngine()).save(draft({ photo: { kind: "uploaded", upload: SIGNED.id } }))).toEqual({ ok: true });
    expect(writes(calls)).toEqual([
      { call: "PATCH /api/v1/me", body: { name: "حساب للاختبار", cityId: 11, aboutMe: "نبذة" } },
      { call: "PUT /api/v1/me/photo", body: { uploadId: SIGNED.id } },
    ]);
    vi.resetModules();
    calls = api({
      "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, TRADES], "PATCH /api/v1/me": [200, { id: "a-1" }],
      "PUT /api/v1/me/services": [200, { id: "a-1" }], "DELETE /api/v1/me/photo": [200, { id: "a-1" }],
    });
    expect(await (await apiEngine()).save(draft({ contractor: true, services: ["كهرباء", "سباكة"], photo: { kind: "removed" } }))).toEqual({ ok: true });
    expect(writes(calls).map((c) => c.call)).toEqual(["PATCH /api/v1/me", "PUT /api/v1/me/services", "DELETE /api/v1/me/photo"]);
    expect(writes(calls)[2].body).toBeUndefined();
    vi.resetModules();
    calls = api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [200, { id: "a-1" }] });
    expect(await (await apiEngine()).save(draft())).toEqual({ ok: true });
    expect(writes(calls).map((c) => c.call)).toEqual(["PATCH /api/v1/me"]);
  });

  it("a refused photo write reads as the app's sentence", async () => {
    api({ "GET /api/v1/places": [200, PLACES], "PATCH /api/v1/me": [200, { id: "a-1" }], "PUT /api/v1/me/photo": [404, { error: { code: "not_found" } }] });
    expect(await (await apiEngine()).save(draft({ photo: { kind: "uploaded", upload: SIGNED.id } }))).toEqual({ ok: false, message: "العنصر غير موجود" });
  });
});

describe("Firebase's profile save is the editor's, moved", () => {
  it("one write to users/{phone}: the fields as the editor wrote them, trimmed, the photo and the trades included", async () => {
    const { firebaseProfileEngine } = await import("@/components/me/firebaseProfileEngine");
    store.updateDoc.mockResolvedValue(undefined);
    expect(await firebaseProfileEngine.save(draft({ contractor: true, location: "  جدة  " }))).toEqual({ ok: true });
    expect(store.updateDoc).toHaveBeenCalledWith("users/+966590008006", {
      name: "حساب للاختبار", location: "جدة", aboutMe: "نبذة", hourlyRate: "150 ريال", isAvailable: false,
      services: ["كهرباء", "سباكة", "كهرباء", "تخصص لا يعرفه الدليل"], imageUrl: "https://x/y.jpg",
    });
  });

  it("permission-denied names the likely cause, as the editor did; anything else is its generic line", async () => {
    const { firebaseProfileEngine } = await import("@/components/me/firebaseProfileEngine");
    store.updateDoc.mockRejectedValueOnce({ code: "permission-denied" });
    expect(await firebaseProfileEngine.save(draft())).toEqual({ ok: false, message: "تعذر الحفظ: تأكد من صحة البيانات وأنك مسجل الدخول بهذا الرقم" });
    store.updateDoc.mockRejectedValueOnce(new Error("unavailable"));
    expect(await firebaseProfileEngine.save(draft())).toEqual({ ok: false, message: "تعذر الحفظ، برجاء المحاولة مرة أخرى" });
  });
});

describe("Firebase's photo is the editor's, moved (W-2d)", () => {
  it("a picked photo goes to Firebase's storage, and the save writes its address; a failure reads as the editor's line", async () => {
    const { firebaseProfileEngine } = await import("@/components/me/firebaseProfileEngine");
    const picked = new File(["picked"], "picked.jpg", { type: "image/jpeg" });
    expect(await firebaseProfileEngine.upload(picked)).toEqual({
      ok: true, url: "https://firebasestorage.googleapis.com/v0/b/mokawlon-2c4da.appspot.com/o/images%2Fpicked.jpg?alt=media", upload: null,
    });
    expect(photos.firebase).toHaveBeenCalledWith(picked);
    photos.firebase.mockRejectedValueOnce(new Error("storage/unauthorized"));
    expect(await firebaseProfileEngine.upload(picked)).toEqual({ ok: false, message: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى" });
  });
});

describe("the profile's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadProfileEngine } = await import("@/components/me/profileChoice");
      const { apiProfileEngine } = await import("@/components/me/apiProfileEngine");
      const { firebaseProfileEngine } = await import("@/components/me/firebaseProfileEngine");
      expect(await loadProfileEngine(), String(built)).toBe(want === "api" ? apiProfileEngine : firebaseProfileEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/profileChoice.ts");
    const both = ["./apiProfileEngine", "./firebaseProfileEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/profileChoice.ts"])), engine).not.toContain(engine);
    // Undeclared, its loader's import()s are followed like any other.
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the editor", () => {
  const editor = webapp("src/components/me/ProfileEditor.tsx");
  const save = editor.slice(editor.indexOf("async function save()"), editor.indexOf("\n  }\n", editor.indexOf("async function save()")));

  it("asks only its engine to save, and tells it whether the account is a contractor's", () => {
    expect(save).toContain("const engine = await loadProfileEngine();");
    expect(save).toContain("contractor: !user.wasCustomer,");
    expect(editor).not.toMatch(/updateDoc|firebase\/firestore|@\/lib\/firebase\/client/);
  });

  it("draws the photo field in either build, and hands a picked photo to its engine, loaded on the pick (W-2d)", () => {
    expect(editor).not.toMatch(/builtSignIn/);
    expect(editor).toContain('<Field label="الصورة">');
    expect(editor).toContain("const picked = await engine.upload(file);");
    expect(editor).not.toMatch(/@\/lib\/uploadImage|@\/lib\/api\/uploads|@\/lib\/photoLadder/);
    expect(editor).toContain('import { ACCEPTED } from "@/lib/imageAccept";');
    // What the save carries of the photo: removed by «إزالة», replaced by a pick, and kept again once saved.
    expect(editor).toContain('setPhoto({ kind: "removed" });');
    expect(editor).toContain('setPhoto(picked.upload ? { kind: "uploaded", upload: picked.upload } : { kind: "kept" });');
    expect(save).toContain("        photo: sent,\n");
  });

  it("the look pass keeps every control a real one: the photo's file field reachable by keyboard, availability a checkbox, each trade a pressed-or-not button", () => {
    const file = editor.slice(editor.indexOf('type="file"'), editor.indexOf("/>", editor.indexOf('type="file"')));
    expect(file).toContain('className="sr-only"');
    expect(file).not.toContain('className="hidden"');
    expect(editor).toMatch(/type="checkbox"\s+checked=\{isAvailable\}\s+onChange=\{\(e\) => setIsAvailable\(e\.target\.checked\)\}\s+className="peer sr-only"/);
    expect(editor).toMatch(/onClick=\{\(\) => toggleService\(t\.label\)\}\s+aria-pressed=\{on\}/);
  });

  it("a save does not race an upload: none while a photo uploads, no pick or «إزالة» while a save is in flight, «تم الحفظ» cleared by a pick that lands or «إزالة», and only what it sent reset (the W-2d review's F1 and its second Low)", () => {
    expect(editor).toContain("disabled={busy || photoBusy}");
    expect(editor.match(/disabled=\{photoBusy \|\| busy\}/g)).toHaveLength(2);
    expect(editor).not.toMatch(/disabled=\{photoBusy\}/);
    expect(editor).toContain("if (busy || photoBusy) return;");
    expect(save).toContain("const sent = photo;");
    expect(save).toContain("setPhoto((cur) => photoAfterSave(sent, cur));");
    expect(save).not.toContain('setPhoto({ kind: "kept" });');
    expect(editor.match(/setSaved\(false\);/g)).toHaveLength(3);
    expect(editor).toMatch(/setPhoto\(picked\.upload \? \{ kind: "uploaded", upload: picked\.upload \} : \{ kind: "kept" \}\);\s+\/\/[^\n]*\n\s+setSaved\(false\);/);
    expect(editor).toMatch(/setPhoto\(\{ kind: "removed" \}\);\s+setSaved\(false\);/);
  });

  it("a verified account is told, under the name, that a rename takes the badge away — on the new backend only (rev22's W-2)", async () => {
    const { ProfileEditor } = await vi.importActual<typeof import("@/components/me/ProfileEditor")>("@/components/me/ProfileEditor");
    const { RENAME_UNVERIFIES } = await import("@/lib/models/user");
    const draw = (verificationStatus: string, renameUnverifies?: boolean) => renderToStaticMarkup(createElement(ProfileEditor, {
      initial: { phone: "+966590008006", name: "حساب تجربة", location: "", wasCustomer: false, services: [], verificationStatus },
      ...(renameUnverifies === undefined ? {} : { renameUnverifies }),
    }));
    const warned = draw("verified", true);
    expect(warned).toContain(RENAME_UNVERIFIES);
    // It is the name field's DESCRIPTION, not its name (rev11's FR18 note 4a): no <label> is open where it stands, so
    // it is no label's text, and the field points at it by aria-describedby.
    const at = warned.indexOf(RENAME_UNVERIFIES);
    const open = (warned.slice(0, at).match(/<label[\s>]/g) ?? []).length - (warned.slice(0, at).match(/<\/label>/g) ?? []).length;
    expect(open, "the sentence is inside a <label>, so it is the field's name").toBe(0);
    const described = [...warned.matchAll(/<input[^>]*aria-describedby="([^"]+)"[^>]*>/g)];
    expect(described, "one field is described by the sentence").toHaveLength(1);
    expect(described[0][0]).toContain('maxLength="60"'); // the name's input, whose length is the app's 60 (`_Limits.name`)
    const target = warned.indexOf(`id="${described[0][1]}"`);
    expect(target, "nothing carries the id the field points at").toBeGreaterThan(-1);
    expect(warned.slice(warned.indexOf(">", target) + 1)).toMatch(new RegExp(`^${RENAME_UNVERIFIES}<`));
    // CONTROL, each a reason not to say it: not verified (three ways), or a build whose backend does not un-verify.
    for (const status of ["unverified", "pending", "rejected"]) expect(draw(status, true), status).not.toContain(RENAME_UNVERIFIES);
    expect(draw("verified", false)).not.toContain(RENAME_UNVERIFIES);
    expect(draw("verified")).not.toContain(RENAME_UNVERIFIES);
    // and with nothing said, the field points at nothing.
    expect(draw("verified", false)).not.toContain("aria-describedby");
    // The app's words, read from its sheet.
    const dart = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/widgets/profile/profile_sheets.dart"), "utf8");
    expect(RENAME_UNVERIFIES).toBe(/const String kRenameUnverifies =\s*'([^']*)';/.exec(dart)?.[1]);
  });

  it("a rename of a verified account reads the page again once saved, so the standing it draws is the server's; any other save reads nothing", () => {
    expect(save).toMatch(/if \(result\.ok\) \{\n\s+setSaved\(true\);\n\s+setPhoto\(\(cur\) => photoAfterSave\(sent, cur\)\);\n(\s+\/\/[^\n]*\n)+\s+if \(warnRename && name\.trim\(\) !== user\.name\.trim\(\)\) router\.refresh\(\);\n/);
    expect(editor).toContain('const warnRename = renameUnverifies && user.verificationStatus === "verified";');
    expect(save.match(/router\.refresh\(\)/g)).toHaveLength(1);
  });

  it("photoAfterSave: kept after the save that sent it; a pick or «إزالة» that landed meanwhile is the next save's", async () => {
    const { photoAfterSave } = await import("@/components/me/profileEngine");
    const sent = { kind: "uploaded" as const, upload: "u-1" };
    expect(photoAfterSave(sent, sent)).toEqual({ kind: "kept" });
    const kept = { kind: "kept" as const };
    expect(photoAfterSave(kept, kept)).toEqual({ kind: "kept" });
    // A pick that landed while the save was in flight: a new value, even with the same upload's shape.
    const picked = { kind: "uploaded" as const, upload: "u-2" };
    expect(photoAfterSave(kept, picked)).toBe(picked);
    expect(photoAfterSave(sent, { kind: "uploaded", upload: "u-1" })).toEqual({ kind: "uploaded", upload: "u-1" });
    const removed = { kind: "removed" as const };
    expect(photoAfterSave(sent, removed)).toBe(removed);
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a save or a pick fetches, so /me/profile there downloads none of it", () => {
    const { files, packages } = staticReach(SRC, ["components/me/ProfileEditor.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: what the build adds is the chooser's api side, and the walk follows it down the API engine to the uploads.
    expect(apiSide("components/me/profileChoice.ts")).toEqual(["./apiProfileEngine"]);
    expect(files).toEqual(expect.arrayContaining([
      "components/me/apiProfileEngine.ts", "components/me/profileChoice.ts", "lib/api/uploads.ts", "lib/imageAccept.ts", "lib/photoLadder.ts",
    ]));
    expect(files).not.toContain("components/me/firebaseProfileEngine.ts");
    // With the page alone, in either build, none either: Firebase's engine comes through the chooser.
    expect([...staticReach(SRC, ["components/me/ProfileEditor.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    // The walk sees Firebase where it is: Firebase's engine, and the upload it loads when a photo is picked.
    expect([...staticReach(SRC, ["components/me/firebaseProfileEngine.ts"]).packages.keys()]).toEqual(expect.arrayContaining(["firebase/firestore", "firebase/storage"]));
  });
});

describe("the profile page", () => {
  const page = webapp("src/app/me/profile/page.tsx");
  const firebase = page.slice(page.indexOf("async function firebaseProfile()"), page.indexOf("async function apiProfile()"));

  // The new backend's branch, the choice between the two, and the redirect are run below; this branch is read.
  it("Firebase's branch reads what the page read before, except the نفاذ gate: the banner it was for is the hub's", () => {
    for (const kept of ["await currentPhone()", 'adminDb().collection("users").doc(phone).get()', 'return "no-account";']) {
      expect(firebase, kept).toContain(kept);
    }
    expect(firebase).not.toContain('adminDb().doc("config/nafath")');
    expect(firebase).not.toMatch(/\b(badgeFrom|gateFrom)\(/);
  });

  // The app draws its نفاذ banner once, on «حسابي» (profile_page.dart's `build`); «ملفي الشخصي» is built below the
  // file's «ملفي الشخصي / الإعدادات» rule (`_openMyProfile`: the profile group and a contractor's work group) and draws
  // none. The site's «ملفي» is that page, so it draws none either; «حسابي» (app/me/page.tsx) keeps the one.
  it("draws no نفاذ banner, as the app's «ملفي الشخصي» draws none: the app's one is on «حسابي»", () => {
    const dart = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages/profile_page.dart"), "utf8");
    const rule = dart.indexOf("// ------------------------------------------------------ ملفي الشخصي / الإعدادات");
    expect(rule).toBeGreaterThan(0);
    expect(dart.match(/\bNafath\w*\(/g)).toEqual(["NafathBannerLoader("]);
    expect(dart.indexOf("NafathBannerLoader(")).toBeLessThan(rule);
    // CONTROL: «ملفي الشخصي» is built below the rule, so «below» is where a banner on it would be.
    expect(dart.indexOf("void _openMyProfile()")).toBeGreaterThan(rule);
    expect(page).not.toMatch(/<NafathBanner\b|from "@\/components\/me\/NafathNotice"|from "@\/lib\/nafath"/);
    expect(webapp("src/app/me/page.tsx").match(/<NafathBanner\b/g)).toHaveLength(1);
  });
});

describe("the profile page, run on the new backend", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  /** The first element of this component in what the page returned, unrendered: the props it is handed. */
  function find(node: unknown, type: unknown): El | null {
    if (Array.isArray(node)) return node.reduce<El | null>((hit, n) => hit ?? find(n, type), null);
    if (!node || typeof node !== "object" || !("props" in node)) return null;
    const el = node as El;
    return el.type === type ? el : find(el.props.children, type);
  }
  // Every field of the account's view, those the editor is not handed marked, so a field that crosses unasked shows.
  const ME: MeView = {
    id: "acc-1", phone: "+966590008006", name: "حساب تجربة", slug: "MARKER-slug", role: "contractor",
    city: { id: 11, name: "جدة" }, regionId: 2, imageUrl: "https://img.example/a.jpg", aboutMe: "نبذة", locale: "ar",
    verificationStatus: "verified", verifiedAt: null, nafathVerified: false, falVerified: false, emailVerified: false,
    isModerator: false, createdAt: "2026-10-22T00:00:00.000Z",
    contractor: {
      isAvailable: false, hourlyRateMinor: 15000, hourlyRateText: "150 ريال", contactPhone: "MARKER-contact",
      contactPhoneProved: false, whatsappPhone: "MARKER-whatsapp", whatsappPhoneProved: false, website: "MARKER-site",
      teamSize: 3, foundedYear: 2001, travelRadiusKm: 50, minProjectValue: 1, maxProjectValue: 2,
      servicesFreetext: ["MARKER-freetext"], ratingCount: 4, ratingAvg: 4.5,
      trades: [{ id: 3, label: "سباكة", primary: true }, { id: 4, label: "كهرباء", primary: false }],
    },
    // S-R's rating card (core/src/ratings.ts): numbers only, so no marker can ride on them; the editor is not handed them.
    ratings: { overall: { count: 3, avg: 4.3 }, project: { count: 2, avg: 4.5 }, property: { count: 1, avg: 4 }, good: { count: 0, avg: null } },
  };
  async function run(me: MeView | null, gate = { requiredForPublishers: true }) {
    server.mode = "api";
    server.me = me && { me, gate };
    server.asked.length = 0;
    const { default: ProfilePage } = await import("@/app/me/profile/page");
    return ProfilePage();
  }

  it("a contractor: the editor is handed the account's fields and no other, with no نفاذ banner and no prompt; Firebase is never asked", async () => {
    const { ProfileEditor } = await import("@/components/me/ProfileEditor");
    const { NafathBanner } = await import("@/components/me/NafathNotice");
    const { NafathPrompt } = await import("@/components/me/nafath/NafathPrompt");
    const page = await run(ME);
    expect(find(page, ProfileEditor)?.props.initial).toStrictEqual({
      phone: "+966590008006", name: "حساب تجربة", location: "جدة", aboutMe: "نبذة", imageUrl: "https://img.example/a.jpg",
      wasCustomer: false, hourlyRate: "150 ريال", isAvailable: false, services: ["سباكة", "كهرباء"], verificationStatus: "verified",
    });
    expect(find(page, ProfileEditor)?.props.renameUnverifies).toBe(true);
    expect(JSON.stringify(find(page, ProfileEditor)?.props)).not.toContain("MARKER");
    // The banner is «حسابي»'s, as the app's (above), even for an account without the badge under a gate that asks for it;
    // the introduction is the home's (C8's components/me/nafath/NafathPrompt, as the app asks on its home).
    expect(find(page, NafathBanner) ?? null).toBeNull();
    expect(find(page, NafathPrompt) ?? null).toBeNull();
    // CONTROL: the walk finds what the page draws.
    expect(find(page, ProfileEditor)).not.toBeNull();
    expect(server.asked).toEqual(["currentMe"]);
  });

  it("a customer has no contractor part, so the editor shows none of a contractor's fields; an account with no city has no place", async () => {
    const { ProfileEditor } = await import("@/components/me/ProfileEditor");
    const page = await run({ ...ME, role: "customer", city: null, contractor: null });
    expect(find(page, ProfileEditor)?.props.initial).toStrictEqual({
      phone: "+966590008006", name: "حساب تجربة", location: "", aboutMe: "نبذة", imageUrl: "https://img.example/a.jpg",
      wasCustomer: true, hourlyRate: "", isAvailable: true, services: [], verificationStatus: "verified",
    });
  });

  it("no account read (no sign-in, an ended one, no row): to /login, and back to the profile after; Firebase is never asked", async () => {
    await expect(run(null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fprofile");
    expect(server.asked).toEqual(["currentMe", "redirect /login?next=%2Fme%2Fprofile"]);
  });

  it("a Firebase build asks Firebase's sign-in and never currentMe", async () => {
    server.mode = "firebase";
    server.asked.length = 0;
    const { default: ProfilePage } = await import("@/app/me/profile/page");
    await expect(ProfilePage()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fprofile");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fprofile"]);
  });
});
