// منصة مقاولون — the view counters on the new backend (W-2x): an open of a property's page counted by G11 and of a
// project's by D8, by the API's id, as the app's API build counts a project's (requests_api.dart's recordView);
// Firebase's writes moved out of the counters word for word, behind the same checks in the same order; the counters
// asking only their engine; their gates reading the API's sign-in mark; the two pages handing them the API's id there
// and Firebase's key otherwise; and what a build for the new backend downloads with them. The components run as
// functions, their effects held by a stand-in for React's hook.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  // Each effect runs once, on the first render, as a mount effect does.
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as null | { uid: string },
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  reads: [] as string[], writes: [] as Array<{ path: string; data: unknown; options: unknown }>, fail: null as null | Error,
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; },
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: async (ref: { path: string }) => {
    fb.reads.push(ref.path);
    if (fb.fail) throw fb.fail;
    return { data: () => fb.docs[ref.path] };
  },
  setDoc: async (ref: { path: string }, data: unknown, options: unknown) => {
    if (fb.fail) throw fb.fail;
    fb.writes.push({ path: ref.path, data, options });
  },
  increment: (n: number) => ({ increment: n }),
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

const cookie = vi.hoisted(() => ({ uid: "", document: "" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => cookie.uid }));

// The tab's sessionStorage; `broken` throws as a private window's does.
const tab = vi.hoisted(() => ({ store: new Map<string, string>(), broken: false }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = {
  "components/views/viewChoice.ts": ["loadViewEngine"],
};

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

const L = "01890a5d-ac96-774b-bcce-b302099a9001";
const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const PROJECT_KEY = "+966590008020|2026-10-23 09:00:00.000000";

/** A stand-in for the API: each request recorded as "METHOD path body", answered by `answer`. */
function api(answer: (method: string, path: string) => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer(method, url);
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetcher);
  return sent;
}

beforeEach(() => {
  hooks.effects.clear();
  fb.user = { uid: "+966590008011" }; fb.docs = {}; fb.reads = []; fb.writes = []; fb.fail = null;
  cookie.uid = ""; cookie.document = "";
  tab.store.clear(); tab.broken = false;
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => { if (tab.broken) throw new Error("SecurityError"); return tab.store.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (tab.broken) throw new Error("SecurityError"); tab.store.set(k, v); },
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the new backend's engine: G11 and D8, by the API's id", () => {
  const engine = async () => (await import("@/components/views/apiViewEngine")).apiViewEngine;

  it("a property's open is G11's POST and a project's D8's, by the API's id, on the session's cookies, with no viewer key", async () => {
    const sent = api(() => ({ status: 200, body: { counted: true } }));
    const e = await engine();
    await e.property(L);
    await e.request(P);
    expect(sent).toEqual([`POST /api/v1/properties/${L}/views {}`, `POST /api/v1/requests/${P}/views {}`]);
    const init = (fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0][1];
    expect(init.credentials).toBe("same-origin");
  });

  it("a listing's open is H8's POST and an announcement's I7's, by the API's id (rev11's FEATURE REVIEW 27, F-1)", async () => {
    const sent = api(() => ({ status: 200, body: { counted: true } }));
    const e = await engine();
    await e.listing(L);
    await e.ad(P);
    expect(sent).toEqual([`POST /api/v1/listings/${L}/views {}`, `POST /api/v1/ads/${P}/views {}`]);
    // An empty id asks nothing.
    await e.listing(""); await e.ad("");
    expect(sent).toHaveLength(2);
  });

  it("the listing's page and the announcement's draw their counter on the new backend's build only, by the advert's API id", () => {
    for (const [file, kind] of [["app/marketplace/[slug]/page.tsx", "listing"], ["app/ads/[id]/page.tsx", "ad"]] as const) {
      const page = read(file);
      expect(page, file).toMatch(new RegExp(`signInFrom\\(process\\.env\\) === "api" && \\w+\\.advertKey && <BumpAdvertViews kind="${kind}" id=\\{\\w+\\.advertKey\\} />`));
    }
  });

  it("as the app's API build counts a project: D8 by the project's address, signed, with an empty body (requests_api.dart)", () => {
    const dart = repo("mobile-app/lib/data/api/requests_api.dart");
    expect(dart).toMatch(/'\/requests\/\$\{Uri\.encodeComponent\(project\.apiId\)\}\/views', const <String, dynamic>\{\}, auth: true\)/);
  });

  it("every open asks, and the tab is never marked: the server's once a day is the only guard (the W-2x review's F1, F3)", async () => {
    const sent = api(() => ({ status: 200, body: { counted: false } }));
    const e = await engine();
    await e.property(L);
    await e.property(L);
    await e.request(P);
    await e.request(P);
    expect(sent).toEqual([`POST /api/v1/properties/${L}/views {}`, `POST /api/v1/properties/${L}/views {}`,
      `POST /api/v1/requests/${P}/views {}`, `POST /api/v1/requests/${P}/views {}`]);
    expect([...tab.store.keys()], "the tab was marked").toEqual([]);
  });

  it("a view sent with no token (it lapsed: the mark there, mk_at gone) is refused, refreshed for once, and sent again signed (W-2z)", async () => {
    let renewed = false;
    const sent = api((method, url) => {
      if (url === "/api/v1/auth/refresh") { renewed = true; return { status: 200, body: { accountId: "a-1" } }; }
      return renewed ? { status: 200, body: { counted: true } } : { status: 401, body: { error: { code: "unauthenticated" } } };
    });
    await (await engine()).request(P);
    expect(sent).toEqual([`POST /api/v1/requests/${P}/views {}`, "POST /api/v1/auth/refresh {}", `POST /api/v1/requests/${P}/views {}`]);
  });

  it("no id asks nothing", async () => {
    const sent = api(() => ({ status: 200, body: { counted: true } }));
    const e = await engine();
    await e.property("");
    await e.request("");
    expect(sent).toEqual([]);
  });

  it("whatever the API answers — counted or not, 401, 404, 503, or nothing — the counter resolves, with nothing to show", async () => {
    const answers = [
      { status: 200, body: { counted: false } },
      { status: 401, body: { error: { code: "token_invalid" } } },
      { status: 404, body: { error: { code: "not_found" } } },
      { status: 503, body: { error: { code: "not_configured" } } },
      "no answer" as const,
    ];
    const e = await engine();
    for (const [i, a] of answers.entries()) {
      api(() => a);
      await expect(e.property(`${L.slice(0, -1)}${i}`)).resolves.toBeUndefined();
      await expect(e.request(`${P.slice(0, -1)}${i}`)).resolves.toBeUndefined();
    }
  });
});

describe("Firebase's engine: the counters' writes, moved, behind the same checks in the same order", () => {
  const engine = async () => (await import("@/components/views/firebaseViewEngine")).firebaseViewEngine;

  it("a property: its document read, then `views` incremented with merge; the owner's own open read and not counted, by digits", async () => {
    fb.docs["properties/prop-4488"] = { ownerPhone: "+966590008012" };
    fb.docs["properties/prop-5500"] = { ownerPhone: "966590008011" };
    const e = await engine();
    await e.property("prop-4488");
    await e.property("prop-5500");
    expect(fb.reads).toEqual(["properties/prop-4488", "properties/prop-5500"]);
    expect(fb.writes).toEqual([{ path: "properties/prop-4488", data: { views: { increment: 1 } }, options: { merge: true } }]);
  });

  it("once per tab, under the counter's own key; a failed read counts nothing", async () => {
    const e = await engine();
    await e.property("prop-4488");
    await e.property("prop-4488");
    expect(fb.writes).toHaveLength(1);
    expect([...tab.store.keys()]).toEqual(["propertyViewed:prop-4488"]);
    fb.fail = new Error("unavailable");
    await expect(e.property("prop-7700")).resolves.toBeUndefined();
    expect(fb.writes).toHaveLength(1);
  });

  it("a private window, whose storage throws, still counts — each open, as before: the lesser wrong than counting nothing", async () => {
    tab.broken = true;
    const e = await engine();
    await e.property("prop-4488");
    await e.property("prop-4488");
    expect(fb.writes.map((w) => w.path)).toEqual(["properties/prop-4488", "properties/prop-4488"]);
  });

  it("nobody signed in: nothing read or written, and the tab not marked — so the same tab counts once somebody is, as before", async () => {
    fb.user = null;
    const e = await engine();
    await e.property("prop-4488");
    await e.request(PROJECT_KEY);
    expect([fb.reads, fb.writes, [...tab.store.keys()]]).toEqual([[], [], []]);
    fb.user = { uid: "+966590008011" };
    await e.property("prop-4488");
    await e.request(PROJECT_KEY);
    expect(fb.writes.map((w) => w.path)).toEqual(["properties/prop-4488", "users/+966590008020/askedServices/2026-10-23 09:00:00.000000"]);
  });

  it("a project: `views` incremented with merge at users/{customerPhone}/askedServices/{date}, once per tab, under the counter's own key", async () => {
    const e = await engine();
    await e.request(PROJECT_KEY);
    await e.request(PROJECT_KEY);
    expect(fb.reads).toEqual([]);
    expect(fb.writes).toEqual([
      { path: "users/+966590008020/askedServices/2026-10-23 09:00:00.000000", data: { views: { increment: 1 } }, options: { merge: true } },
    ]);
    expect([...tab.store.keys()]).toEqual(["viewed:+966590008020:2026-10-23 09:00:00.000000"]);
  });

  it("a project's key without both halves writes nothing and marks nothing; a failed write resolves", async () => {
    const e = await engine();
    for (const key of ["", "no-separator", "|2026-10-23 09:00:00.000000", "+966590008020|"]) await e.request(key);
    expect([fb.writes, [...tab.store.keys()]]).toEqual([[], []]);
    fb.fail = new Error("permission-denied");
    await expect(e.request(PROJECT_KEY)).resolves.toBeUndefined();
  });
});

describe("the counters ask only their engine (BumpPropertyViewsLive, BumpRequestViewsLive)", () => {
  const engine = { property: vi.fn(async () => {}), request: vi.fn(async () => {}) };
  beforeEach(() => {
    vi.doMock("@/components/views/viewChoice", () => ({ loadViewEngine: async () => engine }));
    engine.property.mockClear(); engine.request.mockClear();
  });
  afterEach(() => { vi.doUnmock("@/components/views/viewChoice"); });

  it("a property's counter hands its engine the id it was given, once, and draws nothing", async () => {
    const { BumpPropertyViewsLive } = await import("@/components/BumpPropertyViewsLive");
    hooks.e = 0;
    expect(BumpPropertyViewsLive({ propertyId: L })).toBeNull();
    await settle();
    expect(engine.property.mock.calls).toEqual([[L]]);
    expect(engine.request).not.toHaveBeenCalled();
  });

  it("a project's counter hands its engine the key it was given, once, and draws nothing", async () => {
    const { BumpRequestViewsLive } = await import("@/components/BumpRequestViewsLive");
    hooks.e = 0;
    expect(BumpRequestViewsLive({ requestKey: PROJECT_KEY })).toBeNull();
    await settle();
    expect(engine.request.mock.calls).toEqual([[PROJECT_KEY]]);
    expect(engine.property).not.toHaveBeenCalled();
  });
});

describe("the gates in front of the counters (BumpPropertyViews, BumpRequestViews)", () => {
  async function gates(built: string | undefined) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.stubGlobal("document", { get cookie() { return cookie.document; } });
    vi.resetModules();
    const { BumpPropertyViews } = await import("@/components/BumpPropertyViews");
    const { BumpRequestViews } = await import("@/components/BumpRequestViews");
    return [BumpPropertyViews({ propertyId: L }), BumpRequestViews({ requestKey: P })];
  }
  it("in a build for the new backend, the API's sign-in mark opens them; Firebase's cookie does not", async () => {
    cookie.uid = "+966590008011";
    expect(await gates("api")).toEqual([null, null]);
    cookie.document = "mk_in=1";
    expect((await gates("api")).map((g) => g !== null)).toEqual([true, true]);
  });
  it("in a Firebase build, Firebase's cookie opens them, as before; the mark alone does not", async () => {
    cookie.document = "mk_in=1";
    expect(await gates("")).toEqual([null, null]);
    cookie.uid = "+966590008011";
    expect((await gates("")).map((g) => g !== null)).toEqual([true, true]);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the counters", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadViewEngine } = await import("@/components/views/viewChoice");
      const { apiViewEngine } = await import("@/components/views/apiViewEngine");
      const { firebaseViewEngine } = await import("@/components/views/firebaseViewEngine");
      expect(await loadViewEngine(), String(built)).toBe(want === "api" ? apiViewEngine : firebaseViewEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader", () => {
    const f = join(SRC, "components/views/viewChoice.ts");
    const both = ["./apiViewEngine", "./firebaseViewEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/views/viewChoice.ts"])), engine).not.toContain(engine);
  });

  it("the loader is named by the three counters alone, which load it in a mount effect", () => {
    // The listing's and the announcement's since rev11's FEATURE REVIEW 27, F-1, drawn on the new backend's build only.
    expect(filesWhere(SRC, (path) => names(path).includes("loadViewEngine")))
      .toEqual(["components/BumpAdvertViews.tsx", "components/BumpPropertyViewsLive.tsx", "components/BumpRequestViewsLive.tsx", "components/views/viewChoice.ts"]);
  });

  it("the counters and their gates ask only the engine, and reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/BumpPropertyViewsLive.tsx", "components/BumpRequestViewsLive.tsx", "components/BumpPropertyViews.tsx", "components/BumpRequestViews.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|useSession|setDoc\(|getDoc\(|increment\(|sessionStorage\./);
    }
    const gates = ["components/BumpPropertyViews.tsx", "components/BumpRequestViews.tsx"];
    const { packages, files } = staticReach(SRC, gates, ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through each gate to its counter and the engine.
    expect(files).toEqual(expect.arrayContaining(["components/BumpPropertyViewsLive.tsx", "components/BumpRequestViewsLive.tsx", "components/views/apiViewEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, gates).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("the two pages hand the counters the build's key", () => {
  const page = { mode: "api" as "api" | "firebase", found: null as unknown };
  beforeEach(() => {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
    vi.doMock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));
    vi.doMock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => page.found }));
  });
  afterEach(() => {
    for (const m of ["@/lib/auth/signInMode", "@/lib/data/requestPage", "@/lib/data/propertyPage"]) vi.doUnmock(m);
  });
  async function counters(mode: "api" | "firebase", view: unknown, at: "requests" | "properties") {
    page.mode = mode;
    page.found = { kind: "page", view, similar: [] };
    if (at === "requests") {
      const { BumpRequestViews } = await import("@/components/BumpRequestViews");
      const tree = await (await import("@/app/requests/[slug]/page")).default({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never);
      return all(tree, (e) => e.type === BumpRequestViews).map((e) => e.props);
    }
    const { BumpPropertyViews } = await import("@/components/BumpPropertyViews");
    const tree = await (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "villa-sale-riyadh-7h3k9q" }) } as never);
    return all(tree, (e) => e.type === BumpPropertyViews).map((e) => e.props);
  }
  const project = async (status: string) => (await import("@/lib/models/requestDetail")).requestDetailFromCore({
    id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
    contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status, applicationsCount: 0, views: 0,
    publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: [], inspirationPhotos: [], posterFirstName: "",
    posterRating: { average: null, count: 0 },
    posterReviews: { items: [], nextCursor: null },
  } as never, { trades: ["سباك"], city: "الرياض" });
  const firestoreProject = async () => {
    const { detailFromRequest } = await import("@/lib/models/requestDetail");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    return detailFromRequest(askedServiceFromJson({ customerPhone: "+966590008020", date: "2026-10-23 09:00:00.000000", status: "closed", serviceDetails: "ترميم دورة مياه" }) as never);
  };
  const listing = async (firestoreId: string | null) => (await import("@/lib/models/propertyDetail")).detailFromCore({
    id: L, slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", propertyType: "villa", offerType: "sale",
    offerGroup: "sale", advertiserRole: "broker", contactPhone: "", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
    nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null, adLicenseNumber: "",
    adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
    images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 0,
  } as never, { city: "الرياض", district: null }, firestoreId);
  const firestoreListing = async () => {
    const { detailFromProperty } = await import("@/lib/models/propertyDetail");
    const { propertyFromJson } = await import("@/lib/models/property");
    return detailFromProperty(propertyFromJson({ title: "فيلا للبيع", ownerPhone: "+966590008012" }, "prop-4488"));
  };

  it("the project page, in a build for the new backend: the project's id, in any state the page shows; none on a Firestore page", async () => {
    for (const status of ["open", "closed", "inProgress", "completed"]) {
      expect(await counters("api", await project(status), "requests"), status).toEqual([{ requestKey: P }]);
    }
    expect(await counters("api", await firestoreProject(), "requests")).toEqual([]);
  });

  it("the project page, in a Firebase build: `customerPhone|date` as before, and none on a Postgres page", async () => {
    expect(await counters("firebase", await firestoreProject(), "requests")).toEqual([{ requestKey: PROJECT_KEY }]);
    expect(await counters("firebase", await project("open"), "requests")).toEqual([]);
  });

  it("the property page: the listing's id in a build for the new backend, Firestore id or none; Firebase's document id in a Firebase build, as before", async () => {
    expect(await counters("api", await listing(null), "properties")).toEqual([{ propertyId: L }]);
    expect(await counters("api", await listing("FsAutoId"), "properties")).toEqual([{ propertyId: L }]);
    expect(await counters("api", await firestoreListing(), "properties")).toEqual([]);
    expect(await counters("firebase", await firestoreListing(), "properties")).toEqual([{ propertyId: "prop-4488" }]);
    expect(await counters("firebase", await listing("FsAutoId"), "properties")).toEqual([{ propertyId: "FsAutoId" }]);
    expect(await counters("firebase", await listing(null), "properties")).toEqual([]);
  });

  it("the owner's own ad off the board (PILL-SIBLINGS c): no view counted, no save, no «مراسلة», and the banner saying why", async () => {
    const { ownPropertyDetail } = await import("@/lib/data/myPropertyDetail");
    const { PROPERTY_HIDDEN_NOTICE } = await import("@/lib/models/propertyDetail");
    const own = ownPropertyDetail({
      id: L, slug: "villa-sale-riyadh-7h3k9q", status: "approved", reviewNote: "", dealStatus: "available", isActive: false,
      ownerVisible: true, postedAt: "2026-03-04T09:00:00.000Z", expiresAt: null, licenceLapsed: false, title: "فيلا للبيع",
      description: "وصف", propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "broker",
      contactPhone: null, cityId: 1, districtId: null, lat: null, lng: null, locationUrl: "", nationalAddress: "", area: 400,
      price: 2500000, priceNegotiable: false, adLicenseNumber: "7200012345", adLicenseExpiry: "2099-01-01",
      falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {}, photos: [],
    } as never, { city: "الرياض", district: null });
    expect(await counters("api", own, "properties")).toEqual([]);
    page.mode = "api";
    page.found = { kind: "page", view: own, similar: [] };
    const tree = await (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: L }) } as never);
    const named = (n: string) => all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === n);
    expect([named("SaveToggle").length, named("StartChatApi").length, named("ModerationMenu").length]).toEqual([0, 0, 0]);
    expect(all(tree, (e) => e.props.children === PROPERTY_HIDDEN_NOTICE.paused)).toHaveLength(1);
    expect(all(tree, (e) => e.props.children === "تراه لأنك صاحب الإعلان.")).toHaveLength(1);
    // And a public page of the same ad draws no banner.
    page.found = { kind: "page", view: await listing(null), similar: [] };
    const pub = await (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: L }) } as never);
    expect(all(pub, (e) => e.props.children === "تراه لأنك صاحب الإعلان.")).toHaveLength(0);
    // CONTROL: the same walk finds the save toggle and «مراسلة» on that public page, so the zeros above are counts.
    const namedIn = (t: unknown, n: string) => all(t, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === n);
    expect([namedIn(pub, "SaveToggle").length, namedIn(pub, "StartChatApi").length]).toEqual([1, 1]);
    // No title or og: tag for the owner's view, which a shared or cached tab carries; the public view's (the control).
    const { generateMetadata } = await import("@/app/properties/[id]/page");
    page.found = { kind: "page", view: own, similar: [] };
    expect(await generateMetadata({ params: Promise.resolve({ id: L }) } as never))
      .toEqual({ title: "إعلان غير متاح", robots: { index: false } });
    page.found = { kind: "page", view: await listing(null), similar: [] };
    expect((await generateMetadata({ params: Promise.resolve({ id: L }) } as never)).title).toBe("فيلا للبيع");
  });
});
