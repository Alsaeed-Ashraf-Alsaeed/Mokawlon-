// منصة مقاولون — /login's automatic resume on the new backend, bounded (the W-1 round-2 review's Y1 and Y2): at most
// once a minute in a tab, whatever the destination, and the form after a few seconds whatever the refresh is doing,
// a late success still sending the person back and the request never cancelled by the resume (what does give it up,
// a code asked for and its own bound, is apiAuth.test.ts's).
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { RESUME_EVERY_MS, RESUME_MARK, RESUME_WAIT_MS, claimAutomaticResume, resumeSignIn, tabStorage } from "../auth/resume";

/** A tab's sessionStorage: a map, or one that refuses to read or to write. */
function marks(init: Record<string, string> = {}, refuse?: "read" | "write") {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => {
      if (refuse === "read") throw new Error("SecurityError");
      return m.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (refuse === "write") throw new Error("QuotaExceededError");
      m.set(k, v);
    },
  };
}

const T = 1_800_000_000_000;

describe("claimAutomaticResume: once a minute in a tab", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a tab that has not resumed may, and notes when", () => {
    const s = marks();
    expect(claimAutomaticResume(s, T)).toBe(true);
    expect(s.m.get(RESUME_MARK)).toBe(String(T));
  });

  it("not again within the minute, whatever the destination; the mark stays the first one's", () => {
    const s = marks();
    expect(claimAutomaticResume(s, T)).toBe(true);
    for (const later of [T, T + 1, T + 10_000, T + RESUME_EVERY_MS - 1]) {
      expect(claimAutomaticResume(s, later), `${later - T} ms after`).toBe(false);
    }
    expect(s.m.get(RESUME_MARK)).toBe(String(T));
  });

  it("again once the minute has passed", () => {
    const s = marks({ [RESUME_MARK]: String(T) });
    expect(claimAutomaticResume(s, T + RESUME_EVERY_MS)).toBe(true);
    expect(s.m.get(RESUME_MARK)).toBe(String(T + RESUME_EVERY_MS));
  });

  it("a clock set back does not unbind it: a mark less than a minute ahead is a resume a moment ago", () => {
    expect(claimAutomaticResume(marks({ [RESUME_MARK]: String(T + 30_000) }), T)).toBe(false);
    expect(claimAutomaticResume(marks({ [RESUME_MARK]: String(T + RESUME_EVERY_MS) }), T)).toBe(true);
  });

  it("a mark that is not a time is no mark", () => {
    for (const v of ["", "soon", "NaN", "Infinity", "-5", "0"]) expect(claimAutomaticResume(marks({ [RESUME_MARK]: v }), T), v).toBe(true);
  });

  it("no storage, or one that refuses to read or to write: no automatic resume, so the form, which always works", () => {
    expect(claimAutomaticResume(null, T)).toBe(false);
    expect(claimAutomaticResume(marks({}, "read"), T)).toBe(false);
    expect(claimAutomaticResume(marks({}, "write"), T)).toBe(false);
  });

  it("tabStorage is the tab's sessionStorage; none where there is no window, or where reaching it throws", () => {
    expect(tabStorage()).toBeNull();
    const session = marks();
    vi.stubGlobal("window", { sessionStorage: session });
    expect(tabStorage()).toBe(session);
    vi.stubGlobal("window", Object.defineProperty({}, "sessionStorage", { get() { throw new Error("SecurityError"); } }));
    expect(tabStorage()).toBeNull();
  });
});

describe("resumeSignIn: the form after a few seconds, a late success still goes back", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A refresh that answers when the test says. */
  function held() {
    let answer!: (r: { ok: boolean }) => void;
    let fail!: (e: unknown) => void;
    const pending = new Promise<{ ok: boolean }>((res, rej) => {
      answer = res;
      fail = rej;
    });
    return { refresh: vi.fn(() => pending), answer, fail };
  }
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("a sign-in to resume, answered in time: back where it was going, and never the form", async () => {
    const r = held();
    const resumed = vi.fn(), form = vi.fn();
    resumeSignIn(r.refresh, resumed, form);
    r.answer({ ok: true });
    await settle();
    await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS * 3);
    expect(resumed).toHaveBeenCalledTimes(1);
    expect(form).not.toHaveBeenCalled();
  });

  it("a refusal, or a refresh that fails: the form at once, not after the wait, once, and never back", async () => {
    for (const end of ["refused", "failed"] as const) {
      const r = held();
      const resumed = vi.fn(), form = vi.fn();
      resumeSignIn(r.refresh, resumed, form);
      if (end === "refused") r.answer({ ok: false });
      else r.fail(new Error("the lock was refused"));
      await settle();
      expect(form, `${end}, before any wait`).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS * 3);
      expect(form, end).toHaveBeenCalledTimes(1);
      expect(resumed, end).not.toHaveBeenCalled();
    }
  });

  it("no answer: the form at RESUME_WAIT_MS and not before; a late success still sends the person back", async () => {
    const r = held();
    const resumed = vi.fn(), form = vi.fn();
    resumeSignIn(r.refresh, resumed, form);
    await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS - 1);
    expect(form).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(form).toHaveBeenCalledTimes(1);
    r.answer({ ok: true });
    await settle();
    expect(resumed).toHaveBeenCalledTimes(1);
    expect(form).toHaveBeenCalledTimes(1);
  });

  it("no answer, then a refusal: the form shown once, nothing more", async () => {
    const r = held();
    const resumed = vi.fn(), form = vi.fn();
    resumeSignIn(r.refresh, resumed, form);
    await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS);
    r.answer({ ok: false });
    await settle();
    expect(form).toHaveBeenCalledTimes(1);
    expect(resumed).not.toHaveBeenCalled();
  });

  it("stopped, the page left: nothing after it, a late success included, and the wait is cleared", async () => {
    const r = held();
    const resumed = vi.fn(), form = vi.fn();
    const stop = resumeSignIn(r.refresh, resumed, form);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(RESUME_WAIT_MS * 3);
    r.answer({ ok: true });
    await settle();
    expect(resumed).not.toHaveBeenCalled();
    expect(form).not.toHaveBeenCalled();
  });

  it("the request is asked once, and given nothing to cancel it with", () => {
    const r = held();
    resumeSignIn(r.refresh, () => {}, () => {});
    expect(r.refresh).toHaveBeenCalledTimes(1);
    expect(r.refresh).toHaveBeenCalledWith();
  });

  it("a few seconds, and a minute", () => {
    expect(RESUME_WAIT_MS).toBe(5_000);
    expect(RESUME_EVERY_MS).toBe(60_000);
  });
});
