// منصة مقاولون — the block list (W-2e): its two engines and the choice between them, the list asking only its engine
// and handing it the row's id, the page's two branches, and what a build for the new backend downloads with the list.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine deletes the account's mirror document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), deleteDoc: vi.fn() }));
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
// The page's server reads, stood in: the sign-in the build runs, the visitor's read (the read it was handed kept),
// Firebase's two doors (which a build for the new backend must not open), and redirect, which ends the render as
// Next's does. Each records that it was asked.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", value: null as unknown, read: null as unknown, asked: [] as string[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: unknown) => {
    server.asked.push("asVisitor");
    server.read = read;
    return server.value === null ? null : { value: server.value };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { server.asked.push("adminDb"); throw new Error("adminDb"); } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The function whose import()s run only when asked (codeScan's walk, W-1g): the list's fetch of its engine. */
const ON_DEMAND: Record<string, string[]> = { "components/me/blockedChoice.ts": ["loadBlockedEngine"] };

type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call with its body. */
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    if (answer[0] === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => { store.deleteDoc.mockReset(); store.doc.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the new backend's unblock", () => {
  it("M3: DELETE /me/blocked/:id with no body and no number, the session its owner", async () => {
    const calls = api({ "DELETE /api/v1/me/blocked/acc-2": [204, null] });
    const { apiBlockedEngine } = await import("@/components/me/apiBlockedEngine");
    expect(await apiBlockedEngine.unblock("", "acc-2")).toEqual({ ok: true });
    expect(calls).toEqual([{ call: "DELETE /api/v1/me/blocked/acc-2" }]);
  });

  it("a refusal reads as the app's sentence for its code: no sign-in, no answer, an answer that is not the envelope", async () => {
    const { apiBlockedEngine } = await import("@/components/me/apiBlockedEngine");
    // Nobody signed in: the door's one refresh is refused too (W-2z), and the refusal asked once more stands.
    const nobody = api({ "DELETE /api/v1/me/blocked/acc-2": [401, { error: { code: "unauthenticated" } }],
      "POST /api/v1/auth/refresh": [401, { error: { code: "token_invalid" } }] });
    expect(await apiBlockedEngine.unblock("", "acc-2")).toEqual({ ok: false, message: "سجّل دخولك للمتابعة" });
    expect(nobody.map((c) => c.call)).toEqual(["DELETE /api/v1/me/blocked/acc-2", "POST /api/v1/auth/refresh", "DELETE /api/v1/me/blocked/acc-2"]);
    api({ "DELETE /api/v1/me/blocked/acc-2": "throws" });
    expect(await apiBlockedEngine.unblock("", "acc-2")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    api({ "DELETE /api/v1/me/blocked/acc-2": [502, "<html>"] });
    expect(await apiBlockedEngine.unblock("", "acc-2")).toEqual({ ok: false, message: "حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى" });
  });
});

describe("Firebase's unblock is the list's, moved", () => {
  it("one delete of users/{phone}/blocked/{id}; a failure reads as the list's line", async () => {
    const { firebaseBlockedEngine } = await import("@/components/me/firebaseBlockedEngine");
    store.deleteDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseBlockedEngine.unblock("+966590008006", "+966590008007")).toEqual({ ok: true });
    expect(store.doc).toHaveBeenCalledWith("the-db", "users", "+966590008006", "blocked", "+966590008007");
    expect(store.deleteDoc).toHaveBeenCalledWith("users/+966590008006/blocked/+966590008007");
    store.deleteDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseBlockedEngine.unblock("+966590008006", "+966590008007")).toEqual({ ok: false, message: "تعذر إلغاء الحظر، برجاء المحاولة مرة أخرى" });
  });
});

describe("the list's engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadBlockedEngine } = await import("@/components/me/blockedChoice");
      const { apiBlockedEngine } = await import("@/components/me/apiBlockedEngine");
      const { firebaseBlockedEngine } = await import("@/components/me/firebaseBlockedEngine");
      expect(await loadBlockedEngine(), String(built)).toBe(want === "api" ? apiBlockedEngine : firebaseBlockedEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/blockedChoice.ts");
    const both = ["./apiBlockedEngine", "./firebaseBlockedEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/blockedChoice.ts"])), engine).not.toContain(engine);
    // Undeclared, its loader's import()s are followed like any other.
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the list", () => {
  const list = webapp("src/components/me/BlockedList.tsx");

  it("asks only its engine to unblock, by the row's id, and drops the row when it is done", () => {
    expect(list).toContain("const engine = await loadBlockedEngine();");
    expect(list).toContain("const done = await engine.unblock(owner, id);");
    expect(list).toContain("if (done.ok) setRows((r) => r.filter((x) => x.id !== id));");
    expect(list).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|deleteDoc/);
  });

  // RBC-b (rev11's FR15): a row's label can be a poster's own text with a long unbroken run (a link in a request's
  // words), which overflowed the page at 390 by up to 827px. The label shrinks in its row and breaks anywhere. Since
  // WRAP-SET <body>'s inherited rule does that on its own (rev11's FR21: 0px with this span's classes taken out); the
  // span's classes are the pin this test holds, against an ancestor that narrows the inherited value.
  //
  // WHAT THE BUILD MAKES OF THE CLASS, NOT ITS SPELLING (FR15's re-run): the first fix wrote the class into a template
  // literal, where it ran into `${`, and Tailwind's scanner never took it, so the stylesheet had no rule and the page
  // still overflowed — while a pin on the spelling stayed green. So this runs what the build runs: Tailwind's own
  // scanner over the label's className as written, and Tailwind's compiler over the app's own stylesheet with what the
  // scanner found. The rules that come out are what the browser gets.
  it("draws a label the stylesheet lets shrink and break anywhere, so a remembered title cannot widen the page", async () => {
    const at = list.indexOf("{b.label}");
    const open = list.lastIndexOf("<span", at);
    const tag = list.slice(open, list.indexOf(">", list.indexOf("className=", open)) + 1);
    expect(tag).toContain("className=");
    const { Scanner } = await import("@tailwindcss/oxide");
    const { compile } = await import("tailwindcss");
    const tailwind = join(SRC, "..", "node_modules", "tailwindcss", "index.css");
    /** The stylesheet the build makes from source text: the scanner's classes, through the app's own globals.css, on a
     *  compiler of its own (a compiler keeps every class it has built, so a second build would carry the first's). */
    const built = async (source: string) => {
      const found = new Scanner({ sources: [] }).getCandidatesWithPositions({ content: source, extension: "tsx" }).map((c) => c.candidate);
      const compiler = await compile(webapp("src/app/globals.css"), {
        base: join(SRC, "app"),
        loadStylesheet: async (id: string, base: string) => {
          const path = id === "tailwindcss" ? tailwind : join(base, id);
          return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
        },
      });
      return compiler.build(found).replace(/\s+/g, " ");
    };
    const css = await built(tag);
    expect(css).toMatch(/\{ min-width: 0(px)?; \}/);
    expect(css).toMatch(/\{ overflow-wrap: anywhere; \}/);
    // The control: the instrument reads a class it cannot take as absent — the first fix's spelling builds no rule.
    const first = await built("<span className={`min-w-0 [overflow-wrap:anywhere]${b.ltr ? \" tabular-nums\" : \"\"}`}>");
    expect(first).toMatch(/\{ min-width: 0(px)?; \}/);
    // A rule of its own, as the positive reads it: <body> carries overflow-wrap: anywhere among its other declarations (WRAP-SET).
    expect(first).not.toMatch(/\{ overflow-wrap: anywhere; \}/);
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what an unblock fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/BlockedList.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: what the build adds is the chooser's api side, exactly, and the walk follows it down to the API's client.
    const choice = join(SRC, "components/me/blockedChoice.ts");
    const added = staticSpecifiers(choice, new Set(ON_DEMAND["components/me/blockedChoice.ts"]), { src: SRC });
    for (const spec of staticSpecifiers(choice, new Set(ON_DEMAND["components/me/blockedChoice.ts"]))) added.splice(added.indexOf(spec), 1);
    expect(added).toEqual(["./apiBlockedEngine"]);
    expect(files).toEqual(expect.arrayContaining(["components/me/apiBlockedEngine.ts", "components/me/blockedChoice.ts", "lib/api/me.ts"]));
    expect(files).not.toContain("components/me/firebaseBlockedEngine.ts");
    // With the page alone, in either build, none either: Firebase's engine comes through the chooser.
    expect([...staticReach(SRC, ["components/me/BlockedList.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    // The walk sees Firebase where it is: Firebase's engine.
    expect([...staticReach(SRC, ["components/me/firebaseBlockedEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });
});

describe("the visitor's own read on the new backend (asVisitor)", () => {
  const account = webapp("src/lib/auth/account.ts");
  const body = account.slice(account.indexOf("export async function asVisitor<T>("));

  // Read as currentMe() is (W-2a): the module is server-only, so its body is held here, and signedInRead's rules —
  // null for no cookie, a token that does not verify, an ended sign-in, no row or another account's — in meHub.test.ts.
  it("refuses while visitors sign in through Firebase, and runs the read in one transaction as the signed-in visitor, after readMe answers the account, by the sign-in's rules", () => {
    expect(body).toContain('if (signInFrom(process.env) !== "api") {');
    expect(body).toMatch(/signedInRead\(\s+token,\s+await verifier,\s+\(who\) => withActor\(pool, \{ role: "user", \.\.\.who \}, async \(tx\) => \{\s+const me = await readMe\(tx\);\s+return me && \{ id: me\.id, value: await read\(tx\) \};/);
    expect(body).toContain("isSessionEnded,");
    // The read's answer, and the account it was read as: readMe's id, which signedInRead holds to the token's.
    expect(body).toContain("return found && { value: found.row.value, accountId: found.row.id };");
  });
});

describe("the page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  /** The first element of this component in what the page returned, unrendered: the props it is handed. */
  function find(node: unknown, type: unknown): El | null {
    if (Array.isArray(node)) return node.reduce<El | null>((hit, n) => hit ?? find(n, type), null);
    if (!node || typeof node !== "object" || !("props" in node)) return null;
    const el = node as El;
    return el.type === type ? el : find(el.props.children, type);
  }
  async function run(mode: "api" | "firebase", value: unknown) {
    server.mode = mode;
    server.value = value;
    server.read = null;
    server.asked.length = 0;
    const { default: BlockedPage } = await import("@/app/me/blocked/page");
    return BlockedPage();
  }

  it("on the new backend: core's blockedAccounts as the visitor; the list handed each account's id and name, «حساب» for none, and no number; Firebase never asked", async () => {
    const { BlockedList } = await import("@/components/me/BlockedList");
    const page = await run("api", [
      { id: "acc-2", name: "حساب تجربة 007", at: "2026-10-23T01:00:00.000Z", via: null },
      { id: "acc-3", name: "", at: "2026-10-22T01:00:00.000Z", via: null },
      // Blocks made from an advert's or a request's page (M2b, 0354): the title they were made from where no name may be
      // read, and the name where it may (the owner, 5 Nov 2026).
      { id: "acc-4", name: "", at: "2026-10-21T01:00:00.000Z", via: { kind: "property", title: "شقة للبيع في الياسمين" } },
      { id: "acc-5", name: "", at: "2026-10-20T01:00:00.000Z", via: { kind: "request", title: "ترميم واجهة فيلا" } },
      { id: "acc-6", name: "مؤسسة البناء", at: "2026-10-19T01:00:00.000Z", via: { kind: "listing", title: "بلاط" } },
    ]);
    // Core's own function, from the module the page loaded (each test loads its modules afresh).
    const { blockedAccounts } = await import("../../../../backend/core/src/social.ts");
    expect(server.read).toBe(blockedAccounts);
    expect(find(page, BlockedList)?.props).toStrictEqual({
      owner: "",
      initial: [{ id: "acc-2", label: "حساب تجربة 007", ltr: false }, { id: "acc-3", label: "حساب", ltr: false },
        { id: "acc-4", label: "معلن: شقة للبيع في الياسمين", ltr: false }, { id: "acc-5", label: "صاحب طلب: ترميم واجهة فيلا", ltr: false },
        { id: "acc-6", label: "مؤسسة البناء", ltr: false }],
    });
    expect(server.asked).toEqual(["asVisitor"]);
  });

  it("on the new backend with nobody signed in, or a sign-in that has ended: to /login, and back to the list after", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fblocked");
    expect(server.asked).toEqual(["asVisitor", "redirect /login?next=%2Fme%2Fblocked"]);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend", async () => {
    await expect(run("firebase", [])).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fblocked");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fblocked"]);
  });
});
