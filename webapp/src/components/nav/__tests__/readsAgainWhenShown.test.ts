// منصة مقاولون — a page reads again when it is shown again (ReadsAgainWhenShown.tsx, the site's half of the app's mixin,
// mobile-app/lib/ui/widgets/reads_again_when_shown.dart): the tab back in view, a back-forward restore, a return inside the site;
// never while hidden, never on a fresh visit, one read for a return heard twice.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));

/** A document or a window: an event target whose visibility the test sets. */
function target(visible: DocumentVisibilityState = "visible") {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  return {
    visibilityState: visible,
    addEventListener(type: string, l: (e: Event) => void) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(l); },
    removeEventListener(type: string, l: (e: Event) => void) { listeners.get(type)?.delete(l); },
    fire(type: string, extra: Record<string, unknown> = {}) { for (const l of [...(listeners.get(type) ?? [])]) l({ type, ...extra } as unknown as Event); },
    count: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

describe("watchShown: read again each time the page is shown again", () => {
  it("the tab back in view reads; a tab hidden does not", async () => {
    const { watchShown } = await import("@/components/nav/ReadsAgainWhenShown");
    const doc = target("hidden"), win = target();
    let clock = 0;
    const reads: number[] = [];
    watchShown(() => reads.push(clock), doc, win, { now: () => clock });
    doc.fire("visibilitychange");
    expect(reads).toEqual([]);
    doc.visibilityState = "visible";
    clock = 10_000;
    doc.fire("visibilitychange");
    expect(reads).toEqual([10_000]);
  });

  it("a back-forward restore reads; an ordinary pageshow does not", async () => {
    const { watchShown } = await import("@/components/nav/ReadsAgainWhenShown");
    const doc = target(), win = target();
    let clock = 0;
    let reads = 0;
    watchShown(() => reads++, doc, win, { now: () => clock });
    win.fire("pageshow", { persisted: false });
    expect(reads).toBe(0);
    win.fire("pageshow", { persisted: true });
    expect(reads).toBe(1);
  });

  it("one return heard twice is one read; the next return, past the quiet time, reads again", async () => {
    const { watchShown, QUIET_MS } = await import("@/components/nav/ReadsAgainWhenShown");
    const doc = target(), win = target();
    let clock = 50_000;
    let reads = 0;
    watchShown(() => reads++, doc, win, { now: () => clock });
    doc.fire("visibilitychange");
    win.fire("pageshow", { persisted: true });
    expect(reads).toBe(1);
    clock += QUIET_MS - 1;
    doc.fire("visibilitychange");
    expect(reads).toBe(1);
    clock += 1;
    doc.fire("visibilitychange");
    expect(reads).toBe(2);
  });

  it("the stop takes every listener away", async () => {
    const { watchShown } = await import("@/components/nav/ReadsAgainWhenShown");
    const doc = target(), win = target();
    let reads = 0;
    const stop = watchShown(() => reads++, doc, win);
    expect(doc.count() + win.count()).toBe(2);
    stop();
    expect(doc.count() + win.count()).toBe(0);
    doc.fire("visibilitychange");
    win.fire("pageshow", { persisted: true });
    expect(reads).toBe(0);
  });
});

describe("restoredFromCache: a return inside the site, never a fresh visit", () => {
  it("the same bfcacheId again on a path is a restore; a new one is a fresh visit; none is never a restore", async () => {
    const { restoredFromCache } = await import("@/components/nav/ReadsAgainWhenShown");
    const memory = new Map<string, string>();
    expect(restoredFromCache("/me/chats", "_b_1_", memory)).toBe(false);
    expect(restoredFromCache("/me/chats", "_b_1_", memory)).toBe(true);
    // A fresh push mints a new id: read on the server, not read twice.
    expect(restoredFromCache("/me/chats", "_b_2_", memory)).toBe(false);
    // Another path keeps its own.
    expect(restoredFromCache("/me/chats/x", "_b_2_", memory)).toBe(false);
    expect(restoredFromCache("/me/chats", "_b_2_", memory)).toBe(true);
    expect(restoredFromCache("/me/chats", undefined, memory)).toBe(false);
    expect(restoredFromCache("/me/chats", "", memory)).toBe(false);
  });

  it("the component reads through router.refresh, and the hook calls the latest read", () => {
    const src = readFileSync(join(__dirname, "..", "ReadsAgainWhenShown.tsx"), "utf8");
    expect(src.split("\n")[3]).toBe('"use client";');
    expect(src).toContain("useReadsAgainWhenShown(() => router.refresh());");
    expect(src).toContain("const read = unlessOffline(() => latest.current());\n    const mine = shownAgain(path, bfcacheId);\n    if (mine.returned) read();");
    expect(src).toContain("const stop = watchShown(read, document, window);");
    expect(src).toMatch(/return \(\) => \{\s*stop\(\);\s*mine\.gone\(\);\s*\};/);
  });
});

describe("unlessOffline: no read again while the browser says it is offline (worker V13, 19 Nov 2026)", () => {
  it("offline holds the read; online, and a browser that does not say, read; each read asks again", async () => {
    const { unlessOffline } = await import("../ReadsAgainWhenShown");
    let onLine: boolean | undefined = false;
    const reads: number[] = [];
    const read = unlessOffline(() => reads.push(1), () => ({ onLine }));
    read();
    expect(reads).toHaveLength(0);
    onLine = true;
    read();
    expect(reads).toHaveLength(1);
    onLine = undefined;
    read();
    expect(reads).toHaveLength(2);
    onLine = false;
    read();
    expect(reads).toHaveLength(2);
    // No navigator at all (the server, a test): reads.
    unlessOffline(() => reads.push(1), () => undefined)();
    expect(reads).toHaveLength(3);
  });

  it("by default it asks the browser's own navigator at each read", async () => {
    const { unlessOffline } = await import("../ReadsAgainWhenShown");
    const reads: number[] = [];
    const read = unlessOffline(() => reads.push(1));
    vi.stubGlobal("navigator", { onLine: false });
    read();
    expect(reads).toHaveLength(0);
    vi.stubGlobal("navigator", { onLine: true });
    read();
    expect(reads).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
