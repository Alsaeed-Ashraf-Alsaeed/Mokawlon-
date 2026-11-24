// منصة مقاولون — area G's pages read again, quietly, when they are shown again: each one whose app page is
// ReadsAgainWhenShown mounts D's ReadsAgainWhenShown once, outside any branch, so every state of the page has it
// (the owner, 12 Nov 2026: «update any page you navigate to it»).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const SRC = join(__dirname, "..", "..");
const site = (path: string) => readFileSync(join(SRC, path), "utf8");

/** Each site page and the app pages it is, every one of them a ReadsAgainWhenShown. */
const PAGES: [site: string, app: string[]][] = [
  ["app/me/requests/page.tsx", ["my_requests_page"]],
  ["app/me/page.tsx", ["profile_page"]],
  ["app/me/saved/page.tsx", ["saved_page", "saved_contractors_page"]],
  ["app/me/saved-requests/page.tsx", ["saved_requests_page"]],
  ["app/requests/(board)/page.tsx", ["asked_services_page"]],
  ["app/me/goods/page.tsx", ["my_listings_page"]],
  ["app/me/ads/page.tsx", ["my_sponsored_ads_page"]],
];

describe("G's pages read again when shown, as the app's do", () => {
  for (const [page, app] of PAGES) {
    it(`${page} — the app's ${app.join(", ")}`, () => {
      for (const a of app) expect(dart(`ui/pages/${a}.dart`), a).toMatch(/with [^{]*ReadsAgainWhenShown<\w+/);
      const src = site(page);
      expect(src).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
      expect(src.match(/<ReadsAgainWhenShown \/>/g)).toHaveLength(1);
      // Last in the page's outer element, after every branch: drawn whatever the page shows (empty, a list, a page
      // of older ones).
      expect(src).toMatch(/<ReadsAgainWhenShown \/>\n\s*<\/(MeShell|main)>\n\s*\);\n\}?/);
    });
  }

  it("the board's copy of the visitor's own projects reads again by the same watch, never a listener of its own", () => {
    const doors = site("components/requests/BoardOwnDoors.tsx");
    expect(doors).toContain('import { watchShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(doors).toContain("unwatch = watchShown(() => void load(), document, window);");
    expect(doors).not.toContain("addEventListener(\"visibilitychange\"");
  });

  it("the cards' saved copy reads again by the same watch, never a listener of its own", () => {
    const card = site("components/requests/CardSaveButton.tsx");
    expect(card).toContain('import { watchShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(card).toContain("unwatch = watchShown(() => void load(), document, window);");
    expect(card).not.toContain("addEventListener(\"visibilitychange\"");
  });
});
