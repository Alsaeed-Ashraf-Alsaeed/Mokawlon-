// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «دفتر جديد» ON THE SHELF PAGE (round 18, batch I; the lead's answer 2: build the app's «+»). The app's `_create` (ideabooks_page.dart): a full shelf
// is refused with «وصلت إلى الحد الأقصى 20 دفاتر» as the alert toast and no prompt; otherwise the prompt (`showIdeabookTitleDialog`: «دفتر جديد», the
// hint «مثلا: تشطيب الدور الأرضي», «أفكاري» in the field, 60 units, «حفظ» / «إلغاء»), and `createBook` makes the book EMPTY, newest first. The site: a
// button in the page's header, the same prompt in the site's dialog, the book made through the build's engine (N3 with no photos), the shelf read again
// so the book is at its top with no reload. Held: the Dart lines and words; the cleaning of the name; the component (hooks stood in) against a stand-in
// engine; the two engines; the page's wiring and what it reads; and that no Firebase package comes with it in a build for the new backend.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { staticReach } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
}));
// The build's engine, stood in while the component is under test.
const engine = vi.hoisted(() => ({
  calls: [] as string[], answer: { ok: true } as { ok: true } | { ok: false; message: string }, broken: false, hold: null as null | Promise<void>,
}));
vi.mock("@/components/me/ideabooks/ideabookChoice", () => ({
  loadIdeabookEngine: async () => {
    if (engine.broken) throw new Error("chunk failed");
    return {
      create: async (owner: string, title: string, id: string) => {
        engine.calls.push(`create ${owner}|${title}|${id}`);
        if (engine.hold) await engine.hold;
        return engine.answer;
      },
    };
  },
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app", "lib", p), "utf8");
const settle = () => new Promise((r) => setTimeout(r, 0));
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");

const BOOK_ID = (n: number) => `01a16901-2c3d-4e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
const SHELF_FULL = "وصلت إلى الحد الأقصى 20 دفاتر";
const NOT_CREATED = "تعذر إنشاء الدفتر";

describe("the app's lines (the Dart this holds the site to)", () => {
  const page = dart("ui/pages/ideabooks_page.dart");
  const model = dart("data/models/idea_model.dart");
  const store = dart("logic/ideas/ideabooks_store.dart");

  it("the bar's «+» is «دفتر جديد» and runs `_create`", () => {
    expect(page).toContain("tooltip: 'دفتر جديد',\n              onPressed: _create,");
  });

  it("`_create`: a guest is told to sign in and no prompt; a full shelf is refused with the toast before the prompt; a dismissed prompt makes nothing", () => {
    expect(page).toContain(`  Future<void> _create() async {
    // A guest saves nothing: «سجل الدخول لاستخدام حسابك», and no dialog.
    if (signedInOrToast(context) == null) return;
    if (Ideabooks.instance.isFull) {
      showAlertToast('وصلت إلى الحد الأقصى $kMaxIdeabooks دفاتر', context);
      return;
    }
    final String? title = await showIdeabookTitleDialog(context);
    if (title == null || !mounted) return;
    await Ideabooks.instance.createBook(title, ownerPhone: ideabookOwner(_cubit.phone));
  }`);
  });

  it("the prompt: its title, hint, starting name and cap; its two answers; the return key submits a one-line field", () => {
    expect(page).toContain(`    title: initial == null ? 'دفتر جديد' : 'إعادة تسمية الدفتر',
    hint: 'مثلا: تشطيب الدور الأرضي',
    initial: initial ?? Ideabook.defaultTitle,
    maxLength: kMaxIdeabookTitleLength,`);
    expect(page).toContain("void _submit() => Navigator.of(context).pop(_controller.text);");
    expect(page).toContain("onSubmitted: widget.maxLines == 1 ? (_) => _submit() : null,");
    expect(page).toContain("            child: const Text('إلغاء'),");
    expect(page).toContain("TextButton(onPressed: _submit, child: const Text('حفظ')),");
  });

  it("the name is cleaned (trimmed, white space collapsed, empty → the default, cut), and a new book is made EMPTY and goes first", () => {
    expect(model).toContain(`    final String trimmed = raw.trim().replaceAll(RegExp(r'\\s+'), ' ');
    if (trimmed.isEmpty) return defaultTitle;
    return cutText(trimmed, kMaxIdeabookTitleLength);`);
    expect(model).toContain("static const String defaultTitle = 'أفكاري';");
    expect(model).toContain("const int kMaxIdeabookTitleLength = 60;");
    expect(store).toContain("if (!_mine(ownerPhone) || isFull) return null;");
    expect(store).toContain("items: photo == null ? null : <IdeaItem>[IdeaItem(photo: photo, savedAt: now)],");
    expect(store).toContain("_books.insert(0, book);");
  });

  it("the site's words and numbers are the Dart's", async () => {
    const { NEW_BOOK_WORDS, DEFAULT_BOOK_TITLE, MAX_BOOK_TITLE } = await import("@/lib/models/ideabookNew");
    expect(NEW_BOOK_WORDS).toEqual({ title: "دفتر جديد", hint: "مثلا: تشطيب الدور الأرضي", cancel: "إلغاء", save: "حفظ" });
    expect(page).toContain(`'${NEW_BOOK_WORDS.title}'`);
    expect(page).toContain(`hint: '${NEW_BOOK_WORDS.hint}'`);
    expect(page).toContain(`const Text('${NEW_BOOK_WORDS.cancel}')`);
    expect(page).toContain(`const Text('${NEW_BOOK_WORDS.save}')`);
    expect(model).toContain(`defaultTitle = '${DEFAULT_BOOK_TITLE}';`);
    expect(model).toContain(`kMaxIdeabookTitleLength = ${MAX_BOOK_TITLE};`);
  });
});

describe("the name, cleaned as the app cleans it (`Ideabook.cleanTitle`)", () => {
  it("trimmed, runs of white space one space, an empty or blank name the default «أفكاري» (not refused)", async () => {
    const { cleanBookTitle } = await import("@/lib/models/ideabookNew");
    expect(cleanBookTitle("  مجلس   الضيوف \n")).toBe("مجلس الضيوف");
    expect(cleanBookTitle("a\t\tb")).toBe("a b");
    expect(cleanBookTitle("")).toBe("أفكاري");
    expect(cleanBookTitle("   \n\t ")).toBe("أفكاري");
    expect(cleanBookTitle("مطبخ")).toBe("مطبخ");
  });

  it("cut to 60 UTF-16 units, never inside a letter: a family emoji or an Arabic letter with its marks across the cap is left out whole", async () => {
    const { cleanBookTitle } = await import("@/lib/models/ideabookNew");
    expect(cleanBookTitle("ب".repeat(70))).toBe("ب".repeat(60));
    expect(cleanBookTitle("ب".repeat(60))).toBe("ب".repeat(60));
    const family = "👨‍👩‍👧‍👦"; // one letter as a reader sees it, 11 units
    const cut = cleanBookTitle(`${"ب".repeat(55)}${family}`);
    expect(cut).toBe("ب".repeat(55));
    expect(cleanBookTitle(`${"ب".repeat(49)}${family}`)).toBe(`${"ب".repeat(49)}${family}`);
    const shadda = "بّ"; // a letter and its mark: 2 units
    expect(cleanBookTitle(`${"ب".repeat(59)}${shadda}`)).toBe("ب".repeat(59));
  });
});

describe("the button and its prompt (NewIdeabook)", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  /** Every element of the tree, through `children` and a dialog's `actions`. */
  function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (pick(el)) out.push(el);
    all(el.props.children, pick, out);
    all(el.props.actions, pick, out);
    return out;
  }
  const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("")
    : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : node == null || node === false ? "" : String(node));
  const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name?: string }).name === name;

  beforeEach(() => { hooks.states = []; nav.refreshed = 0; engine.calls = []; engine.answer = { ok: true }; engine.broken = false; engine.hold = null; });
  afterEach(() => { vi.resetModules(); });

  async function mount(count: number, owner = "") {
    const { NewIdeabook } = await import("@/components/me/NewIdeabook");
    const said: string[] = [];
    // A new id for each opening of the prompt, by a counter, so a test names it.
    let minted = 0;
    const draw = () => { hooks.i = 0; return NewIdeabook({ owner, count, say: (m) => said.push(m), mint: () => BOOK_ID(++minted) }) as unknown; };
    const dialog = () => all(draw(), named("Dialog"))[0];
    const button = () => all(draw(), (e) => e.type === "button" && text(e) === "دفتر جديد")[0];
    const input = () => all(draw(), (e) => e.type === "input")[0];
    const form = () => all(draw(), (e) => e.type === "form")[0];
    const answers = () => all(dialog().props.actions, (e) => e.type === "button");
    const alert = () => all(draw(), (e) => e.props.role === "alert").map((e) => text(e));
    const open = () => dialog().props.open as boolean;
    const type = (v: string) => (input().props.onChange as (e: unknown) => void)({ target: { value: v } });
    const submit = async () => { await (form().props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} }); await settle(); };
    const press = () => (button().props.onClick as () => void)();
    return { said, draw, dialog, button, input, form, answers, alert, open, type, submit, press };
  }

  it("is a button «دفتر جديد» with a plus, and the prompt is closed", async () => {
    const m = await mount(3);
    expect(text(m.button())).toBe("دفتر جديد");
    expect(m.button().props.title).toBe("دفتر جديد");
    expect(m.open()).toBe(false);
  });

  it("a press opens the prompt, titled «دفتر جديد», with «أفكاري» in the field and the hint as its placeholder; nothing is said or asked", async () => {
    const m = await mount(3);
    m.press();
    expect(m.open()).toBe(true);
    expect(m.dialog().props.title).toBe("دفتر جديد");
    expect([m.input().props.value, m.input().props.placeholder]).toEqual(["أفكاري", "مثلا: تشطيب الدور الأرضي"]);
    expect(m.answers().map(text)).toEqual(["حفظ", "إلغاء"]);
    expect([m.said, engine.calls]).toEqual([[], []]);
  });

  it("a full shelf is refused before the prompt: the app's sentence, once, no prompt, nothing asked; nineteen books are not full", async () => {
    const full = await mount(20);
    full.press();
    expect([full.said, full.open(), engine.calls]).toEqual([[SHELF_FULL], false, []]);
    hooks.states = [];
    const room = await mount(19);
    room.press();
    expect([room.said, room.open()]).toEqual([[], true]);
  });

  it("the field takes at most 60 units, and the prompt starts from «أفكاري» again each time it is opened", async () => {
    const m = await mount(0);
    m.press();
    m.type("ب".repeat(80));
    expect(m.input().props.value).toBe("ب".repeat(60));
    (m.answers()[1].props.onClick as () => void)();
    expect(m.open()).toBe(false);
    m.press();
    expect(m.input().props.value).toBe("أفكاري");
  });

  it("«حفظ» is the form's submit button (so the return key does the same), and the form is the one the prompt holds", async () => {
    const m = await mount(0);
    m.press();
    const [save] = m.answers();
    expect([save.props.type, save.props.form]).toEqual(["submit", m.form().props.id]);
  });

  it("saving asks the engine for an EMPTY book named by the cleaned name, closes the prompt and reads the shelf again; nothing is said", async () => {
    const m = await mount(2, "+966500000001");
    m.press();
    m.type("  مجلس   الضيوف ");
    await m.submit();
    expect(engine.calls).toEqual([`create +966500000001|مجلس الضيوف|${BOOK_ID(1)}`]);
    expect([m.open(), nav.refreshed, m.said, m.alert()]).toEqual([false, 1, [], []]);
  });

  it("the book's id is minted ONCE for each opening of the prompt: a «حفظ» again after a lost answer is the same book (the same id), and the next opening is a new one (the review's R2-L2)", async () => {
    const m = await mount(0);
    m.press();
    engine.answer = { ok: false, message: NOT_CREATED };
    await m.submit();
    await m.submit();
    expect(engine.calls, "the retry sends the same id").toEqual([`create |أفكاري|${BOOK_ID(1)}`, `create |أفكاري|${BOOK_ID(1)}`]);
    // The retry lands: the prompt closes. The next «دفتر جديد» is another book.
    engine.answer = { ok: true };
    await m.submit();
    m.press();
    await m.submit();
    expect(engine.calls.slice(2)).toEqual([`create |أفكاري|${BOOK_ID(1)}`, `create |أفكاري|${BOOK_ID(2)}`]);
    // The name may be changed between a failure and its retry: still the same book, now named.
    hooks.states = [];
    engine.calls = [];
    const n = await mount(0);
    n.press();
    engine.answer = { ok: false, message: NOT_CREATED };
    await n.submit();
    n.type("مطبخ");
    await n.submit();
    expect(engine.calls).toEqual([`create |أفكاري|${BOOK_ID(1)}`, `create |مطبخ|${BOOK_ID(1)}`]);
  });

  it("an old failure line does not come back: a failed save, «إلغاء», then «دفتر جديد» again opens a prompt with no line in it (the review's R2-L1)", async () => {
    const m = await mount(0);
    m.press();
    engine.answer = { ok: false, message: NOT_CREATED };
    await m.submit();
    expect(m.alert()).toEqual([NOT_CREATED]);
    (m.answers()[1].props.onClick as () => void)();
    m.press();
    expect([m.open(), m.alert()]).toEqual([true, []]);
  });

  it("«حفظ» and «إلغاء» are the same height: one size for both answers (`h-12`, 3rem, with no padding of their own), the looks alone differ (the review's R2-L6: 46 and 48 px)", async () => {
    const m = await mount(0);
    m.press();
    const [save, cancel] = m.answers();
    const cls = (e: El) => String(e.props.className).split(/\s+/).filter(Boolean);
    const LOOKS = ["btn-primary", "btn-outline", "font-extrabold", "font-bold", "disabled:opacity-60"];
    const size = (e: El) => cls(e).filter((c) => !LOOKS.includes(c)).sort();
    expect(size(save)).toEqual(size(cancel));
    expect(size(save)).toEqual(["btn", "flex-1", "h-12", "px-6", "py-0", "rounded-full", "text-sm"]);
    // The looks: the outline answer has a border the primary has not, which is why the same height is stated, not left to the padding.
    expect([cls(save).includes("btn-primary"), cls(cancel).includes("btn-outline")]).toEqual([true, true]);
    expect(site("components/me/NewIdeabook.tsx")).toContain('const ANSWER = "btn h-12 flex-1 rounded-full px-6 py-0 text-sm";');
  });

  it("an empty name is not refused: the book is «أفكاري»", async () => {
    const m = await mount(0);
    m.press();
    m.type("   ");
    await m.submit();
    expect(engine.calls).toEqual([`create |أفكاري|${BOOK_ID(1)}`]);
    expect(nav.refreshed).toBe(1);
  });

  it("«إلغاء» makes nothing: closed, nothing asked, the shelf not read again", async () => {
    const m = await mount(0);
    m.press();
    m.type("لن يُحفظ");
    (m.answers()[1].props.onClick as () => void)();
    expect([m.open(), engine.calls, nav.refreshed]).toEqual([false, [], 0]);
    // The dialog's own close (the scrim, Escape) is the same.
    m.press();
    (m.dialog().props.onClose as () => void)();
    expect([m.open(), engine.calls]).toEqual([false, []]);
  });

  it("a book that was not made keeps the prompt open with the site's own line inside it, and the shelf is not read again; an engine that does not load says the same", async () => {
    const m = await mount(0);
    m.press();
    m.type("مطبخ");
    engine.answer = { ok: false, message: NOT_CREATED };
    await m.submit();
    expect([m.open(), m.alert(), nav.refreshed, m.input().props.value, m.said]).toEqual([true, [NOT_CREATED], 0, "مطبخ", []]);
    engine.broken = true;
    hooks.states = [];
    const b = await mount(0);
    b.press();
    await b.submit();
    expect([b.open(), b.alert(), nav.refreshed]).toEqual([true, [NOT_CREATED], 0]);
  });

  it("a twenty-first the server refuses (the page's count was stale) says the app's sentence as the toast, closes the prompt and reads the shelf again", async () => {
    const m = await mount(5);
    m.press();
    engine.answer = { ok: false, message: SHELF_FULL };
    await m.submit();
    expect([m.said, m.open(), m.alert(), nav.refreshed]).toEqual([[SHELF_FULL], false, [], 1]);
  });

  it("one save at a time: a second press of «حفظ» while the first is out asks nothing, and the prompt cannot be dismissed meanwhile", async () => {
    const m = await mount(0);
    m.press();
    let release!: () => void;
    engine.hold = new Promise<void>((r) => { release = r; });
    const first = (m.form().props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    await settle();
    await (m.form().props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => {} });
    (m.dialog().props.onClose as () => void)();
    expect([engine.calls.length, m.open(), m.answers().map((e) => e.props.disabled)]).toEqual([1, true, [true, true]]);
    release();
    await first;
    await settle();
    expect([m.open(), nav.refreshed]).toEqual([false, 1]);
  });
});

describe("the engines make the book empty", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  function api(answer: { status: number; body?: unknown } | "no answer") {
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      sent.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
      if (answer === "no answer") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status, headers: { "Content-Type": "application/json" } });
    }));
    return sent;
  }

  it("the new backend's: N3 at the id it is given (the prompt minted it: a uuid), the cleaned title and NO photos; the same id again is the same PUT; the twenty-first (422) is the app's sentence; anything else is not made", async () => {
    const { apiIdeabookEngine } = await import("@/components/me/ideabooks/apiIdeabookEngine");
    const id = crypto.randomUUID();
    expect(id).toMatch(UUID4);
    let sent = api({ status: 200, body: {} });
    expect(await apiIdeabookEngine.create("", "مجالس", id)).toEqual({ ok: true });
    expect(sent).toEqual([`PUT /api/v1/me/ideabooks/${id} ${JSON.stringify({ title: "مجالس", items: [] })}`]);
    // A retry after an answer was lost: the same request at the same id (N3 at one id replaces: one book, never two).
    sent = api({ status: 200, body: {} });
    await apiIdeabookEngine.create("", "مجالس", id);
    expect(sent).toEqual([`PUT /api/v1/me/ideabooks/${id} ${JSON.stringify({ title: "مجالس", items: [] })}`]);
    api({ status: 422, body: { error: { code: "shelf_full", reason: "twenty" } } });
    expect(await apiIdeabookEngine.create("", "x", id)).toEqual({ ok: false, message: SHELF_FULL });
    for (const answer of [{ status: 500 }, { status: 409, body: { error: { code: "conflict", reason: "unknown_subject" } } }, { status: 404 }, "no answer"] as const) {
      api(answer);
      expect(await apiIdeabookEngine.create("", "x", id), JSON.stringify(answer)).toEqual({ ok: false, message: NOT_CREATED });
    }
  });

  it("Firebase's: a document at users/{owner}/ideabooks/{the given id}, both stamps one moment, items none; the same id again writes the same document; a refusal is not made", async () => {
    const writes: Array<{ path: string; data: Record<string, unknown> }> = [];
    let fail = false;
    vi.doMock("firebase/firestore", () => ({
      collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
      doc: (at: { path?: string }, ...path: string[]) => (path.length ? { path: path.join("/") } : { id: "fs-new", path: `${at.path}/fs-new` }),
      setDoc: async (ref: { path: string }, data: Record<string, unknown>) => { if (fail) throw new Error("denied"); writes.push({ path: ref.path, data }); },
      getDoc: async () => ({ data: () => undefined }), updateDoc: async () => {}, deleteDoc: async () => {},
    }));
    vi.doMock("@/lib/firebase/client", () => ({ db: "the-db" }));
    vi.doMock("@/lib/models/askedService", () => ({ riyadhStamp: () => "2026-10-25 20:00:00" }));
    const { firebaseIdeabookEngine } = await import("@/components/me/ideabooks/firebaseIdeabookEngine");
    expect(await firebaseIdeabookEngine.create("+966500000001", "مجالس", "fs-new")).toEqual({ ok: true });
    expect(writes).toEqual([{ path: "users/+966500000001/ideabooks/fs-new", data: { title: "مجالس", createdAt: "2026-10-25 20:00:00", updatedAt: "2026-10-25 20:00:00", items: [] } }]);
    expect(await firebaseIdeabookEngine.create("+966500000001", "مجالس", "fs-new")).toEqual({ ok: true });
    expect(writes.map((w) => w.path), "the same document twice").toEqual(["users/+966500000001/ideabooks/fs-new", "users/+966500000001/ideabooks/fs-new"]);
    fail = true;
    expect(await firebaseIdeabookEngine.create("+966500000001", "x", "fs-new")).toEqual({ ok: false, message: NOT_CREATED });
    vi.doUnmock("firebase/firestore");
    vi.doUnmock("@/lib/firebase/client");
    vi.doUnmock("@/lib/models/askedService");
  });

  it("the sheet's shelf sentence and this one are ONE definition", async () => {
    const { SHELF_FULL_SAID } = await import("@/components/ideabookSave/saveSheetEngine");
    expect(SHELF_FULL_SAID).toBe(SHELF_FULL);
    expect(site("components/SaveToIdeabookLive.tsx")).toContain("shelf_full: SHELF_FULL_SAID,");
    expect(site("components/me/NewIdeabook.tsx")).toContain("say(SHELF_FULL_SAID);");
  });
});

describe("what the backend gives the button (read, not changed)", () => {
  const core = readFileSync(join(REPO, "backend", "core", "src", "ideabooks.ts"), "utf8");
  const routes = readFileSync(join(REPO, "backend", "api", "src", "social-routes.ts"), "utf8");

  it("N3 takes a book with NO photos, and makes it at the moment (so it is the most recently touched)", () => {
    const put = routes.slice(routes.indexOf("app.put('/api/v1/me/ideabooks/:id'"), routes.indexOf("app.delete('/api/v1/me/ideabooks/:id'"));
    expect(put).toContain("items: { type: 'array', maxItems: 60, items:");
    expect(put).not.toContain("minItems");
    expect(put).toContain("case 'shelf_full': return fail(reply, 422, 'shelf_full', { reason: 'twenty' });");
    expect(core).toContain("INSERT INTO ideabooks (id, account_id, title, updated_at) VALUES ($1, app_account_id(), $2, now())");
  });

  it("the shelf lists a book with no photo, newest first: the new book is at the top, and the shelf shows it after the page is read again", () => {
    expect(core).toContain("FROM ideabooks b LEFT JOIN ideabook_items i ON i.book_id = b.id");
    expect(core).toContain("GROUP BY b.id ORDER BY b.updated_at DESC, b.id");
  });
});

describe("the page", () => {
  it("draws the button in the header's action slot, handed the owner and the shelf's own count; the button asks nothing until it is pressed", () => {
    const page = site("app/me/ideabooks/page.tsx");
    expect(page).toContain('<MeShell title={IDEABOOKS_TITLE} action={<NewIdeabook owner={owner} count={books.length} />}>');
    expect(page).toContain('import { NewIdeabook } from "@/components/me/NewIdeabook";');
  });

  it("a guest never reaches it: /me/ideabooks sends nobody signed in to sign in before the shelf is drawn", () => {
    expect(site("app/me/ideabooks/page.tsx")).toContain('if (!read) redirect("/login?next=%2Fme%2Fideabooks");');
  });

  it("the loader of the build's engine is named by the controls and by this button alone, and a build for the new backend reaches no Firebase package through the button", () => {
    const { packages, files } = staticReach(SRC, ["components/me/NewIdeabook.tsx"], { "components/me/ideabooks/ideabookChoice.ts": ["loadIdeabookEngine"] }, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the button to its dialog and its words.
    expect(files).toEqual(expect.arrayContaining(["components/ui/Dialog.tsx", "lib/models/ideabookNew.ts"]));
  });
});
