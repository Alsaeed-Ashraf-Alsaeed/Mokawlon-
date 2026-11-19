// منصة مقاولون — the market composer (/me/goods/new) on the new backend (W-13a, and its edit, W-13b): the new backend's
// engine (the draft as the app's API build makes it, its photos through the store, its refusals in the app's form's
// words), Firebase's write moved out of the form word for word, the choice between them, the form asking only its
// engine, the page's branches — the seller's own listing read as its owner for an edit — and what a build for the new
// backend downloads with the form.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";
import type { ListingFields } from "@/components/me/listingEngine";

// Firebase's engine writes the document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({
  writes: [] as Array<{ op: string; path: string; data: Record<string, unknown> }>,
  fail: null as null | Error,
  notified: [] as unknown[][],
  uploaded: [] as unknown[],
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, name: string) => ({ collection: name }),
  doc: (...args: unknown[]) => (args.length === 1
    ? { id: "new-id", path: `${(args[0] as { collection: string }).collection}/new-id` }
    : { id: String(args[2]), path: `${String(args[1])}/${String(args[2])}` }),
  setDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    if (store.fail) throw store.fail;
    store.writes.push({ op: "set", path: ref.path, data });
  },
  updateDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    if (store.fail) throw store.fail;
    store.writes.push({ op: "update", path: ref.path, data });
  },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/notifications/send", () => ({ notifyMany: (...a: unknown[]) => { store.notified.push(a); } }));
vi.mock("@/lib/uploadImage", () => ({
  uploadPublicImage: async (file: unknown) => (store.uploaded.push(file), { url: "https://firebasestorage.googleapis.com/b/p.jpg", path: "p" }),
}));
// The new backend's photo pipeline, stood in: the re-encoding and the upload (each is W-2d's, tested there).
const pipe = vi.hoisted(() => ({ ladder: null as unknown, upload: null as unknown, sent: [] as unknown[] }));
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => pipe.ladder }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async (p: unknown) => (pipe.sent.push(p), pipe.upload) }));
// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", me: null as unknown, phone: null as string | null, listing: null as unknown, asked: [] as string[],
  // The visitor's transaction (asVisitor), stood in: it runs the page's read against `answer`, which answers each of
  // core's statements as the database would; `visitor` false is nobody signed in.
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (_text: string, _values?: unknown[]): unknown[] => [],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  currentMe: async () => (server.asked.push("currentMe"), server.me),
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), server.phone) }));
vi.mock("@/lib/data/listings", () => ({ getListing: async (id: unknown) => (server.asked.push(`getListing ${String(id)}`), server.listing) }));
vi.mock("@/components/me/ListingForm", () => ({ ListingForm: function ListingForm() { return null; } }));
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
  "components/me/listingChoice.ts": ["loadListingEngine"],
  "components/ImagePicker.tsx": ["uploadToFirebase"],
};

/** A place catalogue as GET /places answers it: a city name held twice (the first wins), a district name in two cities. */
const CATALOGUE = {
  regions: [{ id: 1, name: "منطقة الرياض" }],
  cities: [
    { id: 10, name: "الرياض", regionId: 1, isRegion: false },
    { id: 11, name: "جدة", regionId: 2, isRegion: false },
    { id: 12, name: "الرياض", regionId: 1, isRegion: false },
  ],
  districts: [
    { id: 100, cityId: 10, name: "العليا" },
    { id: 101, cityId: 11, name: "العزيزية" },
    { id: 102, cityId: 10, name: "العزيزية" },
  ],
};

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

const photo = (n: number) => ({ url: `https://files.mokawlon.com/public/images/l${n}.webp`, uploadId: `u-${n}` });
/** Cement for sale, as the form holds it: untrimmed, a declared fixture's number in the local form. */
const FIELDS: ListingFields = {
  category: "cement", offerType: "sale",
  specs: { cementType: "بورتلاندي عادي (OPC)", packaging: "كيس", condition: "جديد", deliveryScope: "داخل المدينة", vatIncluded: true },
  condition: "new", deliveryScope: "city", vatIncluded: true,
  title: "  أسمنت للاختبار  ", description: "  وصف أسمنت للاختبار  ", quantity: "500", unit: "كيس", minOrder: "20",
  price: "18", priceUnit: "perUnit", priceNegotiable: true, brand: " اليمامة ", model: "  ",
  city: "الرياض", district: "العزيزية", contactPhone: "059 000 8020",
  photos: [photo(1), photo(2)],
};
/** H4's body for FIELDS, written out. */
const BODY = {
  title: "أسمنت للاختبار", description: "وصف أسمنت للاختبار", categoryKey: "cement", offerType: "sale",
  contactPhone: "+966590008020", condition: "isNew", brand: "اليمامة", model: "", quantity: 500, unitKey: "كيس", unitRaw: null,
  minOrder: 20, price: 18, priceUnit: "perUnit", priceNegotiable: true, priceText: "", vatIncluded: true, cityId: 10,
  districtId: 102, locationUrl: "", deliveryScope: "city",
  specs: { cementType: "بورتلاندي عادي (OPC)", packaging: "كيس", condition: "جديد", deliveryScope: "داخل المدينة", vatIncluded: true },
  uploadIds: ["u-1", "u-2"],
};

beforeEach(async () => {
  store.writes.length = 0; store.notified.length = 0; store.uploaded.length = 0; store.fail = null;
  pipe.sent.length = 0; server.asked.length = 0; server.me = null; server.phone = null; server.listing = null;
  server.visitor = true; server.statements.length = 0; server.answer = () => [];
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("the new backend's draft, as the app's API build makes it", () => {
  it("every field of H4's body: the enums' names, the unit's key, the catalogue's ids, the number in E.164, the photos' uploads", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    expect(await draftListingBody(FIELDS)).toEqual({ ok: true, body: BODY });
  });

  it("names exactly the keys the API's DRAFT_BODY takes for a new listing: all of them but the edit's `photos`", async () => {
    const routes = repo("backend/api/src/listing-routes.ts");
    const start = routes.indexOf("const DRAFT_BODY = {");
    const block = routes.slice(routes.indexOf("properties: {", start), routes.indexOf("\n  } as const;", start));
    const keys = [...block.matchAll(/^ {6}(\w+): /gm)].map((m) => m[1]);
    // CONTROL: the reading found the schema's two dozen.
    expect(keys).toHaveLength(24);
    expect(Object.keys(BODY).sort()).toEqual(keys.filter((k) => k !== "photos").sort());
    // An edit names the same, with the ordered `photos` in place of `uploadIds`.
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    const edited = await draftListingBody(FIELDS, { existing: { id: "l-1", priceText: "", locationUrl: "" } as never });
    expect(edited.ok && Object.keys(edited.body).sort()).toEqual(keys.filter((k) => k !== "uploadIds").sort());
  });

  it("each condition by the enum's own name, `new` as `isNew`; unstated condition, unit and delivery as none", async () => {
    const enums = repo("backend/core/src/listings.ts");
    const conditions = JSON.parse(/LISTING_CONDITIONS = (\[[^\]]+\])/.exec(enums)![1].replace(/'/g, '"')) as string[];
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    const sent: unknown[] = [];
    for (const condition of ["new", "likeNew", "used", "refurbished", "scrap"] as const) {
      const d = await draftListingBody({ ...FIELDS, condition });
      sent.push(d.ok && d.body.condition);
    }
    expect(sent).toEqual(["isNew", "likeNew", "used", "refurbished", "scrap"]);
    // Each one the API's vocabulary, and every value it takes but `unstated` (which the app sends as none) reached.
    expect(conditions.filter((c) => c !== "unstated").sort()).toEqual([...(sent as string[])].sort());
    const none = await draftListingBody({ ...FIELDS, condition: "", deliveryScope: "", unit: "  " });
    expect(none.ok && [none.body.condition, none.body.deliveryScope, none.body.unitKey]).toEqual([null, null, null]);
  });

  it("a price of none, 0 or no number is none (unpriced), with no unit to be per; no quantity or minimum is 0", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    for (const price of ["", "0", "abc"]) {
      const d = await draftListingBody({ ...FIELDS, price, quantity: "", minOrder: "" });
      expect(d.ok && [d.body.price, d.body.priceUnit, d.body.quantity, d.body.minOrder], price).toEqual([null, null, 0, 0]);
    }
    const unitless = await draftListingBody({ ...FIELDS, priceUnit: "" });
    expect(unitless.ok && [unitless.body.price, unitless.body.priceUnit]).toEqual([18, null]);
  });

  it("«مطلوب»: no photo, whatever the form still holds; ten photos at most, in the form's order", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    const wanted = await draftListingBody({ ...FIELDS, offerType: "wantedBuy" });
    expect(wanted.ok && wanted.body.uploadIds).toEqual([]);
    const many = await draftListingBody({ ...FIELDS, photos: Array.from({ length: 12 }, (_, i) => photo(i + 1)) });
    expect(many.ok && many.body.uploadIds).toEqual(Array.from({ length: 10 }, (_, i) => `u-${i + 1}`));
  });

  it("an edit keeps the listing's free-text price and its maps link, which the form never writes, as the app's does", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    const d = await draftListingBody(FIELDS, { existing: { id: "l-1", priceText: " من ٥٠٠ إلى ١٠٠٠ ", locationUrl: "https://maps.app.goo.gl/x" } as never });
    expect(d.ok && [d.body.priceText, d.body.locationUrl]).toEqual(["من ٥٠٠ إلى ١٠٠٠", "https://maps.app.goo.gl/x"]);
  });

  it("refused before a byte is sent: a photo with no upload, a number no phone, a city or a district the catalogue does not know", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    expect(await draftListingBody({ ...FIELDS, photos: [photo(1), { url: "https://x/2.webp", uploadId: null }] }))
      .toEqual({ ok: false, message: "إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى" });
    expect(await draftListingBody({ ...FIELDS, contactPhone: "اتصل بي" })).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await draftListingBody({ ...FIELDS, city: "مدينة لا توجد" })).toEqual({ ok: false, message: "المدينة غير معروفة، اختر مدينة من القائمة" });
    expect(await draftListingBody({ ...FIELDS, district: "حي لا يوجد" })).toEqual({ ok: false, message: "اختر حياً من أحياء الرياض" });
    expect(calls.filter((c) => !c.call.startsWith("GET /api/v1/places"))).toEqual([]);
  });
});

describe("no tax is asked, and vatIncluded is sent as the app sends it (36c9ebfd; the owner, 18 Nov 2026)", () => {
  it("the app's form files a new advert's as false and an edit's as the advert held it, and its body always carries it", () => {
    // Read from the Dart at HEAD: the field is never dropped from the body, and the form no longer asks it.
    expect(repo("mobile-app/lib/ui/pages/listing_form_page.dart")).toContain("vatIncluded: existing?.vatIncluded ?? false,");
    expect(repo("mobile-app/lib/data/api/listings_writes.dart")).toContain("'vatIncluded': l.vatIncluded,");
    // The site's form: the same default, the same edit, nothing asked.
    const form = read("components/me/ListingForm.tsx");
    expect(form).toContain("deliveryScope, vatIncluded: existing?.vatIncluded ?? false,");
    expect(form).not.toMatch(/setVatIncluded|vatIncluded: specs\./);
  });

  it("H4's body carries the value the form filed, false or true, never dropped", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftListingBody } = await import("@/components/me/apiListingEngine");
    for (const vatIncluded of [false, true]) {
      const drafted = await draftListingBody({ ...FIELDS, vatIncluded });
      expect(drafted.ok && Object.hasOwn(drafted.body, "vatIncluded") && drafted.body.vatIncluded).toBe(vatIncluded);
    }
  });
});

describe("a refusal, as the app's form reads it", () => {
  it("by its reason, else its code, in the app's words; anything else the form's own line, which is the app's", async () => {
    const { composerMessage, SEND_FAILED } = await import("@/components/me/apiListingEngine");
    const form = repo("mobile-app/lib/ui/pages/listing_form_page.dart");
    // The app's form reads a refusal through its cubit (P-45), and the cubit through the app's shared table
    // (R22-P45-3, writeFailureText): the cubit's own token first, then kApiMessages by the code, else the form's own
    // line, the site's SEND_FAILED. The table's two Firestore tokens went with the app's Firebase build (API-ONLY,
    // 2 Nov 2026), so it answers by the code alone. The token answered first may not be a code the API sends to
    // H4/H5, or the app and the site would word the same refusal two ways.
    const cubit = repo("mobile-app/lib/logic/listings_cubit/listings_cubit.dart");
    const table = repo("mobile-app/lib/data/api/api_messages.dart");
    expect(form).toContain(`ListingsCubit.failureText(code, otherwise: '${SEND_FAILED}')`);
    expect(cubit).toContain(
      "error == 'too-many-pending' ? tooManyPendingText : writeFailureText(error, otherwise: otherwise);",
    );
    expect(table, "the app's shared table of a write's failure").toMatch(
      /String writeFailureText\(String\? error, \{required String otherwise\}\) =>\s+kApiMessages\[error\] \?\? otherwise;/,
    );
    const intercepted = ["too-many-pending"];
    const auth = repo("backend/api/src/auth-routes.ts");
    const guard = auth.slice(auth.indexOf("export function guards("), auth.indexOf("const signedIn = async"));
    const routes = repo("backend/api/src/listing-routes.ts");
    const sent = new Set([...`${guard}\n${routes}`.matchAll(/fail\(reply, \d+, '(\w+)'/g)].map((m) => m[1]));
    expect(sent, "the guard's own 503").toContain("unavailable");
    expect(intercepted.filter((w) => sent.has(w)), "an API code the cubit words as Firestore's").toEqual([]);
    expect(composerMessage({ code: "conflict", reason: "too_many_pending" })).toBe("لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد");
    expect(composerMessage({ code: "conflict", reason: "unknown_unit" })).toBe("وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة");
    expect(composerMessage({ code: "needs_a_photo" })).toBe("أضف صورة واحدة على الأقل");
    expect(composerMessage({ code: "conflict", reason: "a_reason_nobody_named" })).toBe(SEND_FAILED);
    expect(composerMessage({ code: "toString" })).toBe(SEND_FAILED);
  });

  it("every refusal H4 and H5 answer by name has a sentence of its own, read from the routes", async () => {
    const { composerMessage, SEND_FAILED } = await import("@/components/me/apiListingEngine");
    const routes = repo("backend/api/src/listing-routes.ts");
    const block = routes.slice(routes.indexOf("const draftRefusal ="), routes.indexOf("// H5 — edit."));
    const named = [...block.matchAll(/fail\(reply, \d+, '(\w+)'(?:, \{ reason: '(\w+)')?/g)].map((m) => ({ code: m[1], reason: m[2] }));
    // CONTROL: the reading found the dozen; `not_found` is an edit of a listing no longer the seller's, the form's line.
    expect(named.length).toBeGreaterThanOrEqual(12);
    const unnamed = named.filter((r) => r.code !== "not_found" && composerMessage(r) === SEND_FAILED);
    expect(unnamed).toEqual([]);
  });
});

describe("the new backend's engine", () => {
  it("publishes to H4 with the draft, and reads a refusal as the app's form does", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/listings": [200, { id: "l-1", slug: "cement-l1", status: "pending" }] });
    const { apiListingEngine } = await import("@/components/me/apiListingEngine");
    expect(await apiListingEngine.publish(FIELDS, "+966590008020")).toEqual({ ok: true });
    expect(calls).toEqual([{ call: "GET /api/v1/places" }, { call: "POST /api/v1/listings", body: BODY }]);
    api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/listings": [409, { error: { code: "conflict", reason: "too_many_pending" } }] });
    expect(await apiListingEngine.publish(FIELDS, "")).toEqual({ ok: false, message: "لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد" });
    api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/listings": "throws" });
    expect((await apiListingEngine.publish(FIELDS, "")).ok).toBe(false);
  });

  it("a draft refused before sending sends nothing", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { apiListingEngine } = await import("@/components/me/apiListingEngine");
    expect(await apiListingEngine.publish({ ...FIELDS, contactPhone: "اتصل بي" }, "")).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await apiListingEngine.resubmit({ id: "l-1" } as never, { ...FIELDS, city: "مدينة لا توجد" }, ""))
      .toEqual({ ok: false, message: "المدينة غير معروفة، اختر مدينة من القائمة" });
    expect(calls.filter((c) => !c.call.startsWith("GET /api/v1/places"))).toEqual([]);
  });

  it("an edit: H5 with the listing as it now stands, each photo by its upload or kept by its address, in the form's order", async () => {
    const kept = "https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg";
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE], "PUT /api/v1/listings/l-1": [200, { id: "l-1", status: "pending" }] });
    const { apiListingEngine } = await import("@/components/me/apiListingEngine");
    const fields = { ...FIELDS, photos: [photo(1), { url: kept, uploadId: null }, photo(3)] };
    expect(await apiListingEngine.resubmit({ id: "l-1", priceText: "", locationUrl: "" } as never, fields, "")).toEqual({ ok: true });
    const { uploadIds: _none, ...rest } = BODY;
    expect(calls).toEqual([{ call: "GET /api/v1/places" }, {
      call: "PUT /api/v1/listings/l-1",
      body: { ...rest, photos: [{ uploadId: "u-1" }, { keep: kept }, { uploadId: "u-3" }] },
    }]);
    // H5's answer names the status: an edit that changed nothing keeps the one it had (0347), and the form says so.
    for (const status of ["approved", "rejected"]) {
      api({ "GET /api/v1/places": [200, CATALOGUE], "PUT /api/v1/listings/l-1": [200, { id: "l-1", status }] });
      expect(await apiListingEngine.resubmit({ id: "l-1" } as never, fields, ""), status).toEqual({ ok: true, unchanged: true });
    }
    api({ "GET /api/v1/places": [200, CATALOGUE], "PUT /api/v1/listings/l-1": [409, { error: { code: "conflict", reason: "photo_gone", field: "photos" } }] });
    expect(await apiListingEngine.resubmit({ id: "l-1" } as never, fields, ""))
      .toEqual({ ok: false, message: "إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ" });
  });

  it("a photo: re-encoded, put to the store, its address and its upload; a refusal thrown in the app's words", async () => {
    const { apiListingEngine } = await import("@/components/me/apiListingEngine");
    const { uploadFailureLine } = await import("@/lib/uploadRefused");
    const file = { name: "a.jpg" } as unknown as File;
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } };
    pipe.upload = { ok: true, status: 200, data: { id: "u-9", url: "https://files.mokawlon.com/public/images/u9.webp" } };
    expect(await apiListingEngine.upload(file)).toEqual({ url: "https://files.mokawlon.com/public/images/u9.webp", uploadId: "u-9" });
    expect(pipe.sent).toEqual([{ contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } }]);
    pipe.ladder = { ok: false, code: "unsupported_type" };
    expect(uploadFailureLine(await apiListingEngine.upload(file).catch((e: unknown) => e))).toBe("نوع الملف غير مدعوم، اختر صورة");
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL" };
    pipe.upload = { ok: false, status: 429, error: { code: "upload_daily_limit" } };
    expect(uploadFailureLine(await apiListingEngine.upload(file).catch((e: unknown) => e))).toBe("وصلت إلى الحد اليومي لرفع الصور، حاول غدًا");
  });
});

describe("Firebase's engine is the form's write, moved", () => {
  const NOW = new Date("2026-10-23T09:00:00Z");
  const PHONE = "+966590008020";

  it("a new listing: the document the form wrote, then the review queue's doorbell", async () => {
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    const { firebaseListingEngine } = await import("@/components/me/firebaseListingEngine");
    const { riyadhStamp } = await import("@/lib/models/askedService");
    const { MODERATOR_PHONES } = await import("@/lib/auth/moderators");
    const { listingSubmitted } = await import("@/lib/notifications/events");
    expect(await firebaseListingEngine.publish(FIELDS, PHONE)).toEqual({ ok: true });
    expect(store.writes).toEqual([{
      op: "set", path: "listings/new-id",
      data: {
        ownerPhone: PHONE, ownerName: "", ownerImageUrl: "", contactPhone: "059 000 8020",
        title: "أسمنت للاختبار", description: "وصف أسمنت للاختبار", category: "cement", offerType: "sale", offerGroup: "sale",
        condition: "new", brand: "اليمامة", model: "",
        quantity: 500, unit: "كيس", minOrder: 20, price: 18, priceUnit: "perUnit", priceNegotiable: true, priceText: "", vatIncluded: true,
        region: "الرياض", city: "الرياض", district: "العزيزية", placeTags: expect.arrayContaining(["الرياض", "d:الرياض:العزيزية"]),
        locationUrl: "", deliveryAvailable: true, deliveryScope: "city",
        images: [photo(1).url, photo(2).url], specs: FIELDS.specs, date: riyadhStamp(NOW),
        expiresAt: riyadhStamp(new Date(NOW.getTime() + 90 * 86400000)), status: "pending", dealStatus: "available", isActive: true,
        legacySlug: "",
      },
    }]);
    expect(store.notified).toEqual([[MODERATOR_PHONES, listingSubmitted({ listingId: "new-id", title: "أسمنت للاختبار", ownerName: "", ownerPhone: PHONE })]]);
  });

  it("an edit: the listing's own document, its owner's snapshot, date, deal and slug kept, its review cleared; «مطلوب» writes no photo", async () => {
    const { firebaseListingEngine } = await import("@/components/me/firebaseListingEngine");
    const existing = {
      id: "l-7", ownerName: "بائع تجربة", ownerImageUrl: "https://firebasestorage.googleapis.com/b/o.jpg", date: "2026-01-01 10:00:00.000000",
      dealStatus: "reserved", legacySlug: "old-slug",
    } as never;
    expect(await firebaseListingEngine.resubmit(existing, { ...FIELDS, offerType: "wantedBuy", price: "0", deliveryScope: "none" }, PHONE)).toEqual({ ok: true });
    expect(store.writes).toHaveLength(1);
    expect(store.writes[0]).toMatchObject({ op: "update", path: "listings/l-7" });
    expect(store.writes[0].data).toMatchObject({
      ownerName: "بائع تجربة", ownerImageUrl: "https://firebasestorage.googleapis.com/b/o.jpg", date: "2026-01-01 10:00:00.000000",
      dealStatus: "reserved", legacySlug: "old-slug", isActive: true, status: "pending", reviewNote: "", reviewedAt: "", reviewedBy: "",
      images: [], offerGroup: "wanted", price: 0, priceUnit: "", deliveryAvailable: false, deliveryScope: "none",
    });
    expect(store.notified).toHaveLength(1);
  });

  it("a write the rules refuse, and any other failure: the form's lines, nothing rung", async () => {
    const { firebaseListingEngine, REFUSED_BY_RULES, SAVE_FAILED } = await import("@/components/me/firebaseListingEngine");
    expect(REFUSED_BY_RULES).toBe("رُفض الحفظ. تأكد من اكتمال الحقول المطلوبة.");
    expect(SAVE_FAILED).toBe("تعذّر الحفظ، حاول مرة أخرى.");
    store.fail = new Error("Missing or insufficient permissions.");
    expect(await firebaseListingEngine.publish(FIELDS, PHONE)).toEqual({ ok: false, message: REFUSED_BY_RULES });
    store.fail = new Error("Failed to get document because the client is offline.");
    expect(await firebaseListingEngine.publish(FIELDS, PHONE)).toEqual({ ok: false, message: SAVE_FAILED });
    expect(store.writes).toEqual([]);
    expect(store.notified).toEqual([]);
  });

  it("a photo goes up through Firebase's uploader, with no upload behind it", async () => {
    const { firebaseListingEngine } = await import("@/components/me/firebaseListingEngine");
    const file = { name: "a.jpg" } as unknown as File;
    expect(await firebaseListingEngine.upload(file)).toEqual({ url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null });
    expect(store.uploaded).toEqual([file]);
  });
});

describe("the composer's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadListingEngine } = await import("@/components/me/listingChoice");
      const { apiListingEngine } = await import("@/components/me/apiListingEngine");
      const { firebaseListingEngine } = await import("@/components/me/firebaseListingEngine");
      expect(await loadListingEngine(), String(built)).toBe(want === "api" ? apiListingEngine : firebaseListingEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/listingChoice.ts");
    const both = ["./apiListingEngine", "./firebaseListingEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/listingChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the form", () => {
  const form = read("components/me/ListingForm.tsx");

  it("asks only its engine: a photo through it, the upload kept beside its address; a save through it, the list only when done", () => {
    expect(form).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|notifyMany|MODERATOR_PHONES|setDoc|updateDoc/);
    expect(form).toMatch(/const engine = await loadListingEngine\(\);\s+const sent = await engine\.upload\(file\);\s+if \(sent\.uploadId\) uploads\.current\.set\(sent\.url, sent\.uploadId\);/);
    expect(form).toContain("photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),");
    expect(form).toMatch(/const done = existing\s+\? await engine\.resubmit\(existing, sending, phone\)\s+: await engine\.publish\(sending, phone\);/);
    expect(form).toMatch(/if \(done\.ok\) \{(?:\s*\/\/[^\n]*)*\s+toast\(existing \? editToast\("listing", done\) : SENT_TOAST\.listing\);\s+setSent\(sentFace\(Boolean\(existing\), done\)\);\s+router\.push\("\/me\/goods"\);\s+router\.refresh\(\);\s+return;\s+\}\s+setError\(done\.message\);/);
    expect(form).toContain("upload={pickPhoto}");
    expect(form).toContain("const uploads = useRef(new Map<string, string>(Object.entries(existingUploads ?? {})));");
    // The contact field starts with the seller's own number and is asked for, as the app's form does in both builds.
    expect(form).toContain("const [contactPhone, setContact] = useState(existing?.contactPhone ?? phone);");
    expect(form).toContain('if (!contactPhone.trim()) return "أدخل رقم التواصل";');
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a photo or a save fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/ListingForm.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: the build follows the chooser's api side down to the API's client, and leaves Firebase's engine out.
    expect(files).toEqual(expect.arrayContaining(["components/me/apiListingEngine.ts", "lib/api/listings.ts", "lib/api/placeIds.ts"]));
    expect(files).not.toContain("components/me/firebaseListingEngine.ts");
    expect([...staticReach(SRC, ["components/me/ListingForm.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/me/firebaseListingEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });
});

describe("the page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  /** Every element of this component in what the page returned, unrendered: the props each is handed. */
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  const ME = { me: { phone: "+966590008020", nafathVerified: false }, gate: { requiredForPublishers: false } };
  async function run(mode: "api" | "firebase", edit?: string | string[]) {
    server.mode = mode;
    const { default: NewListingPage } = await import("@/app/me/goods/new/page");
    return NewListingPage({ searchParams: Promise.resolve(edit === undefined ? {} : { edit }) });
  }

  it("on the new backend: the account as the visitor, the form with the seller's own number and no listing; Firebase never asked", async () => {
    const { ListingForm } = await import("@/components/me/ListingForm");
    server.me = ME;
    expect(all(await run("api"), ListingForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", existing: undefined, existingUploads: undefined }]);
    expect(server.asked).toEqual(["currentMe"]);
    // An account with no number: the field starts empty, and the seller types one.
    server.me = { ...ME, me: { ...ME.me, phone: null } };
    expect(all(await run("api"), ListingForm).map((e) => e.props)).toEqual([{ phone: "", existing: undefined, existingUploads: undefined }]);
  });

  it("on the new backend nobody signed in goes to sign in", async () => {
    await expect(run("api")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fgoods%2Fnew");
    expect(server.asked).toEqual(["currentMe", "redirect /login?next=%2Fme%2Fgoods%2Fnew"]);
  });

  /** The database's answers to core's statements for A and one of A's listings: two photos with uploads, one kept by address. */
  const ID = "01a166ce-1795-78d1-bffa-4be68e098eb7";
  const KEPT = "https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg";
  function database(mine: boolean) {
    server.answer = (text) => {
      if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
      if (text.includes("FROM listings l")) {
        return mine ? [{
          id: ID, slug: "اسمنت-l1", status: "rejected", review_note: "الصور غير واضحة", deal_status: "reserved", is_active: true,
          owner_visible: true, posted_at: "2026-10-01T09:00:00Z", expires_at: "2026-12-30T09:00:00Z", title: "أسمنت للاختبار",
          description: "وصف", category_key: "cement", offer_type: "sale", offer_group: "sale", contact_phone: "+966590008020",
          condition: "isNew", brand: "اليمامة", model: "", quantity: "500", min_order: "20", unit_key: null, unit_raw: "كيس كبير",
          price: null, price_unit: "unstated", price_negotiable: true, vat_included: true, price_text: "من ٥٠٠ إلى ١٠٠٠",
          city_id: 10, district_id: 100, location_url: "https://maps.app.goo.gl/x", delivery_scope: "city",
          specs: { cementType: "بورتلاندي عادي (OPC)" },
          // The migrated address twice, as the ETL loads a Firestore listing whose images repeat one.
          photos: [{ uploadId: "u-1", url: photo(1).url }, { uploadId: null, url: KEPT }, { uploadId: "u-3", url: photo(3).url }, { uploadId: null, url: KEPT }],
        }] : [];
      }
      if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
      if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
      if (text.includes("FROM districts")) return [{ id: 100, city_id: 10, name_ar: "العليا" }];
      return [];
    };
  }

  it("on the new backend with ?edit=: the seller's own listing, as its owner, in one transaction, its place by name and each photo's upload (W-13b)", async () => {
    const { ListingForm } = await import("@/components/me/ListingForm");
    database(true);
    const [form] = all(await run("api", ID), ListingForm).map((e) => e.props as { phone: string; existing: Record<string, unknown>; existingUploads: unknown });
    expect(form.phone).toBe("+966590008020");
    expect(form.existing).toMatchObject({
      id: ID, title: "أسمنت للاختبار", category: "cement", offerType: "sale", offerGroup: "sale", condition: "new", brand: "اليمامة",
      quantity: 500, unit: "كيس كبير", minOrder: 20, price: 0, priceUnit: "", priceNegotiable: true, priceText: "من ٥٠٠ إلى ١٠٠٠",
      vatIncluded: true, city: "الرياض", district: "العليا", locationUrl: "https://maps.app.goo.gl/x", deliveryScope: "city",
      contactPhone: "+966590008020", images: [photo(1).url, KEPT, photo(3).url], specs: { cementType: "بورتلاندي عادي (OPC)" },
      dealStatus: "reserved",
    });
    // Nothing the form does not read: no review, no status, no owner.
    expect(form.existing).toMatchObject({ reviewNote: "", status: "pending", ownerPhone: "", ownerName: "" });
    expect(form.existingUploads).toEqual({ [photo(1).url]: "u-1", [photo(3).url]: "u-3" });
    expect(server.asked).toEqual(["asVisitor"]);
    // One transaction, as the visitor: the account, the listing by its id as its owner, then the catalogue.
    const mine = server.statements.find((st) => st.text.includes("FROM listings l"));
    expect(mine?.text).toContain("l.owner_id = app_account_id()");
    expect(mine?.values).toEqual([ID]);
  });

  it("on the new backend, ?edit= of a listing that is not the visitor's opens the composer as a new one, as Firebase's page does", async () => {
    const { ListingForm } = await import("@/components/me/ListingForm");
    database(false);
    expect(all(await run("api", ID), ListingForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", existing: undefined, existingUploads: {} }]);
    expect(server.statements.some((st) => st.text.includes("FROM cities"))).toBe(false);
  });

  it("on the new backend, ?edit= that is no listing's id — a Firebase-era link, a mistyped one, a repeated one — opens a new listing, nothing bound", async () => {
    const { ListingForm } = await import("@/components/me/ListingForm");
    server.me = ME;
    for (const edit of ["AbCdEfGhIjKlMnOpQrSt", `${ID}x`, [ID, ID]]) {
      server.asked.length = 0;
      expect(all(await run("api", edit), ListingForm).map((e) => e.props), String(edit)).toEqual([{ phone: "+966590008020", existing: undefined, existingUploads: undefined }]);
      expect(server.asked).toEqual(["currentMe"]);
    }
    expect(server.statements).toEqual([]);
  });

  it("on the new backend nobody signed in, with ?edit= too, goes to sign in", async () => {
    server.visitor = false;
    await expect(run("api", ID)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fgoods%2Fnew");
    expect(server.asked).toEqual(["asVisitor", "redirect /login?next=%2Fme%2Fgoods%2Fnew"]);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend; ?edit= reaches only the caller's own listing", async () => {
    const { ListingForm } = await import("@/components/me/ListingForm");
    await expect(run("firebase")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fgoods%2Fnew");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fgoods%2Fnew"]);
    server.phone = "+966590008020";
    server.listing = { id: "l-7", ownerPhone: "+966590008020", title: "أسمنت" };
    expect(all(await run("firebase", "l-7"), ListingForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", existing: server.listing, existingUploads: undefined }]);
    server.listing = { id: "l-8", ownerPhone: "+966500000000", title: "ليس لك" };
    expect(all(await run("firebase", "l-8"), ListingForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", existing: undefined, existingUploads: undefined }]);
    // A repeated ?edit= names no one listing: nothing is looked up.
    server.asked.length = 0;
    expect(all(await run("firebase", ["l-7", "l-8"]), ListingForm).map((e) => e.props)).toEqual([{ phone: "+966590008020", existing: undefined, existingUploads: undefined }]);
    expect(server.asked).toEqual(["currentPhone"]);
    expect(server.asked.some((a) => a === "currentMe")).toBe(false);
  });
});
