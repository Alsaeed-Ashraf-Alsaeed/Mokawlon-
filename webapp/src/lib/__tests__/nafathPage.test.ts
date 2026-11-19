// منصة مقاولون — «توثيق الهوية عبر النفاذ» on the new backend (W-3d): the page drawn from the account's own read (B1) and
// the gate core serves, as /me and /me/profile read them; no redirect engine on that build (it verifies through the
// Nafath sheet and never draws the panel); the callable moved out of the panel word for word; the panel asking only its engine; T2's every word one the page can
// say; and what a build for the new backend downloads with the panel. The component runs as a function, its state held
// by stand-ins for React's hooks, so a press is the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Set<number>(), e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Each effect runs once, on the first render, as a mount effect does.
  useEffect: (fn: () => void) => { const k = hooks.e++; if (!hooks.effects.has(k)) { hooks.effects.add(k); fn(); } },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

// Firebase's engine, against a stand-in for the callable.
const fb = vi.hoisted(() => ({ answer: { authorizeUrl: "https://nafath.invalid/authorize?x=1" } as unknown, calls: 0 }));
vi.mock("firebase/functions", () => ({
  getFunctions: (_app: unknown, region: string) => ({ region }),
  httpsCallable: (fns: { region: string }, name: string) => async () => {
    fb.calls++;
    expect([fns.region, name]).toEqual(["us-central1", "nafathStart"]);
    if (fb.answer instanceof Error) throw fb.answer;
    return { data: fb.answer };
  },
}));
vi.mock("@/lib/firebase/client", () => ({ firebaseApp: "the-app" }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = {
  "components/me/nafath/nafathChoice.ts": ["loadNafathEngine"],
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
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node)
    : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";

beforeEach(() => { hooks.states = []; hooks.effects.clear(); fb.answer = { authorizeUrl: "https://nafath.invalid/authorize?x=1" }; fb.calls = 0; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

/** T1's handler and T2's, as the route file holds them. */
function routes() {
  const src = repo("backend/api/src/nafath-routes.ts");
  const t1 = src.slice(src.indexOf("app.post('/api/v1/nafath/start'"), src.indexOf("app.get('/api/v1/nafath/callback'"));
  const t2 = src.slice(src.indexOf("app.get('/api/v1/nafath/callback'"));
  expect(t1.length, "T1 found").toBeGreaterThan(100);
  expect(t2.length, "T2 found").toBeGreaterThan(100);
  return { t1, t2 };
}

// The new backend's redirect flow is started by nothing on either build now (the site's T1 engine, apiNafathEngine, is
// gone: its build draws NafathAccount and the Nafath sheet, never the panel). The words T2 sends back are NAFATH_MESSAGE's,
// which the Firebase build's panel says too, so they stay held here.
describe("T2's words, which the page says", () => {
  it("every word T2 sends the browser back with is one the page says, and the page is where it sends it", async () => {
    const { t2 } = routes();
    const literal = [...new Set([...t2.matchAll(/back\('([a-z_]+)'\)/g)].map((m) => m[1]))];
    // CONTROL: the scan read the callback's outcomes, the success and the failures alike.
    expect(literal).toEqual(expect.arrayContaining(["ok", "not_configured", "bad_request", "bad_code", "no_identity", "error"]));
    // And the words T2 passes through rather than spells: a claim's problem (`back(claimed.problem)`), whose set is
    // its definer's — core's Claimed, and the database function core reads it from (the W-3d review's F4).
    expect(t2).toContain("if (claimed.problem) return back(claimed.problem);");
    expect(t2.match(/back\((?!')[^)]*\)/g), "every other word back is a literal").toEqual(["back(claimed.problem)"]);
    const core = repo("backend/core/src/nafath.ts");
    const union = core.match(/^export type Claimed = .*\| \{ problem: ((?:'[a-z_]+'(?: \| )?)+);.*$/m);
    expect(union, "core's Claimed union").not.toBeNull();
    const claimed = [...union![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(claimed).toEqual(["unknown_state", "state_used", "state_expired"]);
    // The database's half of that set: the last definition of nafath_transaction_claim, its problems spelled as text.
    const migrations = join(SRC, "..", "..", "backend/db/migrations");
    const defining = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()
      .filter((f) => /CREATE (OR REPLACE )?FUNCTION nafath_transaction_claim\(/.test(readFileSync(join(migrations, f), "utf8")));
    expect(defining.length, "a migration defines the claim").toBeGreaterThan(0);
    const sql = readFileSync(join(migrations, defining.at(-1)!), "utf8");
    const body = sql.slice(sql.search(/CREATE (OR REPLACE )?FUNCTION nafath_transaction_claim\(/));
    const fromSql = [...new Set([...body.slice(0, body.indexOf("$$;") + 3).matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]))];
    expect(fromSql.length, "the function spells its problems").toBeGreaterThan(0);
    for (const w of fromSql) expect(claimed, `${w}, which the database answers, is in core's union`).toContain(w);
    const { NAFATH_MESSAGE } = await import("@/lib/nafath");
    for (const w of [...literal, ...claimed]) expect(NAFATH_MESSAGE[w], w).toBeTruthy();
    expect(t2).toContain("'https://mokawlon.com/me/nafath'");
  });
});

describe("Firebase's engine: the panel's call, moved", () => {
  const engine = async () => (await import("@/components/me/nafath/firebaseNafathEngine")).firebaseNafathEngine;

  it("nafathStart's address, or its refusal through startFailureCode, as the panel read it", async () => {
    expect(await (await engine()).start()).toEqual({ ok: true, authorizeUrl: "https://nafath.invalid/authorize?x=1" });
    const { startFailureCode } = await import("@/lib/nafath");
    const refused = Object.assign(new Error("not_configured"), { code: "functions/failed-precondition" });
    fb.answer = refused;
    expect(await (await engine()).start()).toEqual({ ok: false, code: startFailureCode(refused) });
    expect(startFailureCode(refused)).toBe("not_configured");
    fb.answer = {};
    expect(await (await engine()).start()).toEqual({ ok: false, code: startFailureCode(new Error("no_url")) });
    expect(fb.calls).toBe(3);
  });
});

describe("the panel asks only its engine (NafathPanel)", () => {
  const engine = { started: { ok: true, authorizeUrl: "https://nafath.invalid/go" } as { ok: true; authorizeUrl: string } | { ok: false; code: string; message?: string }, start: vi.fn() };
  const choice = { fails: false };
  const went: string[] = [];
  beforeEach(() => {
    vi.doMock("@/components/me/nafath/nafathChoice", () => ({
      loadNafathEngine: async () => { if (choice.fails) throw new Error("ChunkLoadError"); return engine; },
    }));
    engine.started = { ok: true, authorizeUrl: "https://nafath.invalid/go" }; choice.fails = false; went.length = 0;
    engine.start.mockReset().mockImplementation(async () => engine.started);
    vi.stubGlobal("window", { location: { assign: (to: string) => { went.push(to); } } });
  });
  afterEach(() => { vi.doUnmock("@/components/me/nafath/nafathChoice"); });
  async function panel(verified = false, outcome?: string) {
    const { NafathPanel } = await import("@/components/me/NafathPanel");
    return () => { hooks.i = 0; hooks.e = 0; return NafathPanel({ verified, verifiedAt: "", gate: { requiredForPublishers: true }, outcome }); };
  }
  const press = async (tree: unknown) => { await (all(tree, (e) => e.type === "button")[0].props.onClick as () => Promise<void>)(); };

  it("a press asks the engine and goes where it says, in the same tab", async () => {
    const draw = await panel();
    await press(draw());
    expect(engine.start).toHaveBeenCalledTimes(1);
    expect(went).toEqual(["https://nafath.invalid/go"]);
  });

  it("a refusal is the panel's sentence for its code, and the button back; an engine that does not load is a start that did not happen", async () => {
    const { nafathMessage } = await import("@/lib/nafath");
    engine.started = { ok: false, code: "not_configured" };
    const draw = await panel();
    await press(draw());
    expect(text(draw())).toContain(nafathMessage("not_configured"));
    expect(all(draw(), (e) => e.type === "button")[0].props.disabled).toBe(false);
    choice.fails = true;
    await press(draw());
    expect(text(draw())).toContain(nafathMessage("start_failed"));
    expect(went).toEqual([]);
    // A refusal that is the sign-in's own (an ended one, on the new backend): its sentence, not the code's.
    choice.fails = false;
    engine.started = { ok: false, code: "session_revoked", message: "تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى" };
    await press(draw());
    expect(text(draw())).toContain("تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى");
    expect(text(draw())).not.toContain(nafathMessage("session_revoked"));
  });

  it("`ok` is no sentence on either build, verified or not, and every other word is drawn (the W-3d review's F3)", async () => {
    const { NAFATH_MESSAGE, nafathMessage } = await import("@/lib/nafath");
    for (const built of ["", "api"]) {
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      vi.resetModules();
      for (const verified of [false, true]) {
        hooks.states = []; hooks.effects.clear();
        const drawn = text((await panel(verified, "ok"))());
        expect(drawn, `${built || "firebase"} verified=${verified}`).not.toContain(NAFATH_MESSAGE.ok);
        expect(drawn).toContain(verified ? "هويتك موثقة عبر النفاذ الوطني" : "وثّق");
      }
      // CONTROL: the same panel draws the words that are sentences — a notice, and a refusal of T2's claim.
      for (const word of ["cancelled", "state_used"]) {
        hooks.states = []; hooks.effects.clear();
        expect(text((await panel(false, word))()), word).toContain(nafathMessage(word));
      }
    }
    // Why the new backend must not say it: T2 says `ok` before the worker binds the identity (0293). Read from the
    // route, so a change there is seen here.
    expect(repo("backend/api/src/nafath-routes.ts")).toMatch(/`\?nafath=ok` means "verified by the provider; the badge\n\/\/ follows in seconds"/);
  });

  it("the header's نفاذ cookie written in a Firebase build, as before, and not in a build for the new backend, where nothing reads it", async () => {
    const jar: string[] = [];
    vi.stubGlobal("document", { set cookie(v: string) { jar.push(v.split(";")[0]); }, get cookie() { return ""; } });
    vi.stubGlobal("location", { protocol: "http:" });
    for (const built of ["", "api"]) {
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      vi.resetModules();
      hooks.states = []; hooks.effects.clear();
      (await panel(false))();
    }
    expect(jar).toEqual(["mokawlon_nafath=0"]);
    // And the header reads it only in a Firebase build (AccountMenu): the reason the new backend's needs none.
    expect(read("components/auth/AccountMenu.tsx")).toMatch(/signedIn && builtSignIn !== "api"\s*\?\s*dotFromCookie\(/);
  });

  it("a verified account has no button to press", async () => {
    expect(all((await panel(true))(), (e) => e.type === "button")).toEqual([]);
  });
});

describe("the page reads the build's sign-in", () => {
  const who = {
    mode: "api" as "api" | "firebase",
    me: null as null | { me: { nafathVerified: boolean }; gate: { requiredForPublishers: boolean } },
    phone: null as string | null,
    docs: {} as Record<string, Record<string, unknown> | undefined>,
    reads: [] as string[],
  };
  beforeEach(() => {
    who.me = null; who.phone = null; who.docs = {}; who.reads = [];
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => who.mode }));
    vi.doMock("@/lib/auth/account", () => ({ currentMe: async () => who.me }));
    vi.doMock("@/lib/auth/server", () => ({ currentPhone: async () => who.phone }));
    const snap = (path: string) => { who.reads.push(path); const d = who.docs[path]; return { exists: d !== undefined, data: () => d }; };
    vi.doMock("@/lib/firebase/admin", () => ({
      adminDb: () => ({
        collection: (c: string) => ({ doc: (id: string) => ({ get: async () => snap(`${c}/${id}`) }) }),
        doc: (path: string) => ({ get: async () => snap(path) }),
      }),
    }));
  });
  afterEach(() => { for (const m of ["@/lib/auth/signInMode", "@/lib/auth/account", "@/lib/auth/server", "@/lib/firebase/admin"]) vi.doUnmock(m); });
  async function page(nafath?: string) {
    const { NafathPanel } = await import("@/components/me/NafathPanel");
    const { NafathAccount } = await import("@/components/me/nafath/NafathAccount");
    try {
      const tree = await (await import("@/app/me/nafath/page")).default({ searchParams: Promise.resolve({ nafath }) });
      const panel = all(tree, (e) => e.type === NafathPanel)[0]?.props, account = all(tree, (e) => e.type === NafathAccount)[0]?.props;
      if (panel && account) return "both";
      return panel ?? (account ? { account } : "no panel");
    } catch (e) { return String((e as Error).message); }
  }

  it("on the new backend: the account's badge and the gate from B1's read, to the Nafath sheet's card (ff096127), and no Firestore read", async () => {
    who.mode = "api"; who.phone = "+966590008011";
    expect(await page()).toBe("REDIRECT /login?next=%2Fme%2Fnafath");
    who.me = { me: { nafathVerified: false }, gate: { requiredForPublishers: true } };
    expect(await page()).toEqual({ account: { verified: false, gate: { requiredForPublishers: true } } });
    who.me = { me: { nafathVerified: true }, gate: { requiredForPublishers: false } };
    expect(await page()).toEqual({ account: { verified: true, gate: { requiredForPublishers: false } } });
    expect(who.reads).toEqual([]);
  });

  it("on the new backend, no provider's word is read: the sheet sends nobody away, so nobody comes back with one", async () => {
    who.mode = "api"; who.phone = "+966590008011";
    who.me = { me: { nafathVerified: false }, gate: { requiredForPublishers: false } };
    for (const word of ["ok", "cancelled", "not_configured"]) expect(await page(word)).toEqual({ account: { verified: false, gate: { requiredForPublishers: false } } });
  });

  it("the card's sheet: up on arrival straight to the national id, the account read again once verified, and kept on its «تم» until closed", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components/me/nafath/NafathAccount.tsx"), "utf8");
    // Not while Nafath is not open (the app's «قريبًا» card has no button): nafathSoon.test.ts.
    expect(src).toContain("const [open, setOpen] = useState(!verified && !copy.soon);");
    expect(src).toMatch(/<NafathSheet[\s\S]*?open=\{open\}[\s\S]*?onVerified=\{\(\) => router\.refresh\(\)\}/);
    expect(src).toContain("onClick={() => setOpen(true)}");
    // The app's «حسابي» opens the sheet with no introduction (the intro is the home's alone, db4a9f2f).
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/nafath/nafath_notice.dart"), "utf8");
    expect(app).toContain("onPressed: () => showNafathVerifySheet(context, gate: gate, onVerified: readMeAgain(context)),");
    expect(src).not.toContain("intro");
  });

  it("on Firebase, as before: the user's document and config/nafath; an account of the new backend there is nobody", async () => {
    who.mode = "firebase"; who.me = { me: { nafathVerified: true }, gate: { requiredForPublishers: true } };
    expect(await page()).toBe("REDIRECT /login?next=%2Fme%2Fnafath");
    who.phone = "+966590008011";
    who.docs["users/+966590008011"] = { nafathVerified: true, nafathVerifiedAt: "2026-10-01 09:00:00.000" };
    who.docs["config/nafath"] = { requiredForPublishers: true };
    expect(await page()).toEqual({ verified: true, verifiedAt: "2026-10-01 09:00:00.000", gate: { requiredForPublishers: true }, outcome: undefined });
    // The callback's word passed as every word is, as before.
    expect((await page("ok") as { outcome?: string }).outcome).toBe("ok");
    expect(who.reads.sort()).toEqual(["config/nafath", "config/nafath", "users/+966590008011", "users/+966590008011"]);
  });
});

describe("the stand-in consent screen (/nafath/mock) follows the server the build starts on (the W-3d review's F1)", () => {
  const VALUES = [undefined, "", " ", "0", "false", "no", "1", "true", "yes", " TRUE ", "on"] as const;

  it("it exists where that server runs its mock, by that server's own reading of NAFATH_ALLOW_MOCK", async () => {
    const { mockConsentAllowed, API_MOCK_OPT_IN } = await import("@/lib/nafath");
    // The API's reading, from its own declaration: MOCK_OPT_IN, over the value trimmed and lower-cased.
    const provider = repo("backend/api/src/nafath-provider.ts");
    const declared = provider.match(/const MOCK_OPT_IN = new Set\(\[([^\]]*)\]\);/);
    expect(declared, "the API's MOCK_OPT_IN").not.toBeNull();
    expect([...declared![1].matchAll(/'([^']*)'/g)].map((m) => m[1])).toEqual([...API_MOCK_OPT_IN]);
    expect(provider).toContain("const optIn = String(env.NAFATH_ALLOW_MOCK ?? '').trim().toLowerCase();");
    // Firebase's: any value (providerFor).
    expect(repo("backend/functions/nafath.js")).toContain("return env && env.NAFATH_ALLOW_MOCK ? Provider.MOCK : Provider.NONE;");
    expect(VALUES.map((v) => mockConsentAllowed({ NAFATH_ALLOW_MOCK: v }, "api")))
      .toEqual([false, false, false, false, false, false, true, true, true, true, false]);
    expect(VALUES.map((v) => mockConsentAllowed({ NAFATH_ALLOW_MOCK: v }, "firebase")))
      .toEqual([false, false, true, true, true, true, true, true, true, true, true]);
  });

  it("the page is not found, or draws the screen, by that reading on each build", async () => {
    const page = async (signIn: "api" | "firebase", allow: string) => {
      vi.resetModules(); vi.unstubAllEnvs();
      vi.stubEnv("MOKAWLON_SIGN_IN", signIn); vi.stubEnv("MOKAWLON_PUBLIC_READS", signIn === "api" ? "postgres" : "");
      vi.stubEnv("NAFATH_ALLOW_MOCK", allow);
      try {
        const tree = await (await import("@/app/nafath/mock/page")).default({ searchParams: Promise.resolve({ state: "S", nonce: "N" }) }) as El;
        return typeof tree.type === "function" ? `${tree.type.name} ${JSON.stringify(tree.props)}` : "something else";
      } catch (e) { return String((e as Error).message); }
    };
    const screen = 'MockConsent {"state":"S","nonce":"N"}';
    expect([await page("api", ""), await page("api", "false"), await page("api", "yes")]).toEqual(["NOT_FOUND", "NOT_FOUND", screen]);
    expect([await page("firebase", ""), await page("firebase", "false"), await page("firebase", "yes")]).toEqual(["NOT_FOUND", screen, screen]);
  });

  it("its press goes to the callback of the server that started it: T2 on this site's origin on the new backend, nafathCallback on Firebase", async () => {
    const went: string[] = [];
    vi.stubGlobal("window", { location: { href: "http://127.0.0.1:3116/nafath/mock?state=S&nonce=N", assign: (to: string) => { went.push(to); } } });
    const press = async (built: string, functions: string) => {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      vi.stubEnv("NEXT_PUBLIC_FUNCTIONS_BASE_URL", functions);
      vi.stubEnv("NEXT_PUBLIC_SUBMIT_COMPLAINT_URL", ""); vi.stubEnv("NEXT_PUBLIC_TRACK_COMPLAINT_URL", "");
      hooks.states = []; hooks.i = 0;
      const { MockConsent } = await import("@/app/nafath/mock/MockConsent");
      const button = all(MockConsent({ state: "S", nonce: "N" }), (e) => e.type === "button")[0];
      if (button.props.disabled) return "disabled";
      (button.props.onClick as () => void)();
      return went.pop();
    };
    // On the new backend, with no address for the functions and with one: T2, on the page's own origin.
    const t2 = "http://127.0.0.1:3116/api/v1/nafath/callback?state=S&code=N";
    expect([await press("api", ""), await press("api", "https://functions.invalid")]).toEqual([t2, t2]);
    // The route that path names, and T1's mock address is this screen on the same site as T2's return.
    expect(routes().t2.startsWith("app.get('/api/v1/nafath/callback'")).toBe(true);
    const provider = repo("backend/api/src/nafath-provider.ts");
    expect(provider).toContain("const base = returnUrl.replace(/\\/me\\/nafath$/, '');");
    expect(provider).toContain("authorizeUrl: ({ state, nonce }) => `${base}/nafath/mock?${new URLSearchParams({ state, nonce })}`,");
    // On Firebase, as before: nafathCallback where the functions are, and no press without them.
    expect(await press("", "https://functions.invalid")).toBe("https://functions.invalid/nafathCallback?state=S&code=N");
    expect(await press("", "")).toBe("disabled");
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the panel", () => {
  it("Firebase's in a Firebase build; none in a build for the new backend, which never draws the panel", async () => {
    for (const built of ["", undefined] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadNafathEngine } = await import("@/components/me/nafath/nafathChoice");
      const { firebaseNafathEngine } = await import("@/components/me/nafath/firebaseNafathEngine");
      expect(await loadNafathEngine(), String(built)).toBe(firebaseNafathEngine);
    }
    vi.resetModules();
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    const { loadNafathEngine, NO_REDIRECT_ENGINE } = await import("@/components/me/nafath/nafathChoice");
    await expect(loadNafathEngine()).rejects.toThrow(NO_REDIRECT_ENGINE);
    // The reason: the new backend's page draws the account's card and its sheet, the panel only on Firebase.
    expect(read("app/me/nafath/page.tsx")).toMatch(/\{api \? \(\s+<NafathAccount verified=\{standing\.verified\} gate=\{standing\.gate\} \/>\s+\) : \(\s+<NafathPanel/);
  });

  it("the redirect flow's engine for the new backend is gone, and nothing names it", () => {
    expect(existsSync(join(SRC, "components/me/nafath/apiNafathEngine.ts"))).toBe(false);
    const f = join(SRC, "components/me/nafath/nafathChoice.ts");
    expect(specifiers(f)).not.toContain("./apiNafathEngine");
    // CONTROL: the scan reads the chooser's import(): Firebase's engine, named, and not loaded with the chooser.
    expect(specifiers(f)).toContain("./firebaseNafathEngine");
    expect(staticSpecifiers(f, new Set(ON_DEMAND["components/me/nafath/nafathChoice.ts"]))).not.toContain("./firebaseNafathEngine");
  });

  it("the panel asks only the engine, and reaches no Firebase package in a build for the new backend", () => {
    expect(read("components/me/NafathPanel.tsx")).not.toMatch(/firebase\/|@\/lib\/firebase\/client|httpsCallable/);
    const { packages, files } = staticReach(SRC, ["components/me/NafathPanel.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the panel to its chooser, and left Firebase's engine on its side of the build's test.
    expect(files).toEqual(expect.arrayContaining(["components/me/nafath/nafathChoice.ts"]));
    expect(files).not.toContain("components/me/nafath/firebaseNafathEngine.ts");
    // And with its loader undeclared the same walk reaches Firebase Functions, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/me/NafathPanel.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/functions");
  });
});
