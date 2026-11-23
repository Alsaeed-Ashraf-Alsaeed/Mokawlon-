// منصة مقاولون — the project composer (/me/requests/new) on the new backend (W-2k): the new backend's engine (the draft as
// the app's API build makes it, its photos through the store, its warning from the customer's own projects, its
// refusals in the app's project form's words), Firebase's writes moved out of the form word for word, the choice between
// them, the form asking only its engine, the page's two branches, and what a build for the new backend downloads with
// the form.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";
import type { RequestFields } from "@/components/me/requestEngine";

// Firebase's engine writes the document and reads the newest ten; it is tested against these stand-ins.
const store = vi.hoisted(() => ({
  writes: [] as Array<{ path: string; data: Record<string, unknown>; options: unknown }>,
  fail: null as null | Error,
  recent: [] as Array<{ id: string; data: Record<string, unknown> }>,
  applicants: [] as string[],
  reads: [] as string[],
  notified: [] as unknown[][],
  uploaded: [] as unknown[],
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (parent: { path: string }, id: string) => ({ path: `${parent.path}/${id}` }),
  query: (ref: { path: string }) => ref,
  orderBy: () => null,
  limit: () => null,
  getDocs: async (ref: { path: string }) => {
    store.reads.push(ref.path);
    const rows = ref.path.endsWith("/applications") ? store.applicants.map((id) => ({ id, data: {} })) : store.recent;
    return { docs: rows.map((r) => ({ id: r.id, data: () => r.data })) };
  },
  setDoc: async (ref: { path: string }, data: Record<string, unknown>, options: unknown) => {
    if (store.fail) throw store.fail;
    store.writes.push({ path: ref.path, data, options });
  },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/notifications/send", () => ({ notifyMany: async (...a: unknown[]) => { store.notified.push(a); } }));
vi.mock("@/lib/uploadImage", () => ({
  uploadPublicImage: async (file: unknown) => (store.uploaded.push(file), { url: "https://firebasestorage.googleapis.com/b/p.jpg", path: "p" }),
}));
// The new backend's photo pipeline, stood in (W-2d's, tested there).
const pipe = vi.hoisted(() => ({ ladder: null as unknown, upload: null as unknown, sent: [] as unknown[] }));
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => pipe.ladder }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async (p: unknown) => (pipe.sent.push(p), pipe.upload) }));
// What «اطلب هذا» hands the form, as its page's reader would read it (the reader itself: requestStart.test.ts).
const started = vi.hoisted(() => ({ asked: [] as unknown[] }));
const START = { details: null, services: ["سباك"], inspiration: ["https://files.example/i.webp"], source: "أعمال سالم" };
vi.mock("@/lib/data/requestStart", () => ({ requestStartFor: async (from: unknown) => (started.asked.push(from), START) }));
// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", me: null as unknown, asked: [] as string[] }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({ currentMe: async () => (server.asked.push("currentMe"), server.me) }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { server.asked.push("adminDb"); throw new Error("no Admin SDK here"); } }));
vi.mock("@/components/me/RequestForm", () => ({ RequestForm: function RequestForm() { return null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The functions whose import()s run only when asked: the composer's fetch of its engine, the picker's of Firebase's upload. */
const ON_DEMAND: Record<string, string[]> = {
  "components/me/requestChoice.ts": ["loadRequestEngine"],
  "components/ImagePicker.tsx": ["uploadToFirebase"],
};

/** The catalogues as GET /places and GET /trades answer them. */
const PLACES = { regions: [{ id: 1, name: "منطقة الرياض" }], cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }, { id: 11, name: "جدة", regionId: 2, isRegion: false }], districts: [] };
const TRADES = { items: [{ id: 3, label: "سباك" }, { id: 4, label: "كهربائي" }, { id: 7, label: "نقل عفش" }, { id: 8, label: "دهان" }, { id: 9, label: "نجار" }, { id: 12, label: "بلاط" }] };

type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call with its body. */
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const CATALOGUES: Record<string, Answer> = { "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [200, TRADES] };

const photo = (n: number) => ({ url: `https://files.mokawlon.com/public/images/r${n}.webp`, uploadId: `u-${n}` });
/** A bathroom's renovation, as the form holds it: a trade spelt with the app's leading space, untrimmed details. */
const FIELDS: RequestFields = {
  typeKey: "bathroom", scope: "labourOnly", specs: { bathrooms: 2 }, city: "الرياض", locationUrl: " https://maps.app.goo.gl/r ",
  lat: null, lng: null, budgetMin: "5000", budgetMax: "15000", services: ["سباك", " نقل عفش"], isUrgent: true,
  details: "  ترميم حمامين في شقة مسكونة مع تغيير السباكة  ", photos: [photo(1), photo(2)],
};
/** D3's body for FIELDS, written out. */
const BODY = {
  details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", cityId: 10, districtId: null, lat: null, lng: null,
  locationUrl: "https://maps.app.goo.gl/r", projectTypeKey: "bathroom", contractScope: "labourOnly", budgetMin: 5000,
  budgetMax: 15000, isUrgent: true, specs: { bathrooms: 2 }, tradeIds: [3, 7], siteUploadIds: ["u-1", "u-2"],
  inspirationUploadIds: [],
};

beforeEach(async () => {
  store.writes.length = 0; store.fail = null; store.recent = []; store.applicants = []; store.reads.length = 0;
  store.notified.length = 0; store.uploaded.length = 0; pipe.sent.length = 0; server.asked.length = 0;
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
  (await import("@/lib/api/catalogues")).forgetCatalogues();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the new backend's draft, as the app's API build makes it", () => {
  it("every field of D3's body: the city and the trades by the catalogue's ids, a trade trimmed, the photos' uploads", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    expect(await requestBody(FIELDS)).toEqual({ ok: true, body: BODY });
  });

  it("names exactly the keys the API's DRAFT_BODY takes for a new project: all but the edit's two photo lists", () => {
    const routes = repo("backend/api/src/request-routes.ts");
    const start = routes.indexOf("const DRAFT_BODY = {");
    const block = routes.slice(routes.indexOf("properties: {", start), routes.indexOf("\n  } as const;", start));
    const keys = [...block.matchAll(/^ {6}(\w+): /gm)].map((m) => m[1]);
    // CONTROL: the reading found the schema's seventeen.
    expect(keys).toHaveLength(17);
    expect(Object.keys(BODY).sort()).toEqual(keys.filter((k) => k !== "sitePhotos" && k !== "inspirationPhotos").sort());
  });

  it("no type or scope is none, no budget is 0, a link no maps host is empty; five trades and six photos at most", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    const drafted = await requestBody({ ...FIELDS, typeKey: "", scope: " ", budgetMin: "abc", budgetMax: "abc", locationUrl: "https://evil.example/maps",
      services: ["سباك", "كهربائي", "دهان", "نجار", "بلاط", "نقل عفش"], photos: Array.from({ length: 8 }, (_, i) => photo(i + 1)) });
    expect(drafted.ok && drafted.body).toMatchObject({ projectTypeKey: null, contractScope: null, budgetMin: 0, budgetMax: 0, locationUrl: "",
      tradeIds: [3, 4, 8, 9, 12], siteUploadIds: ["u-1", "u-2", "u-3", "u-4", "u-5", "u-6"] });
  });

  it("refused before a byte is sent: a photo with no upload, a trade or a city the catalogue does not know", async () => {
    const calls = api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    expect(await requestBody({ ...FIELDS, photos: [photo(1), { url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null }] }))
      .toEqual({ ok: false, message: "إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى" });
    expect(await requestBody({ ...FIELDS, services: ["سباك", "خدمة لا توجد"] }))
      .toEqual({ ok: false, message: "إحدى الخدمات غير معروفة في القائمة — اخترها من جديد" });
    expect(await requestBody({ ...FIELDS, city: "مدينة لا توجد" })).toEqual({ ok: false, message: "المدينة غير معروفة، اختر مدينة من القائمة" });
    expect(calls.filter((c) => c.call.startsWith("POST"))).toEqual([]);
  });

  it("the reference photos the form holds go by their uploads at a create (3947bb6e), by upload or address at an edit", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    const refs = [{ url: "https://s/i1.webp", uploadId: "u-i1" }, { url: "https://s/i2.webp", uploadId: "u-i2" }];
    expect(await requestBody({ ...FIELDS, inspiration: refs })).toEqual({ ok: true, body: { ...BODY, inspirationUploadIds: ["u-i1", "u-i2"] } });
    // One held by its address alone (its copy failed) never reaches D3: the same refusal as a site photo's.
    const unsent = await requestBody({ ...FIELDS, photos: [{ url: "https://s/x.webp", uploadId: null }] });
    expect(unsent.ok).toBe(false);
    expect(await requestBody({ ...FIELDS, inspiration: [refs[0], { url: "https://s/x.webp", uploadId: null }] })).toEqual(unsent);
    const kept = { districtId: null, lat: null, lng: null, inspiration: [{ url: "https://s/old.webp", uploadId: null }] };
    const edit = await requestBody({ ...FIELDS, inspiration: [kept.inspiration[0], refs[1]] }, kept);
    expect(edit.ok && edit.body.inspirationPhotos).toEqual([{ keep: "https://s/old.webp" }, { uploadId: "u-i2" }]);
    const untouched = await requestBody(FIELDS, kept);
    expect(untouched.ok && untouched.body.inspirationPhotos).toEqual([{ keep: "https://s/old.webp" }]);
  });

  it("a catalogue that cannot be read: the network's sentence for the trades, the fetch's own for the places", async () => {
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    api({ "GET /api/v1/trades": "throws", "GET /api/v1/places": [200, PLACES] });
    expect(await requestBody(FIELDS)).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    api({ "GET /api/v1/trades": [200, TRADES], "GET /api/v1/places": [503, { error: { code: "unavailable" } }] });
    expect(await requestBody(FIELDS)).toEqual({ ok: false, message: "الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا" });
  });
});

describe("a refusal, as the app's project form reads it", () => {
  it("by its reason, else its code, in the app's words; anything else the form's own line, which is the app's", async () => {
    const { requestMessage, SAVE_FAILED } = await import("@/components/me/apiRequestEngine");
    expect(requestMessage({ code: "duplicate_request" })).toBe("لديك مشروع بنفس التفاصيل والخدمات نُشر خلال الأربع والعشرين ساعة الماضية");
    expect(requestMessage({ code: "conflict", reason: "unknown_project_type" })).toBe("نوع المشروع غير معروف — اختره من القائمة من جديد");
    expect(requestMessage({ code: "conflict", reason: "unknown_scope" })).toBe("نطاق التعاقد غير معروف — اختره من القائمة من جديد");
    expect(requestMessage({ code: "budget_backwards" })).toBe("الحد الأعلى للميزانية أقل من الحد الأدنى");
    expect(requestMessage({ code: "conflict", reason: "a_reason_nobody_named" })).toBe(SAVE_FAILED);
    const page = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    // Through the app's shared table (R22-P45-3): kApiMessages by the code, else the form's own line.
    expect(page).toContain(`writeFailureText(code, otherwise: '${SAVE_FAILED}');`);
    expect(repo("mobile-app/lib/data/api/api_messages.dart")).toMatch(
      /String writeFailureText\(String\? error, \{required String otherwise\}\) =>\s+kApiMessages\[error\] \?\? otherwise;/,
    );
    // A refusal that names a field is drawn on it (problemsFromApi, the app's 0e727bc7); the line only when it names none.
    expect(page).toContain("_refused(e is ApiException ? e : null, e is ApiException ? (e.reason ?? e.code) : null);");
    expect(page).toContain("_error = named.isEmpty ? _failureText(token) : null;");
  });
});

describe("the new backend's engine", () => {
  it("publishes to D3 with the draft, and reads a refusal as the app's form does", async () => {
    const calls = api({ ...CATALOGUES, "POST /api/v1/requests": [200, { id: "r-1", slug: "r1", status: "pending" }] });
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    expect(await apiRequestEngine.publish(FIELDS, null)).toEqual({ ok: true });
    expect(calls.filter((c) => c.call.startsWith("POST"))).toEqual([{ call: "POST /api/v1/requests", body: BODY }]);
    api({ ...CATALOGUES, "POST /api/v1/requests": [409, { error: { code: "duplicate_request" } }] });
    // The refusal travels with its line, so the form can put a problem the server names on its field (0e727bc7).
    expect(await apiRequestEngine.publish(FIELDS, null)).toEqual({
      ok: false, message: "لديك مشروع بنفس التفاصيل والخدمات نُشر خلال الأربع والعشرين ساعة الماضية",
      refusal: { status: 409, error: { code: "duplicate_request" } },
    });
  });

  it("the warning: an open project of the customer's ten newest with the same words; a pending one, or no answer, is none", async () => {
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const words = "ترميم حمامين  في شقة مسكونة مع تغيير السباكة";
    const calls = api({ "GET /api/v1/me/requests?limit=10": [200, { items: [{ status: "open", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة" }] }] });
    expect(await apiRequestEngine.similarOpen(words, null)).toBe(true);
    expect(calls).toEqual([{ call: "GET /api/v1/me/requests?limit=10" }]);
    api({ "GET /api/v1/me/requests?limit=10": [200, { items: [{ status: "pending", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة" }] }] });
    expect(await apiRequestEngine.similarOpen(words, null)).toBe(false);
    api({ "GET /api/v1/me/requests?limit=10": "throws" });
    expect(await apiRequestEngine.similarOpen(words, null)).toBe(false);
  });

  it("an edit opened with nothing carried back is none this build read, and sends nothing (the edit itself: requestEdit.test.ts)", async () => {
    const calls = api(CATALOGUES);
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    expect(await apiRequestEngine.save({ date: "x" } as never, FIELDS, null)).toEqual({ ok: false, message: "العنصر غير موجود" });
    expect(calls).toEqual([]);
  });

  it("a photo: re-encoded, put to the store, its address and its upload; a refusal thrown in the app's words", async () => {
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { uploadFailureLine } = await import("@/lib/uploadRefused");
    const file = { name: "a.jpg" } as unknown as File;
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } };
    pipe.upload = { ok: true, status: 200, data: { id: "u-9", url: "https://files.mokawlon.com/public/images/u9.webp" } };
    expect(await apiRequestEngine.upload(file)).toEqual({ url: "https://files.mokawlon.com/public/images/u9.webp", uploadId: "u-9" });
    expect(pipe.sent).toEqual([{ contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } }]);
    pipe.ladder = { ok: false, code: "upload_too_large" };
    expect(uploadFailureLine(await apiRequestEngine.upload(file).catch((e: unknown) => e))).toBe("حجم الملف أكبر من المسموح");
    // A photo U2 did not find is told as a photo, never as the form's line (W-2i's F2, for this path too).
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL" };
    pipe.upload = { ok: false, status: 409, error: { code: "conflict", reason: "nothing_uploaded" } };
    expect(uploadFailureLine(await apiRequestEngine.upload(file).catch((e: unknown) => e))).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    pipe.upload = { ok: false, status: 409, error: { code: "conflict", reason: "a_reason_nobody_named" } };
    expect(uploadFailureLine(await apiRequestEngine.upload(file).catch((e: unknown) => e))).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
  });
});

describe("Firebase's engine is the form's writes, moved", () => {
  const owner = { phone: "+966590008020", name: "عميل تجربة", imageUrl: "" };

  it("a new project: born pending, merged under the customer's askedServices at a fresh stamp", async () => {
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    expect(await firebaseRequestEngine.publish(FIELDS, owner)).toEqual({ ok: true });
    expect(store.writes).toHaveLength(1);
    const [w] = store.writes;
    expect(w.path).toMatch(/^users\/\+966590008020\/askedServices\/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/);
    expect(w.options).toEqual({ merge: true });
    expect(w.data).toEqual({
      customerName: "عميل تجربة", customerImageUrl: "", customerPhone: "+966590008020",
      serviceDetails: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", date: w.path.split("/").at(-1), location: "الرياض",
      isOpen: false, status: "pending", reviewNote: "", completedAt: "", applicationsCount: 0, views: 0,
      services: ["سباك", " نقل عفش"], budgetMin: 5000, budgetMax: 15000, images: [photo(1).url, photo(2).url],
      inspirationImages: [], isUrgent: true, locationUrl: "https://maps.app.goo.gl/r", projectType: "bathroom",
      contractScope: "labourOnly", specs: { bathrooms: 2 },
    });
    expect(store.notified).toEqual([]);
  });

  it("an edit: its own stamp; one on the board keeps its status and its note, one awaiting review goes back; its applicants told", async () => {
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    const open = { date: "2026-10-01 09:00:00.000000", status: "open", completedAt: "", applicationsCount: 2, views: 9, inspirationImages: ["i.jpg"] } as never;
    store.applicants = ["+966590008019"];
    expect(await firebaseRequestEngine.save(open, FIELDS, owner)).toEqual({ ok: true });
    expect(store.writes[0].path).toBe("users/+966590008020/askedServices/2026-10-01 09:00:00.000000");
    expect(store.writes[0].data).toMatchObject({ isOpen: true, status: "open", applicationsCount: 2, views: 9, inspirationImages: ["i.jpg"] });
    expect("reviewNote" in store.writes[0].data).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(store.reads).toContain("users/+966590008020/askedServices/2026-10-01 09:00:00.000000/applications");
    expect(store.notified).toHaveLength(1);
    expect(store.notified[0][0]).toEqual(["+966590008019"]);
    const rejected = { date: "2026-10-02 09:00:00.000000", status: "rejected", completedAt: "", applicationsCount: 0, views: 0, inspirationImages: [] } as never;
    expect(await firebaseRequestEngine.save(rejected, FIELDS, owner)).toEqual({ ok: true });
    expect(store.writes[1].data).toMatchObject({ status: "pending", isOpen: false, reviewNote: "" });
  });

  it("a write the rules refuse, any other failure, and no snapshot: the form's lines", async () => {
    const { firebaseRequestEngine, NOT_YOURS, SAVE_FAILED } = await import("@/components/me/firebaseRequestEngine");
    expect(NOT_YOURS).toBe("لا تملك صلاحية حفظ هذا الطلب.");
    expect(SAVE_FAILED).toBe("تعذّر الحفظ، حاول مرة أخرى.");
    store.fail = new Error("Missing or insufficient permissions.");
    expect(await firebaseRequestEngine.publish(FIELDS, owner)).toEqual({ ok: false, message: NOT_YOURS });
    store.fail = new Error("unavailable");
    expect(await firebaseRequestEngine.publish(FIELDS, owner)).toEqual({ ok: false, message: SAVE_FAILED });
    store.fail = null;
    expect(await firebaseRequestEngine.publish(FIELDS, null)).toEqual({ ok: false, message: SAVE_FAILED });
    expect(store.writes).toEqual([]);
  });

  it("the warning reads the customer's ten newest documents: an open one with the same words", async () => {
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    store.recent = [{ id: "a", data: { status: "open", isOpen: true, serviceDetails: "ترميم حمامين في شقة مسكونة مع تغيير السباكة" } }];
    expect(await firebaseRequestEngine.similarOpen(FIELDS.details, owner)).toBe(true);
    expect(store.reads).toEqual(["users/+966590008020/askedServices"]);
    store.recent = [{ id: "a", data: { status: "completed", isOpen: false, serviceDetails: "ترميم حمامين في شقة مسكونة مع تغيير السباكة" } }];
    expect(await firebaseRequestEngine.similarOpen(FIELDS.details, owner)).toBe(false);
  });

  it("a photo goes up through Firebase's uploader, with no upload behind it", async () => {
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    const file = { name: "a.jpg" } as unknown as File;
    expect(await firebaseRequestEngine.upload(file)).toEqual({ url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null });
    expect(store.uploaded).toEqual([file]);
  });
});

describe("the composer's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadRequestEngine } = await import("@/components/me/requestChoice");
      const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
      const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
      expect(await loadRequestEngine(), String(built)).toBe(want === "api" ? apiRequestEngine : firebaseRequestEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/requestChoice.ts");
    const both = ["./apiRequestEngine", "./firebaseRequestEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/requestChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the form", () => {
  const form = read("components/me/RequestForm.tsx");

  it("asks only its engine: a photo through it and its upload kept, in the draft too; the warning and the save through it", () => {
    expect(form).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|notifyMany|setDoc|getDocs/);
    expect(form).toMatch(/const \[uploads, setUploads\] = useState<Record<string, string>>\(\(\) => \(\{\s+\.\.\.Object\.fromEntries\(\(kept\?\.inspiration \?\? \[\]\)\.flatMap\(\(p\) => \(p\.uploadId \? \[\[p\.url, p\.uploadId\]\] : \[\]\)\)\),\s+\.\.\.existingUploads,/);
    expect(form).toMatch(/const engine = await loadRequestEngine\(\);\s+const sent = await engine\.upload\(file\);\s+const id = sent\.uploadId;\s+if \(id\) setUploads\(\(u\) => \(\{ \.\.\.u, \[sent\.url\]: id \}\)\);/);
    expect(form).toMatch(/imageUploads: Object\.fromEntries\(\s+Object\.entries\(uploads\)\.filter\(\(\[url\]\) => images\.includes\(url\) \|\| inspiration\.includes\(url\)\),/);
    expect(form).toMatch(/if \(typeof id === "string" && id\) fromDraft\[url\] = id;\s+\}\s+setUploads\(\(u\) => \(\{ \.\.\.u, \.\.\.fromDraft \}\)\);/);
    expect(form).toContain("if (!existing && (await engine.similarOpen(details, owner)) && !window.confirm(");
    expect(form).toContain("const held = (url: string): HeldPhoto => ({ url, uploadId: uploads[url] ?? null });");
    expect(form).toContain("details, photos: sitePhotos, inspiration: references,");
    expect(form).toContain("const done = existing ? await engine.save(existing, fields, owner, kept) : await engine.publish(fields, owner);");
    // A refusal: each problem the server named on its field, kept until that field changes; else the engine's line.
    expect(form).toMatch(/if \(!done\.ok\) \{[^}]*const named = done\.refusal \? problemsFromApi\(done\.refusal\) : \[\];\s+setServerProblems\(named\.map\(\(p\) => \(\{ problem: p, snapshot: snapshotOf\(p\) \}\)\)\);\s+setError\(named\.length > 0 \? "" : done\.message\);/);
    // The draft goes, a new project says the app's toast and so does an edit, in the app's line for it (sendWords.test.ts,
    // requestRejectedEdit.test.ts), and the page moves on.
    // An edit made a NEW project (0511): the page opens the id D4 answered, `/me/requests/<id>`, where a new project goes to the list.
    expect(form).toMatch(/return;\s+\}\s+clearRequestDraft\(phone\);(?:\s*\/\/[^\n]*)*\s+if \(!existing\) toast\(SENT_TOAST\.request\);\s+else toast\(done\.recovered \? REPLACE_SENT_LINE : saidAfter\);(?:\s*\/\/[^\n]*)*\s+router\.push\(existing && done\.id \? `\/me\/requests\/\$\{encodeURIComponent\(done\.id\)\}` : engine\.landing\);/);
    expect(form).toContain("upload={pickPhoto}");
  });

  it("draws no pasted maps link and refuses none, as the app's form since 00a0fd7f: a link it opened with is kept, sent cleaned", async () => {
    // The owner, 10 Nov 2026: "google map link remove it". The pin is the location.
    expect(form).not.toMatch(/linkProblems|PIN\.linkLabel|PIN\.linkHint|type="url"|setLocationUrl\(e\.target/);
    expect(form).not.toContain("رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل");
    // Kept, not shown and not wiped: what an edit or an old draft carries travels on, through the engine's own gate.
    expect(form).toContain('const [locationUrl, setLocationUrl] = useState(existingLink ?? existing?.locationUrl ?? "");');
    expect(form).toContain('setLocationUrl(str("locationUrl"));');
    expect(form).toContain("city, locationUrl, lat, lng, budgetMin, budgetMax, services, isUrgent,");
    const page = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    expect(page).not.toMatch(/_locationUrl\.text\.trim\(\)[\s\S]{0,120}mapsUrlOrEmpty/);
    expect(page).not.toContain("رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل");
    const { mapsUrlOrEmpty } = await import("@/lib/api/mapsUrl");
    expect(mapsUrlOrEmpty("https://www.google.com/search?q=x")).toBe("");
    expect(mapsUrlOrEmpty("https://maps.app.goo.gl/r")).toBe("https://maps.app.goo.gl/r");
  });

  it("«تجاهل» starts the form again as it opens with no draft, and deletes the draft, as the app's _discardDraft (ad0b149d)", () => {
    const button = form.match(/<button[^>]*onClick=\{(\w+)\}[^>]*>\s*تجاهل\s*<\/button>/);
    expect(button?.[1]).toBe("startOver");
    const body = form.match(/function startOver\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? "";
    for (const reset of [
      "setDraftRestored(false);", 'setError("");', "setTried(false);", "setServerProblems([]);", 'setFamily("build");',
      'setTypeKey("");', 'setScope("");', "setSpecs({});", "setCity(openingCity);", 'setLocationUrl("");', "setLat(null);",
      "setLng(null);", 'setBudgetMin("");', 'setBudgetMax("");', "setServices((start?.services ?? []).slice(0, MAX_TRADES));",
      "setIsUrgent(false);", 'setDetails(start?.details ?? "");', "setImages([]);",
      "setInspiration((start?.inspiration ?? []).slice(0, MAX_REQUEST_IMAGES));", "setUploads({});",
      "setUncopied(new Set());", "clearRequestDraft(phone);",
    ]) expect(body, reset).toContain(reset);
    // What it starts again on is what a new form opens with.
    expect(form).toContain("const [city, setCity] = useState(existing?.location ?? openingCity);");
    expect(form).toContain('const openingCity = homeCity && isPlace(homeCity) ? homeCity : "";');
    expect(form).toContain(": (start?.services ?? []).slice(0, MAX_TRADES),");
    expect(form).toContain('const [details, setDetails] = useState(existing?.serviceDetails ?? start?.details ?? "");');
    expect(form).toContain('if (isPlace(str("city"))) setCity(str("city"));');
    const dart = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    const discard = dart.match(/void _discardDraft\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? "";
    for (const said of [
      "_draftRestored = false;", "_serverProblems.clear();", "_family = ProjectFamily.build;", "_typeKey = null;",
      "_scope = null;", "_specs.clear();", "_city = AllCities.isPlace(widget.user.location) ? widget.user.location : '';",
      "_locationUrl.text = '';", "..lat = null", "..lng = null", "_services = <String>[...widget.initialServices.take(_Limits.trades)];",
      "_isUrgent = false;", "_details.text = widget.initialDetails ?? '';", "_images = PickedPhoto.paired(null, null);",
      "_inspiration = PickedPhoto.paired(widget.initialInspiration, null);", "_step = 0;", "_clearDraft();",
    ]) expect(discard, said).toContain(said);
    expect(dart).toContain("_city = existing?.location ?? widget.user.location;");
    expect(dart).toContain("if (AllCities.isPlace(city)) _city = city;");
  });

  it("opens the customer's list in both builds once a project is saved (the new backend's since W-2n; the hub before, the review's note B)", async () => {
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    expect(firebaseRequestEngine.landing).toBe("/me/requests");
    expect(apiRequestEngine.landing).toBe("/me/requests");
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a photo or a save fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/RequestForm.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: the build follows the chooser's api side down to the API's client, and leaves Firebase's engine out.
    expect(files).toEqual(expect.arrayContaining(["components/me/apiRequestEngine.ts", "lib/api/requests.ts", "lib/api/catalogues.ts"]));
    expect(files).not.toContain("components/me/firebaseRequestEngine.ts");
    expect([...staticReach(SRC, ["components/me/RequestForm.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/me/firebaseRequestEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });
});

describe("the page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  async function run(mode: "api" | "firebase", me: unknown) {
    server.mode = mode;
    server.me = me;
    const { default: NewRequestPage } = await import("@/app/me/requests/new/page");
    return NewRequestPage();
  }

  it("on the new backend: the account as the visitor; the form with the visitor's number and no snapshot; Firebase never asked", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    const page = await run("api", { me: { phone: "+966590008020", contractor: null }, gate: { requiredForPublishers: false } });
    expect(all(page, RequestForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", owner: null, start: null, homeCity: null }]);
    expect(server.asked).toEqual(["currentMe"]);
    // The customer's own city, from the same read: a new project opens on it, as the app's form opens on user.location.
    const withCity = await run("api", { me: { phone: "+966590008020", contractor: null, city: { id: 1, name: "الرياض" } }, gate: { requiredForPublishers: false } });
    expect(all(withCity, RequestForm).map((e) => e.props.homeCity)).toEqual(["الرياض"]);
  });

  it("NOT-A-CUSTOMER (owner, 6 Nov; 0369): a contractor's account gets the sentence and the board, never the form", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    const { Empty } = await import("@/components/me/MeShell");
    const { NOT_A_CUSTOMER } = await import("@/lib/requestPoster");
    const page = await run("api", { me: { phone: "+966590008020", contractor: { isAvailable: true } }, gate: { requiredForPublishers: false } });
    expect(all(page, RequestForm)).toHaveLength(0);
    expect(all(page, Empty).map((e) => e.props.text)).toEqual([NOT_A_CUSTOMER]);
  });

  it("on the new backend nobody signed in goes to sign in; a Firebase build asks Firebase's sign-in and never the new backend", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Frequests%2Fnew");
    server.asked.length = 0;
    await expect(run("firebase", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Frequests%2Fnew");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Frequests%2Fnew"]);
  });

  it("reached from an idea or a book (the app's 3947bb6e): the form opens with what it hands over, read by its id alone", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    const { default: NewRequestPage } = await import("@/app/me/requests/new/page");
    const open = (q: Record<string, string | string[]>) => NewRequestPage({ searchParams: Promise.resolve(q) });
    server.mode = "api";
    server.me = { me: { phone: "+966590008020", contractor: null }, gate: { requiredForPublishers: false } };
    started.asked.length = 0;
    expect(all(await open({ idea: "p-1" }), RequestForm)[0].props.start).toEqual(START);
    expect(all(await open({ ideabook: "b-1" }), RequestForm)[0].props.start).toEqual(START);
    // A repeated parameter names nothing, and the reader is not asked at all without one.
    expect(all(await open({ idea: ["p-1", "p-2"] }), RequestForm)[0].props.start).toBeNull();
    expect(started.asked).toEqual([{ idea: "p-1", ideabook: undefined }, { idea: undefined, ideabook: "b-1" }]);
    // Nobody signed in: sign-in comes back to the same door; a Firebase build opens the form as ever.
    server.me = null;
    await expect(open({ idea: "p-1" })).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Frequests%2Fnew%3Fidea%3Dp-1");
    server.mode = "firebase";
    started.asked.length = 0;
    await expect(open({ ideabook: "b-1" })).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Frequests%2Fnew%3Fideabook%3Db-1");
    expect(started.asked).toEqual([]);
  });
});

// The project form's map (the parity sweep of 9 Nov): the app's project form has a pin under the city
// (request_form_page.dart's location step, drawn by location_picker.dart with its place field hidden), optional, the
// pasted link kept below it; the site's had the link alone, and sent only a pin an edit carried back unasked.
describe("the project form's pin, as the app's form takes it", () => {
  const SRC_DIR = join(__dirname, "..", "..");
  const APP = (p: string) => readFileSync(join(SRC_DIR, "..", "..", "mobile-app", p), "utf8");
  const FORM = () => readFileSync(join(SRC_DIR, "components/me/RequestForm.tsx"), "utf8");

  it("the app's words: the step's label and hint (the map's own lines are the picker's, held in locationPickerWords.test.ts); no link's label or hint", async () => {
    const { REQUEST_PIN_COPY } = await import("@/lib/models/requestPin");
    expect(REQUEST_PIN_COPY).toEqual({
      label: "موقع المشروع على الخريطة",
      hint: "اختياري — المسافة نصف التسعير",
      subject: "المشروع",
    });
    expect(APP("lib/ui/pages/request_form_page.dart")).toContain("subject: 'المشروع',");
    expect(APP("lib/ui/pages/request_form_page.dart")).toContain("_label('موقع المشروع على الخريطة', 'اختياري — المسافة نصف التسعير'),");
    expect(APP("lib/ui/pages/request_form_page.dart")).toContain("showPlaceField: false,");
    const picker = APP("lib/ui/widgets/properties/location_picker.dart");
    for (const said of ["'تم تحديد الموقع على الخريطة'", "'اضغط لوضع الدبوس، أو اختر من نتائج البحث أعلاه'"]) expect(picker).toContain(said);
    // The app's picker has no pasted-link box any more (owner, 10 Nov 2026: "google map link remove it"), and
    // neither has the site's form.
    for (const gone of ["'رابط الموقع من الخرائط'", "'اختياري — الصق رابطًا من خرائط قوقل أو آبل'"]) expect(picker).not.toContain(gone);
  });

  it("D3 takes the form's pin; a new project with none sends none", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    const pinned = await requestBody({ ...FIELDS, lat: 21.4858, lng: 39.1925 });
    expect(pinned.ok && [pinned.body.lat, pinned.body.lng]).toEqual([21.4858, 39.1925]);
    const none = await requestBody(FIELDS);
    expect(none.ok && [none.body.lat, none.body.lng]).toEqual([null, null]);
  });

  it("an edit sends the pin the form holds, moved, not the one it opened on", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    const kept = { districtId: 100, lat: 24.7, lng: 46.6, inspiration: [] };
    const moved = await requestBody({ ...FIELDS, lat: 24.71, lng: 46.68 }, kept);
    expect(moved.ok && [moved.body.lat, moved.body.lng, moved.body.districtId]).toEqual([24.71, 46.68, 100]);
    // Taken off with «إزالة»: none sent, though the project opened with one (D4 stores none for a null pair).
    const cleared = await requestBody({ ...FIELDS, lat: null, lng: null }, kept);
    expect(cleared.ok && [cleared.body.lat, cleared.body.lng]).toEqual([null, null]);
  });

  it("«إزالة» takes the pin off, as the app's pin row does: with a pin and a caller that clears; the map's pin leaves too", () => {
    const app = APP("lib/ui/widgets/properties/location_picker.dart");
    expect(app).toContain("child: Text('إزالة',");
    expect(app).toMatch(/widget\.value\.lat = null;\s*widget\.value\.lng = null;/);
    const src = readFileSync(join(SRC_DIR, "components/map/LocationPicker.tsx"), "utf8");
    expect(src).toMatch(/\{size !== "full" && hasPin && \([\s\S]{0,900}\{onClear && \(\s*<button type="button" disabled=\{disabled\} onClick=\{onClear\}[^>]*>\s*\{WORDS\.remove\}\s*<\/button>/);
    expect(src).toMatch(/if \(!insideKingdom\(lat, lng\)\) \{\s*mk\.remove\(\);\s*return;\s*\}\s*mk\.setLngLat/);
    const picker = FORM().match(/<LocationPicker[\s\S]*?\/>/)?.[0] ?? "";
    expect(picker).toMatch(/onClear=\{\(\) => \{\s*setLat\(null\);\s*setLng\(null\);\s*\}\}/);
    // The property form passes it too (23 Nov 2026, the maps batch): the app's pin row is one widget on both forms, and it is
    // what «إزالة الدبوس» does when the district picked above changes under a pin that no longer fits it.
    const property = readFileSync(join(SRC_DIR, "components/properties/PropertyForm.tsx"), "utf8").match(/<LocationPicker[\s\S]*?\n        \/>/)?.[0] ?? "";
    expect(property).toMatch(/onClear=\{\(\) => \{\s*setLat\(null\);\s*setLng\(null\);\s*\}\}/);
  });

  it("the form: the map under the city, its camera on the city, optional, the app's line; a pick sets the pin alone", () => {
    const form = FORM();
    expect(form).toContain("const [lat, setLat] = useState<number | null>(kept?.lat ?? null);");
    expect(form).toContain("const [lng, setLng] = useState<number | null>(kept?.lng ?? null);");
    expect(form).toMatch(/<p className="text-sm font-medium text-ink">\{PIN\.label\}<\/p>\s*<p className="mt-0\.5 text-sm text-ink-faint">\{PIN\.hint\}<\/p>/);
    const picker = form.match(/<LocationPicker[\s\S]*?\/>/)?.[0] ?? "";
    expect(picker).toContain("lat={lat}");
    expect(picker).toContain("lng={lng}");
    expect(picker).toContain("city={city}");
    // The picker's own lines are the app's one set on both forms: the project form passes none (it once passed the app's, over
    // the site's own for the property form).
    expect(picker).not.toContain("hint=");
    expect(picker).toContain("subject={PIN.subject}");
    expect(picker).not.toContain("required");
    // The city is the step's own field, as the app's picker's place field is hidden: a pick never sets it.
    expect(picker).toMatch(/onChange=\{\(picked\) => \{\s*setLat\(picked\.lat\);\s*setLng\(picked\.lng\);\s*\}\}/);
    // Sent with the rest, and kept in the draft.
    expect(form).toContain("city, locationUrl, lat, lng, budgetMin, budgetMax, services, isUrgent,");
    // The draft's own call, not the effect's dependencies, which name the same words.
    expect(form).toMatch(/writeRequestDraft\(phone, \{\s*typeKey, scope, specs, city, locationUrl, lat, lng,\n/);
    expect(form).toMatch(/if \(typeof d\.lat === "number" && typeof d\.lng === "number"\) \{\s*setLat\(d\.lat\);\s*setLng\(d\.lng\);/);
    expect(form).not.toContain("PIN.linkLabel");
  });

  it("the picker has one set of lines, the app's, for both forms: it takes no `hint` of a caller's, and none of the site's old lines is left", () => {
    const src = readFileSync(join(SRC_DIR, "components/map/LocationPicker.tsx"), "utf8");
    expect(src).not.toContain("hint?:");
    expect(src).not.toContain("hint?.");
    for (const old of ["تم تحديد الموقع — اسحب الدبوس", "اضغط على الخريطة لوضع الدبوس، أو ابحث بالاسم"]) expect(src).not.toContain(old);
    expect(readFileSync(join(SRC_DIR, "components/properties/PropertyForm.tsx"), "utf8")).not.toMatch(/<LocationPicker[^>]*hint=/);
  });
});
