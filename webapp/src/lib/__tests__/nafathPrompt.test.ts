// منصة مقاولون — the home's Nafath introduction (nafath_notice.dart's NafathPromptSheet and NafathPromptWhenShown, ff096127,
// db4a9f2f; the owner, 18 Nov 2026: «a nafath bottom sheet that appears every time the user opens the app»): owed to a
// signed-in account that is not verified while the server offers Nafath in the app, the Nafath sheet opened on its
// introduction or on a number still live; asked once per browser session and again on a return after half an hour or more
// hidden (kNafathAskAgainAfter), never over another sheet, never on a Firebase build. The three reads are the app's, in its
// order, each only when the one before allows it. AskWhenShown runs as a function, its state held by stand-ins for React's
// hooks and its effects run by hand, as the browser would after the render.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, effects: [] as (() => void | (() => void))[] }));
const asks = vi.hoisted(() => ({ calls: 0, answer: null as unknown, pending: null as null | Promise<unknown> }));
const router = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.slots[k], (v: unknown) => {
      hooks.slots[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots[k]) : v;
    }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = { current: initial };
    return hooks.slots[k];
  },
  useEffect: (fn: () => void | (() => void)) => { hooks.effects.push(fn); },
  useSyncExternalStore: (_s: unknown, client: () => unknown) => client(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => void router.refreshed++ }) }));
vi.mock("@/lib/nafathMfa", async (original) => ({
  ...(await original<object>()),
  askNafathPrompt: async () => { asks.calls++; if (asks.pending) await asks.pending; return asks.answer; },
}));

import { askNafathPrompt as realAsk, NAFATH_ASK_AGAIN_MS, nafathAsksAgain, type NafathAttempt } from "@/lib/nafathMfa";
import { GATE_OFF } from "@/lib/nafath";

const ROOT = join(__dirname, "..", "..", "..", "..");
const MFA = readFileSync(join(ROOT, "mobile-app/lib/data/nafath/nafath_mfa.dart"), "utf8");
const NOTICE = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/nafath/nafath_notice.dart"), "utf8");
const HOME = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/home_page.dart"), "utf8");

const settle = async () => { for (let n = 0; n < 6; n++) await new Promise((r) => setTimeout(r, 0)); };
const at = (over: Partial<NafathAttempt> = {}): NafathAttempt => ({ id: "a1", random: "42", expiresAt: Date.now() + 120_000, status: "waiting", ...over });

describe("the ask (askNafathPrompt): the app's three reads, in its order", () => {
  // The real one, behind the module's stand-in.
  let ask: typeof realAsk;
  beforeEach(async () => {
    ask = (await vi.importActual<typeof import("@/lib/nafathMfa")>("@/lib/nafathMfa")).askNafathPrompt;
  });
  const wire = (answers: Record<string, [number, unknown]>) => {
    const asked: string[] = [];
    const f = vi.fn(async (url: string) => {
      const path = new URL(url, "http://site.invalid").pathname.replace("/api/v1", "");
      asked.push(path);
      const [status, body] = answers[path] ?? [500, { error: { code: "internal" } }];
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    });
    return { f: f as unknown as typeof fetch, asked };
  };

  it("nobody signed in, or no answer: nothing, and neither the attempt nor the gate is read", async () => {
    for (const me of [[401, { error: { code: "unauthenticated" } }], [500, { error: { code: "internal" } }]] as [number, unknown][]) {
      const out = wire({ "/me": me });
      expect(await ask(out.f)).toEqual({ kind: "nothing" });
      // The client's own one refresh on a 401 aside (client.ts), /me alone.
      expect(out.asked.filter((p) => p !== "/auth/refresh")).toEqual(["/me"]);
    }
  });

  it("verified: nothing more is read", async () => {
    const out = wire({ "/me": [200, { id: "acc-1", nafathVerified: true }] });
    expect(await ask(out.f)).toEqual({ kind: "verified" });
    expect(out.asked).toEqual(["/me"]);
  });

  it("Nafath in the app switched off (503), or the live attempt unreadable: nothing, the gate not read", async () => {
    for (const current of [[503, { error: { code: "service_unavailable" } }], [500, { error: { code: "internal" } }]] as [number, unknown][]) {
      const out = wire({ "/me": [200, { id: "acc-1", nafathVerified: false }], "/nafath/mfa/current": current });
      expect(await ask(out.f)).toEqual({ kind: "nothing" });
      expect(out.asked).toEqual(["/me", "/nafath/mfa/current"]);
    }
  });

  it("owed: the gate's words and the live number, if any; a gate that cannot be read is off", async () => {
    const live = { id: "a9", random: "17", expiresAt: "2026-11-19T09:02:00Z", status: "waiting" };
    let out = wire({
      "/me": [200, { id: "acc-1", nafathVerified: false }],
      "/nafath/mfa/current": [200, { attempt: live }],
      "/config/nafath": [200, { requiredForPublishers: true }],
    });
    expect(await ask(out.f)).toMatchObject({ kind: "owed", gate: { requiredForPublishers: true }, resume: { id: "a9", random: "17" } });
    expect(out.asked).toEqual(["/me", "/nafath/mfa/current", "/config/nafath"]);
    out = wire({ "/me": [200, { id: "acc-1", nafathVerified: false }], "/nafath/mfa/current": [200, { attempt: null }] });
    expect(await ask(out.f)).toEqual({ kind: "owed", gate: GATE_OFF, resume: null });
  });
});

describe("again after half an hour or more hidden (kNafathAskAgainAfter)", () => {
  it("the app's 30 minutes and its rule", () => {
    expect(MFA).toContain("const Duration kNafathAskAgainAfter = Duration(minutes: 30);");
    expect(MFA).toContain("backgroundSince != null && now.difference(backgroundSince) >= kNafathAskAgainAfter;");
    expect(NAFATH_ASK_AGAIN_MS).toBe(30 * 60_000);
    expect(nafathAsksAgain(null, 10 * NAFATH_ASK_AGAIN_MS)).toBe(false);
    expect(nafathAsksAgain(1_000, 1_000 + NAFATH_ASK_AGAIN_MS - 1)).toBe(false);
    expect(nafathAsksAgain(1_000, 1_000 + NAFATH_ASK_AGAIN_MS)).toBe(true);
    expect(HOME).toContain("final bool again = nafathAsksAgain(backgroundSince: _backgroundSince, now: DateTime.now());");
    expect(HOME).toContain("_backgroundSince ??= DateTime.now();");
  });

  it("from the first hide to the return: once past it, not short of it, and the clock starts again each time", async () => {
    const { watchAskAgain } = await import("@/components/me/nafath/NafathPrompt");
    let listener = () => {};
    const doc = {
      visibilityState: "visible" as DocumentVisibilityState,
      addEventListener: (_: string, l: () => void) => { listener = l; },
      removeEventListener: () => { listener = () => {}; },
    };
    let t = 0;
    let asked = 0;
    const stop = watchAskAgain(() => void asked++, doc, () => t);
    const turn = (state: DocumentVisibilityState, when: number) => { t = when; doc.visibilityState = state; listener(); };
    turn("hidden", 0);
    turn("hidden", 20 * 60_000);
    turn("visible", NAFATH_ASK_AGAIN_MS - 1);
    expect(asked).toBe(0);
    // Counted from the FIRST hide: a second «hidden» on the way (the app's paused, then hidden) does not restart it.
    turn("hidden", NAFATH_ASK_AGAIN_MS);
    turn("hidden", NAFATH_ASK_AGAIN_MS + 20 * 60_000);
    turn("visible", 2 * NAFATH_ASK_AGAIN_MS);
    expect(asked).toBe(1);
    turn("visible", 5 * NAFATH_ASK_AGAIN_MS);
    expect(asked).toBe(1);
    stop();
    turn("hidden", 6 * NAFATH_ASK_AGAIN_MS);
    turn("visible", 8 * NAFATH_ASK_AGAIN_MS);
    expect(asked).toBe(1);
  });
});

describe("where an answer leads, and the session's note", () => {
  it("verified asks no more; nothing owed is noted; owed opens, but waits under another sheet", async () => {
    const { afterAnswer } = await import("@/components/me/nafath/NafathPrompt");
    const owed = { kind: "owed", gate: GATE_OFF, resume: null } as const;
    expect(afterAnswer({ kind: "verified" }, true)).toBe("verified");
    expect(afterAnswer({ kind: "nothing" }, false)).toBe("noted");
    expect(afterAnswer(owed, false)).toBe("open");
    expect(afterAnswer(owed, true)).toBe("wait");
  });

  it("noted in the tab's storage; where storage throws, this page's own note stands in", async () => {
    const { askedThisSession, noteAsked, forgetAskedHere, NAFATH_ASKED_KEY } = await import("@/components/me/nafath/NafathPrompt");
    forgetAskedHere();
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(askedThisSession(store)).toBe(false);
    kept.set(NAFATH_ASKED_KEY, "1");
    expect(askedThisSession(store)).toBe(true);
    const refusing = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    expect(askedThisSession(refusing)).toBe(false);
    noteAsked(refusing);
    expect(askedThisSession(refusing)).toBe(true);
    expect(askedThisSession(null)).toBe(true);
    forgetAskedHere();
    expect(askedThisSession(null)).toBe(false);
  });
});

describe("over the home (AskWhenShown)", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  let kept: Map<string, string>;
  let modalUp: boolean;
  let cookie: string;
  beforeEach(() => {
    hooks.slots = [];
    hooks.effects = [];
    asks.calls = 0;
    asks.pending = null;
    asks.answer = { kind: "owed", gate: { requiredForPublishers: true }, resume: null };
    router.refreshed = 0;
    kept = new Map();
    modalUp = false;
    cookie = "mk_in=1";
    vi.stubGlobal("window", { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
    vi.stubGlobal("location", { protocol: "https:" });
    vi.stubGlobal("document", {
      get cookie() { return cookie; },
      set cookie(v: string) { cookie = `${cookie}; ${v.split(";")[0]}`; },
      visibilityState: "visible",
      addEventListener: () => {},
      removeEventListener: () => {},
      querySelector: () => (modalUp ? {} : null),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  async function mount(build: string) {
    vi.resetModules();
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", build);
    const m = await import("@/components/me/nafath/NafathPrompt");
    m.forgetAskedHere();
    return m;
  }
  const draw = (outer: El) => {
    hooks.i = 0;
    hooks.effects = [];
    return (outer.type as (p: unknown) => El | null)(outer.props);
  };
  const runEffects = () => { for (const fn of hooks.effects) fn(); };

  it("a Firebase build draws nothing and asks nothing", async () => {
    const { NafathPrompt } = await mount("firebase");
    expect(NafathPrompt()).toBeNull();
    expect(asks.calls).toBe(0);
  });

  it("signed in, owed: the Nafath sheet on its introduction, the gate's words, a live number handed in; the session noted", async () => {
    const live = at({ random: "17" });
    asks.answer = { kind: "owed", gate: { requiredForPublishers: true }, resume: live };
    const { NafathPrompt, NAFATH_ASKED_KEY } = await mount("api");
    const outer = NafathPrompt() as El;
    expect(draw(outer)).toBeNull();
    runEffects();
    await settle();
    const sheet = draw(outer)!;
    expect((sheet.type as { name: string }).name).toBe("NafathSheet");
    expect(sheet.props).toMatchObject({ open: true, intro: true, gate: { requiredForPublishers: true }, resume: live });
    expect(kept.get(NAFATH_ASKED_KEY)).toBe("1");
    expect(asks.calls).toBe(1);
    // «لاحقًا» (or any close) closes it; verified reads the page again.
    (sheet.props.onClose as (v: boolean) => void)(false);
    expect(draw(outer)!.props.open).toBe(false);
    (sheet.props.onVerified as () => void)();
    expect(router.refreshed).toBe(1);
    // The app's sheet on the home: the introduction, its gate and the live number, the account read again on verified.
    expect(NOTICE).toContain("NafathVerifySheet(intro: true, gate: gate, resume: resume, onVerified: readMeAgain(context));");
  });

  it("once per browser session: a second visit in the tab asks nothing", async () => {
    const { NafathPrompt } = await mount("api");
    let outer = NafathPrompt() as El;
    draw(outer);
    runEffects();
    await settle();
    expect(asks.calls).toBe(1);
    hooks.slots = [];
    outer = NafathPrompt() as El;
    draw(outer);
    runEffects();
    await settle();
    expect(asks.calls).toBe(1);
  });

  it("a guest is asked nothing; under another sheet it waits, unnoted; left before the answer, unnoted", async () => {
    const { NafathPrompt, NAFATH_ASKED_KEY } = await mount("api");
    cookie = "";
    let outer = NafathPrompt() as El;
    draw(outer);
    runEffects();
    await settle();
    expect(asks.calls).toBe(0);
    cookie = "mk_in=1";
    modalUp = true;
    hooks.slots = [];
    draw(outer);
    runEffects();
    await settle();
    expect(asks.calls).toBe(1);
    expect(draw(outer)).toBeNull();
    expect(kept.has(NAFATH_ASKED_KEY)).toBe(false);
    modalUp = false;
    let release!: () => void;
    asks.pending = new Promise<void>((r) => { release = r; });
    hooks.slots = [];
    outer = NafathPrompt() as El;
    draw(outer);
    const cleanups = hooks.effects.map((fn) => fn());
    for (const c of cleanups) if (typeof c === "function") c();
    release();
    await settle();
    expect(asks.calls).toBe(2);
    expect(kept.has(NAFATH_ASKED_KEY)).toBe(false);
  });

  it("verified: the header's dot cleared, the session noted, no sheet", async () => {
    asks.answer = { kind: "verified" };
    const { NafathPrompt, NAFATH_ASKED_KEY } = await mount("api");
    const outer = NafathPrompt() as El;
    draw(outer);
    runEffects();
    await settle();
    expect(draw(outer)).toBeNull();
    expect(kept.get(NAFATH_ASKED_KEY)).toBe("1");
    expect(cookie).toContain("mokawlon_nafath=1");
  });
});
