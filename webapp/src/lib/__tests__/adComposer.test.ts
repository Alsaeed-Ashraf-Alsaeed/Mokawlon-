// منصة مقاولون — the sponsored-ad composer (/me/ads/new, W-5b): the new backend's engine (the draft as the app's API
// build makes it, its photos through the store, its refusals in the app's words, an edit's photos kept or sent by their
// uploads), Firebase's write moved out of the form word for word, the choice between them, the form asking only its
// engine, the page's branches, core's row read into the form's ad, and what a build for the new backend downloads with
// the form.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";
import type { AdFields } from "@/components/me/adFormEngine";

// Firebase's engine writes the document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({
  writes: [] as Array<{ path: string; data: Record<string, unknown>; options: unknown }>,
  fail: null as null | { code: string },
  notified: [] as unknown[][],
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, name: string) => ({ collection: name }),
  doc: (...args: unknown[]) => (args.length === 1
    ? { id: "new-id", path: `${(args[0] as { collection: string }).collection}/new-id` }
    : { id: String(args[2]), path: `${String(args[1])}/${String(args[2])}` }),
  setDoc: async (ref: { path: string }, data: Record<string, unknown>, options: unknown) => {
    if (store.fail) throw store.fail;
    store.writes.push({ path: ref.path, data, options });
  },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/notifications/send", () => ({ notifyMany: (...a: unknown[]) => { store.notified.push(a); } }));
vi.mock("@/lib/uploadImage", () => ({
  ACCEPTED: "image/*",
  uploadPublicImage: async () => ({ url: "https://firebasestorage.googleapis.com/b/p.jpg", path: "p" }),
}));
// The new backend's photo pipeline, stood in: the re-encoding and the upload (each is W-2d's, tested there).
const pipe = vi.hoisted(() => ({ ladder: null as unknown, upload: null as unknown, sent: [] as unknown[] }));
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => pipe.ladder }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async (p: unknown) => (pipe.sent.push(p), pipe.upload) }));
// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", me: null as unknown, asked: [] as string[], visitor: true,
  statements: [] as Array<{ text: string; values?: unknown[] }>,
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
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/data/contractors", () => ({ getContractor: async () => (server.asked.push("getContractor"), null) }));
vi.mock("@/lib/data/ads", () => ({ myAd: async () => (server.asked.push("firebase myAd"), null) }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { server.asked.push("adminDb"); throw new Error("no Admin SDK here"); } }));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async (row: { cityId: number | null }) => (server.asked.push(`city ${row.cityId}`), { city: row.cityId === 10 ? "الرياض" : null, district: null }) }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({
  trades: () => ({ tradeNames: async (ids: readonly number[]) => (server.asked.push(`trades ${ids.join(",")}`), ids.flatMap((id) => (id === 3 ? ["سباكة"] : id === 5 ? ["كهرباء"] : []))) }),
}));
vi.mock("@/components/me/AdForm", () => ({ AdForm: function AdForm() { return null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The function whose import()s run only when asked: the composer's fetch of its engine. */
const ON_DEMAND: Record<string, string[]> = { "components/me/adFormChoice.ts": ["loadAdFormEngine"] };

/** The two catalogues as GET /places and GET /trades answer them. */
const PLACES = { regions: [], cities: [{ id: 10, name: "الرياض", regionId: 1 }, { id: 11, name: "جدة", regionId: 2 }], districts: [] };
const TRADES = { items: [{ id: 3, label: "سباكة" }, { id: 5, label: "كهرباء" }, { id: 8, label: "دهانات" }] };
const CATALOGUES = { "GET /api/v1/places": [200, PLACES] as [number, unknown], "GET /api/v1/trades": [200, TRADES] as [number, unknown] };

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

const FIELDS: AdFields = {
  kind: "seeking", title: "  سباك للرياض  ", details: " تفاصيل ", price: " ١٢٥٠ ريال ", location: "الرياض",
  contactPhone: "0551100001", services: ["سباكة", "كهرباء", "سباكة"],
  photos: [{ url: "https://files.mokawlon.com/public/images/a.webp", uploadId: "u-1" }, { url: "https://files.mokawlon.com/public/images/b.webp", uploadId: "u-2" }],
};

beforeEach(async () => {
  store.writes.length = 0; store.notified.length = 0; store.fail = null; pipe.sent.length = 0;
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
  (await import("@/lib/api/catalogues")).forgetCatalogues();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

/** The app's own line for a send that failed with no reason (sponsored_ad_form_page.dart's writeFailureText `otherwise`). */
const AD_SEND_FAILED = (() => {
  const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/sponsored_ad_form_page.dart"), "utf8");
  const line = dart.match(/writeFailureText\(code, otherwise: '([^']+)'\)/);
  if (!line) throw new Error("the app's otherwise line was not found");
  return line[1];
})();

describe("the new backend's composer", () => {
  it("a new ad is I3's body as the app drafts it: the kind's name, the city's id and no district, the words as priceText, the contact in E.164, the trades by id once each, the uploads", async () => {
    const calls = api({ ...CATALOGUES, "POST /api/v1/ads": [200, { id: "a-1", slug: "s", status: "pending" }] });
    const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
    expect(await apiAdFormEngine.publish(FIELDS, null)).toEqual({ ok: true });
    expect(calls.find((c) => c.call === "POST /api/v1/ads")?.body).toStrictEqual({
      title: "سباك للرياض", details: "تفاصيل", kind: "seeking", contactPhone: "+966551100001", cityId: 10, districtId: null,
      locationUrl: "", priceText: "١٢٥٠ ريال", tradeIds: [3, 5], uploadIds: ["u-1", "u-2"],
    });
  });

  it("an edit is I4's: each photo by its upload, or kept by its address when it has none, in the form's order", async () => {
    const calls = api({ ...CATALOGUES, "PUT /api/v1/ads/a-9": [200, { id: "a-9" }] });
    const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
    const { adFromJson } = await import("@/lib/models/sponsoredAd");
    const fields = { ...FIELDS, photos: [{ url: "https://old.example/x.jpg", uploadId: null }, { url: "https://files.mokawlon.com/public/images/a.webp", uploadId: "u-1" }] };
    expect(await apiAdFormEngine.resubmit(adFromJson({}, "a-9"), fields, null)).toEqual({ ok: true });
    const body = calls.find((c) => c.call === "PUT /api/v1/ads/a-9")?.body as Record<string, unknown>;
    expect(body.photos).toStrictEqual([{ keep: "https://old.example/x.jpg" }, { uploadId: "u-1" }]);
    expect("uploadIds" in body).toBe(false);
    // I4's answer names the status: back into review, or — nothing changed — the one it had (0347), and the form says so.
    api({ ...CATALOGUES, "PUT /api/v1/ads/a-9": [200, { id: "a-9", status: "pending" }] });
    expect(await apiAdFormEngine.resubmit(adFromJson({}, "a-9"), fields, null)).toStrictEqual({ ok: true });
    for (const status of ["approved", "rejected"]) {
      api({ ...CATALOGUES, "PUT /api/v1/ads/a-9": [200, { id: "a-9", status }] });
      expect(await apiAdFormEngine.resubmit(adFromJson({}, "a-9"), fields, null), status).toStrictEqual({ ok: true, unchanged: true });
    }
  });

  it("refused before a byte is sent: a new ad's photo with no upload, a number no shape of a phone, a city or a trade the catalogue does not know, a catalogue that cannot be read", async () => {
    const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
    const { SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    const calls = api(CATALOGUES);
    expect(await apiAdFormEngine.publish({ ...FIELDS, photos: [{ url: "https://x/y.jpg", uploadId: null }] }, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.photo_not_uploaded });
    expect(await apiAdFormEngine.publish({ ...FIELDS, contactPhone: "12" }, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.invalid_phone });
    expect(await apiAdFormEngine.publish({ ...FIELDS, location: "مدينة لا توجد" }, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.unknown_city });
    expect(await apiAdFormEngine.publish({ ...FIELDS, services: ["ليست حرفة"] }, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.unknown_trade });
    expect(calls.filter((c) => c.call.startsWith("POST"))).toEqual([]);
    const { forgetCatalogues } = await import("@/lib/api/catalogues");
    forgetCatalogues();
    api({ "GET /api/v1/places": [200, PLACES], "GET /api/v1/trades": [503, { error: { code: "not_configured" } }] });
    expect(await apiAdFormEngine.publish(FIELDS, null)).toEqual({ ok: false, message: AD_SEND_FAILED });
  });

  it("a refusal reads as the app's sentence for its reason, else its code, else the composer's own line", async () => {
    const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
    const { SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    api({ ...CATALOGUES, "POST /api/v1/ads": [409, { error: { code: "conflict", reason: "photo_gone", field: "photos" } }] });
    expect(await apiAdFormEngine.publish(FIELDS, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.photo_gone });
    api({ ...CATALOGUES, "POST /api/v1/ads": [422, { error: { code: "too_many_trades", field: "tradeIds" } }] });
    expect(await apiAdFormEngine.publish(FIELDS, null)).toEqual({ ok: false, message: SIGN_IN_MESSAGES.too_many_trades });
    api({ ...CATALOGUES, "POST /api/v1/ads": [418, { error: { code: "teapot" } }] });
    expect(await apiAdFormEngine.publish(FIELDS, null)).toEqual({ ok: false, message: AD_SEND_FAILED });
  });

  it("a photo through the store: re-encoded, sent, answered by its address and upload; a refusal in the photo's words", async () => {
    const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
    const { UploadRefused } = await import("@/lib/uploadRefused");
    pipe.ladder = { ok: true, contentType: "image/webp", full: "F", rungs: { medium: "M", small: "S" } };
    pipe.upload = { ok: true, status: 200, data: { id: "u-7", url: "https://files.mokawlon.com/public/images/u7.webp" } };
    expect(await apiAdFormEngine.upload(new File(["x"], "x.jpg"))).toEqual({ url: "https://files.mokawlon.com/public/images/u7.webp", uploadId: "u-7" });
    expect(pipe.sent).toEqual([{ contentType: "image/webp", full: "F", rungs: { medium: "M", small: "S" } }]);
    pipe.upload = { ok: false, status: 429, error: { code: "upload_daily_limit" } };
    await expect(apiAdFormEngine.upload(new File(["x"], "x.jpg"))).rejects.toBeInstanceOf(UploadRefused);
    await expect(apiAdFormEngine.upload(new File(["x"], "x.jpg"))).rejects.toThrow("وصلت إلى الحد اليومي لرفع الصور، حاول غدًا");
  });
});

describe("Firebase's composer is the form's write, moved", () => {
  const OWNER = { phone: "+966590008011", name: "مؤسسة", imageUrl: "https://x/p.jpg" };
  it("a new ad: set at a fresh id, born pending, the snapshot and the addresses, no review fields; the moderators rung", async () => {
    const { firebaseAdFormEngine } = await import("@/components/me/firebaseAdFormEngine");
    expect(await firebaseAdFormEngine.publish(FIELDS, OWNER)).toEqual({ ok: true });
    expect(store.writes).toHaveLength(1);
    const w = store.writes[0];
    expect(w.path).toBe("sponsoredAds/new-id");
    expect(w.options).toEqual({});
    expect(Object.keys(w.data).sort()).toEqual(["contactPhone", "date", "details", "expiresAt", "images", "isActive", "kind", "location", "price",
      "publisherImageUrl", "publisherName", "publisherPhone", "services", "status", "title"]);
    expect([w.data.title, w.data.publisherPhone, w.data.status, w.data.images, w.data.contactPhone, w.data.price]).toEqual(
      ["سباك للرياض", "+966590008011", "pending", ["https://files.mokawlon.com/public/images/a.webp", "https://files.mokawlon.com/public/images/b.webp"], "0551100001", "١٢٥٠ ريال"]);
    expect(store.notified).toHaveLength(1);
  });

  it("an edit: merged at the ad's id with its first date carried; a refused write in the rules' words, any other in the form's; no snapshot, nothing written", async () => {
    const { firebaseAdFormEngine } = await import("@/components/me/firebaseAdFormEngine");
    const { adFromJson } = await import("@/lib/models/sponsoredAd");
    const existing = adFromJson({ date: "2026-10-01 10:00:00" }, "f-1");
    expect(await firebaseAdFormEngine.resubmit(existing, FIELDS, OWNER)).toEqual({ ok: true });
    expect([store.writes[0].path, store.writes[0].options, store.writes[0].data.date]).toEqual(["sponsoredAds/f-1", { merge: true }, "2026-10-01 10:00:00"]);
    store.fail = { code: "permission-denied" };
    expect(await firebaseAdFormEngine.publish(FIELDS, OWNER)).toEqual({ ok: false, message: "تعذر النشر: تأكد من أنك مسجل الدخول وأن البيانات ضمن الحدود المسموحة" });
    store.fail = { code: "unavailable" };
    expect(await firebaseAdFormEngine.publish(FIELDS, OWNER)).toEqual({ ok: false, message: AD_SEND_FAILED });
    store.fail = null; store.writes.length = 0;
    expect((await firebaseAdFormEngine.publish(FIELDS, null)).ok).toBe(false);
    expect(store.writes).toEqual([]);
  });

  it("a photo through Firebase's upload, with no upload id", async () => {
    const { firebaseAdFormEngine } = await import("@/components/me/firebaseAdFormEngine");
    expect(await firebaseAdFormEngine.upload(new File(["x"], "x.jpg"))).toEqual({ url: "https://firebasestorage.googleapis.com/b/p.jpg", uploadId: null });
  });
});

describe("the composer's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadAdFormEngine } = await import("@/components/me/adFormChoice");
      const { apiAdFormEngine } = await import("@/components/me/apiAdFormEngine");
      const { firebaseAdFormEngine } = await import("@/components/me/firebaseAdFormEngine");
      expect(await loadAdFormEngine(), String(built)).toBe(want === "api" ? apiAdFormEngine : firebaseAdFormEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/adFormChoice.ts");
    const both = ["./apiAdFormEngine", "./firebaseAdFormEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/adFormChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the form", () => {
  const form = read("components/me/AdForm.tsx");
  it("asks only its engine: a photo, a publish or a resubmit with the form's fields and the owner; to /me/ads only when it is done", () => {
    expect(form).toContain("const sent = await Promise.all(picked.map((f) => engine.upload(f)));");
    // The files are copied before the first await: the input clears its live FileList once it hands it over (W-5b's
    // browser run found nothing sent when the copy came after the engine's load).
    const pick = form.indexOf("const picked = Array.from(files).slice(0, room);");
    expect(pick).toBeGreaterThan(-1);
    expect(pick).toBeLessThan(form.indexOf("await loadAdFormEngine()"));
    // A photo's refusal stays beside the photos; a send's is said in the banner at the top (`say`, the app's _say).
    expect(form).toContain("setPhotoError(e instanceof UploadRefused ? e.message : UPLOAD_FAILED);");
    expect(form).toContain("const fields: AdFields = { kind, title, details, price, location, contactPhone, services, photos };");
    expect(form).toMatch(/const done = existing\s+\? await engine\.resubmit\(existing, fields, owner\)\s+: await engine\.publish\(fields, owner\);/);
    expect(form).toMatch(/if \(done\.ok\) \{(?:\s*\/\/[^\n]*)*\s+toast\(existing \? editToast\("advert", done\) : SENT_TOAST\.advert\);\s+setSent\(sentFace\(Boolean\(existing\), done\)\);\s+router\.replace\("\/me\/ads"\);\s+\} else say\(done\.message\);/);
    expect(form).toContain("(existing?.images ?? []).map((url) => ({ url, uploadId: existingUploads?.[url] ?? null })),");
    expect(form).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|setDoc|notifyMany|uploadPublicImage/);
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a publish fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/AdForm.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(["components/me/apiAdFormEngine.ts", "components/me/adFormChoice.ts", "lib/api/ads.ts"]));
    expect(files).not.toContain("components/me/firebaseAdFormEngine.ts");
    expect([...staticReach(SRC, ["components/me/firebaseAdFormEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });
});

describe("core's row as the form's ad (adFromMine)", () => {
  it("the city and trades by name, the words as the price, the number on the advert and no number of the publisher's, a repeated address once, each upload by its address", async () => {
    const { adFromMine } = await import("@/lib/data/myAdDetail");
    const m = {
      id: "a-1", slug: "s", title: "سباكة", details: "د", kind: "offering", priceText: "٥٠٠", price: 500, status: "rejected", reviewNote: "ن",
      isActive: true, ownerVisible: true, cityId: 10, tradeIds: [3], postedAt: "2026-10-20T10:00:00.000Z", expiresAt: null, contactPhone: "+966551100001", views: 0, takenDown: false,
      photos: [{ uploadId: null, url: "https://old/x.jpg" }, { uploadId: "u-1", url: "https://files/a.webp" }, { uploadId: null, url: "https://old/x.jpg" }],
    };
    const { ad, uploads } = adFromMine(m, { place: "الرياض", trades: ["سباكة"] });
    expect([ad.id, ad.location, ad.services, ad.price, ad.contactPhone, ad.publisherPhone, ad.images, ad.status, ad.reviewNote]).toEqual(
      ["a-1", "الرياض", ["سباكة"], "٥٠٠", "+966551100001", "", ["https://old/x.jpg", "https://files/a.webp"], "rejected", "ن"]);
    expect(uploads).toEqual({ "https://files/a.webp": "u-1" });
    expect(adFromMine({ ...m, contactPhone: null }, { place: null, trades: [] }).ad.contactPhone).toBe("");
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
  const ID = "01a17745-2f9e-7f81-a94a-4c4ce48927db";
  const ME = { id: "acc-1", phone: "+966590008011", name: "أحمد" };
  async function run(mode: "api" | "firebase", edit?: string | string[]) {
    server.mode = mode; server.asked.length = 0; server.statements.length = 0;
    const { default: NewAdPage } = await import("@/app/me/ads/new/page");
    return NewAdPage({ searchParams: Promise.resolve(edit === undefined ? {} : { edit }) });
  }
  beforeEach(() => {
    server.visitor = true; server.me = { me: ME, gate: { requiredForPublishers: false } };
    // readMe answers the account; myAd_ the ad.
    server.answer = (text) => (text.includes("FROM sponsored_ads") ? [{
      id: ID, slug: "s", title: "سباكة", details: "د", kind: "offering", price_text: "٥٠٠", price: "500", status: "approved", review_note: "", is_active: true,
      owner_visible: true, city_id: 10, posted_at: "2026-10-20T10:00:00Z", expires_at: null, contact_phone: "+966551100001",
      photos: [{ uploadId: "u-1", url: "https://files/a.webp" }], trade_ids: [3, 5],
    }] : [{ id: "acc-1", phone: "+966590008011", name: "أحمد", role: "customer" }]);
  });

  it("on the new backend, a new ad: no number of the visitor's handed (the contact starts empty, the W-5b review's F1), no owner, no ad; nothing of Firebase", async () => {
    const { AdForm } = await import("@/components/me/AdForm");
    const page = await run("api");
    expect(all(page, AdForm).map((e) => [Object.keys(e.props).sort(), e.props.owner, e.props.existing])).toEqual([[["existing", "existingUploads", "owner"], null, undefined]]);
    expect(server.asked).toEqual(["currentMe"]);
  });

  it("on the new backend, ?edit= an ad of the visitor's: read as its publisher in one transaction, its city and trades by name, its uploads by address", async () => {
    const { AdForm } = await import("@/components/me/AdForm");
    const page = await run("api", ID);
    expect(server.asked).toEqual(["asVisitor", "trades 3,5", "city 10"]);
    expect(server.statements.some((s) => s.text.includes("FROM sponsored_ads") && s.values?.[0] === ID)).toBe(true);
    const [el] = all(page, AdForm);
    const ad = el.props.existing as { id: string; location: string; services: string[]; contactPhone: string };
    expect([ad.id, ad.location, ad.services, ad.contactPhone, el.props.owner, el.props.existingUploads]).toEqual(
      [ID, "الرياض", ["سباكة", "كهرباء"], "+966551100001", null, { "https://files/a.webp": "u-1" }]);
  });

  it("on the new backend, ?edit= that is no ad's id asks nothing of the ad; one not the visitor's opens as new; repeated, as none", async () => {
    const { AdForm } = await import("@/components/me/AdForm");
    await run("api", "Fz3kX9q2LmNp8RtVwY1a");
    expect(server.asked).toEqual(["currentMe"]);
    await run("api", [ID, ID]);
    expect(server.asked).toEqual(["currentMe"]);
    server.answer = (text) => (text.includes("FROM sponsored_ads") ? [] : [{ id: "acc-1", phone: "+966590008011", name: "أحمد", role: "customer" }]);
    const page = await run("api", ID);
    expect(all(page, AdForm).map((e) => e.props.existing)).toEqual([undefined]);
  });

  it("nobody signed in goes to sign in, back to the composer; a Firebase build asks Firebase alone", async () => {
    server.me = null;
    await expect(run("api")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fads%2Fnew");
    server.visitor = false;
    await expect(run("api", ID)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fads%2Fnew");
    await expect(run("firebase", ID)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fads%2Fnew");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fads%2Fnew"]);
  });
});
