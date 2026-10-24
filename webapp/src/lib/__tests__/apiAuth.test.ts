// منصة مقاولون — the browser's door to the new backend and the sign-in's four calls, against a fetch that
// records what it was asked and answers as told: what is sent, and what is believed of each answer.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { apiGet, apiPost, apiRequest } from "../api/client";
import { REFRESH_FIRST, SESSION_OVER, REFRESH_LOCK, LOCK_CHECK_MS, LOCK_HOLD_MAX_MS, LOCK_HOLD_MS, abandonRefresh, logout, refresh, register, requestCode, verifyCode } from "../api/auth";
import { resumeSignIn, RESUME_WAIT_MS } from "../auth/resume";

type Call = { url: string; init: RequestInit };
/** A fetch that answers `status` with `body` (an object as JSON, a string as it is), or throws when told to. */
function fake(status: number, body: unknown, opts: { throws?: boolean } = {}) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (opts.throws) throw new TypeError("Failed to fetch");
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(status === 204 ? null : text, { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

describe("apiPost: what goes out", () => {
  it("POSTs JSON to /api/v1 on this origin, with the cookies, and without the app's header", async () => {
    const f = fake(200, { ok: 1 });
    await apiPost("/auth/otp/request", { phone: "x" }, f.fetcher);
    const [{ url, init }] = f.calls;
    expect(url).toBe("/api/v1/auth/otp/request");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.stringify(init.headers)).not.toMatch(/mokawlon-build|authorization/i);
    expect(init.body).toBe('{"phone":"x"}');
  });
});

describe("the other methods: what goes out", () => {
  it("a GET sends no body and no content type, with the cookies, and goes through the browser's cache", async () => {
    const f = fake(200, { items: [] });
    await apiGet("/trades", f.fetcher);
    const [{ url, init }] = f.calls;
    expect(url).toBe("/api/v1/trades");
    expect(init).toEqual({ method: "GET", credentials: "same-origin" });
  });

  it("PATCH and PUT send JSON as POST does, without the app's header", async () => {
    for (const method of ["PATCH", "PUT"] as const) {
      const f = fake(200, { id: "a-1" });
      expect(await apiRequest(method, "/me", { cityId: 10 }, f.fetcher)).toEqual({ ok: true, status: 200, data: { id: "a-1" } });
      const [{ url, init }] = f.calls;
      expect(url).toBe("/api/v1/me");
      expect(init).toEqual({ method, headers: { "Content-Type": "application/json" }, body: '{"cityId":10}', credentials: "same-origin" });
    }
  });

  it("a refusal or no answer reads the same whatever the method", async () => {
    expect(await apiGet("/places", fake(503, { error: { code: "not_configured" } }).fetcher))
      .toEqual({ ok: false, status: 503, error: { code: "not_configured" } });
    expect(await apiRequest("PUT", "/me/services", {}, fake(0, null, { throws: true }).fetcher))
      .toEqual({ ok: false, status: 0, error: { code: "network" } });
  });
});

describe("apiPost: what is believed of the answer", () => {
  it("a 2xx is its body; a 204 is no body", async () => {
    expect(await apiPost("/x", {}, fake(200, { a: 1 }).fetcher)).toEqual({ ok: true, status: 200, data: { a: 1 } });
    expect(await apiPost("/x", {}, fake(204, null).fetcher)).toEqual({ ok: true, status: 204, data: null });
  });

  it("a refusal is the envelope's code, with what it carries", async () => {
    const r = await apiPost("/x", {}, fake(429, { error: { code: "cooldown", retryAfterSeconds: 30 } }).fetcher);
    expect(r).toEqual({ ok: false, status: 429, error: { code: "cooldown", retryAfterSeconds: 30 } });
  });

  it("an answer that is not the envelope is internal, never a code guessed from its status", async () => {
    for (const [status, body] of [[502, "<html>Bad Gateway</html>"], [500, { message: "x" }], [401, { error: "token_invalid" }]] as const) {
      expect(await apiPost("/x", {}, fake(status, body).fetcher)).toEqual({ ok: false, status, error: { code: "internal" } });
    }
  });

  it("no answer at all is network", async () => {
    expect(await apiPost("/x", {}, fake(0, null, { throws: true }).fetcher)).toEqual({ ok: false, status: 0, error: { code: "network" } });
  });
});

describe("the sign-in's calls believe only the shape the API promises", () => {
  it("A1: a code sent is its expiry; a 200 without one is internal", async () => {
    expect(await requestCode("+966", fake(200, { expiresInSeconds: 300 }).fetcher)).toEqual({ ok: true });
    expect(await requestCode("+966", fake(200, {}).fetcher)).toEqual({ ok: false, status: 200, error: { code: "internal" } });
  });

  it("A2: a known number is signed in; a new one is its ticket; anything else is internal", async () => {
    expect(await verifyCode("p", "1", fake(200, { accountId: "a-1", isNew: false }).fetcher))
      .toEqual({ ok: true, verified: { kind: "signed-in", accountId: "a-1" } });
    expect(await verifyCode("p", "1", fake(200, { isNew: true, signupToken: "t".repeat(40), signupValidUntil: "z" }).fetcher))
      .toEqual({ ok: true, verified: { kind: "new", signupToken: "t".repeat(40) } });
    for (const body of [{ isNew: true }, { isNew: true, signupToken: "" }, { accountId: "a-1" }, { isNew: false }, null]) {
      expect(await verifyCode("p", "1", fake(200, body).fetcher), JSON.stringify(body)).toEqual({ ok: false, status: 200, error: { code: "internal" } });
    }
  });

  it("A2 sends the code trimmed, and passes a refusal through with what it carries", async () => {
    const f = fake(400, { error: { code: "wrong_code", attemptsRemaining: 2 } });
    expect(await verifyCode("p", " 123456 ", f.fetcher)).toEqual({ ok: false, status: 400, error: { code: "wrong_code", attemptsRemaining: 2 } });
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ phone: "p", code: "123456" });
  });

  it("A3 sends the name trimmed and the versions accepted, and is signed in when it answers an account", async () => {
    const accepted = { terms: "terms-t", privacy: "privacy-p" };
    const f = fake(200, { accountId: "a-2", isNew: true });
    expect(await register("t".repeat(40), "  حساب  ", "contractor", accepted, f.fetcher)).toEqual({ ok: true, accountId: "a-2" });
    expect(JSON.parse(String(f.calls[0].init.body)))
      .toEqual({ signupToken: "t".repeat(40), name: "حساب", role: "contractor", consents: { terms: "terms-t", privacy: "privacy-p" } });
    // A text no longer the published one passes through as the conflict it is, with its reason.
    for (const reason of ["already_registered", "legal_changed"]) {
      expect(await register("t", "n", "customer", accepted, fake(409, { error: { code: "conflict", reason } }).fetcher))
        .toEqual({ ok: false, status: 409, error: { code: "conflict", reason } });
    }
  });

  it("refresh resumes a sign-in that answers an account, and nothing else", async () => {
    expect(await refresh(fake(200, { accountId: "a-3" }).fetcher)).toEqual({ ok: true, accountId: "a-3" });
    expect(await refresh(fake(200, {}).fetcher)).toEqual({ ok: false, status: 200, error: { code: "internal" } });
    expect(await refresh(fake(401, { error: { code: "session_revoked" } }).fetcher)).toEqual({ ok: false, status: 401, error: { code: "session_revoked" } });
  });
});

// A second refresh of the same mk_rt is reuse, and on a moderator's elevated sign-in reuse revokes the whole
// sign-in (0020): React's development run of an effect twice, or two tabs resuming at once, must not send two.
describe("refresh: one at a time", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("two calls at once in a tab are ONE request, and both get its answer", async () => {
    vi.stubGlobal("navigator", {}); // no Web Locks: the tab's own sharing alone
    const f = fake(200, { accountId: "a-9" });
    const [a, b] = await Promise.all([refresh(f.fetcher), refresh(f.fetcher)]);
    expect(f.calls).toHaveLength(1);
    expect(a).toEqual({ ok: true, accountId: "a-9" });
    expect(b).toBe(a);
  });

  it("shared while in flight and never kept: once answered, the next call asks again, a refusal included", async () => {
    vi.stubGlobal("navigator", {});
    const refused = fake(401, { error: { code: "token_invalid" } });
    expect(await refresh(refused.fetcher)).toEqual({ ok: false, status: 401, error: { code: "token_invalid" } });
    const f = fake(200, { accountId: "a-9" });
    await refresh(f.fetcher);
    await refresh(f.fetcher);
    expect(refused.calls).toHaveLength(1);
    expect(f.calls).toHaveLength(2);
  });

  it("asks under the site's Web Lock, held until the answer, so tabs refresh one after another", async () => {
    const order: string[] = [];
    const request = vi.fn(async (name: string, _options: unknown, work: () => Promise<unknown>) => {
      order.push(`lock ${name}`);
      const out = await work();
      order.push("unlock");
      return out;
    });
    vi.stubGlobal("navigator", { locks: { request } });
    const f = fake(200, { accountId: "a-9" });
    const fetcher = (async (url: string, init: RequestInit) => {
      order.push("fetch");
      return f.fetcher(url, init);
    }) as unknown as typeof fetch;
    await Promise.all([refresh(fetcher), refresh(fetcher)]);
    expect(REFRESH_LOCK).toBe("mokawlon-refresh");
    expect(request).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["lock mokawlon-refresh", "fetch", "unlock"]);
  });
});

/**
 * navigator.locks as a browser keeps one lock for every tab of a site: one holder at a time, the rest in the order
 * they asked, and a request still waiting withdrawn by its signal, which rejects it and never runs its work. Once
 * the lock is granted the signal does nothing: the work runs to its end. query() says who holds it and who waits,
 * as a browser's does (W-1h): a request is pending from asking until it is granted or withdrawn.
 */
function webLocks(log: string[]) {
  let held: Promise<void> = Promise.resolve();
  const waiting = new Set<object>();
  let holder: string | null = null;
  const request = vi.fn((name: string, options: { signal?: AbortSignal }, work: () => Promise<unknown>) => {
    const before = held;
    let release!: () => void;
    held = new Promise<void>((r) => (release = r));
    let granted = false;
    const me = {};
    waiting.add(me);
    return new Promise((resolve, reject) => {
      options.signal?.addEventListener("abort", () => {
        if (!granted) {
          waiting.delete(me);
          reject(new DOMException("withdrawn", "AbortError"));
        }
      });
      void before.then(async () => {
        waiting.delete(me);
        if (options.signal?.aborted) {
          log.push("withdrawn");
          release();
          return;
        }
        granted = true;
        holder = name;
        log.push(`lock ${name}`);
        try {
          resolve(await work());
        } catch (e) {
          reject(e);
        } finally {
          holder = null;
          log.push("unlock");
          release();
        }
      });
    });
  });
  const query = vi.fn(async () => ({
    held: holder ? [{ name: holder, mode: "exclusive" }] : [],
    pending: [...waiting].map(() => ({ name: REFRESH_LOCK, mode: "exclusive" })),
  }));
  return { request, query };
}

/**
 * A fetch that answers only when told. It fails as a browser's does when its signal aborts, before or after it is
 * sent, unless told it does not honour the signal: then it answers anyway, as a fetch that ignores it would.
 */
function heldFetch(log: string[], label: string, honoursAbort = true) {
  let answer!: (status: number, body: unknown) => void;
  let signal: AbortSignal | undefined;
  const fetcher = ((_url: string, init: RequestInit) => {
    signal = init.signal ?? undefined;
    if (honoursAbort && signal?.aborted) {
      log.push(`${label} refused, aborted`);
      return Promise.reject(new DOMException("aborted", "AbortError"));
    }
    log.push(`${label} sent`);
    return new Promise<Response>((resolve, reject) => {
      signal?.addEventListener("abort", () => {
        log.push(`${label} aborted`);
        if (honoursAbort) reject(new DOMException("aborted", "AbortError"));
      });
      answer = (status, body) => {
        log.push(`${label} answered`);
        resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
      };
    });
  }) as unknown as typeof fetch;
  return { fetcher, answer: (status: number, body: unknown) => answer(status, body), signal: () => signal };
}

/** A fetch that notes it was sent and answers at once. */
function noted(log: string[], label: string, status: number, body: unknown) {
  return (async () => {
    log.push(`${label} sent`);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const NO_ANSWER = { ok: false, status: 0, error: { code: "network" } };

// The browser applies a refresh's Set-Cookie whenever its answer arrives, whether or not anything still waits for it:
// an answer that came after a sign-in by code put the tab back on the account it was leaving (the W-1 round-3 review's
// X1). So no sign-in's request is sent while a refresh is under way, and a refresh's answer never follows one.
describe("a refresh never lands on top of a sign-in by code", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["A2", "A3"] as const)("%s waits for a refresh under way, in this tab or another, and is sent after its answer", async (step) => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    const signIn = step === "A2"
      ? verifyCode("p", "1", noted(log, step, 200, { accountId: "a-2", isNew: false }))
      : register("t".repeat(40), "حساب", "customer", { terms: "terms-x", privacy: "privacy-x" }, noted(log, step, 200, { accountId: "a-2" }));
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1);
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent"]);
    r.answer(200, { accountId: "a-1" });
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
    expect(await signIn).toMatchObject({ ok: true });
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh answered", "unlock", "lock mokawlon-refresh", `${step} sent`, "unlock"]);
  });

  it("a refresh that never answers holds the lock LOCK_HOLD_MS and no longer: it is aborted, reads as no answer, and the sign-in goes on", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    const signIn = verifyCode("p", "1", noted(log, "A2", 200, { accountId: "a-2", isNew: false }));
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1);
    expect(r.signal()?.aborted).toBe(false);
    expect(log).not.toContain("A2 sent");
    await vi.advanceTimersByTimeAsync(1);
    expect(r.signal()?.aborted).toBe(true);
    expect(await resumed).toEqual(NO_ANSWER);
    expect(await signIn).toEqual({ ok: true, verified: { kind: "signed-in", accountId: "a-2" } });
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh aborted", "unlock", "lock mokawlon-refresh", "A2 sent", "unlock"]);
    expect(LOCK_HOLD_MS).toBe(15_000);
  });

  it.each(["A2", "A3"] as const)("%s holds the lock LOCK_HOLD_MS at most too: one that never answers is aborted, reads as no answer, and the refresh behind it goes on", async (step) => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const s = heldFetch(log, step);
    const signIn = step === "A2" ? verifyCode("p", "1", s.fetcher) : register("t".repeat(40), "حساب", "customer", { terms: "terms-x", privacy: "privacy-x" }, s.fetcher);
    await settle();
    const resumed = refresh(noted(log, "refresh", 200, { accountId: "a-1" }));
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1);
    expect(s.signal()?.aborted).toBe(false);
    expect(log).not.toContain("refresh sent");
    await vi.advanceTimersByTimeAsync(1);
    expect(await signIn).toEqual(NO_ANSWER);
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
    expect(log).toEqual(["lock mokawlon-refresh", `${step} sent`, `${step} aborted`, "unlock", "lock mokawlon-refresh", "refresh sent", "unlock"]);
  });

  it("the bound is timed from holding the lock, not from asking: a sign-in that waited behind a refresh still has all of it", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    const s = heldFetch(log, "A2");
    const signIn = verifyCode("p", "1", s.fetcher);
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1000);
    r.answer(200, { accountId: "a-1" });
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
    await settle();
    expect(log.at(-1)).toBe("A2 sent");
    // Fourteen seconds behind the refresh, then five under way: past fifteen from asking, inside fifteen from holding.
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.signal()?.aborted).toBe(false);
    s.answer(200, { accountId: "a-2", isNew: false });
    expect(await signIn).toEqual({ ok: true, verified: { kind: "signed-in", accountId: "a-2" } });
  });

  it("asking for a code gives this tab's refresh up: aborted under way, and no answer even from a fetch that answers anyway", async () => {
    for (const honoursAbort of [true, false]) {
      const log: string[] = [];
      vi.stubGlobal("navigator", { locks: webLocks(log) });
      const r = heldFetch(log, "refresh", honoursAbort);
      const resumed = refresh(r.fetcher);
      await settle();
      expect(await requestCode("+966", noted(log, "A1", 200, { expiresInSeconds: 300 }))).toEqual({ ok: true });
      expect(r.signal()?.aborted, `honours the abort: ${honoursAbort}`).toBe(true);
      if (!honoursAbort) r.answer(200, { accountId: "a-1" });
      expect(await resumed, `honours the abort: ${honoursAbort}`).toEqual(NO_ANSWER);
      expect(log.slice(0, 4), `honours the abort: ${honoursAbort}`).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh aborted", "A1 sent"]);
    }
  });

  it("a refresh still waiting for the lock when the tab asks for a code is withdrawn: it is never sent", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const other = heldFetch(log, "another tab's refresh");
    const holding = navigator.locks.request(REFRESH_LOCK, {}, () => apiPost("/auth/refresh", {}, other.fetcher));
    await settle();
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await requestCode("+966", noted(log, "A1", 200, { expiresInSeconds: 300 }));
    other.answer(200, { accountId: "a-1" });
    await holding;
    expect(await resumed).toEqual(NO_ANSWER);
    await settle();
    expect(log).toEqual(["lock mokawlon-refresh", "another tab's refresh sent", "A1 sent", "another tab's refresh answered", "unlock", "withdrawn"]);
  });

  it("abandonRefresh with nothing under way does nothing, and the next refresh is asked as usual", async () => {
    vi.stubGlobal("navigator", {});
    abandonRefresh();
    expect(await refresh(fake(200, { accountId: "a-3" }).fetcher)).toEqual({ ok: true, accountId: "a-3" });
  });

  it("end to end on /login: the form after the wait, a code asked for, then the late refresh's success sends nobody back", async () => {
    // d5's late-swap, in the code: the refresh held past the form and past A1.
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = vi.fn(), form = vi.fn();
    resumeSignIn(() => refresh(r.fetcher), resumed, form);
    await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS);
    expect(form).toHaveBeenCalledTimes(1);
    await requestCode("+966", noted(log, "A1", 200, { expiresInSeconds: 300 }));
    r.answer(200, { accountId: "a-1" });
    await settle();
    expect(resumed).not.toHaveBeenCalled();
    expect(form).toHaveBeenCalledTimes(1);
  });
});

/** A fetch that notes it was sent and answers 204, no body: A5's answer. */
function noted204(log: string[], label: string) {
  return (async () => {
    log.push(`${label} sent`);
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
}

/** A fetch that answers each call with the next of `answers` (0: no answer at all), noting each path and status. */
function scripted(log: string[], answers: Array<[number, unknown]>) {
  return (async (url: string) => {
    const [status, body] = answers.shift() ?? [599, null];
    log.push(`${String(url).replace("/api/v1", "")} ${status}`);
    if (status === 0) throw new TypeError("Failed to fetch");
    return status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

// A5 from the browser (W-1f): the API ends the sign-in and clears its cookies, the header's mark with them. Nothing
// here can drop them, since they are HttpOnly, so signing out is done only when the API has done it.
describe("signing out (A5)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("POSTs {} to /api/v1/auth/logout, with the cookies, under the lock; a 204 is signed out", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const { fetcher, calls } = fake(204, null);
    expect(await logout(fetcher)).toEqual({ ok: true });
    expect(calls.map((c) => [c.url, c.init.method, c.init.body, c.init.credentials])).toEqual([["/api/v1/auth/logout", "POST", "{}", "same-origin"]]);
    expect(log).toEqual(["lock mokawlon-refresh", "unlock"]);
  });

  it("waits for a refresh under way in another tab and is sent after its answer, so that answer cannot sign the person back in", async () => {
    const log: string[] = [];
    const locks = webLocks(log);
    vi.stubGlobal("navigator", { locks });
    let release!: () => void;
    const other = locks.request(REFRESH_LOCK, {}, () => {
      log.push("another tab's refresh under way");
      return new Promise<void>((r) => (release = r));
    });
    await settle();
    const out = logout(noted204(log, "A5"));
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1);
    expect(log).not.toContain("A5 sent");
    release();
    await other;
    expect(await out).toEqual({ ok: true });
    expect(log).toEqual(["lock mokawlon-refresh", "another tab's refresh under way", "unlock", "lock mokawlon-refresh", "A5 sent", "unlock"]);
  });

  it("gives this tab's own refresh up first, as asking for a code does: aborted under way, and A5 sent after", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    const out = logout(noted204(log, "A5"));
    expect(await resumed).toEqual(NO_ANSWER);
    expect(await out).toEqual({ ok: true });
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh aborted", "unlock", "lock mokawlon-refresh", "A5 sent", "unlock"]);
  });

  it.each(["unauthenticated", "token_expired", "token_invalid"])("refused as %s, mk_at gone, lapsed or not verifiable while the mark lasts: refreshed once, then asked again", async (code) => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks([]) });
    expect(await logout(scripted(log, [[401, { error: { code } }], [200, { accountId: "a-1" }], [204, null]]))).toEqual({ ok: true });
    expect(log).toEqual(["/auth/logout 401", "/auth/refresh 200", "/auth/logout 204"]);
  });

  it("refreshes first on exactly the app's set, ApiClient's _tryRefresh, read from its declaration (the W-1 round-7 review's F1)", () => {
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/api/api_client.dart"), "utf8");
    const declared = /static const Set<String> _tryRefresh = <String>\{([^}]*)\};/.exec(dart);
    expect(declared, "the app's _tryRefresh declaration moved").not.toBeNull();
    const app = [...declared![1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect([...REFRESH_FIRST].sort()).toEqual(app);
    expect(app).toEqual(["token_expired", "token_invalid", "unauthenticated"]);
  });

  it("ends a sign-in on exactly the app's other set, ApiClient's _sessionOver, read from its declaration, and the two sets share no code (the W-2z review's F1)", () => {
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/api/api_client.dart"), "utf8");
    const declared = /static const Set<String> _sessionOver = <String>\{([^}]*)\};/.exec(dart);
    expect(declared, "the app's _sessionOver declaration moved").not.toBeNull();
    const app = [...declared![1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect([...SESSION_OVER].sort()).toEqual(app);
    expect(app).toEqual(["session_revoked"]);
    expect(SESSION_OVER.filter((c) => (REFRESH_FIRST as readonly string[]).includes(c))).toEqual([]);
  });

  it("a sign-in that had already ended is signed out, its cookies cleared by the refusal: A5's session_revoked, or the refresh's 401", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks([]) });
    expect(await logout(scripted(log, [[401, { error: { code: "session_revoked" } }]]))).toEqual({ ok: true });
    expect(await logout(scripted(log, [[401, { error: { code: "token_expired" } }], [401, { error: { code: "session_revoked", reason: "reuse" } }]]))).toEqual({ ok: true });
    expect(log).toEqual(["/auth/logout 401", "/auth/logout 401", "/auth/refresh 401"]);
  });

  it("anything else leaves the person signed in, and says so: no answer from A5, from the refresh or from A5 again, or another refusal", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks([]) });
    expect(await logout(scripted(log, [[0, null]]))).toEqual(NO_ANSWER);
    expect(await logout(scripted(log, [[401, { error: { code: "token_expired" } }], [0, null]]))).toEqual(NO_ANSWER);
    expect(await logout(scripted(log, [[401, { error: { code: "token_expired" } }], [200, { accountId: "a-1" }], [0, null]]))).toEqual(NO_ANSWER);
    expect(await logout(scripted(log, [[503, { error: { code: "not_configured" } }]]))).toEqual({ ok: false, status: 503, error: { code: "not_configured" } });
  });

  it("holds the lock as every holder does: with nothing waiting behind it, one that never answers is aborted at LOCK_HOLD_MAX_MS and reads as no answer", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const s = heldFetch(log, "A5");
    const out = logout(s.fetcher);
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MAX_MS - 1);
    expect(s.signal()?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await out).toEqual(NO_ANSWER);
    expect(log).toEqual(["lock mokawlon-refresh", "A5 sent", "A5 aborted", "unlock"]);
  });
});

// The bound gives the lock up only for a request that waits for it (W-1h). Until then every holder gave up at
// LOCK_HOLD_MS, and the W-1 round-5 review measured what that cost a single tab on a slow network: a refresh answered
// at twenty seconds ended the sign-in, a code check spent the code, an account step made the account and left the
// browser outside it. Now a holder gives up at LOCK_HOLD_MS only when another request waits, and alone at
// LOCK_HOLD_MAX_MS, since neither fetch nor the API gives up on its own.
describe("the lock's bound, for a request that waits behind the holder", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is fifteen seconds; a holder asks every second after that, and holds a minute at most", () => {
    expect([LOCK_HOLD_MS, LOCK_CHECK_MS, LOCK_HOLD_MAX_MS]).toEqual([15_000, 1_000, 60_000]);
  });

  it("a refresh nothing waits behind keeps the lock past it, and its answer at twenty seconds resumes the sign-in", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r.signal()?.aborted).toBe(false);
    r.answer(200, { accountId: "a-1" });
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh answered", "unlock"]);
  });

  it.each(["A2", "A3"] as const)("%s nothing waits behind keeps it too: its answer at twenty seconds is the sign-in", async (step) => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const s = heldFetch(log, step);
    const signIn = step === "A2" ? verifyCode("p", "1", s.fetcher) : register("t".repeat(40), "حساب", "customer", { terms: "terms-x", privacy: "privacy-x" }, s.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.signal()?.aborted).toBe(false);
    s.answer(200, step === "A2" ? { accountId: "a-2", isNew: false } : { accountId: "a-2" });
    expect(await signIn).toMatchObject({ ok: true });
  });

  it("past fifteen seconds, the holder gives the lock up within a second of another request starting to wait, which then goes", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", { locks: webLocks(log) });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS + 3000);
    expect(r.signal()?.aborted).toBe(false);
    const signIn = verifyCode("p", "1", noted(log, "A2", 200, { accountId: "a-2", isNew: false }));
    await vi.advanceTimersByTimeAsync(LOCK_CHECK_MS);
    expect(r.signal()?.aborted).toBe(true);
    expect(await resumed).toEqual(NO_ANSWER);
    expect(await signIn).toEqual({ ok: true, verified: { kind: "signed-in", accountId: "a-2" } });
    expect(log).toEqual(["lock mokawlon-refresh", "refresh sent", "refresh aborted", "unlock", "lock mokawlon-refresh", "A2 sent", "unlock"]);
  });

  it("a browser that cannot say who waits is read as one where somebody does: the holder gives up at fifteen seconds", async () => {
    for (const cannot of ["query rejects", "no query"] as const) {
      const log: string[] = [];
      const locks = webLocks(log);
      if (cannot === "query rejects") locks.query.mockRejectedValue(new Error("not here"));
      vi.stubGlobal("navigator", { locks: cannot === "no query" ? { request: locks.request } : locks });
      const r = heldFetch(log, "refresh");
      const resumed = refresh(r.fetcher);
      await settle();
      await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS - 1);
      expect(r.signal()?.aborted, cannot).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(r.signal()?.aborted, cannot).toBe(true);
      expect(await resumed, cannot).toEqual(NO_ANSWER);
    }
  });

  it("a request waiting for another of the page's locks is not one waiting for this one: the holder keeps it", async () => {
    const log: string[] = [];
    const locks = webLocks(log);
    locks.query.mockResolvedValue({ held: [{ name: REFRESH_LOCK, mode: "exclusive" }], pending: [{ name: "another-lock", mode: "exclusive" }] });
    vi.stubGlobal("navigator", { locks });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r.signal()?.aborted).toBe(false);
    r.answer(200, { accountId: "a-1" });
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
  });

  it("a browser without Web Locks: nothing can wait behind a request, so only the minute bounds it", async () => {
    const log: string[] = [];
    vi.stubGlobal("navigator", {});
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MAX_MS - 1);
    expect(r.signal()?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.signal()?.aborted).toBe(true);
    expect(await resumed).toEqual(NO_ANSWER);
  });

  it("a check answered after the request has its answer gives nothing up", async () => {
    const log: string[] = [];
    const locks = webLocks(log);
    let answerQuery!: (snapshot: { held: unknown[]; pending: { name: string }[] }) => void;
    locks.query.mockImplementation(() => new Promise((resolve) => (answerQuery = resolve)) as never);
    vi.stubGlobal("navigator", { locks });
    const r = heldFetch(log, "refresh");
    const resumed = refresh(r.fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(LOCK_HOLD_MS);
    expect(locks.query).toHaveBeenCalledTimes(1);
    r.answer(200, { accountId: "a-1" });
    expect(await resumed).toEqual({ ok: true, accountId: "a-1" });
    answerQuery({ held: [], pending: [{ name: REFRESH_LOCK }] });
    await settle();
    expect(r.signal()?.aborted).toBe(false);
  });
});
