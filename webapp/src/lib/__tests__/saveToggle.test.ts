// منصة مقاولون — the save toggle on the new backend (W-2u): the API's saved lists read and written as the app's API build
// does (SavedApi over L1–L3), each list read once for the page; Firebase's reads and writes moved out of the toggle word
// for word; the toggle asking only its engine; its gate reading the API's sign-in mark; the two pages handing it the
// API's id there and Firebase's key otherwise; and what a build for the new backend downloads with it. The components
// run as functions, their state held by stand-ins for React's hooks, so a press is the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0, server: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Each effect runs once, on the first render, as a mount effect does.
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
  // The client's snapshot, or the server's (and a hydrating first render's) when `hooks.server` says so.
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown, server?: () => unknown) => (hooks.server && server ? server() : snapshot()),
  // The page's held context (`HiddenFromOwner readsEarly`): none here, so nothing is held.
  useContext: () => false,
}));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as null | { uid: string },
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  reads: [] as string[], writes: [] as Array<{ op: string; path: string; data?: unknown }>, fail: null as null | Error,
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; },
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: async (ref: { path: string }) => {
    fb.reads.push(ref.path);
    if (fb.fail) throw fb.fail;
    return { exists: () => fb.docs[ref.path] !== undefined };
  },
  setDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw fb.fail; fb.writes.push({ op: "set", path: ref.path, data }); },
  deleteDoc: async (ref: { path: string }) => { if (fb.fail) throw fb.fail; fb.writes.push({ op: "delete", path: ref.path }); },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

const cookie = vi.hoisted(() => ({ uid: "", document: "" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => cookie.uid }));

// What a gate drew: the door's ROOM first and the door after it (a fragment of the two, `SaveDoorRoom`), or the room alone before hydration.
type Drawn = { type?: unknown; props: Record<string, unknown> } | null;
const split = async (el: Drawn) => {
  const { Fragment } = await import("react");
  if (!el || el.type !== Fragment) return { room: null as Drawn, door: el };
  const [room, door] = el.props.children as [Drawn, Drawn];
  return { room, door };
};

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = {
  "components/save/saveChoice.ts": ["loadSaveEngine"],
};

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  // The button the component hands to the page's one button component has no state: it is run in place, down to its `button`.
  if (typeof el.type === "function" && (el.type as { name?: string }).name === "SaveToggleButton") all((el.type as (p: object) => unknown)(el.props), pick, out);
  all(el.props.children, pick, out);
  return out;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

const C = "01890a5d-ac96-774b-bcce-b302099d0001";
const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

/** A stand-in for the API: each request recorded as "METHOD path", answered by `answer`. */
function api(answer: (method: string, path: string) => { status: number; body?: unknown }) {
  const sent: string[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const { status, body } = answer(method, url);
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetcher);
  return sent;
}

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); hooks.server = false;
  fb.user = { uid: "+966590008011" }; fb.docs = {}; fb.reads = []; fb.writes = []; fb.fail = null;
  cookie.uid = ""; cookie.document = "";
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the new backend's engine, as the app's SavedApi", () => {
  async function engine(path = "/contractor/moassasat-albinaa-7h3k") {
    vi.stubGlobal("location", { pathname: path, search: "" });
    return import("@/components/save/apiSaveEngine");
  }
  /** The API's lists as a stand-in holds them: L1 reads the account's, L2 adds, L3 removes. */
  function lists(account: { ids: Set<string> }) {
    return api((method, url) => {
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      if (method === "GET") return { status: 200, body: { ids: [...account.ids] } };
      if (method === "PUT") account.ids.add(id);
      if (method === "DELETE") account.ids.delete(id);
      return { status: 204 };
    });
  }

  it("the site's four shortlists by the API's names for them, the four kinds the app's stores name (saved_contractors.dart)", async () => {
    const { API_SAVED_KIND } = await engine();
    // Each of the app's stores names its API kind. Until the app went API-only (2 Nov 2026) each also named its
    // Firestore collection — the site's SavedKind — and the pairing was read from there; it is pinned here as the app
    // paired them then (e9b8bbb5), and the kinds are still read from the app.
    const dart = repo("mobile-app/lib/logic/favourites/saved_contractors.dart");
    const kinds = [...dart.matchAll(/SavedIdStore\(\s*prefsKey: '\w+',\s*kind: '(\w+)',/g)].map((m) => m[1]);
    expect(kinds.length).toBe(4);
    expect(Object.values(API_SAVED_KIND).sort()).toEqual([...kinds].sort());
    expect(API_SAVED_KIND).toEqual({ saved: "contractor", savedGoods: "listing", savedRequests: "request", savedProperties: "property" });
    // And the API's own set (core's SAVED_KINDS) is exactly what is named.
    const { SAVED_KINDS } = await import("../../../../backend/core/src/social.ts");
    expect(Object.values(API_SAVED_KIND).sort()).toEqual([...SAVED_KINDS].sort());
  });

  it("L1 each time a toggle opens, on the session's cookies, by the kind's own list; on the list or not", async () => {
    const sent = lists({ ids: new Set([C]) });
    const { apiSaveEngine } = await engine();
    expect(await apiSaveEngine.open("saved", C)).toBe(true);
    expect(await apiSaveEngine.open("saved", "01890a5d-ac96-774b-bcce-b302099d0002")).toBe(false);
    await apiSaveEngine.open("savedRequests", P);
    expect(sent).toEqual(["GET /api/v1/me/saved/contractor", "GET /api/v1/me/saved/contractor", "GET /api/v1/me/saved/request"]);
    const init = (fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0][1];
    expect(init.credentials).toBe("same-origin");
  });

  it("the same page after a sign-out and another account's sign-in draws the second account's list, not the first's (the W-2u review)", async () => {
    // A module outlives the client navigations a sign-out and a sign-in make (router.replace), back to the same page.
    const first = { ids: new Set([C]) };
    lists(first);
    const { apiSaveEngine } = await engine("/contractor/moassasat-albinaa-7h3k");
    expect(await apiSaveEngine.open("saved", C)).toBe(true);
    lists({ ids: new Set<string>() });
    expect(await apiSaveEngine.open("saved", C)).toBe(false);
  });

  it("a toggle with no id asks nothing and draws nothing", async () => {
    const sent = api(() => ({ status: 200, body: { ids: [""] } }));
    expect(await (await engine()).apiSaveEngine.open("saved", "")).toBeNull();
    expect(sent).toEqual([]);
  });

  it("a sign-in whose access token lapsed (the mark there, mk_at gone): the door refreshes once and L1 draws the list (W-2z)", async () => {
    let renewed = false;
    const sent = api((method, url) => {
      if (url === "/api/v1/auth/refresh") { renewed = true; return { status: 200, body: { accountId: "a-1" } }; }
      return renewed ? { status: 200, body: { ids: [C] } } : { status: 401, body: { error: { code: "unauthenticated" } } };
    });
    expect(await (await engine()).apiSaveEngine.open("saved", C)).toBe(true);
    expect(sent).toEqual(["GET /api/v1/me/saved/contractor", "POST /api/v1/auth/refresh {}", "GET /api/v1/me/saved/contractor"]);
  });

  it("nobody signed in (L1's 401) draws nothing; a failed read is unsaved, as Firebase's is", async () => {
    api(() => ({ status: 401, body: { error: { code: "unauthenticated" } } }));
    expect(await (await engine()).apiSaveEngine.open("saved", C)).toBeNull();
    api(() => ({ status: 503, body: { error: { code: "not_configured" } } }));
    expect(await (await engine()).apiSaveEngine.open("saved", C)).toBe(false);
  });

  it("L2 saves by the API's id, L3 unsaves it, and the next toggle to open reads what the server holds", async () => {
    const account = { ids: new Set<string>() };
    const sent = lists(account);
    const { apiSaveEngine } = await engine();
    expect(await apiSaveEngine.open("savedRequests", P)).toBe(false);
    expect(await apiSaveEngine.set("savedRequests", P, true)).toBe(true);
    expect(await apiSaveEngine.open("savedRequests", P)).toBe(true);
    expect(await apiSaveEngine.set("savedRequests", P, false)).toBe(false);
    expect(await apiSaveEngine.open("savedRequests", P)).toBe(false);
    expect(sent).toEqual([
      "GET /api/v1/me/saved/request",
      `PUT /api/v1/me/saved/request/${P} {}`,
      "GET /api/v1/me/saved/request",
      `DELETE /api/v1/me/saved/request/${P}`,
      "GET /api/v1/me/saved/request",
    ]);
  });

  it("L2's 409 `self` — one's own profile — draws nothing; its 404 and any failure leave the state as it was, unsaid", async () => {
    const answers: Record<string, { status: number; body?: unknown }> = {
      GET: { status: 200, body: { ids: [] } },
      PUT: { status: 409, body: { error: { code: "conflict", reason: "self" } } },
    };
    api((method) => answers[method]);
    const { apiSaveEngine } = await engine();
    await apiSaveEngine.open("saved", C);
    expect(await apiSaveEngine.set("saved", C, true)).toBeNull();
    answers.PUT = { status: 404, body: { error: { code: "not_found" } } };
    expect(await apiSaveEngine.set("saved", C, true)).toBe(false);
    answers.PUT = { status: 409, body: { error: { code: "conflict", reason: "other" } } };
    expect(await apiSaveEngine.set("saved", C, true)).toBe(false);
    answers.DELETE = { status: 500, body: { error: { code: "internal" } } };
    expect(await apiSaveEngine.set("saved", C, false)).toBe(true);
  });
});

describe("Firebase's engine: the toggle's reads and writes, moved", () => {
  const engine = async () => (await import("@/components/save/firebaseSaveEngine")).firebaseSaveEngine;

  it("one document read by the session's number; nobody, and one's own profile, draw nothing and read nothing", async () => {
    fb.docs["users/+966590008011/savedRequests/+966590008020|2026-10-23 09:00:00.000000"] = { savedAt: "x" };
    expect(await (await engine()).open("savedRequests", "+966590008020|2026-10-23 09:00:00.000000")).toBe(true);
    expect(await (await engine()).open("saved", "+966590008012")).toBe(false);
    expect(fb.reads).toEqual(["users/+966590008011/savedRequests/+966590008020|2026-10-23 09:00:00.000000", "users/+966590008011/saved/+966590008012"]);
    fb.reads = [];
    expect(await (await engine()).open("saved", "+966590008011")).toBeNull();
    fb.user = null;
    expect(await (await engine()).open("saved", "+966590008012")).toBeNull();
    expect(fb.reads).toEqual([]);
  });

  it("a listing at the document the property page's own toggle wrote (W-2v): users/{phone}/savedProperties/{id}", async () => {
    const e = await engine();
    await e.open("savedProperties", "prop-4488");
    await e.set("savedProperties", "prop-4488", true);
    expect(fb.reads).toEqual(["users/+966590008011/savedProperties/prop-4488"]);
    expect(fb.writes.map((w) => `${w.op} ${w.path}`)).toEqual(["set users/+966590008011/savedProperties/prop-4488"]);
  });

  it("a failed read is unsaved", async () => {
    fb.fail = new Error("permission-denied");
    expect(await (await engine()).open("saved", "+966590008012")).toBe(false);
  });

  it("a save sets the document with its stamp, an unsave deletes it; a failure leaves the state as it was", async () => {
    const e = await engine();
    expect(await e.set("saved", "+966590008012", true)).toBe(true);
    expect(await e.set("saved", "+966590008012", false)).toBe(false);
    expect(fb.writes.map((w) => `${w.op} ${w.path}`)).toEqual(["set users/+966590008011/saved/+966590008012", "delete users/+966590008011/saved/+966590008012"]);
    expect(Object.keys(fb.writes[0].data as object)).toEqual(["savedAt"]);
    fb.fail = new Error("unavailable");
    expect(await e.set("saved", "+966590008012", true)).toBe(false);
    expect(await e.set("saved", "+966590008012", false)).toBe(true);
  });
});

describe("the toggle asks only its engine (SaveToggleLive)", () => {
  const engine = { opened: false as boolean | null, setTo: true as boolean | null, open: vi.fn(), set: vi.fn() };
  beforeEach(() => {
    vi.doMock("@/components/save/saveChoice", () => ({ loadSaveEngine: async () => engine }));
    // The words a press says are saveToggleWords.test.ts's; here the toast is stood in, so no timer outlives the test.
    vi.doMock("@/components/ui/toastStore", () => ({ toast: () => {} }));
    engine.opened = false; engine.setTo = true;
    engine.open.mockReset().mockImplementation(async () => engine.opened);
    engine.set.mockReset().mockImplementation(async () => engine.setTo);
  });
  afterEach(() => { vi.doUnmock("@/components/save/saveChoice"); vi.doUnmock("@/components/ui/toastStore"); });
  async function toggle(kind = "saved", itemId = C) {
    const { SaveToggleLive } = await import("@/components/SaveToggleLive");
    const draw = () => { hooks.i = 0; hooks.e = 0; return SaveToggleLive({ kind, itemId } as never); };
    draw();
    await settle(); await settle();
    return draw;
  }

  it("draws nothing until the engine answers, and nothing for nobody or for one's own profile", async () => {
    engine.opened = null;
    expect((await toggle())()).toBeNull();
    expect(engine.open).toHaveBeenCalledWith("saved", C);
  });

  it("a press saves through the engine and draws what the list now holds; again, unsaves", async () => {
    const draw = await toggle("savedRequests", P);
    let b = all(draw(), (e) => e.type === "button")[0];
    expect([b.props["aria-pressed"], b.props["aria-label"]]).toEqual([false, "حفظ الطلب"]);
    await (b.props.onClick as () => Promise<void>)();
    expect(engine.set).toHaveBeenLastCalledWith("savedRequests", P, true);
    b = all(draw(), (e) => e.type === "button")[0];
    expect([b.props["aria-pressed"], b.props["aria-label"]]).toEqual([true, "إزالة من الطلبات المحفوظة"]);
    engine.setTo = false;
    await (b.props.onClick as () => Promise<void>)();
    expect(engine.set).toHaveBeenLastCalledWith("savedRequests", P, false);
  });

  it("a save the list refuses as one's own profile takes the toggle away", async () => {
    engine.setTo = null;
    const draw = await toggle();
    await (all(draw(), (e) => e.type === "button")[0].props.onClick as () => Promise<void>)();
    expect(draw()).toBeNull();
  });
});

describe("the gate in front of the toggle (SaveToggle)", () => {
  async function gate(built: string | undefined, kind = "savedProperties") {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.stubGlobal("document", { get cookie() { return cookie.document; } });
    vi.resetModules();
    const { SaveToggle } = await import("@/components/SaveToggle");
    hooks.i = 0;
    return SaveToggle({ kind, itemId: C } as never) as unknown as { type?: unknown; props: Record<string, unknown> } | null;
  }
  // Whether a gate's answer is the guest's button: its module is the one the gate just loaded (each call resets them).
  const isGuest = async (el: Drawn) => (await split(el)).door?.type === (await import("@/components/SaveToggle")).GuestToggle;
  it("in a build for the new backend, the API's sign-in mark opens the toggle; with no mark (Firebase's cookie or none) a guest gets the button that only says why", async () => {
    cookie.uid = "+966590008011";
    const guest = await gate("api");
    expect(guest).not.toBeNull();
    expect(await isGuest(guest)).toBe(true);
    cookie.document = "mk_in=1";
    const live = await gate("api");
    expect(live).not.toBeNull();
    expect(await isGuest(live)).toBe(false);
    // A signed-in visitor's door has its room too (the same box until its list is read), the room first.
    const { room, door } = await split(live);
    expect(room?.type).toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
    expect(door?.type).not.toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
  });
  it("in a Firebase build, Firebase's cookie opens it, as before; the mark alone does not", async () => {
    cookie.document = "mk_in=1";
    expect(await gate("")).toBeNull();
    expect(await gate("", "saved")).toBeNull();
    cookie.uid = "+966590008011";
    expect(await gate("")).not.toBeNull();
    expect(await gate("", "saved")).not.toBeNull();
  });
  it("a contractor's heart, in a build for the new backend, is the app's one heart: drawn for a guest too (no mark needed), by the contractor's account id, in the profile's look", async () => {
    for (const mark of ["", "mk_in=1"]) {
      cookie.document = mark;
      const { room, door } = await split(await gate("api", "saved"));
      expect(door?.props, `mark ${JSON.stringify(mark)}`).toEqual({ id: C, look: "page", onNoDoor: expect.any(Function) });
      expect(room?.type, "the heart's room comes first").toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
    }
    // The other three kinds draw the guest's button with no mark (a guest saves nothing: it says why on a tap); a contractor's with no id draws nothing.
    cookie.document = "";
    for (const kind of ["savedRequests", "savedGoods", "savedProperties"]) expect(await isGuest(await gate("api", kind)), kind).toBe(true);
    const { SaveToggle } = await import("@/components/SaveToggle");
    hooks.i = 0;
    expect(SaveToggle({ kind: "saved", itemId: "" })).toBeNull();
  });
  it("and the Firebase build's toggle for that kind says the app's words, word for word (save_contractor_button.dart)", () => {
    const dart = repo("mobile-app/lib/ui/widgets/request/save_contractor_button.dart");
    const [, on, off] = /tooltip: saved \? '([^']+)' : '([^']+)'/.exec(dart) ?? [];
    expect([on, off]).toEqual(["إزالة من المفضلة", "حفظ في المفضلة"]);
    // The words live in one module (`savedWords.ts`, also the heart's and the card bookmark's); the toggle's table (now in the button the
    // gate and the live half share: `SaveToggleButton.tsx`) takes them from it.
    expect(read("lib/models/savedWords.ts")).toContain(`export const HEART_TIP = { on: "${on}", off: "${off}" } as const;`);
    expect(read("components/SaveToggleButton.tsx")).toContain("  saved: HEART_TIP,\n");
  });
});

describe("a guest's toggle saves nothing (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»)", () => {
  const dartOf = (p: string) => repo(`mobile-app/lib/ui/widgets/${p}`);
  const ASK = "final String? owner = signedInOrToast(context);\n            if (owner == null) return;";

  it("the app's property and listing hearts stay on screen for a guest, ask first, and file the save under the account alone", () => {
    for (const [dart, store] of [["properties/save_property_button.dart", "SavedProperties"], ["marketplace/save_listing_button.dart", "SavedListings"]]) {
      const d = dartOf(dart);
      expect(d, dart).toContain("// A guest saves nothing: the heart stays, drawn as not saved, and the tap says why (the owner, 24 Nov 2026).");
      expect(d, dart).toContain(ASK);
      expect(d, dart).toContain(`final bool nowSaved = await ${store}.instance.toggle(`);
      expect(d, dart).not.toContain("isGuestUser");
    }
  });

  async function guestGate(kind: string, itemId = C, server = false) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.stubGlobal("document", { get cookie() { return ""; } });
    vi.resetModules();
    const mod = await import("@/components/SaveToggle");
    hooks.i = 0;
    hooks.server = server;
    return { mod, el: mod.SaveToggle({ kind, itemId } as never) as unknown as Drawn };
  }

  it("is drawn for a guest, in each of the three kinds, as not saved, and carries its look through", async () => {
    for (const kind of ["savedProperties", "savedGoods", "savedRequests"]) {
      const { mod, el } = await guestGate(kind);
      const { room, door } = await split(el);
      expect(door?.type, kind).toBe(mod.GuestToggle);
      expect(door?.props, kind).toMatchObject({ kind, itemId: C });
      expect(room?.type, `${kind}: the room before the door`).toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
      const { SaveToggleButton } = await import("@/components/SaveToggleButton");
      const drawn = mod.GuestToggle({ kind: kind as never, compact: true }) as unknown as { type: unknown; props: Record<string, unknown> };
      expect(drawn.type).toBe(SaveToggleButton);
      expect(drawn.props).toMatchObject({ kind, saved: false, compact: true });
    }
  });

  it("the door is not drawn in the server's HTML, nor before hydration: only its room is; and an item with no id has neither", async () => {
    const { SaveDoorRoom } = await import("@/components/save/SaveDoorRoom");
    for (const kind of ["savedProperties", "savedGoods", "savedRequests"]) {
      const { el } = await guestGate(kind, C, true);
      expect(el?.type, `${kind}: the room alone`).toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
    }
    // A contractor's heart is a client-only half (`dynamic`, no server render): the room first, and the heart after it, which draws nothing on the server.
    const heart = await split((await guestGate("saved", C, true)).el);
    expect(heart.room?.type).toBe((await import("@/components/save/SaveDoorRoom")).SaveDoorRoom);
    expect(heart.door).not.toBeNull();
    expect(typeof SaveDoorRoom).toBe("function");
    expect((await guestGate("savedProperties", "")).el).toBeNull();
    expect((await guestGate("saved", "")).el).toBeNull();
  });

  it("a tap says the app's sentence as its alert toast and does nothing else: no engine, no request, no storage", async () => {
    const sent = api(() => ({ status: 500 }));
    const touched: string[] = [];
    vi.stubGlobal("window", { get localStorage(): Storage { touched.push("storage"); throw new Error("a guest has no list"); } });
    const { mod } = await guestGate("savedProperties");
    // After the gate's own reset: the same module instances it drew from.
    const { SIGN_IN_TO_USE_ACCOUNT } = await import("@/components/save/signInToUse");
    const { toasts } = await import("@/components/ui/toastStore");
    const button = mod.GuestToggle({ kind: "savedProperties" }) as unknown as { props: { onPress: (e?: unknown) => void } };
    const before = toasts.snapshot().length;
    button.props.onPress({ type: "click" });
    const now = toasts.snapshot();
    expect(now.length).toBe(before + 1);
    expect(now[now.length - 1]).toMatchObject({ message: SIGN_IN_TO_USE_ACCOUNT, tone: "error", duration: 4000 });
    expect(sent).toEqual([]);
    expect(touched).toEqual([]);
    // The gate never names the engine: the lazy half is not fetched for a guest.
    const gateSource = read("components/SaveToggle.tsx");
    expect(gateSource).toContain("return props.itemId ? (hydrated ? <>{room}<GuestToggle {...props} /></> : room) : null;");
    expect(gateSource).not.toContain("loadSaveEngine");
    expect(read("components/SaveToggleButton.tsx")).not.toMatch(/loadSaveEngine|saveChoice|firebase/);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the toggle", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadSaveEngine } = await import("@/components/save/saveChoice");
      const { apiSaveEngine } = await import("@/components/save/apiSaveEngine");
      const { firebaseSaveEngine } = await import("@/components/save/firebaseSaveEngine");
      expect(await loadSaveEngine(), String(built)).toBe(want === "api" ? apiSaveEngine : firebaseSaveEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader", () => {
    const f = join(SRC, "components/save/saveChoice.ts");
    const both = ["./apiSaveEngine", "./firebaseSaveEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/save/saveChoice.ts"])), engine).not.toContain(engine);
  });

  it("the toggle and its gate ask only the engine, and reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/SaveToggleLive.tsx", "components/SaveToggle.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|useSession|setDoc|getDoc|deleteDoc/);
    }
    const { packages, files } = staticReach(SRC, ["components/SaveToggle.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the gate to the toggle and its engine.
    expect(files).toEqual(expect.arrayContaining(["components/SaveToggleLive.tsx", "components/save/apiSaveEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/SaveToggle.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("the four pages hand the toggle the build's key", () => {
  const page = { mode: "api" as "api" | "firebase", found: null as unknown };
  beforeEach(() => {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
    vi.doMock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));
    vi.doMock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => page.found, relatedContractors: async () => [] }));
    vi.doMock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => page.found }));
    vi.doMock("@/lib/data/listingPage", () => ({ loadListingPage: async () => page.found }));
    // The marketplace page reads the visitor's number (server-only) for its Firestore half.
    vi.doMock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
  });
  afterEach(() => {
    for (const m of ["@/lib/auth/signInMode", "@/lib/data/requestPage", "@/lib/data/contractorPage", "@/lib/data/propertyPage", "@/lib/data/listingPage", "@/lib/auth/server"]) vi.doUnmock(m);
  });
  async function toggles(mode: "api" | "firebase", view: unknown, at: "requests" | "contractor" | "properties" | "marketplace") {
    page.mode = mode;
    page.found = { kind: "page", view, similar: [] };
    const { SaveToggle } = await import("@/components/SaveToggle");
    const tree = at === "requests"
      ? await (await import("@/app/requests/[slug]/page")).default({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never)
      : at === "contractor"
        ? await (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never)
        : at === "marketplace"
          ? await (await import("@/app/marketplace/[slug]/page")).default({ params: Promise.resolve({ slug: "asmant-riyadh-7h3k9q" }) } as never)
          : await (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "villa-sale-riyadh-7h3k9q" }) } as never);
    return all(tree, (e) => e.type === SaveToggle).map((e) => e.props);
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
    return detailFromUser(userFromJson({ name: "مؤسسة البناء", services: ["سباك"], location: "الرياض" }, "+966590008012"));
  };

  it("the project page, in a build for the new backend: the project's id, on an open project and on a closed one; none on a Firestore page", async () => {
    expect(await toggles("api", await project("open"), "requests")).toEqual([{ kind: "savedRequests", itemId: P }]);
    expect(await toggles("api", await project("closed"), "requests")).toEqual([{ kind: "savedRequests", itemId: P }]);
    expect(await toggles("api", await firestoreProject(), "requests")).toEqual([]);
  });
  it("the project page, in a Firebase build: `customerPhone|date` as before, and none on a Postgres page", async () => {
    expect(await toggles("firebase", await firestoreProject(), "requests"))
      .toEqual([{ kind: "savedRequests", itemId: "+966590008020|2026-10-23 09:00:00.000000" }]);
    expect(await toggles("firebase", await project("open"), "requests")).toEqual([]);
  });
  const L = "01890a5d-ac96-774b-bcce-b302099a9001";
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

  it("the property page (W-2v): the listing's id in a build for the new backend, Firestore id or none; Firebase's document id in a Firebase build, as before", async () => {
    expect(await toggles("api", await listing(null), "properties")).toEqual([{ kind: "savedProperties", itemId: L }]);
    expect(await toggles("api", await listing("FsAutoId"), "properties")).toEqual([{ kind: "savedProperties", itemId: L }]);
    expect(await toggles("api", await firestoreListing(), "properties")).toEqual([]);
    expect(await toggles("firebase", await firestoreListing(), "properties")).toEqual([{ kind: "savedProperties", itemId: "prop-4488" }]);
    expect(await toggles("firebase", await listing("FsAutoId"), "properties")).toEqual([{ kind: "savedProperties", itemId: "FsAutoId" }]);
    expect(await toggles("firebase", await listing(null), "properties")).toEqual([]);
  });

  const G = "01890a5d-ac96-774b-bcce-b302099b0001";
  const good = async () => (await import("@/lib/models/listingDetail")).listingDetailFromCore({
    id: G, slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم", description: "وصف", categoryKey: "cement", offerType: "sale",
    offerGroup: "sale", condition: "used", brand: "", model: "", quantity: 50, minOrder: 5, unitKey: "طن", unitRaw: null, price: 22,
    priceText: "", priceUnit: "perUnit", priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: null,
    districtRaw: "", deliveryScope: "city", deliveryAvailable: true, dealStatus: "available", contactPhone: "", locationUrl: "",
    specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z", views: 0,
  } as never, { city: "الرياض", district: null });
  const firestoreGood = async () => {
    const { detailFromListing } = await import("@/lib/models/listingDetail");
    const { listingFromJson } = await import("@/lib/models/listing");
    return detailFromListing(listingFromJson({ title: "أسمنت مقاوم", ownerPhone: "+966590008012", status: "approved", isActive: true,
      dealStatus: "available", date: "2026-07-15 19:33:53.661033" }, "FsDocId0000000000001"));
  };
  it("the marketplace page (SITE-SAVE-LISTING): the listing's id in a build for the new backend; none on a Firestore page or in a Firebase build", async () => {
    expect(await toggles("api", await good(), "marketplace")).toEqual([{ kind: "savedGoods", itemId: G }]);
    expect(await toggles("api", await firestoreGood(), "marketplace")).toEqual([]);
    expect(await toggles("firebase", await good(), "marketplace")).toEqual([]);
  });
  it("the listing's words are the app's SaveListingButton tooltip (save_listing_button.dart)", () => {
    const dart = repo("mobile-app/lib/ui/widgets/marketplace/save_listing_button.dart");
    const site = read("components/SaveToggleButton.tsx");
    const [, on, off] = /tooltip: saved \? '([^']+)' : '([^']+)'/.exec(dart) ?? [];
    expect([on, off]).toEqual(["إزالة من المفضلة", "حفظ في المفضلة"]);
    expect(read("lib/models/savedWords.ts")).toContain(`export const HEART_TIP = { on: "${on}", off: "${off}" } as const;`);
    expect(site).toContain("  savedGoods: HEART_TIP,\n");
  });

  it("the contractor page: the account id in a build for the new backend, the phone in a Firebase build, each on its own page alone", async () => {
    expect(await toggles("api", await contractor(), "contractor")).toEqual([{ kind: "saved", itemId: C }]);
    expect(await toggles("api", await firestoreContractor(), "contractor")).toEqual([]);
    expect(await toggles("firebase", await firestoreContractor(), "contractor")).toEqual([{ kind: "saved", itemId: "+966590008012" }]);
    expect(await toggles("firebase", await contractor(), "contractor")).toEqual([]);
  });
});
