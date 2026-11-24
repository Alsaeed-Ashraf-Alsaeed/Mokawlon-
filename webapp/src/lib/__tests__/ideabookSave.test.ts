// منصة مقاولون — the save sheet on a gallery photo («احفظ في دفتر أفكار») on the new backend (W-4c): the photo page
// hands the sheet the photo the build's sign-in saves (N3's item on a Postgres page in a build for the new backend,
// Firestore's whole photo otherwise); the sheet asks the build's engine; the new backend's reads the shelf with N1
// asked with the picture and saves through N2/N3, each kept picture sent back alone and the new one whole; Firebase's
// reads and writes as before, moved out of the sheet word for word; and what a build for the new backend downloads with
// it. The page and the sheet run as functions, the sheet's state and effects held by stand-ins for React's hooks.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, deps: [] as Array<unknown[] | undefined>, e: 0, server: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // An effect runs when its dependencies change, as React runs it (its cleanup is not modelled: each guards itself).
  useEffect: (effect: () => void, deps?: unknown[]) => {
    const k = hooks.e++;
    const prev = hooks.deps[k];
    if (prev && deps && deps.length === prev.length && deps.every((d, j) => Object.is(d, prev[j]))) return;
    hooks.deps[k] = deps;
    effect();
  },
  // The client's snapshot, or the server's (and a hydrating first render's) when `hooks.server` says so.
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown, server?: () => unknown) => (hooks.server && server ? server() : snapshot()),
}));
const cookie = vi.hoisted(() => ({ uid: "", document: "" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => cookie.uid }));
const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

// The page's read and its build, stood in.
const page = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", view: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
vi.mock("@/lib/data/ideaSurfaces", () => ({ loadIdeaPage: async () => ({ kind: "page", view: page.view, more: [] }) }));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as { uid: string } | null, books: [] as Array<{ id: string; data: Record<string, unknown> }>,
  reads: [] as unknown[], writes: [] as Array<{ path: string; data: unknown }>, fail: null as null | Error,
}));
// Firebase answers who is signed in after the listener is attached, never inside the call.
vi.mock("firebase/auth", () => ({ onAuthStateChanged: (_a: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; } }));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (at: { path?: string }, ...path: string[]) => (path.length ? { path: path.join("/") } : { id: "fs-new", path: `${at.path}/fs-new` }),
  limit: (n: number) => ({ limit: n }),
  query: (c: { path: string }, ...rest: unknown[]) => ({ path: c.path, rest }),
  getDocs: async (q: unknown) => {
    if (fb.fail) throw fb.fail;
    fb.reads.push(q);
    return { docs: fb.books.map((b) => ({ id: b.id, data: () => b.data })) };
  },
  setDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw fb.fail; fb.writes.push({ path: ref.path, data }); },
}));
vi.mock("@/lib/firebase/client", () => ({ auth: "the-auth", db: "the-db" }));

// The sheet's engine, stood in while the sheet is under test; the chooser's own case imports the real one.
const sheet = vi.hoisted(() => ({
  calls: [] as string[], who: true, books: [] as Array<{ id: string; title: string; count: number; holds: boolean }>,
  toggle: { ok: true, saved: true } as unknown, create: { ok: true } as unknown, broken: false,
}));
vi.mock("@/components/ideabookSave/saveSheetChoice", () => ({
  loadSaveSheetEngine: async () => {
    if (sheet.broken) throw new Error("chunk failed");
    return {
      signedIn: async () => sheet.who,
      shelf: async (p: { from: string }) => (sheet.calls.push(`shelf ${p.from}`), sheet.books),
      toggle: async (b: { id: string }, p: { from: string }) => (sheet.calls.push(`toggle ${b.id} ${p.from}`), sheet.toggle),
      create: async (t: string, p: { from: string }) => (sheet.calls.push(`create ${t} ${p.from}`), sheet.create),
    };
  },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/ideabookSave/saveSheetChoice.ts": ["loadSaveSheetEngine"] };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  // The button the component hands to the page's one button component has no state: it is run in place, down to its `button`.
  if (typeof el.type === "function" && (el.type as { name?: string }).name === "SaveToIdeabookButton") all((el.type as (p: object) => unknown)(el.props), pick, out);
  all(el.props.children, pick, out);
  return out;
}
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name?: string }).name === name;
const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("")
  : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : node == null || node === false ? "" : String(node));
const settle = () => new Promise((r) => setTimeout(r, 0));
/** A new mount: no state, no effect run yet. */
const fresh = () => { hooks.states = []; hooks.deps = []; };

const ID = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
const IMG = (n: string) => `https://files.mokawlon.com/public/images/${n}.webp`;
const DRAFT = { imageUrl: IMG("new"), title: "مطبخ", photoNote: "تشطيب", contractorName: "مؤسسة البناء", contractorImageUrl: "",
  contractorLocation: "الرياض", contractorVerified: true, trades: ["نجار"], portfolioId: ID(70) };
const API_PHOTO = { from: "api" as const, draft: DRAFT };
const FS_PHOTO = { id: encodeURIComponent(IMG("fs")), imageUrl: IMG("fs"), title: "مجلس", note: "", contractorPhone: "+966590008019",
  contractorName: "مقاول", contractorImageUrl: "", contractorLocation: "", contractorVerified: true, trades: [], date: "" };

beforeEach(() => {
  fresh(); nav.refreshed = 0; page.mode = "api"; page.view = null; cookie.uid = ""; cookie.document = "";
  fb.user = { uid: "+966590008011" }; fb.books = []; fb.reads = []; fb.writes = []; fb.fail = null;
  sheet.calls = []; sheet.who = true; sheet.books = []; sheet.toggle = { ok: true, saved: true }; sheet.create = { ok: true }; sheet.broken = false;
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); vi.restoreAllMocks(); });

function api(answer: (method: string, url: string) => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer(method, url);
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(a.status === 204 ? null : JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}
/** N2's answer for a book of the given pictures, each with fields this site never sends back. */
const n2 = (title: string, pics: string[]) => ({ status: 200, body: { id: ID(1), title, updatedAt: "2026-10-26T09:00:00.000Z",
  photos: pics.map((u, i) => ({ ordinal: i + 1, imageUrl: u, title: "مجلس", note: "رخام", photoNote: "", contractorId: ID(50), contractorName: "مقاول",
    contractorImageUrl: IMG("avatar"), contractorLocation: "الرياض", contractorVerified: true, trades: ["نجارة"], portfolioId: ID(71), stillPublished: true,
    savedAt: "2025-03-01T09:00:00.000Z" })) } });
const put = (id: string, body: unknown) => `PUT /api/v1/me/ideabooks/${id} ${JSON.stringify(body)}`;

describe("the photo page hands the sheet the photo the build's sign-in saves", () => {
  async function sheetOf(view: Record<string, unknown>) {
    page.view = { canonicalPath: "/ideas/x", imageUrl: IMG("x"), photos: [IMG("x")], title: "t", note: "", trades: [], reportKey: null,
      maker: { name: "m", imageUrl: "", verified: false, href: "/contractors", place: null }, saveKey: null, bookKey: null, ...view };
    const { default: IdeaPhotoPage } = await import("@/app/ideas/[id]/page");
    return all(await IdeaPhotoPage({ params: Promise.resolve({ id: "x" }) }), named("SaveToIdeabook")).map((e) => e.props.photo);
  }

  it("a build for the new backend: a Postgres page's N3 item; a Firestore page there draws no button", async () => {
    expect(await sheetOf({ bookKey: DRAFT })).toEqual([{ from: "api", draft: DRAFT }]);
    expect(await sheetOf({ saveKey: FS_PHOTO })).toEqual([]);
  });

  it("a Firebase build: a Firestore page's whole photo, as before; a Postgres page there draws no button", async () => {
    page.mode = "firebase";
    expect(await sheetOf({ saveKey: FS_PHOTO })).toEqual([{ from: "firestore", photo: FS_PHOTO }]);
    expect(await sheetOf({ bookKey: DRAFT })).toEqual([]);
  });
});

describe("the new backend's engine", () => {
  it("the shelf: N1 asked with the photo's picture, each book saying whether it holds it; a read that fails is no books", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    const sent = api(() => ({ status: 200, body: { items: [
      { id: ID(1), title: "المطبخ", updatedAt: "2026-10-26T09:00:00.000Z", photos: 3, coverUrl: IMG("c"), holds: true },
      { id: ID(2), title: "المجلس", updatedAt: "2026-10-25T09:00:00.000Z", photos: 0, coverUrl: null, holds: false },
    ] } }));
    expect(await apiSaveSheetEngine.shelf(API_PHOTO)).toEqual([
      { id: ID(1), title: "المطبخ", count: 3, holds: true }, { id: ID(2), title: "المجلس", count: 0, holds: false }]);
    expect(sent).toEqual([`GET /api/v1/me/ideabooks?image=${encodeURIComponent(IMG("new"))}`]);
    api(() => "no answer");
    expect(await apiSaveSheetEngine.shelf(API_PHOTO)).toEqual([]);
    expect(await apiSaveSheetEngine.signedIn()).toBe(true);
  });

  it("into a book: N2, then N3 with the book's own title, each picture it holds sent back alone, in order, and the new one whole, last", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    const sent = api((m) => (m === "GET" ? n2("المطبخ", [IMG("a"), IMG("b")]) : { status: 200, body: {} }));
    expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "قديم على الرف", count: 2, holds: false }, API_PHOTO)).toEqual({ ok: true, saved: true });
    expect(sent).toEqual([`GET /api/v1/me/ideabooks/${ID(1)}`,
      put(ID(1), { title: "المطبخ", items: [{ imageUrl: IMG("a") }, { imageUrl: IMG("b") }, DRAFT] })]);
  });

  it("out of a book that holds it: N3 without it, the rest alone and in order; the book's read, not the shelf's mark, decides", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    let sent = api((m) => (m === "GET" ? n2("المطبخ", [IMG("a"), IMG("new"), IMG("b")]) : { status: 200, body: {} }));
    // The shelf said it was not there; another tab put it in since. The book holds it, so this press takes it out.
    expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "t", count: 2, holds: false }, API_PHOTO)).toEqual({ ok: true, saved: false });
    expect(sent[1]).toBe(put(ID(1), { title: "المطبخ", items: [{ imageUrl: IMG("a") }, { imageUrl: IMG("b") }] }));
    // And the other way: marked as holding it, but it is gone; this press puts it in.
    sent = api((m) => (m === "GET" ? n2("المطبخ", [IMG("a")]) : { status: 200, body: {} }));
    expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "t", count: 2, holds: true }, API_PHOTO)).toEqual({ ok: true, saved: true });
    expect(sent[1]).toBe(put(ID(1), { title: "المطبخ", items: [{ imageUrl: IMG("a") }, DRAFT] }));
  });

  it("a book of sixty is full and nothing is written; a read or replace that does not land is not saved, and a failed read writes nothing", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    const sixty = Array.from({ length: 60 }, (_, i) => IMG(`s${i}`));
    let sent = api((m) => (m === "GET" ? n2("ستون", sixty) : { status: 200, body: {} }));
    expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "ستون", count: 60, holds: false }, API_PHOTO)).toEqual({ ok: false, why: "book_full" });
    expect(sent.filter((s) => s.startsWith("PUT"))).toEqual([]);
    // Full, but holding it: taking it out is allowed.
    sent = api((m) => (m === "GET" ? n2("ستون", [...sixty.slice(1), IMG("new")]) : { status: 200, body: {} }));
    expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "ستون", count: 60, holds: true }, API_PHOTO)).toEqual({ ok: true, saved: false });
    for (const [answer, puts] of [
      [() => ({ status: 404, body: { error: { code: "not_found" } } }), 0],
      [() => "no answer" as const, 0],
      [(m: string) => (m === "GET" ? n2("t", [IMG("a")]) : { status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } }), 1],
    ] as const) {
      sent = api(answer as Parameters<typeof api>[0]);
      expect(await apiSaveSheetEngine.toggle({ id: ID(1), title: "t", count: 1, holds: false }, API_PHOTO)).toEqual({ ok: false, why: "not_saved" });
      expect(sent.filter((s) => s.startsWith("PUT"))).toHaveLength(puts);
    }
  });

  it("a new book: N3 at an id minted here, a uuid, holding the photo whole; a twenty-first (422) is shelf_full, anything else not created", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    let sent = api(() => ({ status: 200, body: {} }));
    expect(await apiSaveSheetEngine.create("مجالس", API_PHOTO)).toEqual({ ok: true });
    const [line] = sent;
    const id = /^PUT \/api\/v1\/me\/ideabooks\/([^ ]+) /.exec(line)![1];
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(line).toBe(put(id, { title: "مجالس", items: [DRAFT] }));
    sent = api(() => ({ status: 200, body: {} }));
    await apiSaveSheetEngine.create("مجالس", API_PHOTO);
    expect(sent[0]).not.toContain(id);
    api(() => ({ status: 422, body: { error: { code: "shelf_full", reason: "twenty" } } }));
    expect(await apiSaveSheetEngine.create("t", API_PHOTO)).toEqual({ ok: false, why: "shelf_full" });
    api(() => ({ status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } }));
    expect(await apiSaveSheetEngine.create("t", API_PHOTO)).toEqual({ ok: false, why: "not_created" });
  });

  it("handed Firestore's photo it asks nothing", async () => {
    const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
    const sent = api(() => ({ status: 200, body: { items: [] } }));
    const fs = { from: "firestore" as const, photo: FS_PHOTO };
    expect([await apiSaveSheetEngine.shelf(fs), await apiSaveSheetEngine.toggle({ id: ID(1), title: "t", count: 0, holds: false }, fs),
      await apiSaveSheetEngine.create("t", fs)]).toEqual([[], { ok: false, why: "not_saved" }, { ok: false, why: "not_created" }]);
    expect(sent).toEqual([]);
  });
});

describe("Firebase's engine: the sheet's reads and writes, as they were", () => {
  const FS = { from: "firestore" as const, photo: FS_PHOTO };
  const ITEM = (url: string, savedAt = "2025-01-01 00:00:00.000") => ({ id: encodeURIComponent(url), savedAt,
    photo: { ...FS_PHOTO, id: encodeURIComponent(url), imageUrl: url } });

  it("the shelf: users/{phone}/ideabooks, at most twenty, most recently touched first, each holding the photo by its id", async () => {
    const { firebaseSaveSheetEngine } = await import("@/components/ideabookSave/firebaseSaveSheetEngine");
    fb.books = [
      { id: "old", data: { title: "قديم", createdAt: "", updatedAt: "2025-01-01 00:00:00.000", items: [ITEM(IMG("fs"))] } },
      { id: "new", data: { title: "جديد", createdAt: "", updatedAt: "2026-01-01 00:00:00.000", items: [ITEM(IMG("a")), ITEM(IMG("b"))] } },
    ];
    const shelf = await firebaseSaveSheetEngine.shelf(FS);
    expect(shelf.map(({ raw: _raw, ...b }) => b)).toEqual([
      { id: "new", title: "جديد", count: 2, holds: false }, { id: "old", title: "قديم", count: 1, holds: true }]);
    expect(fb.reads).toEqual([{ path: "users/+966590008011/ideabooks", rest: [{ limit: 20 }] }]);
    fb.fail = new Error("denied");
    expect(await firebaseSaveSheetEngine.shelf(FS)).toEqual([]);
    fb.fail = null; fb.user = null; fb.reads = [];
    expect([await firebaseSaveSheetEngine.shelf(FS), fb.reads, await firebaseSaveSheetEngine.signedIn()]).toEqual([[], [], false]);
  });

  it("a toggle writes the whole book back: the photo added with its stamp, or taken out; a full book writes nothing", async () => {
    const { firebaseSaveSheetEngine } = await import("@/components/ideabookSave/firebaseSaveSheetEngine");
    fb.books = [{ id: "b1", data: { title: "دفتري", createdAt: "2025-01-01 00:00:00.000", updatedAt: "", items: [ITEM(IMG("a"))] } }];
    const [book] = await firebaseSaveSheetEngine.shelf(FS);
    expect(await firebaseSaveSheetEngine.toggle(book, FS)).toEqual({ ok: true, saved: true });
    const [w] = fb.writes as Array<{ path: string; data: { title: string; createdAt: string; items: Array<{ id: string; photo: unknown }> } }>;
    expect([w.path, w.data.title, w.data.createdAt, w.data.items.map((it) => it.id)])
      .toEqual(["users/+966590008011/ideabooks/b1", "دفتري", "2025-01-01 00:00:00.000", [encodeURIComponent(IMG("a")), FS_PHOTO.id]]);
    expect(w.data.items[1].photo).toEqual(FS_PHOTO);
    fb.writes = [];
    fb.books = [{ id: "b1", data: { title: "دفتري", createdAt: "", updatedAt: "", items: [ITEM(IMG("a")), ITEM(IMG("fs"))] } }];
    expect(await firebaseSaveSheetEngine.toggle((await firebaseSaveSheetEngine.shelf(FS))[0], FS)).toEqual({ ok: true, saved: false });
    expect((fb.writes[0].data as { items: Array<{ id: string }> }).items.map((it) => it.id)).toEqual([encodeURIComponent(IMG("a"))]);
    fb.writes = [];
    fb.books = [{ id: "b1", data: { title: "ستون", createdAt: "", updatedAt: "", items: Array.from({ length: 60 }, (_, i) => ITEM(IMG(`s${i}`))) } }];
    expect(await firebaseSaveSheetEngine.toggle((await firebaseSaveSheetEngine.shelf(FS))[0], FS)).toEqual({ ok: false, why: "book_full" });
    expect(fb.writes).toEqual([]);
  });

  it("a new book: a fresh document holding the photo, its stamps one moment; a failure is not created", async () => {
    const { firebaseSaveSheetEngine } = await import("@/components/ideabookSave/firebaseSaveSheetEngine");
    expect(await firebaseSaveSheetEngine.create("مجالس", FS)).toEqual({ ok: true });
    const w = fb.writes[0] as { path: string; data: { title: string; createdAt: string; updatedAt: string; items: Array<{ id: string; savedAt: string; photo: unknown }> } };
    expect([w.path, w.data.title, w.data.items]).toEqual(["users/+966590008011/ideabooks/fs-new", "مجالس",
      [{ id: FS_PHOTO.id, savedAt: w.data.createdAt, photo: FS_PHOTO }]]);
    expect(w.data.updatedAt).toBe(w.data.createdAt);
    fb.fail = new Error("denied");
    expect(await firebaseSaveSheetEngine.create("t", FS)).toEqual({ ok: false, why: "not_created" });
  });
});

describe("the sheet asks only its engine (SaveToIdeabookLive)", () => {
  async function mount() {
    const { SaveToIdeabookLive } = await import("@/components/SaveToIdeabookLive");
    // What the sheet says as the app's alert toast (the app's two sentences), told by the sayer it is handed.
    const said: string[] = [];
    const draw = () => { hooks.i = 0; hooks.e = 0; return SaveToIdeabookLive({ photo: API_PHOTO, say: (m) => said.push(m) }) as unknown; };
    draw(); await settle();
    const buttons = () => all(draw(), (e) => e.type === "button");
    const press = async (label: string) => {
      const b = buttons().find((e) => text(e).includes(label))!;
      await (b.props.onClick as () => Promise<void>)(); await settle(); draw(); await settle();
    };
    const create = async (name: string) => {
      const [input] = all(draw(), (e) => e.type === "input");
      (input.props.onChange as (e: unknown) => void)({ target: { value: name } });
      const [form] = all(draw(), (e) => e.type === "form");
      await (form.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); draw(); await settle();
    };
    const alert = () => all(draw(), (e) => e.props.role === "alert").map((e) => text(e));
    return { draw, buttons, press, create, alert, said };
  }

  it("draws nothing until the engine says who, nor for nobody; for somebody the button, the books read only once it is opened", async () => {
    const { SaveToIdeabookLive } = await import("@/components/SaveToIdeabookLive");
    hooks.i = 0; hooks.e = 0;
    expect(SaveToIdeabookLive({ photo: API_PHOTO }), "before the engine answers").toBeNull();
    await settle(); fresh();
    sheet.who = false;
    expect((await mount()).draw()).toBeNull();
    sheet.who = true; fresh();
    sheet.books = [{ id: ID(1), title: "المطبخ", count: 3, holds: true }, { id: ID(2), title: "المجلس", count: 0, holds: false }];
    const s = await mount();
    expect(s.buttons().map(text)).toEqual(["احفظ في دفتر أفكار"]);
    await settle(); s.draw(); await settle();
    expect(sheet.calls, "nothing read before the sheet is opened").toEqual([]);
    await s.press("احفظ في دفتر أفكار");
    expect(sheet.calls).toEqual(["shelf api"]);
    expect(s.buttons().map(text)).toEqual(["إغلاق", "المطبخمحفوظ ✓", "المجلس0", "إنشاء"]);
  });

  it("a book pressed asks the engine with it and the photo, and the page is read again; the sheet says where it is saved", async () => {
    sheet.books = [{ id: ID(2), title: "المجلس", count: 0, holds: false }];
    const s = await mount();
    await s.press("احفظ في دفتر أفكار");
    await s.press("المجلس");
    expect([sheet.calls, nav.refreshed]).toEqual([["shelf api", `toggle ${ID(2)} api`, "shelf api"], 1]);
    await s.press("إغلاق");
    expect(s.buttons().map(text)).toEqual(["محفوظ في المجلس"]);
  });

  it("a save that did not land says the sheet's own line inline, and the page is not read again; an engine that does not load is not saved (the app's «full» sentence is its alert toast: ideabookFull.test.ts)", async () => {
    sheet.books = [{ id: ID(2), title: "المجلس", count: 60, holds: false }];
    for (const [why, said] of [["not_saved", "تعذر حفظ الصورة"]] as const) {
      fresh(); sheet.toggle = { ok: false, why };
      const s = await mount();
      await s.press("احفظ في دفتر أفكار"); await s.press("المجلس");
      expect([s.alert(), nav.refreshed], why).toEqual([[said], 0]);
    }
    fresh(); sheet.toggle = { ok: true, saved: true };
    const s = await mount();
    await s.press("احفظ في دفتر أفكار");
    sheet.broken = true;
    await s.press("المجلس");
    expect(s.alert()).toEqual(["تعذر حفظ الصورة"]);
  });

  it("a new book asks the engine with the cleaned name; a twenty-first is refused before asking; a refusal is said", async () => {
    sheet.books = [];
    const s = await mount();
    await s.press("احفظ في دفتر أفكار");
    await s.create("  مجالس  ");
    expect([sheet.calls, nav.refreshed]).toEqual([["shelf api", "create مجالس api", "shelf api"], 1]);
    fresh(); sheet.calls = [];
    sheet.books = Array.from({ length: 20 }, (_, i) => ({ id: ID(i), title: `د${i}`, count: 1, holds: false }));
    const full = await mount();
    await full.press("احفظ في دفتر أفكار");
    await full.create("الحادي والعشرون");
    // The app's sentence, as its alert toast (ideabookFull.test.ts holds the rest): nothing inline beside it, and nothing asked.
    expect([full.said, full.alert(), sheet.calls]).toEqual([["وصلت إلى الحد الأقصى 20 دفاتر"], [], ["shelf api"]]);
    fresh(); sheet.books = []; sheet.create = { ok: false, why: "shelf_full" };
    const told = await mount();
    await told.press("احفظ في دفتر أفكار");
    await told.create("آخر");
    expect([told.said, told.alert()]).toEqual([["وصلت إلى الحد الأقصى 20 دفاتر"], []]);
  });
});

describe("the gate in front of the sheet (SaveToIdeabook)", () => {
  async function gate(built: string | undefined, server = false) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
    vi.stubGlobal("document", { get cookie() { return cookie.document; } });
    vi.resetModules();
    const mod = await import("@/components/SaveToIdeabook");
    hooks.i = 0;
    hooks.server = server;
    const el = mod.SaveToIdeabook({ photo: API_PHOTO }) as unknown as { type?: unknown; props: Record<string, unknown> } | null;
    hooks.server = false;
    return { el, guest: el !== null && el.type === mod.GuestIdeabookButton };
  }
  it("in a build for the new backend, the API's sign-in mark opens the sheet; with none (Firebase's cookie or none) a guest gets the button that only says why", async () => {
    cookie.uid = "+966590008011";
    const guest = await gate("api");
    expect(guest.el).not.toBeNull();
    expect(guest.guest).toBe(true);
    cookie.document = "mk_in=1";
    const member = await gate("api");
    expect(member.el).not.toBeNull();
    expect(member.guest).toBe(false);
  });
  it("in a Firebase build, Firebase's cookie opens it, as before; the mark alone does not, and nobody sees a guest's button", async () => {
    cookie.document = "mk_in=1";
    expect((await gate("")).el).toBeNull();
    cookie.uid = "+966590008011";
    const member = await gate("");
    expect(member.el).not.toBeNull();
    expect(member.guest).toBe(false);
    cookie.uid = "";
    cookie.document = "";
    expect((await gate("")).el).toBeNull();
  });
  it("a guest's button is not in the server's HTML, nor drawn before hydration says who is looking", async () => {
    expect((await gate("api", true)).el).toBeNull();
    cookie.document = "mk_in=1";
    expect((await gate("api", true)).el).toBeNull();
  });
});

describe("a guest's «احفظ في دفتر أفكار» saves nothing (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»)", () => {
  it("the app's door into a book shows a guest no sheet: it says «سجل الدخول لاستخدام حسابك» and saves nothing", () => {
    const sheet = repo("mobile-app/lib/ui/widgets/ideas/save_to_ideabook_sheet.dart");
    expect(sheet).toContain("if (signedInOrToast(context) == null) return;\n  await showModalBottomSheet<void>(");
    expect(sheet).toContain("THE ONE DOOR INTO A BOOK, for the gallery's tiles, the photo's page, a contractor's portfolio and the home carousel: a guest");
  });

  it("the site's button is the closed one, its tap says the sentence as the alert toast and fetches nothing: no sheet, no shelf read, no engine", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.stubGlobal("document", { get cookie() { return ""; } });
    vi.resetModules();
    const { GuestIdeabookButton } = await import("@/components/SaveToIdeabook");
    const { SaveToIdeabookButton, SAVE_TO_IDEABOOK } = await import("@/components/SaveToIdeabookButton");
    const { SIGN_IN_TO_USE_ACCOUNT } = await import("@/components/save/signInToUse");
    const { toasts } = await import("@/components/ui/toastStore");
    const el = GuestIdeabookButton({}) as unknown as { type: unknown; props: { onPress: () => void; label?: string } };
    expect(el.type).toBe(SaveToIdeabookButton);
    expect(SAVE_TO_IDEABOOK).toBe("احفظ في دفتر أفكار");
    expect(el.props.label).toBeUndefined();
    const button = (SaveToIdeabookButton as unknown as (p: object) => { type: string; props: { children: string; onClick: (e?: unknown) => void } })({ onPress: el.props.onPress });
    expect([button.type, button.props.children]).toEqual(["button", "احفظ في دفتر أفكار"]);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const before = toasts.snapshot().length;
    button.props.onClick({ type: "click" });
    const now = toasts.snapshot();
    expect(now.length).toBe(before + 1);
    expect(now[now.length - 1]).toMatchObject({ message: SIGN_IN_TO_USE_ACCOUNT, tone: "error", duration: 4000 });
    expect(fetcher).not.toHaveBeenCalled();
    // The gate never names the sheet's engine: nothing of it is fetched for a guest.
    const gateSource = read("components/SaveToIdeabook.tsx");
    expect(gateSource).toContain("if (builtSignIn === \"api\" && !marked) return hydrated ? <GuestIdeabookButton /> : null;");
    expect(gateSource).not.toContain("loadSaveSheetEngine");
    expect(read("components/SaveToIdeabookButton.tsx")).not.toMatch(/loadSaveSheetEngine|firebase/);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the sheet", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadSaveSheetEngine } = await vi.importActual<typeof import("@/components/ideabookSave/saveSheetChoice")>("@/components/ideabookSave/saveSheetChoice");
      const { apiSaveSheetEngine } = await import("@/components/ideabookSave/apiSaveSheetEngine");
      const { firebaseSaveSheetEngine } = await import("@/components/ideabookSave/firebaseSaveSheetEngine");
      expect(await loadSaveSheetEngine(), String(built)).toBe(want === "api" ? apiSaveSheetEngine : firebaseSaveSheetEngine);
    }
  });

  it("reached by import() alone, and its loader named by the sheet alone", () => {
    const f = join(SRC, "components/ideabookSave/saveSheetChoice.ts");
    const both = ["./apiSaveSheetEngine", "./firebaseSaveSheetEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/ideabookSave/saveSheetChoice.ts"])), engine).not.toContain(engine);
    expect(filesWhere(SRC, (path) => names(path).includes("loadSaveSheetEngine")))
      .toEqual(["components/SaveToIdeabookLive.tsx", "components/ideabookSave/saveSheetChoice.ts"]);
  });

  it("the sheet and its gate reach no Firebase package in a build for the new backend", () => {
    for (const f of ["components/SaveToIdeabookLive.tsx", "components/SaveToIdeabook.tsx"]) {
      expect(read(f), f).not.toMatch(/firebase\/|@\/lib\/firebase\/client|setDoc\(|getDocs\(|useSession/);
    }
    const { packages, files } = staticReach(SRC, ["components/SaveToIdeabook.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the gate and the sheet to the engine.
    expect(files).toEqual(expect.arrayContaining(["components/SaveToIdeabookLive.tsx", "components/ideabookSave/apiSaveSheetEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/SaveToIdeabook.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});
