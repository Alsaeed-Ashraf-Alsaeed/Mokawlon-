// منصة مقاولون — دفاتر أفكاري (/me/ideabooks, /me/ideabooks/[id]) on the new backend (W-4b): the visitor's own books
// read in their own transaction (core's N1 and N2), a book's id held to a uuid before anything is asked, each photo
// drawn as the gallery's tile; the owner's controls (rename, delete, take a photo out) asking the build's engine, the
// new backend's through N2–N4 sending each kept picture back alone; Firebase's reads and writes as before, the writes
// moved out of the controls word for word; and what a build for the new backend downloads with them. The pages and
// the controls run as functions, the controls' state held by stand-ins for React's hooks.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));

// The pages' server reads, stood in, each recording what it was asked; redirect and notFound end the render as Next's do.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  shelf: [] as Record<string, unknown>[], book: [] as Record<string, unknown>[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = {
      query: async (text: string, values?: unknown[]) => {
        server.tx.push({ text, values });
        return { rows: text.includes("FROM ideabooks b") ? server.shelf : text.includes("FROM ideabook_contents c") ? server.book : [] };
      },
    };
    return { value: await read(tx) };
  },
}));
const PHONE = "+966590008011";
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), server.visitor ? PHONE : null) }));
const FS_PHOTO = (url: string) => ({ id: encodeURIComponent(url), imageUrl: url, title: "مجلس", note: "", contractorPhone: "+966590008019",
  contractorName: "مقاول", contractorImageUrl: "", contractorLocation: "", contractorVerified: true, trades: [], date: "" });
const FS_BOOK = { id: "fs-book", title: "دفتري", createdAt: "", updatedAt: "",
  items: [{ id: "item-1", savedAt: "", photo: FS_PHOTO("https://firebasestorage.googleapis.com/v0/b/x/o/a.webp") }] };
vi.mock("@/lib/data/ideas", () => ({
  myIdeabooks: async (phone: string) => (server.asked.push(`myIdeabooks (Firebase) ${phone}`), [FS_BOOK]),
  getIdeabook: async (phone: string, id: string) => (server.asked.push(`getIdeabook (Firebase) ${phone} ${id}`), id === FS_BOOK.id ? FS_BOOK : null),
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { server.asked.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
}));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(), writes: [] as Array<{ op: string; path: string; data?: unknown }>, fail: null as null | Error,
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: async (ref: { path: string }) => { if (fb.fail) throw fb.fail; return { data: () => fb.docs.get(ref.path) }; },
  updateDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw fb.fail; fb.writes.push({ op: "update", path: ref.path, data }); },
  deleteDoc: async (ref: { path: string }) => { if (fb.fail) throw fb.fail; fb.writes.push({ op: "delete", path: ref.path }); },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
vi.mock("@/lib/models/askedService", () => ({ riyadhStamp: () => "2026-10-25 20:00:00" }));

// The controls' engine, stood in while the controls are under test; the chooser's own case imports the real one.
const engine = vi.hoisted(() => ({
  calls: [] as string[], answer: { ok: true } as { ok: true } | { ok: false; message: string }, broken: false,
}));
vi.mock("@/components/me/ideabooks/ideabookChoice", () => {
  return {
    loadIdeabookEngine: async () => {
      if (engine.broken) throw new Error("chunk failed");
      const done = (call: string) => async () => (engine.calls.push(call), engine.answer);
      return { rename: (o: string, b: string, t: string) => done(`rename ${o}|${b}|${t}`)(), drop: (o: string, b: string) => done(`drop ${o}|${b}`)(),
        removePhoto: (o: string, b: string, k: string) => done(`remove ${o}|${b}|${k}`)() };
    },
  };
});

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/me/ideabooks/ideabookChoice.ts": ["loadIdeabookEngine"] };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name?: string }).name === name;
const settle = () => new Promise((r) => setTimeout(r, 0));

const ID = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
const IMG = (n: string) => `https://files.mokawlon.com/public/images/${n}.webp`;
/** Core's row as ideabook_contents (joined to its item) answers N2. */
const photoRow = (n: number, portfolio: string | null, maker = "مقاول ظاهر") => ({
  book_id: ID(1), book_title: "المطبخ", updated_at: "2026-10-25T09:00:00Z", ordinal: n, image_url: IMG(`p${n}`), title: `صورة ${n}`,
  note: "", photo_note: "", saved_at: "2026-10-01T09:00:00Z", contractor_id: ID(50), contractor_name: maker, contractor_image_url: "",
  contractor_location: "", contractor_verified: true, trades: [], portfolio_id: portfolio, still_published: portfolio !== null,
});

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0; server.shelf = []; server.book = [];
  fb.docs = new Map(); fb.writes = []; fb.fail = null; hooks.states = []; nav.refreshed = 0;
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); vi.restoreAllMocks(); });

async function shelfPage() {
  const { default: IdeabooksPage } = await import("@/app/me/ideabooks/page");
  return IdeabooksPage();
}
async function bookPage(id: string) {
  const { default: IdeabookPage } = await import("@/app/me/ideabooks/[id]/page");
  return IdeabookPage({ params: Promise.resolve({ id }) });
}
const controls = (tree: unknown) => all(tree, named("MyIdeabookActions")).map((e) => e.props);
const tiles = (tree: unknown) => all(tree, named("IdeaTile")).map((e) => e.props.photo as { href: string; maker: string });

describe("the shelf on the new backend: the visitor's own books, read in their transaction", () => {
  it("N1 as the visitor, each book a card with its cover and count, and the controls handed the book and no owner", async () => {
    server.shelf = [
      { id: ID(1), title: "المطبخ", updated_at: "2026-10-25T09:00:00Z", photos: 3, cover: IMG("c"), holds: false },
      { id: ID(2), title: "", updated_at: "2026-10-24T09:00:00Z", photos: 0, cover: null, holds: false },
    ];
    const tree = await shelfPage();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.tx.map((q) => q.text.includes("FROM ideabooks b"))).toEqual([true]);
    expect(controls(tree)).toEqual([
      { owner: "", bookId: ID(1), title: "المطبخ", count: 3 },
      { owner: "", bookId: ID(2), title: "", count: 0 },
    ]);
    const hrefs = all(tree, (e) => typeof e.props.href === "string").map((e) => e.props.href);
    expect(hrefs).toEqual(expect.arrayContaining([`/me/ideabooks/${ID(1)}`, `/me/ideabooks/${ID(2)}`]));
  });

  it("nobody signed in goes to the sign-in page, and nothing is asked", async () => {
    server.visitor = false;
    await expect(shelfPage()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fideabooks");
    expect(server.tx).toEqual([]);
  });
});

describe("a book on the new backend", () => {
  it("N2 by the book's id as the visitor: each photo the gallery's tile, opened at its work's id or, with the work gone, its picture", async () => {
    server.book = [photoRow(1, ID(70)), photoRow(2, null, "  ")];
    const tree = await bookPage(ID(1));
    expect(server.tx.filter((q) => q.text.includes("FROM ideabook_contents c")).map((q) => q.values)).toEqual([[ID(1)]]);
    expect(tiles(tree).map((t) => [t.href, t.maker])).toEqual([[`/ideas/${ID(70)}`, "مقاول ظاهر"], [`/ideas/${encodeURIComponent(IMG("p2"))}`, "مقاول"]]);
    // The book's controls, then one remove control a photo, each naming its picture.
    expect(controls(tree)).toEqual([
      { owner: "", bookId: ID(1), title: "المطبخ", count: 2, compact: true },
      { owner: "", bookId: ID(1), title: "المطبخ", count: 2, removeKey: IMG("p1") },
      { owner: "", bookId: ID(1), title: "المطبخ", count: 2, removeKey: IMG("p2") },
    ]);
  });

  it("an id that is not a uuid is no book: nothing is asked of the database", async () => {
    for (const id of ["fs-book", "+966590008011", `${ID(1)}'--`]) {
      server.tx.length = 0; server.asked.length = 0;
      await expect(bookPage(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect([server.asked, server.tx]).toEqual([["asVisitor", "notFound"], []]);
    }
  });

  it("a book that is not mine (N2 finds no row) is not found; nobody signed in goes to the sign-in page", async () => {
    await expect(bookPage(ID(9))).rejects.toThrow("NEXT_NOT_FOUND");
    server.visitor = false;
    await expect(bookPage(ID(1))).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fideabooks");
  });
});

describe("a Firebase build reads as before", () => {
  it("the shelf: the session's number and Firestore's books, the controls handed that number, and nothing of the new backend", async () => {
    server.mode = "firebase";
    const tree = await shelfPage();
    expect(server.asked).toEqual(["currentPhone", `myIdeabooks (Firebase) ${PHONE}`]);
    expect(controls(tree)).toEqual([{ owner: PHONE, bookId: "fs-book", title: "دفتري", count: 1 }]);
  });

  it("a book: Firestore's by the path's id, each photo removed by its stored item's id", async () => {
    server.mode = "firebase";
    const tree = await bookPage("fs-book");
    expect(server.asked).toEqual(["currentPhone", `getIdeabook (Firebase) ${PHONE} fs-book`]);
    expect(controls(tree).map((c) => c.removeKey ?? "book")).toEqual(["book", "item-1"]);
    await expect(bookPage("nope")).rejects.toThrow("NEXT_NOT_FOUND");
    server.visitor = false;
    await expect(bookPage("fs-book")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fideabooks");
  });
});

/** A stand-in for the API: each request recorded as "METHOD path body", answered by `answer`. */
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
const n2 = (title: string, pics: string[]) => ({ status: 200, body: { id: ID(1), title, updatedAt: "2026-10-25T09:00:00.000Z",
  photos: pics.map((u, i) => ({ ordinal: i + 1, imageUrl: u, title: "مجلس", note: "رخام", photoNote: "", contractorId: ID(50), contractorName: "مقاول",
    contractorImageUrl: IMG("avatar"), contractorLocation: "الرياض", contractorVerified: true, trades: ["نجارة"], portfolioId: ID(70), stillPublished: true,
    savedAt: "2025-03-01T09:00:00.000Z" })) } });

describe("the engines", () => {
  it("the new backend's rename: N2, then N3 with the new title and each picture alone, in order", async () => {
    const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
    const sent = api((m) => (m === "GET" ? n2("قديم", [IMG("a"), IMG("b")]) : { status: 200, body: {} }));
    expect(await apiIdeabookEngine.rename("", ID(1), "جديد")).toEqual({ ok: true });
    expect(sent).toEqual([`GET /api/v1/me/ideabooks/${ID(1)}`,
      `PUT /api/v1/me/ideabooks/${ID(1)} ${JSON.stringify({ title: "جديد", items: [{ imageUrl: IMG("a") }, { imageUrl: IMG("b") }] })}`]);
  });

  it("a rename whose read or replace does not land says so, and a read that fails replaces nothing", async () => {
    const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
    for (const [answer, puts] of [
      [() => ({ status: 404, body: { error: { code: "not_found" } } }), 0],
      [() => "no answer" as const, 0],
      [(m: string) => (m === "GET" ? n2("t", [IMG("a")]) : { status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } }), 1],
    ] as const) {
      const sent = api(answer as Parameters<typeof api>[0]);
      expect(await apiIdeabookEngine.rename("", ID(1), "جديد")).toEqual({ ok: false, message: "تعذر إعادة التسمية" });
      expect(sent.filter((s) => s.startsWith("PUT"))).toHaveLength(puts);
    }
  });

  it("the new backend's delete: N4; a book already gone is gone; anything else says so", async () => {
    const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
    const sent = api(() => ({ status: 204 }));
    expect(await apiIdeabookEngine.drop("", ID(1))).toEqual({ ok: true });
    expect(sent).toEqual([`DELETE /api/v1/me/ideabooks/${ID(1)}`]);
    api(() => ({ status: 404, body: { error: { code: "not_found" } } }));
    expect(await apiIdeabookEngine.drop("", ID(1))).toEqual({ ok: true });
    api(() => ({ status: 500, body: { error: { code: "internal" } } }));
    expect(await apiIdeabookEngine.drop("", ID(1))).toEqual({ ok: false, message: "تعذر حذف الدفتر" });
  });

  it("the new backend's removal: N2, then N3 without that picture and with the book's own title; one already gone writes nothing", async () => {
    const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
    let sent = api((m) => (m === "GET" ? n2("المطبخ", [IMG("a"), IMG("b"), IMG("c")]) : { status: 200, body: {} }));
    expect(await apiIdeabookEngine.removePhoto("", ID(1), IMG("b"))).toEqual({ ok: true });
    expect(sent[1]).toBe(`PUT /api/v1/me/ideabooks/${ID(1)} ${JSON.stringify({ title: "المطبخ", items: [{ imageUrl: IMG("a") }, { imageUrl: IMG("c") }] })}`);
    sent = api(() => n2("المطبخ", [IMG("a")]));
    expect(await apiIdeabookEngine.removePhoto("", ID(1), IMG("b"))).toEqual({ ok: true });
    expect(sent).toEqual([`GET /api/v1/me/ideabooks/${ID(1)}`]);
    api(() => ({ status: 404, body: { error: { code: "not_found" } } }));
    expect(await apiIdeabookEngine.removePhoto("", ID(1), IMG("a"))).toEqual({ ok: false, message: "تعذر قراءة الدفتر" });
    api((m) => (m === "GET" ? n2("المطبخ", [IMG("a")]) : { status: 500, body: { error: { code: "internal" } } }));
    expect(await apiIdeabookEngine.removePhoto("", ID(1), IMG("a"))).toEqual({ ok: false, message: "تعذر إزالة الصورة" });
  });

  it("Firebase's: the controls' writes, at users/{owner}/ideabooks/{id}; a removal writes back the stored array less one, every field intact", async () => {
    const { firebaseIdeabookEngine } = await import("@/components/me/ideabooks/firebaseIdeabookEngine");
    const path = `users/${PHONE}/ideabooks/fs-book`;
    expect(await firebaseIdeabookEngine.rename(PHONE, "fs-book", "جديد")).toEqual({ ok: true });
    expect(await firebaseIdeabookEngine.drop(PHONE, "fs-book")).toEqual({ ok: true });
    // An older item with no id of its own, keyed by its picture; the app's per-photo note, which this site's parse drops.
    const kept = { photo: { imageUrl: "https://x/keep.webp" }, note: "مثل هذا" };
    fb.docs.set(path, { items: [{ id: "item-1", photo: { imageUrl: "https://x/a.webp" } }, kept] });
    expect(await firebaseIdeabookEngine.removePhoto(PHONE, "fs-book", "item-1")).toEqual({ ok: true });
    expect(fb.writes).toEqual([
      { op: "update", path, data: { title: "جديد", updatedAt: "2026-10-25 20:00:00" } },
      { op: "delete", path },
      { op: "update", path, data: { items: [kept], updatedAt: "2026-10-25 20:00:00" } },
    ]);
    expect(await firebaseIdeabookEngine.removePhoto(PHONE, "fs-book", "gone")).toEqual({ ok: true });
    fb.docs.set(path, {});
    expect(await firebaseIdeabookEngine.removePhoto(PHONE, "fs-book", "item-1")).toEqual({ ok: false, message: "تعذر قراءة الدفتر" });
    fb.fail = new Error("permission-denied");
    expect(await firebaseIdeabookEngine.rename(PHONE, "fs-book", "x")).toEqual({ ok: false, message: "تعذر إعادة التسمية" });
    expect(await firebaseIdeabookEngine.drop(PHONE, "fs-book")).toEqual({ ok: false, message: "تعذر حذف الدفتر" });
    expect(await firebaseIdeabookEngine.removePhoto(PHONE, "fs-book", "item-1")).toEqual({ ok: false, message: "تعذر إزالة الصورة" });
    expect(fb.writes).toHaveLength(3);
  });
});

describe("the owner's controls ask only their engine (MyIdeabookActions)", () => {
  beforeEach(() => { engine.calls = []; engine.answer = { ok: true }; engine.broken = false; });

  async function mount(props: Record<string, unknown>) {
    const { MyIdeabookActions } = await import("@/components/me/MyIdeabookActions");
    const draw = () => { hooks.i = 0; return MyIdeabookActions(props as Parameters<typeof MyIdeabookActions>[0]) as unknown; };
    const press = async (label: string) => {
      const [b] = all(draw(), (e) => e.type === "button" && (JSON.stringify(e.props.children ?? "").includes(label) || e.props["aria-label"] === label));
      await (b.props.onClick as () => Promise<void>)(); await settle();
    };
    const alert = () => all(draw(), (e) => e.props.role === "alert").map((e) => e.props.children);
    return { press, alert };
  }

  it("a rename asks the engine with the cleaned title, and the page is read again; the same title asks nothing", async () => {
    vi.stubGlobal("window", { prompt: () => "  مجلس   الضيوف ", confirm: () => true });
    const { press } = await mount({ owner: "", bookId: ID(1), title: "قديم", count: 2 });
    await press("إعادة تسمية");
    expect([engine.calls, nav.refreshed]).toEqual([[`rename |${ID(1)}|مجلس الضيوف`], 1]);
    vi.stubGlobal("window", { prompt: () => "قديم", confirm: () => true });
    await press("إعادة تسمية");
    expect(engine.calls).toHaveLength(1);
  });

  it("a delete asks first, by the book's count, then the engine; a removal names the photo's key", async () => {
    const asked: string[] = [];
    vi.stubGlobal("window", { prompt: () => null, confirm: (q: string) => (asked.push(q), true) });
    await (await mount({ owner: PHONE, bookId: "fs-book", title: "t", count: 3 })).press("حذف الدفتر");
    expect(asked).toEqual(["سيُحذف الدفتر و3 صورة محفوظة فيه. لا يمكن التراجع. متابعة؟"]);
    await (await mount({ owner: "", bookId: ID(1), title: "t", count: 1, removeKey: IMG("a") })).press("إزالة من الدفتر");
    expect(engine.calls).toEqual([`drop ${PHONE}|fs-book`, `remove |${ID(1)}|${IMG("a")}`]);
  });

  it("an engine's sentence is drawn and the page is not read again; an engine that does not load says the control's own", async () => {
    vi.stubGlobal("window", { prompt: () => "جديد", confirm: () => true });
    engine.answer = { ok: false, message: "تعذر إعادة التسمية" };
    const one = await mount({ owner: "", bookId: ID(1), title: "قديم", count: 0 });
    await one.press("إعادة تسمية");
    expect([one.alert(), nav.refreshed]).toEqual([["تعذر إعادة التسمية"], 0]);
    engine.broken = true; hooks.states = [];
    const two = await mount({ owner: "", bookId: ID(1), title: "قديم", count: 0 });
    await two.press("حذف الدفتر");
    expect(two.alert()).toEqual(["تعذر حذف الدفتر"]);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the controls", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    // The chooser itself, not the stand-in the controls' cases use.
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadIdeabookEngine } = await vi.importActual<typeof import("@/components/me/ideabooks/ideabookChoice")>("@/components/me/ideabooks/ideabookChoice");
      const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
      const { firebaseIdeabookEngine } = await import("@/components/me/ideabooks/firebaseIdeabookEngine");
      expect(await loadIdeabookEngine(), String(built)).toBe(want === "api" ? apiIdeabookEngine : firebaseIdeabookEngine);
    }
  });

  it("reached by import() alone, and its loader named by the controls and the shelf's «دفتر جديد» alone", () => {
    const f = join(SRC, "components/me/ideabooks/ideabookChoice.ts");
    const both = ["./apiIdeabookEngine", "./firebaseIdeabookEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/me/ideabooks/ideabookChoice.ts"])), engine).not.toContain(engine);
    expect(filesWhere(SRC, (path) => names(path).includes("loadIdeabookEngine")))
      .toEqual(["components/me/MyIdeabookActions.tsx", "components/me/NewIdeabook.tsx", "components/me/ideabooks/ideabookChoice.ts"]);
  });

  it("the controls reach no Firebase package in a build for the new backend", () => {
    expect(read("components/me/MyIdeabookActions.tsx")).not.toMatch(/firebase\/|@\/lib\/firebase\/client|updateDoc\(|getDoc\(/);
    const { packages, files } = staticReach(SRC, ["components/me/MyIdeabookActions.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the controls to their engine.
    expect(files).toEqual(expect.arrayContaining(["components/me/ideabooks/apiIdeabookEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/me/MyIdeabookActions.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});
