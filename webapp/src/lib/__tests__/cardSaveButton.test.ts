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

import { CardSaveButton, SAVED_SAID, SAVED_SAID_MS, SAVE_TIP, savedProjects, sayToggled } from "@/components/requests/CardSaveButton";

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
    expect(src).toMatch(/if \(!taken\) store\.set\(projectId, !on\);\s+else sayToggled\(on\);/);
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

  it("the visitor's own toggle is kept in the page's copy at once, so every card of the project agrees", async () => {
    savedProjects.subscribe(() => {});
    await vi.waitFor(() => expect(savedProjects.snapshot()).not.toBeNull());
    savedProjects.set("p2", true);
    expect(savedProjects.snapshot()?.has("p2")).toBe(true);
    savedProjects.set("p1", false);
    expect(savedProjects.snapshot()?.has("p1")).toBe(false);
    expect(api.reads).toBe(1);
  });

  it("draws nothing on a build that is not the new backend's, signed in or not, and reads nothing (a guest's, in the new backend's build: guestSaved.test.ts)", () => {
    expect(renderToStaticMarkup(createElement(CardSaveButton, { projectId: "p1" }))).toBe("");
    expect(api.reads).toBe(0);
  });
});
