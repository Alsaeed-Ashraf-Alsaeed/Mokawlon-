// منصة مقاولون — the profile (W-2b): the editor's two engines and the choice between them, the editor asking only its
// engine and drawing no photo field in a build for the new backend, and the page's two branches.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import type { ProfileDraft } from "@/components/me/profileEngine";
import type { MeView } from "../../../../backend/core/src/me.ts";
import { readsBuiltSignIn, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes Firestore; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), updateDoc: vi.fn() }));
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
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
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/**
 * The functions whose import()s run only when asked (codeScan's walk, W-1g): the save's fetch of its engine, and the
 * picker's upload, which only a Firebase build draws (pinned below). Every other import() the walk meets is followed.
 */
const ON_DEMAND: Record<string, string[]> = {
  "components/me/profileChoice.ts": ["loadProfileEngine"],
  "components/me/ProfileEditor.tsx": ["pickPhoto"],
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
    calls.push(init?.body ? { call, body: JSON.parse(String(init.body)) } : { call });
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
  contractor: false, ...over,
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
    expect(await (await apiEngine()).save(draft({ contractor: true, services: ["كهرباء", "سباكة"] }))).toEqual({ ok: false, message: "حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى" });
    expect(writes(calls).map((c) => c.call)).toEqual(["PATCH /api/v1/me", "PUT /api/v1/me/services"]);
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

  it("draws no photo field in a build for the new backend, and loads the upload only when a photo is picked", () => {
    expect(editor).toContain('{builtSignIn !== "api" && (\n        <Field label="الصورة">');
    expect(editor).toContain('const { uploadPublicImage } = await import("@/lib/uploadImage");');
    expect(editor).toContain('import { ACCEPTED } from "@/lib/imageAccept";');
  });

  it("reaches no Firebase package but on demand, nor does what a save fetches in a build for the new backend, so /me/profile there downloads none of it", () => {
    const { files, packages } = staticReach(SRC, ["components/me/ProfileEditor.tsx"], ON_DEMAND);
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(["components/me/profileChoice.ts", "lib/imageAccept.ts"]));
    // A save fetches the chooser's api side in that build, the API engine and no more, and it reaches no Firebase.
    expect(apiSide("components/me/profileChoice.ts")).toEqual(["./apiProfileEngine"]);
    expect([...staticReach(SRC, ["components/me/apiProfileEngine.ts"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    // The picker's upload is under no test of the build, so the walk counts it in both; that only a Firebase build
    // draws the field that calls it is pinned below.
    expect(apiSide("components/me/ProfileEditor.tsx")).toEqual(["@/lib/uploadImage"]);
    // The walk sees Firebase where it is: the module the picker loads on demand, and the Firebase engine.
    expect([...staticReach(SRC, ["lib/uploadImage.ts"]).packages.keys()]).toContain("firebase/storage");
    expect([...staticReach(SRC, ["components/me/firebaseProfileEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });

  it("the picker's upload runs when a photo is picked in the field only a Firebase build draws: pickPhoto is that input's change, alone", () => {
    const path = join(SRC, "components/me/ProfileEditor.tsx");
    const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const uses: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === "pickPhoto" && !(ts.isFunctionDeclaration(node.parent) && node.parent.name === node)) {
        let up: ts.Node = node;
        while (!ts.isJsxAttribute(up) && up.parent) up = up.parent;
        uses.push(ts.isJsxAttribute(up) ? up.getText() : node.parent.getText().slice(0, 60));
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    const change = "onChange={(e) => pickPhoto(e.target.files?.[0] ?? null)}";
    expect(uses).toEqual([change]);
    // And the name the field's condition reads is the build's own: the file binds builtSignIn once, by the import of
    // lib/auth/builtSignIn, so a shadow of it cannot pass for the build's test (the W-2b review's F3; round 9's lesson).
    expect(readsBuiltSignIn(path, SRC)).toBe(true);
    const from = editor.indexOf('{builtSignIn !== "api" && (\n        <Field label="الصورة">');
    expect(from).toBeGreaterThanOrEqual(0);
    expect(editor.slice(from, editor.indexOf("</Field>", from))).toContain(change);
  });
});

describe("the profile page", () => {
  const page = webapp("src/app/me/profile/page.tsx");
  const firebase = page.slice(page.indexOf("async function firebaseProfile()"), page.indexOf("async function apiProfile()"));

  // The new backend's branch, the choice between the two, and the redirect are run below; this branch is read.
  it("Firebase's branch reads what the page read before", () => {
    for (const kept of ["await currentPhone()", 'adminDb().collection("users").doc(phone).get()', 'return "no-account";', 'adminDb().doc("config/nafath")']) {
      expect(firebase, kept).toContain(kept);
    }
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
    verificationStatus: "MARKER-status", verifiedAt: null, nafathVerified: false, emailVerified: false, isModerator: false,
    createdAt: "2026-10-22T00:00:00.000Z",
    contractor: {
      isAvailable: false, hourlyRateMinor: 15000, hourlyRateText: "150 ريال", contactPhone: "MARKER-contact",
      contactPhoneProved: false, whatsappPhone: "MARKER-whatsapp", whatsappPhoneProved: false, website: "MARKER-site",
      teamSize: 3, foundedYear: 2001, travelRadiusKm: 50, minProjectValue: 1, maxProjectValue: 2,
      servicesFreetext: ["MARKER-freetext"], ratingCount: 4, ratingAvg: 4.5,
      trades: [{ id: 3, label: "سباكة", primary: true }, { id: 4, label: "كهرباء", primary: false }],
    },
  };
  async function run(me: MeView | null, gate = { requiredForPublishers: true }) {
    server.mode = "api";
    server.me = me && { me, gate };
    server.asked.length = 0;
    const { default: ProfilePage } = await import("@/app/me/profile/page");
    return ProfilePage();
  }

  it("a contractor: the editor is handed the account's fields and no other, the banner and the prompt its نفاذ state and the gate; Firebase is never asked", async () => {
    const { ProfileEditor } = await import("@/components/me/ProfileEditor");
    const { NafathBanner, NafathPrompt } = await import("@/components/me/NafathNotice");
    const page = await run(ME);
    expect(find(page, ProfileEditor)?.props.initial).toStrictEqual({
      phone: "+966590008006", name: "حساب تجربة", location: "جدة", aboutMe: "نبذة", imageUrl: "https://img.example/a.jpg",
      wasCustomer: false, hourlyRate: "150 ريال", isAvailable: false, services: ["سباكة", "كهرباء"],
    });
    expect(JSON.stringify(find(page, ProfileEditor)?.props)).not.toContain("MARKER");
    expect(find(page, NafathBanner)?.props).toStrictEqual({ verified: false, gate: { requiredForPublishers: true } });
    expect(find(page, NafathPrompt)?.props).toStrictEqual({ phone: "+966590008006", verified: false, gate: { requiredForPublishers: true } });
    expect(server.asked).toEqual(["currentMe"]);
  });

  it("a customer has no contractor part, so the editor shows none of a contractor's fields; an account with no city has no place", async () => {
    const { ProfileEditor } = await import("@/components/me/ProfileEditor");
    const page = await run({ ...ME, role: "customer", city: null, contractor: null });
    expect(find(page, ProfileEditor)?.props.initial).toStrictEqual({
      phone: "+966590008006", name: "حساب تجربة", location: "", aboutMe: "نبذة", imageUrl: "https://img.example/a.jpg",
      wasCustomer: true, hourlyRate: "", isAvailable: true, services: [],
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
