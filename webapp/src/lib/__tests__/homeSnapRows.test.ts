// منصة مقاولون — the landing page's strips on a phone scroll sideways, as the app's home strips do (property_strip.dart's
// ListView, sponsored_strip.dart's PageView; V7, 19 Nov 2026, the owner: «the looks the site should look as a modern site
// with animations»). Below sm the properties and the sponsored adverts are each one row that snaps card by card
// (globals.css `.snap-row`); from sm they are the grids they were. Held here: the rows' classes as the server draws them,
// the same cards in the same order behind the same links, every card a link (Tab walks the row), and the CSS that makes
// a row of the list only below sm, with nothing animated.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/data/siteStats", () => ({ stripStats: async () => ({ contractors: 1240, cities: 186 }) }));
vi.mock("@/lib/data/contractorCards", () => ({ directoryHasRatings: async () => false, listContractorCards: async () => ({ cards: [] }) }));
vi.mock("@/lib/data/listingSurfaces", () => ({ marketplaceListingCount: async () => 320 }));
vi.mock("@/lib/data/adSurfaces", () => ({
  adStripCards: async (n: number) => Array.from({ length: n }, (_, i) => ({
    href: `/ads/a${i}`, title: `عرض رقم ${i}`, coverImage: "", publisher: "مؤسسة البناء الحديث", kindLabel: "خدمات",
    postedAt: new Date("2026-11-18T09:00:00Z"), price: null, place: "الرياض", trades: ["واجهات"],
  })),
}));
vi.mock("@/lib/data/propertyCards", async () => {
  const { FIXTURES, fixtureProperty } = await import("@/lib/__tests__/property-card-oracle");
  const { cardFromProperty } = await import("@/lib/models/propertyCard");
  return { livePropertyCards: async (n: number) => FIXTURES.slice(0, n).map((f) => cardFromProperty(fixtureProperty(f))) };
});

import Home from "@/app/page";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
/** Each list the page draws as a snap row: its opening tag and the list items inside it, in order. */
function snapRows(html: string) {
  return [...html.matchAll(/<ul class="([^"]*\bsnap-row\b[^"]*)"([^>]*)>/g)].map((m) => {
    const start = (m.index ?? 0) + m[0].length;
    let depth = 1, at = start;
    while (depth > 0) {
      const open = html.indexOf("<ul", at), close = html.indexOf("</ul>", at);
      if (open !== -1 && open < close) { depth++; at = open + 3; } else { depth--; at = close + 5; }
    }
    const body = html.slice(start, at - 5);
    // The row's own items: <li> at depth 0 inside the row (a card's inner lists stay inside its item).
    const items: string[] = [];
    let d = 0, from = -1;
    for (const t of body.matchAll(/<li\b|<\/li>/g)) {
      if (t[0] === "<li") { if (d === 0) from = t.index ?? 0; d++; } else { d--; if (d === 0) items.push(body.slice(from, (t.index ?? 0) + 5)); }
    }
    return { classes: m[1].split(/\s+/), attrs: m[2], items };
  });
}
/** The body of the first `{ … }` that opens at `from`, braces matched. */
function block(text: string, from: number): string {
  const open = text.indexOf("{", from);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error("unclosed block");
}

describe("the strips on a phone", () => {
  it("the properties, then the sponsored adverts, each a snap row that is the old grid from sm", async () => {
    const rows = snapRows(renderToStaticMarkup(await Home()));
    expect(rows).toHaveLength(2);
    const [properties, ads] = rows;
    expect(properties.classes).toEqual(expect.arrayContaining(["snap-row", "grid", "sm:grid-cols-2", "lg:grid-cols-3"]));
    expect(ads.classes).toEqual(expect.arrayContaining(["snap-row", "grid", "sm:grid-cols-2", "lg:grid-cols-4"]));
    // A column template written beside the row is a utility, and the utilities win over `.snap-row` (a component).
    for (const row of rows) expect(row.classes.filter((c) => /^grid-cols-/.test(c))).toEqual([]);
    // The advert row is the app's PageView: one advert to a screen, the next peeking.
    expect(ads.attrs).toContain("--snap-item:88%");
  });

  it("the same cards, in the same order, behind the same links: every card a link, so Tab walks the row", async () => {
    const { FIXTURES, fixtureProperty } = await import("@/lib/__tests__/property-card-oracle");
    const { cardFromProperty } = await import("@/lib/models/propertyCard");
    const [properties, ads] = snapRows(renderToStaticMarkup(await Home()));
    const first = (li: string) => li.match(/<a [^>]*href="([^"]*)"/)?.[1];
    expect(properties.items.map(first)).toEqual(FIXTURES.slice(0, 6).map((f) => cardFromProperty(fixtureProperty(f)).href));
    expect(ads.items.map(first)).toEqual(["/ads/a0", "/ads/a1", "/ads/a2", "/ads/a3"]);
  });
});

describe("the snap row in globals.css", () => {
  const at = css.indexOf("@media (width < 40rem) {\n    .snap-row {");
  const media = at === -1 ? "" : block(css, at);
  const row = media === "" ? "" : block(media, media.indexOf(".snap-row {"));
  const child = media === "" ? "" : block(media, media.indexOf(".snap-row > * {"));

  it("is a row only below sm: every .snap-row rule sits in that one query", () => {
    expect(at).toBeGreaterThan(-1);
    const everywhere = [...css.matchAll(/\.snap-row\b/g)].length;
    const inside = [...media.matchAll(/\.snap-row\b/g)].length;
    expect(inside).toBe(everywhere);
  });

  it("one row of cards that snaps card by card, run to the screen's edges with the gutter kept", () => {
    expect(row).toMatch(/grid-auto-flow: column;/);
    expect(row).toMatch(/grid-auto-columns: var\(--snap-item, 80%\);/);
    expect(row).toMatch(/overflow-x: auto;/);
    expect(row).toMatch(/scroll-snap-type: x mandatory;/);
    // The gutter is Container's px-5 below sm: the row runs under it and snaps to it.
    expect(row).toMatch(/margin-inline: -1\.25rem;/);
    expect(row).toMatch(/scroll-padding-inline: 1\.25rem;/);
    expect(child).toMatch(/scroll-snap-align: start;/);
  });

  it("moves only when the reader scrolls it: no smooth scroll, no animation, no transition", () => {
    // `overscroll-behavior-x` (the row keeps its scroll from the page's) is not `scroll-behavior`.
    expect(media).not.toMatch(/(?<![\w-])scroll-behavior|(?<![\w-])animation|(?<![\w-])transition/);
  });
});
