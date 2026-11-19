// منصة مقاولون — the pages of area V that the app reads again when they are shown (root AGENTS.md: «every push FCM
// notification should refresh its relevant page», «update any page you navigate to it»; the owner, 12 Nov 2026). Each
// app page below mixes in ReadsAgainWhenShown; the site's twin mounts D's <ReadsAgainWhenShown /> inside its top
// element, so coming back to the tab reads it again: a fresh server read on a dynamic page, the cache's newest render
// on an ISR one (the home and /ideas every hour, an advert every 15 minutes).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const PAGES: [dart: string, site: string, top: string][] = [
  ["mobile-app/lib/ui/widgets/home/home_feed.dart", "webapp/src/app/page.tsx", "    <main>\n"],
  ["mobile-app/lib/ui/pages/idea_gallery_page.dart", "webapp/src/app/ideas/page.tsx", "    <main>\n"],
  ["mobile-app/lib/ui/pages/ideabooks_page.dart", "webapp/src/app/me/ideabooks/page.tsx", "    <MeShell "],
  ["mobile-app/lib/ui/pages/ideabook_page.dart", "webapp/src/app/me/ideabooks/[id]/page.tsx", "    <MeShell "],
  ["mobile-app/lib/ui/pages/sponsored_ad_page.dart", "webapp/src/app/ads/[id]/page.tsx", "    <main>\n"],
  ["mobile-app/lib/ui/pages/my_complaint_case_page.dart", "webapp/src/app/me/complaints/[id]/page.tsx", "    <MeShell "],
];

describe("a page the app reads again when shown reads again on the site", () => {
  it.each(PAGES)("%s → %s", (dart, site, top) => {
    expect(read(dart), dart).toMatch(/with\s+ReadsAgainWhenShown|ReadsAgainWhenShown</);
    const src = read(site);
    expect(src).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    // Mounted once, as the first thing inside the page's top element: every state the page draws carries it.
    const at = src.indexOf(top);
    expect(at, top).toBeGreaterThan(-1);
    const opened = src.indexOf(">\n", at) + 2;
    const next = src.slice(opened).replace(/^\s*\{\/\*[\s\S]*?\*\/\}\n/, "");
    expect(next.trimStart().startsWith("<ReadsAgainWhenShown />"), site).toBe(true);
    expect(src.split("<ReadsAgainWhenShown />").length - 1).toBe(1);
  });
});
