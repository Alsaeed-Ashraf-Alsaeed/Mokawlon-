// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «الدفتر ممتلئ — الحد 60 صورة», AS THE APP SAYS IT (round 18, batch I; the app's save sheet, save_to_ideabook_sheet.dart, after the second review of
// fixI, 24 Nov 2026). The app says it when a save into a book was refused AND the book is really full (`!saved && mounted && book.isFull`), as its alert
// toast; a refusal of another kind says nothing there. The site said «وصل الدفتر إلى الحد الأقصى 60 صورة», inline, on the engine's read of the book. It now says
// the app's sentence, with the app's number, as the app's alert toast, at the same moment (the book's own read just before the write, never the sheet's
// cached count), and never for a save that failed for another reason. The shelf's sentence («وصلت إلى الحد الأقصى 20 دفاتر», `_createAndSave`) is held here
// too. Held: the Dart lines (and the two caps), then the real engine under the real sheet against a stubbed server.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, deps: [] as Array<unknown[] | undefined>, e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useEffect: (effect: () => void, deps?: unknown[]) => {
    const k = hooks.e++;
    const prev = hooks.deps[k];
    if (prev && deps && deps.length === prev.length && deps.every((d, j) => Object.is(d, prev[j]))) return;
    hooks.deps[k] = deps;
    effect();
  },
}));
const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app", "lib", p), "utf8");
// The real engine is loaded by import() the first time it is asked, which takes longer than one tick: wait a little, and where a thing must
// appear, wait for it (`until`).
const settle = () => new Promise((r) => setTimeout(r, 20));
async function until(what: string, ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) await settle();
  expect(ok(), what).toBe(true);
}
const fresh = () => { hooks.states = []; hooks.deps = []; };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  // The closed button has no state: it is run in place, down to its `button`.
  if (typeof el.type === "function" && (el.type as { name?: string }).name === "SaveToIdeabookButton") all((el.type as (p: object) => unknown)(el.props), pick, out);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("")
  : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : node == null || node === false ? "" : String(node));

const ID = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
const IMG = (n: string) => `https://files.mokawlon.com/public/images/${n}.webp`;
const DRAFT = { imageUrl: IMG("new"), title: "مطبخ", photoNote: "تشطيب", contractorName: "مؤسسة البناء", contractorImageUrl: "",
  contractorLocation: "الرياض", contractorVerified: true, trades: ["نجار"], portfolioId: ID(70) };
const API_PHOTO = { from: "api" as const, draft: DRAFT };
const BOOK = ID(1);
const pics = (n: number) => Array.from({ length: n }, (_, i) => IMG(`p${i}`));

/** The server, stood in: N1 (the shelf), N2 (a book), N3 (the write). `shelf` is what the sheet's list says; `book` is what the book itself reads. */
function server(opts: {
  shelf: Array<{ id: string; title: string; photos: number; holds: boolean }>;
  book?: string[] | "404" | "offline";
  put?: { status: number; body?: unknown } | "offline";
}) {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${new URL(url, "http://x").pathname}`);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (method === "PUT") {
      if (opts.put === "offline") throw new TypeError("Failed to fetch");
      const p = opts.put ?? { status: 200, body: {} };
      return json(p.status, p.body ?? {});
    }
    if (url.includes(`/me/ideabooks/${BOOK}`)) {
      if (opts.book === "offline") throw new TypeError("Failed to fetch");
      if (opts.book === "404") return json(404, { error: { code: "not_found" } });
      return json(200, { id: BOOK, title: "المطبخ", updatedAt: "2026-10-26T09:00:00.000Z",
        photos: (opts.book ?? []).map((u, i) => ({ ordinal: i + 1, imageUrl: u, title: "مجلس", note: "", photoNote: "", contractorId: ID(50), contractorName: "مقاول",
          contractorImageUrl: IMG("avatar"), contractorLocation: "الرياض", contractorVerified: true, trades: [], portfolioId: ID(71), stillPublished: true, savedAt: "2025-03-01T09:00:00.000Z" })) });
    }
    return json(200, { items: opts.shelf.map((b) => ({ ...b, updatedAt: "2026-10-26T09:00:00.000Z", coverUrl: null })) });
  }));
  return sent;
}

/** The real sheet over the real engine of a build for the new backend, drawn by the stand-in hooks, with a sayer that records. */
async function sheet() {
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
  vi.resetModules();
  const { SaveToIdeabookLive } = await import("@/components/SaveToIdeabookLive");
  const said: string[] = [];
  const draw = () => { hooks.i = 0; hooks.e = 0; return SaveToIdeabookLive({ photo: API_PHOTO, say: (m) => said.push(m) }) as unknown; };
  draw();
  const buttons = () => all(draw(), (e) => e.type === "button");
  const has = (label: string) => buttons().some((e) => text(e).includes(label));
  await until("the closed button is drawn once the engine says who", () => has("احفظ في دفتر أفكار"));
  const press = async (label: string) => {
    const b = buttons().find((e) => text(e).includes(label));
    expect(b, `a button «${label}»`).toBeDefined();
    await (b!.props.onClick as () => Promise<void>)(); await settle(); draw(); await settle();
  };
  const create = async (name: string) => {
    const [input] = all(draw(), (e) => e.type === "input");
    (input.props.onChange as (e: unknown) => void)({ target: { value: name } });
    const [form] = all(draw(), (e) => e.type === "form");
    await (form.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); draw(); await settle();
  };
  const inline = () => all(draw(), (e) => e.props.role === "alert").map((e) => text(e));
  await press("احفظ في دفتر أفكار");
  // The sheet is open and the shelf read has answered: the books (or none) and the «إنشاء» form are drawn.
  await until("the shelf is read", () => !text(draw()).includes("جارٍ التحميل"));
  return { press, create, said, inline };
}

beforeEach(() => { fresh(); nav.refreshed = 0; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); vi.restoreAllMocks(); });

const FULL = "الدفتر ممتلئ — الحد 60 صورة";
const SHELF_FULL = "وصلت إلى الحد الأقصى 20 دفاتر";

describe("the app's lines, as the site holds them", () => {
  const sheetDart = dart("ui/widgets/ideas/save_to_ideabook_sheet.dart");

  it("the sheet says «الدفتر ممتلئ — الحد N صورة» only over a refused save AND a book that is really full, as the alert toast", () => {
    expect(sheetDart).toContain(`      if (!saved && mounted && book.isFull) {
        showAlertToast('الدفتر ممتلئ — الحد $kMaxIdeabookItems صورة', context);
      }`);
  });

  it("a new book is refused, in the alert toast, before anything is made, when the shelf is full (the sheet's «أنشئ واحفظ»)", () => {
    expect(sheetDart).toContain(`    if (Ideabooks.instance.isFull) {
      showAlertToast('وصلت إلى الحد الأقصى $kMaxIdeabooks دفاتر', context);
      return;
    }

    setState(() => _busy = true);`);
  });

  it("the two caps, and what «full» is for a book and for the shelf", () => {
    const model = dart("data/models/idea_model.dart");
    expect(model).toContain("const int kMaxIdeabookItems = 60;");
    expect(model).toContain("const int kMaxIdeabooks = 20;");
    expect(model).toContain("bool get isFull => items.length >= kMaxIdeabookItems;");
    expect(dart("logic/ideas/ideabooks_store.dart")).toContain("bool get isFull => _books.length >= kMaxIdeabooks;");
  });

  it("the site's two numbers are the app's two, and its two sentences are the app's with them put in", async () => {
    const model = dart("data/models/idea_model.dart");
    const items = Number(/const int kMaxIdeabookItems = (\d+);/.exec(model)![1]);
    const books = Number(/const int kMaxIdeabooks = (\d+);/.exec(model)![1]);
    const { MAX_IDEABOOK_ITEMS } = await import("@/lib/models/idea");
    const { MAX_BOOKS } = await import("@/components/ideabookSave/saveSheetEngine");
    expect([MAX_IDEABOOK_ITEMS, MAX_BOOKS]).toEqual([items, books]);
    // The sentences the site says are the Dart's string, the number put where the Dart names it, and the literals say the same.
    const bookLine = /showAlertToast\('(الدفتر ممتلئ[^']*)', context\)/.exec(sheetDart)![1].replace("$kMaxIdeabookItems", String(items));
    const shelfLine = /showAlertToast\('(وصلت إلى الحد الأقصى[^']*)', context\)/.exec(sheetDart)![1].replace("$kMaxIdeabooks", String(books));
    expect([bookLine, shelfLine]).toEqual([FULL, SHELF_FULL]);
  });

  it("the shelf page's «+» asks the same of the same shelf (the site has no such button: a book is made by saving a photo into it)", () => {
    expect(dart("ui/pages/ideabooks_page.dart")).toContain("showAlertToast('وصلت إلى الحد الأقصى $kMaxIdeabooks دفاتر', context);");
  });
});

describe("a save into a book that is really full says the app's sentence, once, as the alert toast", () => {
  it("a book holding sixty others: the sentence, nothing inline beside it, nothing written, the page not read again", async () => {
    const sent = server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: false }], book: pics(60) });
    const s = await sheet();
    await s.press("المطبخ");
    expect(s.said).toEqual([FULL]);
    expect(s.inline()).toEqual([]);
    expect(sent.filter((x) => x.startsWith("PUT"))).toEqual([]);
    expect(nav.refreshed).toBe(0);
  });

  it("it is the book's own read that decides, at the press: a shelf that says sixty over a book that reads fifty-nine saves, and one that says three over a book that reads sixty is full", async () => {
    let sent = server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: false }], book: pics(59) });
    let s = await sheet();
    await s.press("المطبخ");
    expect([s.said, s.inline(), sent.filter((x) => x.startsWith("PUT")).length, nav.refreshed]).toEqual([[], [], 1, 1]);

    fresh(); nav.refreshed = 0;
    sent = server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 3, holds: false }], book: pics(60) });
    s = await sheet();
    await s.press("المطبخ");
    expect([s.said, sent.filter((x) => x.startsWith("PUT")).length, nav.refreshed]).toEqual([[FULL], 0, 0]);
  });

  it("a full book that already holds the photo is not «full»: the press takes it out, and nothing is said", async () => {
    const sent = server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: true }], book: [...pics(59), IMG("new")] });
    const s = await sheet();
    await s.press("المطبخ");
    expect([s.said, s.inline(), sent.filter((x) => x.startsWith("PUT")).length, nav.refreshed]).toEqual([[], [], 1, 1]);
  });
});

describe("a save that failed for another reason does not say the book is full (it says the site's own line, inline, and no toast)", () => {
  const cases: Array<[string, Parameters<typeof server>[0]]> = [
    ["the book does not read (404)", { shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: false }], book: "404" }],
    ["no network at the book's read, on a shelf that says sixty", { shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: false }], book: "offline" }],
    ["the write is refused (409 unknown_subject) on a book of ten", { shelf: [{ id: BOOK, title: "المطبخ", photos: 10, holds: false }], book: pics(10), put: { status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } } }],
    ["the write fails (500) on a book of fifty-nine", { shelf: [{ id: BOOK, title: "المطبخ", photos: 59, holds: false }], book: pics(59), put: { status: 500 } }],
    ["no network at the write on a book of fifty-nine", { shelf: [{ id: BOOK, title: "المطبخ", photos: 59, holds: false }], book: pics(59), put: "offline" }],
  ];
  for (const [name, opts] of cases) {
    it(name, async () => {
      server(opts);
      const s = await sheet();
      await s.press("المطبخ");
      expect(s.said, "no toast").toEqual([]);
      expect(s.inline()).toEqual(["تعذر حفظ الصورة"]);
      expect(s.inline().join("")).not.toContain("ممتلئ");
      expect(nav.refreshed).toBe(0);
    });
  }
});

describe("a new book on a full shelf: the app's sentence before anything is sent", () => {
  const shelf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: ID(10 + i), title: `د${i}`, photos: 1, holds: false }));

  it("twenty books: the sentence as the alert toast, no inline line, no write", async () => {
    const sent = server({ shelf: shelf(20) });
    const s = await sheet();
    await s.create("الحادي والعشرون");
    expect([s.said, s.inline(), sent.filter((x) => x.startsWith("PUT"))]).toEqual([[SHELF_FULL], [], []]);
  });

  it("nineteen books: made, nothing said", async () => {
    const sent = server({ shelf: shelf(19) });
    const s = await sheet();
    await s.create("العشرون");
    expect([s.said, s.inline(), sent.filter((x) => x.startsWith("PUT")).length, nav.refreshed]).toEqual([[], [], 1, 1]);
  });

  it("a twenty-first the server refuses (422) says the same sentence, once, though the sheet had not counted twenty", async () => {
    server({ shelf: shelf(3), put: { status: 422, body: { error: { code: "shelf_full", reason: "twenty" } } } });
    const s = await sheet();
    await s.create("آخر");
    expect([s.said, s.inline()]).toEqual([[SHELF_FULL], []]);
  });

  it("the sentence leaves no older inline line under it: a failed save's «تعذر حفظ الصورة» is gone once the shelf says it is full (the round 18 review's L2)", async () => {
    server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 10, holds: false }, ...shelf(19)], book: pics(10), put: { status: 500 } });
    const s = await sheet();
    await s.press("المطبخ");
    expect([s.said, s.inline()], "the failed save").toEqual([[], ["تعذر حفظ الصورة"]]);
    await s.create("الحادي والعشرون");
    expect([s.said, s.inline()], "now the shelf is full: the sentence alone").toEqual([[SHELF_FULL], []]);
  });

  it("any other refusal of a new book says the site's own line, inline, and not the sentence", async () => {
    server({ shelf: shelf(3), put: { status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } } });
    const s = await sheet();
    await s.create("آخر");
    expect([s.said, s.inline()]).toEqual([[], ["تعذر إنشاء الدفتر"]]);
  });
});

describe("the app's alert toast: the sheet's default sayer", () => {
  it("with no sayer handed, the sentence is the site's error toast for the app's four seconds, once", async () => {
    server({ shelf: [{ id: BOOK, title: "المطبخ", photos: 60, holds: false }], book: pics(60) });
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.resetModules();
    const { SaveToIdeabookLive } = await import("@/components/SaveToIdeabookLive");
    const { toasts } = await import("@/components/ui/toastStore");
    const draw = () => { hooks.i = 0; hooks.e = 0; return SaveToIdeabookLive({ photo: API_PHOTO }) as unknown; };
    draw();
    const closed = () => all(draw(), (e) => e.type === "button").find((e) => text(e).includes("احفظ في دفتر أفكار"));
    await until("the closed button", () => closed() !== undefined);
    (closed()!.props.onClick as () => void)(); draw();
    await until("the shelf is read", () => !text(draw()).includes("جارٍ التحميل"));
    const before = toasts.snapshot().length;
    await (all(draw(), (e) => e.type === "button").find((e) => text(e).includes("المطبخ"))!.props.onClick as () => Promise<void>)();
    await settle();
    const made = toasts.snapshot().slice(before);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ message: FULL, tone: "error", duration: 4000 });
  });
});
