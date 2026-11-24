// منصة مقاولون — the project card's save button (the site half of the app's 2a7b8054: «the age and the save button at
// its end»): the app's SaveRequestButton's words, and ONE read of the visitor's saved projects for a whole board.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const api = vi.hoisted(() => ({ reads: 0, ids: ["p1", "p3"] as string[] }));
vi.mock("@/lib/api/saved", () => ({
  savedIds: vi.fn(async () => {
    api.reads += 1;
    return { ok: true, data: { ids: api.ids } };
  }),
  saveItem: vi.fn(async () => ({ ok: true, data: {} })),
  unsaveItem: vi.fn(async () => ({ ok: true, data: {} })),
}));

import { CardSaveButton, GuestBookmark, SAVED_SAID, SAVED_SAID_MS, SAVE_TIP, savedProjects, sayToggled } from "@/components/requests/CardSaveButton";
import { SIGN_IN_TO_USE_ACCOUNT } from "@/components/save/signInToUse";
import { toasts } from "@/components/ui/toastStore";

const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/request/save_request_button.dart"), "utf8");

afterEach(() => {
  savedProjects.reset();
  api.reads = 0;
});

describe("the card's save button", () => {
  it("says what the app's says: its tooltips and its confirmation, word for word, with a bookmark", () => {
    expect(dart).toContain(`tooltip: saved ? '${SAVE_TIP.on}' : '${SAVE_TIP.off}',`);
    expect(dart).toContain(`? '${SAVED_SAID.on}'`);
    expect(dart).toContain(`: '${SAVED_SAID.off}',`);
    expect(dart).toContain("saved ? Icons.bookmark : Icons.bookmark_border");
  });

  it("its word is the site's toast for the app's two seconds, only after a toggle that was taken; no bubble of its own", () => {
    const said: unknown[][] = [];
    sayToggled(true, (...a) => said.push(a));
    sayToggled(false, (...a) => said.push(a));
    expect(said).toEqual([
      [SAVED_SAID.on, { tone: "success", duration: 2000 }],
      [SAVED_SAID.off, { tone: "info", duration: 2000 }],
    ]);
    expect(SAVED_SAID_MS).toBe(2000);
    expect(dart).toContain("duration: const Duration(seconds: 2),");
    const src = readFileSync(join(__dirname, "..", "..", "components/requests/CardSaveButton.tsx"), "utf8");
    expect(src).toContain('import { toast, type ToastOptions } from "@/components/ui/toastStore";');
    expect(src).toMatch(/if \(!taken\) savedProjects\.set\(projectId, !on\);\s+else sayToggled\(on\);/);
    expect(src).not.toMatch(/setSaid|role="status"|aria-live/);
  });

  it("a whole board reads the saved list ONCE, however many cards ask", async () => {
    const offs = Array.from({ length: 12 }, () => savedProjects.subscribe(() => {}));
    await vi.waitFor(() => expect(savedProjects.snapshot()).not.toBeNull());
    expect(api.reads).toBe(1);
    expect([...(savedProjects.snapshot() ?? [])]).toEqual(["p1", "p3"]);
    // A card subscribing after the read asks nothing more.
    savedProjects.subscribe(() => {});
    expect(api.reads).toBe(1);
    offs.forEach((off) => off());
  });

  it("reads the copy again when the page is shown again — the tab back in view, a back-forward restore — once per return", async () => {
    const target = () => {
      const heard = new Map<string, Set<(e: Event) => void>>();
      return {
        visibilityState: "visible" as DocumentVisibilityState,
        addEventListener: (t: string, l: (e: Event) => void) => void (heard.get(t) ?? heard.set(t, new Set()).get(t)!).add(l),
        removeEventListener: (t: string, l: (e: Event) => void) => void heard.get(t)?.delete(l),
        fire: (t: string, e: object = {}) => heard.get(t)?.forEach((l) => l(e as Event)),
        count: () => [...heard.values()].reduce((n, set) => n + set.size, 0),
      };
    };
    const doc = target();
    const win = target();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", win);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const offs = [savedProjects.subscribe(() => {}), savedProjects.subscribe(() => {})];
      await vi.waitFor(() => expect(savedProjects.snapshot()).not.toBeNull());
      expect(api.reads).toBe(1);
      // One watch for the page, however many cards.
      expect(doc.count() + win.count()).toBe(2);
      vi.setSystemTime(Date.now() + 5_000);
      doc.fire("visibilitychange");
      await vi.waitFor(() => expect(api.reads).toBe(2));
      // The read has come back (a read still out is never asked twice).
      await new Promise((r) => setTimeout(r, 0));
      // The same return heard twice is one read.
      win.fire("pageshow", { persisted: true });
      expect(api.reads).toBe(2);
      vi.setSystemTime(Date.now() + 5_000);
      win.fire("pageshow", { persisted: true });
      await vi.waitFor(() => expect(api.reads).toBe(3));
      // A tab hidden, or an ordinary page show, reads nothing.
      vi.setSystemTime(Date.now() + 5_000);
      doc.visibilityState = "hidden";
      doc.fire("visibilitychange");
      win.fire("pageshow", { persisted: false });
      expect(api.reads).toBe(3);
      offs.forEach((off) => off());
      savedProjects.reset();
      expect(doc.count() + win.count()).toBe(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("the visitor's own toggle is kept in the page's copy at once, so every card of the project agrees", async () => {
    savedProjects.subscribe(() => {});
    await vi.waitFor(() => expect(savedProjects.snapshot()).not.toBeNull());
    savedProjects.set("p2", true);
    expect(savedProjects.snapshot()?.has("p2")).toBe(true);
    savedProjects.set("p1", false);
    expect(savedProjects.snapshot()?.has("p1")).toBe(false);
    expect(api.reads).toBe(1);
  });

  it("draws nothing on a build that is not the new backend's, signed in or not, and reads nothing", () => {
    expect(renderToStaticMarkup(createElement(CardSaveButton, { projectId: "p1" }))).toBe("");
    expect(api.reads).toBe(0);
  });

  it("a guest sees the bookmark drawn as not saved, and a tap saves nothing and says why: the app's door asks `signedInOrToast` first", () => {
    expect(dart).toContain("// A guest saves nothing: the heart stays, drawn as not saved, and the tap says why (the owner, 24 Nov 2026).");
    expect(dart).toContain("final String? owner = signedInOrToast(context);\n            if (owner == null) return;");
    expect(dart).toContain("final bool nowSaved = await SavedRequests.instance.toggle(\n              id,\n              ownerPhone: owner,");
    expect(dart).not.toContain("isGuestUser");
    const html = renderToStaticMarkup(createElement(GuestBookmark, {}));
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain(`aria-label="${SAVE_TIP.off}"`);
    expect(html).toContain('data-save=""');
    expect(html).toContain('fill="none"');
    const src = readFileSync(join(__dirname, "..", "..", "components/requests/CardSaveButton.tsx"), "utf8");
    // Nothing on a Firebase build, nor on one's own project where the board knows it is (ownCard.ts; the app's `viewerOwnsRequest`), nor drawn
    // while the board has asked and not been answered (`own` is then «waiting»), nor in the server's HTML or before hydration says who is looking.
    expect(src).toContain('if (builtSignIn !== "api" || own === true) return null;');
    expect(src).toContain("return hydrated && own === false ? <GuestBookmark /> : null;");
    expect(src).toContain("if (ids === null || own !== false) return null;");
    for (const gone of ["guestProjects", "GUEST_SAVED_KEY", "readGuestSaved", "writeGuestSaved", "handGuest", "browserStorage", "localStorage"]) {
      expect(src, gone).not.toContain(gone);
    }
  });

  it("a guest's tap says the sentence and sends nothing, reads nothing and writes nothing", async () => {
    const said: string[] = [];
    const { Bookmark } = await import("@/components/requests/CardSaveButton");
    const el = GuestBookmark({ say: () => said.push("said") }) as unknown as { type: unknown; props: { saved: boolean; busy: boolean; onPress: (e?: unknown) => void } };
    expect(el.type).toBe(Bookmark);
    expect([el.props.saved, el.props.busy]).toEqual([false, false]);
    el.props.onPress({ type: "click" });
    expect(said, "pressed with the click event a browser hands it").toEqual(["said"]);
    const before = toasts.snapshot().length;
    (GuestBookmark({}) as unknown as { props: { onPress: (e?: unknown) => void } }).props.onPress({ type: "click" });
    const now = toasts.snapshot();
    expect(now.length).toBe(before + 1);
    expect(now[now.length - 1]).toMatchObject({ message: SIGN_IN_TO_USE_ACCOUNT, tone: "error", duration: 4000 });
    const { saveItem, unsaveItem } = await import("@/lib/api/saved");
    expect([saveItem, unsaveItem].map((f) => (f as unknown as { mock: { calls: unknown[] } }).mock.calls.length)).toEqual([0, 0]);
    expect(api.reads).toBe(0);
  });
});
