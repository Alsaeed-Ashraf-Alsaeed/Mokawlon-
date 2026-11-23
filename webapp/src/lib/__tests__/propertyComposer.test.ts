// منصة مقاولون — the property composer (/me/properties/new) on the new backend (W-2i, and its edit, W-2j): the new
// backend's engine (the draft as the app's API build makes it, its photos through the store, its refusals in the app's
// composer's words, an edit's photos kept or sent by their uploads), Firebase's write moved out of the form word for
// word, the choice between them, the form asking only its engine, the page's branches, and what a build for the new
// backend downloads with the form.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";
import type { PropertyFields } from "@/components/properties/propertyEngine";

// Firebase's engine writes the document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({
  writes: [] as Array<{ op: string; path: string; data: Record<string, unknown> }>,
  fail: null as null | { code: string },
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
  mode: "api" as "api" | "firebase", me: null as unknown, asked: [] as string[],
  // The visitor's transaction (asVisitor), stood in: it runs the page's read against `answer`, which answers each of
  // core's statements as the database would; null is nobody signed in.
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (_text: string, _values?: unknown[]): unknown[] => [],
  // currentMe's `also` — a page's read in the same transaction — is run against `answer` only where a case asks for it.
  runAlso: false,
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  currentMe: async (also?: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("currentMe");
    if (!server.me || !server.runAlso || !also) return server.me;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { ...(server.me as object), also: await also(tx) };
  },
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/data/contractors", () => ({ getContractor: async () => (server.asked.push("getContractor"), null) }));
vi.mock("@/lib/data/properties", () => ({ getProperty: async () => (server.asked.push("getProperty"), null) }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { server.asked.push("adminDb"); throw new Error("no Admin SDK here"); } }));
vi.mock("@/components/properties/PropertyForm", () => ({ PropertyForm: function PropertyForm() { return null; } }));
vi.mock("@/components/me/NafathNotice", () => ({
  NafathBanner: function NafathBanner() { return null; },
  NafathPublishBlock: function NafathPublishBlock() { return null; },
}));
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
  "components/properties/propertyChoice.ts": ["loadPropertyEngine"],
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

/** The valid «تحقق الآن» the send names (0484). */
const CHECK_ID = "01890a5d-ac96-774b-bcce-b302099e0484";
const photo = (n: number) => ({ url: `https://files.mokawlon.com/public/images/p${n}.webp`, uploadId: `u-${n}` });
/** A broker's villa for sale, as the form holds it: untrimmed, a declared fixture's number in the local form. */
const FIELDS: PropertyFields = {
  typeKey: "villa", offer: "sale", city: "الرياض", district: "العزيزية", locationUrl: " https://maps.app.goo.gl/abc ",
  lat: 24.7, lng: 46.6, specs: { rooms: 4, furnished: true }, price: "1500000", negotiable: true, area: "300",
  photos: [photo(1), photo(2), photo(3)],
  title: "  فيلا للاختبار  ", description: "  وصف فيلا للاختبار يكفي عشرين حرفاً  ", role: "broker", contactPhone: "059 000 8020",
  adLicense: " LIC-77 ", adLicenseExpiry: "2027-03-01", adLicenceCheckId: CHECK_ID, falLicense: " FAL-12 ", extraLicense: "",
  hasDisputes: true, rightsNotes: "  رهن قائم  ",
};
/** G7's body for FIELDS, written out. */
const BODY = {
  title: "فيلا للاختبار", description: "وصف فيلا للاختبار يكفي عشرين حرفاً", propertyType: "villa", offerType: "sale",
  advertiserRole: "broker", contactPhone: "+966590008020", cityId: 10, districtId: 102, lat: 24.7, lng: 46.6,
  locationUrl: "https://maps.app.goo.gl/abc", nationalAddress: "", area: 300, price: 1500000, priceNegotiable: true,
  adLicenseNumber: "LIC-77", adLicenseExpiry: "2027-03-01", adLicenceCheckId: CHECK_ID, falLicenseNumber: "FAL-12",
  extraLicenseNumber: "", hasDisputes: true, rightsNotes: "رهن قائم", specs: { rooms: 4, furnished: true }, uploadIds: ["u-1", "u-2", "u-3"],
};

beforeEach(async () => {
  store.writes.length = 0; store.notified.length = 0; store.uploaded.length = 0; store.fail = null;
  pipe.sent.length = 0; server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
  server.runAlso = false;
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("the new backend's draft, as the app's API build makes it", () => {
  it("every field of G7's body, by the catalogue's ids, the number in E.164, the licence's day, the photos' uploads", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    expect(await draftBody(FIELDS)).toEqual({ ok: true, body: BODY });
  });

  it("names exactly the keys the API's DRAFT_BODY takes for a new ad: all of them but the edit's `photos`", async () => {
    const routes = repo("backend/api/src/property-routes.ts");
    const start = routes.indexOf("const DRAFT_BODY = {");
    const block = routes.slice(routes.indexOf("properties: {", start), routes.indexOf("\n  } as const;", start));
    const keys = [...block.matchAll(/^ {6}(\w+): /gm)].map((m) => m[1]);
    // CONTROL: the reading found the schema's two dozen and one: 0484 added the check the send names.
    expect(keys).toHaveLength(25);
    expect(keys).toContain("adLicenceCheckId");
    expect(Object.keys(BODY).sort()).toEqual(keys.filter((k) => k !== "photos").sort());
    // An edit names the same, with the ordered `photos` in place of `uploadIds`.
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    const edited = await draftBody(FIELDS, { edit: true });
    expect(edited.ok && Object.keys(edited.body).sort()).toEqual(keys.filter((k) => k !== "uploadIds").sort());
  });

  it("a price of none or 0 is none (unpriced), no area is 0, no district is none, a link no maps host is empty", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    for (const price of ["", "0", " "]) {
      const drafted = await draftBody({ ...FIELDS, price, area: "", district: "", locationUrl: "https://evil.example/maps" });
      expect(drafted.ok && drafted.body, price).toMatchObject({ price: null, area: 0, districtId: null, locationUrl: "" });
    }
    const drafted = await draftBody({ ...FIELDS, contactPhone: "" });
    expect(drafted.ok && drafted.body.contactPhone).toBeNull();
    // The licence's day through licenceDay: a shape that is not a real day goes as none, for the server to name.
    const notADay = await draftBody({ ...FIELDS, adLicenseExpiry: "2027-02-30" });
    expect(notADay.ok && notADay.body.adLicenseExpiry).toBeNull();
  });

  it("«مطلوب»: no photo and no licence, whatever the fields still hold", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    const drafted = await draftBody({ ...FIELDS, offer: "wantedBuy", photos: [{ url: "x", uploadId: null }] });
    expect(drafted.ok && drafted.body).toMatchObject({ uploadIds: [], adLicenseNumber: "", adLicenseExpiry: null, offerType: "wantedBuy" });
  });

  it("ten photos at most, in the form's order", async () => {
    api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    const twelve = Array.from({ length: 12 }, (_, i) => photo(i + 1));
    const drafted = await draftBody({ ...FIELDS, photos: twelve });
    expect(drafted.ok && drafted.body.uploadIds).toEqual(twelve.slice(0, 10).map((p) => p.uploadId));
  });

  it("refused before a byte is sent: a photo with no upload, a number no phone, a city or a district the catalogue does not know", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    expect(await draftBody({ ...FIELDS, photos: [photo(1), { url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null }, photo(3)] }))
      .toEqual({ ok: false, message: "إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى" });
    expect(await draftBody({ ...FIELDS, contactPhone: "اتصل بي" })).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await draftBody({ ...FIELDS, city: "مدينة لا توجد" })).toEqual({ ok: false, message: "المدينة غير معروفة، اختر مدينة من القائمة" });
    expect(await draftBody({ ...FIELDS, city: "جدة", district: "العليا" })).toEqual({ ok: false, message: "اختر حياً من أحياء جدة" });
    expect(calls.filter((c) => c.call.startsWith("POST"))).toEqual([]);
  });

  it("a catalogue that cannot be read: the fetch's own sentence, or the composer's line for an answer not its shape", async () => {
    const { draftBody } = await import("@/components/properties/apiPropertyEngine");
    const { forgetPlaceIds } = await import("@/lib/api/placeIds");
    api({ "GET /api/v1/places": "throws" });
    expect(await draftBody(FIELDS)).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    forgetPlaceIds();
    api({ "GET /api/v1/places": [200, { cities: "nope" }] });
    expect(await draftBody(FIELDS)).toEqual({ ok: false, message: "تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى" });
  });
});

describe("the place ids, as the app's PlaceNames matches them", () => {
  it("the exact name, the first row that has it, a district only within its city; fetched once, a failure not kept", async () => {
    const { placeIdsFor } = await import("@/lib/api/placeIds");
    const failed = api({ "GET /api/v1/places": [503, { error: { code: "unavailable" } }] });
    expect(await placeIdsFor("الرياض", "")).toEqual({ ok: false, code: "unavailable" });
    expect(failed).toHaveLength(1);
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE] });
    expect(await placeIdsFor(" الرياض ", " العزيزية ")).toEqual({ ok: true, cityId: 10, districtId: 102 });
    expect(await placeIdsFor("جدة", "العزيزية")).toEqual({ ok: true, cityId: 11, districtId: 101 });
    expect(await placeIdsFor("جدة", "العليا")).toEqual({ ok: true, cityId: 11, districtId: null });
    expect(await placeIdsFor("مكة", "العليا")).toEqual({ ok: true, cityId: null, districtId: null });
    expect(await placeIdsFor("الرياض", "")).toEqual({ ok: true, cityId: 10, districtId: null });
    expect(calls).toHaveLength(1);
  });
});

describe("the number and the day, rule for rule the app's", () => {
  it("contactPhoneE164: the app's cases, on a declared fixture's number", async () => {
    const { contactPhoneE164 } = await import("@/lib/api/contactPhone");
    for (const typed of ["0590008020", "٠٥٩٠٠٠٨٠٢٠", "059 000 8020", "590008020", "00966590008020", "966590008020", "+966590008020", "(059) 000-8020"]) {
      expect(contactPhoneE164(typed), typed).toBe("+966590008020");
    }
    for (const typed of ["", "   ", "اتصل بي", "12345"]) expect(contactPhoneE164(typed), typed).toBeNull();
  });

  it("licenceDay: the day alone, and none for a shape that is not a real day", async () => {
    const { licenceDay } = await import("@/components/properties/apiPropertyEngine");
    expect(licenceDay("2027-03-01")).toBe("2027-03-01");
    expect(licenceDay(" 2027-03-01T12:00:00 ")).toBe("2027-03-01");
    expect(licenceDay("2028-02-29")).toBe("2028-02-29");
    for (const raw of ["", "2027-13-45", "2027-02-29", "01/03/2027"]) expect(licenceDay(raw), raw).toBeNull();
  });

  it("licenceInputDay: the day a stored expiry starts with, as written; the instant's day for any other shape (W-2j)", async () => {
    const { licenceInputDay } = await import("@/lib/models/property");
    // Read through UTC, Riyadh's midnight was the day before: an edit would have moved the licence back a day.
    expect(licenceInputDay("2027-03-01T00:00:00+03:00")).toBe("2027-03-01");
    expect(licenceInputDay("2027-03-01 12:00:00.000000")).toBe("2027-03-01");
    expect(licenceInputDay(" 2027-03-01 ")).toBe("2027-03-01");
    // Any other shape reads as before, the day of the instant it names in UTC (an expanded year, here).
    expect(licenceInputDay("+002027-03-01T12:00:00Z")).toBe("2027-03-01");
    for (const raw of ["", "قريباً"]) expect(licenceInputDay(raw), raw).toBe("");
  });

  it("mapsUrlOrEmpty: the app's hosts and paths, as typed and trimmed, 500 characters at most", async () => {
    const { mapsUrlOrEmpty } = await import("@/lib/api/mapsUrl");
    for (const ok of ["https://maps.app.goo.gl/abc", "http://maps.google.com/?q=1", "https://maps.apple.com/?ll=1,2", "https://www.google.com/maps/place/x", "https://google.com/maps", "https://goo.gl/maps/abc"]) {
      expect(mapsUrlOrEmpty(` ${ok} `), ok).toBe(ok);
    }
    for (const no of ["", "maps.google.com/x", "javascript:alert(1)", "ftp://maps.google.com/", "https://www.google.com/search?q=1", "https://goo.gl/abc", "https://evil.example/maps", `https://maps.google.com/${"a".repeat(480)}`]) {
      expect(mapsUrlOrEmpty(no), no.slice(0, 40)).toBe("");
    }
  });
});

describe("a refusal, as the app's composer reads it", () => {
  it("by its reason, else its code, in the app's words; anything else the composer's own line, which is the app's", async () => {
    const { composerMessage, SEND_FAILED } = await import("@/components/properties/apiPropertyEngine");
    expect(composerMessage({ code: "forbidden", reason: "nafath_required" })).toBe("وثّق هويتك عبر النفاذ الوطني أولًا — لا يمكن النشر أو التواصل مع أحد قبل التوثيق");
    expect(composerMessage({ code: "conflict", reason: "unknown_type" })).toBe("نوع العقار غير معروف — اختر نوعاً من القائمة");
    expect(composerMessage({ code: "conflict", reason: "offer_not_for_type" })).toBe("نوع العرض لا يناسب نوع العقار المختار");
    expect(composerMessage({ code: "licence_expired" })).toBe("انتهت صلاحية رخصة الإعلان");
    expect(composerMessage({ code: "needs_photos" })).toBe("يحتاج الإعلان العقاري إلى ثلاث صور على الأقل");
    expect(composerMessage({ code: "conflict", reason: "a_reason_nobody_named" })).toBe(SEND_FAILED);
    expect(composerMessage({ code: "teapot" })).toBe(SEND_FAILED);
    const page = repo("mobile-app/lib/ui/pages/property_form_page.dart");
    // Through the app's shared table (R22-P45-3): kApiMessages by the code, else the page's own line.
    expect(page).toContain(`setState(() => _error = writeFailureText(code, otherwise: '${SEND_FAILED}'));`);
    expect(repo("mobile-app/lib/data/api/api_messages.dart")).toMatch(
      /String writeFailureText\(String\? error, \{required String otherwise\}\) =>\s+kApiMessages\[error\] \?\? otherwise;/,
    );
    expect(repo("mobile-app/lib/logic/properties_cubit/properties_cubit.dart")).toContain("return reason is String ? reason : error.code;");
  });
});

describe("the server's cap of five waiting adverts (0388)", () => {
  it("is said in the sentence the app's composer says before it sends, with the app's number", async () => {
    const { composerMessage, TOO_MANY_PENDING_PROPERTIES } = await import("@/components/properties/apiPropertyEngine");
    expect(composerMessage({ code: "conflict", reason: "too_many_pending_properties" })).toBe(TOO_MANY_PENDING_PROPERTIES);
    const page = repo("mobile-app/lib/ui/pages/property_form_page.dart");
    const cubit = repo("mobile-app/lib/logic/properties_cubit/properties_cubit.dart");
    const n = /static const int maxPendingPerUser = (\d+);/.exec(cubit)?.[1];
    expect(n, "the app's cap").toBe("5");
    // Said FIRST on a send since 83ddc56a, from one constant (PropertyFormPageCap).
    expect(page).toContain("'لديك ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد';");
    expect(page).toMatch(/abstract final class PropertyFormPageCap \{\s+static const String text =/);
    expect(TOO_MANY_PENDING_PROPERTIES).toBe(`لديك ${n} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد`);
  });
});

describe("the new backend's engine", () => {
  it("publishes to G7 with the draft, and reads a refusal as the app's composer does", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/properties": [200, { id: "p-1", slug: "villa-p1", status: "pending" }] });
    const { apiPropertyEngine } = await import("@/components/properties/apiPropertyEngine");
    expect(await apiPropertyEngine.publish(FIELDS, null)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: "GET /api/v1/places" }, { call: "POST /api/v1/properties", body: BODY }]);
    api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/properties": [422, { error: { code: "licence_expired", field: "adLicenseExpiry" } }] });
    expect(await apiPropertyEngine.publish(FIELDS, null)).toEqual({ ok: false, message: "انتهت صلاحية رخصة الإعلان" });
    api({ "GET /api/v1/places": [200, CATALOGUE], "POST /api/v1/properties": [403, { error: { code: "forbidden", reason: "nafath_required" } }] });
    expect(await apiPropertyEngine.publish(FIELDS, null)).toEqual({ ok: false, message: "وثّق هويتك عبر النفاذ الوطني أولًا — لا يمكن النشر أو التواصل مع أحد قبل التوثيق" });
  });

  it("a draft refused before sending sends nothing", async () => {
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE] });
    const { apiPropertyEngine } = await import("@/components/properties/apiPropertyEngine");
    expect(await apiPropertyEngine.publish({ ...FIELDS, contactPhone: "اتصل بي" }, null)).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await apiPropertyEngine.resubmit({ id: "p-1" } as never, { ...FIELDS, city: "مدينة لا توجد" }, null))
      .toEqual({ ok: false, message: "المدينة غير معروفة، اختر مدينة من القائمة" });
    expect(calls.filter((c) => !c.call.startsWith("GET /api/v1/places"))).toEqual([]);
  });

  it("an edit: G8 with the ad as it now stands, each photo by its upload or kept by its address, in the form's order (W-2j)", async () => {
    const kept = "https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg";
    const calls = api({ "GET /api/v1/places": [200, CATALOGUE], "PUT /api/v1/properties/p-1": [200, { id: "p-1", status: "pending" }] });
    const { apiPropertyEngine } = await import("@/components/properties/apiPropertyEngine");
    const fields = { ...FIELDS, photos: [photo(1), { url: kept, uploadId: null }, photo(3)] };
    expect(await apiPropertyEngine.resubmit({ id: "p-1" } as never, fields, null)).toEqual({ ok: true });
    const { uploadIds: _none, ...rest } = BODY;
    expect(calls).toEqual([{ call: "GET /api/v1/places" }, {
      call: "PUT /api/v1/properties/p-1",
      body: { ...rest, photos: [{ uploadId: "u-1" }, { keep: kept }, { uploadId: "u-3" }] },
    }]);
    for (const [reason, sentence] of [
      ["photo_gone", "إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ"],
      ["photo_has_upload", "تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ"],
    ]) {
      api({ "GET /api/v1/places": [200, CATALOGUE], "PUT /api/v1/properties/p-1": [409, { error: { code: "conflict", reason, field: "photos" } }] });
      expect(await apiPropertyEngine.resubmit({ id: "p-1" } as never, fields, null), reason).toEqual({ ok: false, message: sentence });
    }
  });

  it("a photo: re-encoded, put to the store, its address and its upload; a refusal thrown in the app's words", async () => {
    const { apiPropertyEngine } = await import("@/components/properties/apiPropertyEngine");
    const { uploadFailureLine } = await import("@/lib/uploadRefused");
    const file = { name: "a.jpg" } as unknown as File;
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } };
    pipe.upload = { ok: true, status: 200, data: { id: "u-9", url: "https://files.mokawlon.com/public/images/u9.webp" } };
    expect(await apiPropertyEngine.upload(file)).toEqual({ url: "https://files.mokawlon.com/public/images/u9.webp", uploadId: "u-9" });
    expect(pipe.sent).toEqual([{ contentType: "image/webp", full: "FULL", rungs: { medium: "M", small: "S" } }]);
    pipe.ladder = { ok: false, code: "unsupported_type" };
    const notAPhoto = await apiPropertyEngine.upload(file).catch((e: unknown) => e);
    expect(uploadFailureLine(notAPhoto)).toBe("نوع الملف غير مدعوم، اختر صورة");
    pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL" };
    pipe.upload = { ok: false, status: 429, error: { code: "upload_daily_limit" } };
    const capped = await apiPropertyEngine.upload(file).catch((e: unknown) => e);
    expect(uploadFailureLine(capped)).toBe("وصلت إلى الحد اليومي لرفع الصور، حاول غدًا");
    // A photo U2 did not find is told as a photo, never as the ad's line (the W-2i review's F2).
    pipe.upload = { ok: false, status: 409, error: { code: "conflict", reason: "nothing_uploaded" } };
    const missing = await apiPropertyEngine.upload(file).catch((e: unknown) => e);
    expect(uploadFailureLine(missing)).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    pipe.upload = { ok: false, status: 409, error: { code: "conflict", reason: "a_reason_nobody_named" } };
    expect(uploadFailureLine(await apiPropertyEngine.upload(file).catch((e: unknown) => e))).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
  });
});

describe("Firebase's engine is the form's write, moved", () => {
  const owner = { phone: "+966590008020", name: "مالك تجربة", imageUrl: "https://firebasestorage.googleapis.com/b/o.jpg" };
  const NOW = new Date("2026-10-23T09:00:00Z");

  it("a new ad: the document the form wrote, then the review queue's doorbell", async () => {
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    const { firebasePropertyEngine } = await import("@/components/properties/firebasePropertyEngine");
    const { riyadhStamp } = await import("@/lib/models/askedService");
    const { MODERATOR_PHONES } = await import("@/lib/auth/moderators");
    const { propertySubmitted } = await import("@/lib/notifications/events");
    expect(await firebasePropertyEngine.publish(FIELDS, owner)).toEqual({ ok: true });
    expect(store.writes).toEqual([{
      op: "set", path: "properties/new-id",
      data: {
        title: "فيلا للاختبار", description: "وصف فيلا للاختبار يكفي عشرين حرفاً", ownerPhone: owner.phone, ownerName: owner.name,
        ownerImageUrl: owner.imageUrl, contactPhone: "059 000 8020", advertiserRole: "broker", propertyType: "villa", offerType: "sale",
        offerGroup: "sale", region: "الرياض", city: "الرياض", placeTags: expect.arrayContaining(["الرياض", "d:الرياض:العزيزية"]), district: "العزيزية",
        locationUrl: "https://maps.app.goo.gl/abc", lat: 24.7, lng: 46.6, nationalAddress: "", area: 300, price: 1500000,
        priceNegotiable: true, images: [photo(1).url, photo(2).url, photo(3).url], specs: { rooms: 4, furnished: true },
        adLicenseNumber: "LIC-77", adLicenseExpiry: riyadhStamp(new Date("2027-03-01T12:00:00")), falLicenseNumber: "FAL-12",
        extraLicenseNumber: "", hasDisputes: true, rightsNotes: "رهن قائم", date: riyadhStamp(NOW),
        expiresAt: riyadhStamp(new Date(NOW.getTime() + 60 * 24 * 60 * 60 * 1000)), status: "pending", dealStatus: "available", isActive: true,
      },
    }]);
    expect(store.notified).toEqual([[MODERATOR_PHONES, propertySubmitted({ propertyId: "new-id", title: "فيلا للاختبار", ownerName: owner.name, ownerPhone: owner.phone })]]);
  });

  it("an edit: the ad's own document, its date and deal kept, its review cleared; «مطلوب» writes no photo and no licence", async () => {
    const { firebasePropertyEngine } = await import("@/components/properties/firebasePropertyEngine");
    const existing = { id: "p-7", date: "2026-01-01 10:00:00.000000", dealStatus: "reserved", isActive: false } as never;
    expect(await firebasePropertyEngine.resubmit(existing, { ...FIELDS, offer: "wantedBuy" }, owner)).toEqual({ ok: true });
    expect(store.writes).toHaveLength(1);
    expect(store.writes[0]).toMatchObject({ op: "update", path: "properties/p-7" });
    expect(store.writes[0].data).toMatchObject({
      date: "2026-01-01 10:00:00.000000", dealStatus: "reserved", isActive: false, reviewNote: "", reviewedAt: "", reviewedBy: "",
      images: [], adLicenseNumber: "", adLicenseExpiry: "", offerGroup: "wanted",
    });
    expect(store.notified).toHaveLength(1);
  });

  it("a write the rules refuse, any other failure, and no snapshot: the form's lines, nothing rung", async () => {
    const { firebasePropertyEngine, REFUSED_BY_RULES, PUBLISH_FAILED } = await import("@/components/properties/firebasePropertyEngine");
    expect(REFUSED_BY_RULES).toBe("تعذر النشر: تأكد من تسجيل الدخول ومن اكتمال البيانات المطلوبة (ومنها ترخيص الإعلان)");
    expect(PUBLISH_FAILED).toBe("تعذر النشر، برجاء المحاولة مرة أخرى");
    store.fail = { code: "permission-denied" };
    expect(await firebasePropertyEngine.publish(FIELDS, owner)).toEqual({ ok: false, message: REFUSED_BY_RULES });
    store.fail = { code: "unavailable" };
    expect(await firebasePropertyEngine.publish(FIELDS, owner)).toEqual({ ok: false, message: PUBLISH_FAILED });
    store.fail = null;
    expect(await firebasePropertyEngine.publish(FIELDS, null)).toEqual({ ok: false, message: PUBLISH_FAILED });
    expect(store.writes).toEqual([]);
    expect(store.notified).toEqual([]);
  });

  it("a photo goes up through Firebase's uploader, with no upload behind it", async () => {
    const { firebasePropertyEngine } = await import("@/components/properties/firebasePropertyEngine");
    const file = { name: "a.jpg" } as unknown as File;
    expect(await firebasePropertyEngine.upload(file)).toEqual({ url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null });
    expect(store.uploaded).toEqual([file]);
  });
});

describe("the composer's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadPropertyEngine } = await import("@/components/properties/propertyChoice");
      const { apiPropertyEngine } = await import("@/components/properties/apiPropertyEngine");
      const { firebasePropertyEngine } = await import("@/components/properties/firebasePropertyEngine");
      expect(await loadPropertyEngine(), String(built)).toBe(want === "api" ? apiPropertyEngine : firebasePropertyEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/properties/propertyChoice.ts");
    const both = ["./apiPropertyEngine", "./firebasePropertyEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/properties/propertyChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the form", () => {
  const form = read("components/properties/PropertyForm.tsx");

  it("asks only its engine: a photo through it, the upload kept beside its address; a save through it, the list only when done", () => {
    expect(form).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|notifyMany|MODERATOR_PHONES|setDoc|updateDoc/);
    expect(form).toMatch(/const engine = await loadPropertyEngine\(\);\s+const sent = await engine\.upload\(file\);\s+if \(sent\.uploadId\) uploads\.current\.set\(sent\.url, sent\.uploadId\);/);
    expect(form).toContain("photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),");
    expect(form).toMatch(/const done = existing\s+\? await engine\.resubmit\(existing, fields, owner\)\s+: await engine\.publish\(fields, owner\);/);
    // Sent: the draft goes first (83ddc56a's `_clearDraft`), then the list.
    expect(form).toMatch(/if \(done\.ok\) \{\s+(?:\/\/[^\n]*\s+)?sent\.current = true;\s+if \(drafts\) clearDraft\(drafts\);\s+router\.replace\("\/me\/properties"\);\s+return;\s+\}\s+setError\(done\.message\);/);
    expect(form).toContain("upload={pickPhoto}");
    // An edit's photos start with the uploads behind them (W-2j), and its licence's day is read as written.
    expect(form).toContain("const uploads = useRef(new Map<string, string>(Object.entries(existingUploads ?? {})));");
    expect(form).toMatch(/if \(freshLicence \|\| !existing\?\.adLicenseExpiry\) return "";\s+return licenceInputDay\(existing\.adLicenseExpiry\);/);
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a photo or a save fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/properties/PropertyForm.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: the build follows the chooser's api side down to the API's client, and leaves Firebase's engine out.
    expect(files).toEqual(expect.arrayContaining(["components/properties/apiPropertyEngine.ts", "lib/api/properties.ts", "lib/api/placeIds.ts"]));
    expect(files).not.toContain("components/properties/firebasePropertyEngine.ts");
    expect([...staticReach(SRC, ["components/properties/PropertyForm.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/properties/firebasePropertyEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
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
  async function run(mode: "api" | "firebase", me: unknown, edit?: string) {
    server.mode = mode;
    server.me = me;
    const { default: NewPropertyPage } = await import("@/app/me/properties/new/page");
    return NewPropertyPage({ searchParams: Promise.resolve(edit === undefined ? {} : { edit }) });
  }

  // W-5d's review (W1): the new backend's form shows no number of the visitor's, so the composer hands it none — a prop
  // of a client component is in the page — in each of its returns and in the edited advert it builds.
  it("on the new backend: the account and the gate as the visitor; the form with no number of the visitor's and no snapshot; Firebase never asked", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    const { NafathBanner } = await import("@/components/me/NafathNotice");
    const page = await run("api", ME);
    // The account's Nafath and the gate go to the form, which asks at its last step (ff096127): no banner over it.
    expect(all(page, PropertyForm).map((e) => e.props)).toEqual([{ phone: "", owner: null, existing: undefined, existingUploads: undefined, nafathVerified: false, nafathGate: { requiredForPublishers: false } }]);
    expect(all(page, NafathBanner)).toEqual([]);
    expect(server.asked).toEqual(["currentMe"]);
  });

  // The cap said first (83ddc56a) counts as the app's form counts it, «by whatever [mine] holds»: the waiting ads among
  // «عقاراتي»'s first page, core's own read of it, in the visitor's one transaction. No statement of the website's own.
  it("on the new backend, a new ad's count of waiting ads: «عقاراتي»'s first page as the visitor (core's myProperties), the pending ones that stand", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    server.runAlso = true;
    const ad = (id: string, status: string, takenDown = false) => ({
      id, slug: id, title: "إعلان للاختبار", property_type: "villa", offer_type: "sale", offer_group: "sale", price: null,
      status, review_note: "", deal_status: "available", is_active: true, owner_visible: true, ad_license_number: "",
      ad_license_expiry: null, licence_lapsed: false, posted_at: "2026-11-01T09:00:00Z", expires_at: null, photos: 0,
      views: 0, taken_down: takenDown, sort_key: "2026-11-01 09:00:00+00",
    });
    server.answer = (text) => (text.includes("FROM properties p")
      ? [ad("a", "pending"), ad("b", "approved"), ad("c", "pending"), ad("d", "rejected"), ad("e", "pending", true)] : []);
    const page = await run("api", ME);
    expect(all(page, PropertyForm).map((e) => e.props.pendingCount)).toEqual([2]);
    expect(server.asked).toEqual(["currentMe"]);
    // One statement, core's owner list: the visitor's own rows, fifty and one to see past them, no cursor, every deal.
    expect(server.statements).toHaveLength(1);
    expect(server.statements[0].text).toContain("WHERE p.owner_id = app_account_id()");
    expect(server.statements[0].values).toEqual([51, null, null, null]);
  });

  it("on the new backend with نفاذ required and the visitor not verified: the form, which asks for Nafath at its last step — no block (ff096127)", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    const { NafathPublishBlock } = await import("@/components/me/NafathNotice");
    const page = await run("api", { ...ME, gate: { requiredForPublishers: true } });
    expect(all(page, PropertyForm).map((e) => [e.props.nafathVerified, e.props.nafathGate])).toEqual([[false, { requiredForPublishers: true }]]);
    expect(all(page, NafathPublishBlock)).toEqual([]);
    const verified = await run("api", { me: { ...ME.me, nafathVerified: true }, gate: { requiredForPublishers: true } });
    expect(all(verified, PropertyForm)).toHaveLength(1);
  });

  it("on the new backend nobody signed in, with ?edit= too, goes to sign in", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties%2Fnew");
    server.visitor = false;
    await expect(run("api", ME, "01a166ce-1795-78d1-bffa-4be68e098eb7")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties%2Fnew");
    expect(server.asked).toEqual(["currentMe", "redirect /login?next=%2Fme%2Fproperties%2Fnew", "asVisitor", "redirect /login?next=%2Fme%2Fproperties%2Fnew"]);
  });

  /** The database's answers to core's statements for A and one of A's ads: two photos with uploads, one kept by address. */
  const KEPT = "https://firebasestorage.googleapis.com/v0/b/x/o/legacy.jpg";
  function database(mine: boolean) {
    server.answer = (text) => {
      if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: true, has_profile: false, verification_status: "none" }];
      // The server's switch, as core's nafathGate asks it since 0498 (05a176a4d): the database's own nafath_required(),
      // which reads app_config's `nafath` row; before, core read that row itself («FROM app_config»).
      if (text.includes("SELECT nafath_required() AS required")) return [{ required: true }];
      if (text.includes("FROM properties p")) {
        return mine ? [{
          id: "01a166ce-1795-78d1-bffa-4be68e098eb7", slug: "شقة-p1", status: "rejected", review_note: "الصور غير واضحة", deal_status: "available", is_active: true,
          owner_visible: true, posted_at: "2026-10-01T09:00:00Z", expires_at: "2026-12-01T09:00:00Z", licence_lapsed: false,
          title: "شقة للاختبار", description: "وصف شقة للاختبار يكفي عشرين حرفاً", property_type: "apartment", offer_type: "sale",
          offer_group: "sale", advertiser_role: "broker", contact_phone: "+966590008020", city_id: 10, district_id: 100,
          lng: 46.6, lat: 24.7, location_url: "", national_address: "", area: "150", price: null, price_negotiable: true,
          ad_license_number: "LIC-77", ad_license_expiry: "2027-03-01", fal_license_number: "FAL-12", extra_license_number: "",
          has_disputes: false, rights_notes: "", specs: { rooms: 3 },
          // What the publisher checks say of it (0484): its ad licence checked at REGA, its broker's FAL current.
          ad_licence_checked: true, fal_verified: true, nafath_verified: true, fal_hidden: false,
          // The migrated address twice, as the ETL loads a Firestore ad whose images repeat one (the W-2j review's F1).
          photos: [{ uploadId: "u-1", url: photo(1).url }, { uploadId: null, url: KEPT }, { uploadId: "u-3", url: photo(3).url }, { uploadId: null, url: KEPT }],
        }] : [];
      }
      if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
      if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
      if (text.includes("FROM districts")) return [{ id: 100, city_id: 10, name_ar: "العليا" }];
      return [];
    };
  }

  it("on the new backend with ?edit=: the visitor's own ad, as its owner, in one transaction, its place by name and each photo's upload (W-2j)", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    database(true);
    const page = await run("api", ME, "01a166ce-1795-78d1-bffa-4be68e098eb7");
    const [form] = all(page, PropertyForm).map((e) => e.props as { phone: string; owner: unknown; existing: Record<string, unknown>; existingUploads: unknown });
    expect(form.phone).toBe("");
    expect(form.owner).toBeNull();
    expect(form.existing).toMatchObject({
      id: "01a166ce-1795-78d1-bffa-4be68e098eb7", title: "شقة للاختبار", propertyType: "apartment", offerType: "sale", advertiserRole: "broker",
      contactPhone: "+966590008020", city: "الرياض", district: "العليا", lat: 24.7, lng: 46.6, area: 150, price: 0,
      priceNegotiable: true, images: [photo(1).url, KEPT, photo(3).url], specs: { rooms: 3 }, adLicenseNumber: "LIC-77",
      adLicenseExpiry: "2027-03-01T00:00:00+03:00", falLicenseNumber: "FAL-12", status: "rejected", reviewNote: "الصور غير واضحة",
      ownerPhone: "",
    });
    // The checks beside the ad, as core answers them: the form lets the ad's own licence check stand while it fits.
    expect(form.existing).toMatchObject({ adLicenceChecked: true, falVerified: true, falHidden: false });
    expect(form.existingUploads).toEqual({ [photo(1).url]: "u-1", [photo(3).url]: "u-3" });
    // The edit is not blocked by نفاذ (a create-only rule), and the visitor here is verified besides.
    expect(server.asked).toEqual(["asVisitor"]);
    const props = server.statements.find((s) => s.text.includes("FROM properties p"));
    expect(props?.text).toContain("p.owner_id = app_account_id()");
    expect(props?.values).toEqual(["01a166ce-1795-78d1-bffa-4be68e098eb7"]);
  });

  it("on the new backend, ?edit= that is no ad's id — a Firebase-era link, a mistyped one, a repeated one — opens a new ad, nothing bound (the W-2j review's F2)", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    database(true);
    for (const edit of ["p-2", "abc", "kQ3xVb9TzR2mN8pL4wYs", "01a166ce-1795-78d1-bffa-4be68e098eb"]) {
      server.asked.length = 0;
      server.statements.length = 0;
      const page = await run("api", { ...ME, gate: { requiredForPublishers: false } }, edit);
      expect(all(page, PropertyForm).map((e) => e.props), edit).toEqual([{ phone: "", owner: null, existing: undefined, existingUploads: undefined, nafathVerified: false, nafathGate: { requiredForPublishers: false } }]);
      expect(server.asked, edit).toEqual(["currentMe"]);
      expect(server.statements, edit).toEqual([]);
    }
    // A repeated ?edit= (an array) is taken as none, in either build.
    server.asked.length = 0;
    server.mode = "api";
    server.me = { ...ME, gate: { requiredForPublishers: false } };
    const { default: NewPropertyPage } = await import("@/app/me/properties/new/page");
    const page = await NewPropertyPage({ searchParams: Promise.resolve({ edit: ["01a166ce-1795-78d1-bffa-4be68e098eb7", "x"] }) });
    expect(all(page, PropertyForm).map((e) => (e.props as { existing?: unknown }).existing)).toEqual([undefined]);
    expect(server.asked).toEqual(["currentMe"]);
  });

  it("a migrated photo's repeats once, as the app's edit read takes them; a photo with an upload always (photosOnce)", async () => {
    const { photosOnce } = await import("@/lib/data/myPropertyDetail");
    const a = { uploadId: null, url: "https://x/a.jpg" }, b = { uploadId: null, url: "https://x/b.jpg" };
    const u1 = { uploadId: "u-1", url: "https://x/a.jpg" }, u2 = { uploadId: "u-2", url: "https://x/a.jpg" };
    expect(photosOnce([a, b, a, b, a])).toEqual([a, b]);
    // An address-only photo is not dropped for an upload's address, nor an upload for anything (the app's rule).
    expect(photosOnce([u1, a, u2, a])).toEqual([u1, a, u2]);
    expect(photosOnce([])).toEqual([]);
  });

  it("on the new backend, ?edit= of an ad that is not the visitor's opens the composer as a new ad, as Firebase's page does", async () => {
    const { PropertyForm } = await import("@/components/properties/PropertyForm");
    database(false);
    const page = await run("api", { ...ME, gate: { requiredForPublishers: false } }, "01a166ce-17a4-7e77-8742-d966cd121081");
    // The server's own gate and the account's flag (the database stand-in's) go to the form, which asks at its last step.
    expect(all(page, PropertyForm).map((e) => e.props)).toEqual([{
      phone: "", owner: null, existing: undefined, existingUploads: {}, nafathVerified: true, nafathGate: { requiredForPublishers: true },
    }]);
    expect(server.statements.some((s) => s.text.includes("FROM cities"))).toBe(false);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend", async () => {
    await expect(run("firebase", ME)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties%2Fnew");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fproperties%2Fnew"]);
  });
});
