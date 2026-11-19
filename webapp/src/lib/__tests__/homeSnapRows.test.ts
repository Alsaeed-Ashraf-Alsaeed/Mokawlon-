// منصة مقاولون — the landing page's strips on a phone scroll sideways, as the app's home strips do (property_strip.dart's
// ListView, sponsored_strip.dart's PageView; V7, 19 Nov 2026, the owner: «the looks the site should look as a modern site
// with animations»). Below sm the properties and the sponsored adverts are each one row that snaps card by card
// (globals.css `.snap-row`); from sm they are the grids they were. The contractors joined them once the card drew its stars
// under the name (rated_workers_carousel.dart's ListView). Held here: the rows' classes as the server draws them,
// the same cards in the same order behind the same links, every card a link (Tab walks the row), and the CSS that makes
// a row of the list only below sm, with nothing animated.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/data/siteStats", () => ({ stripStats: async () => ({ contractors: 1240, cities: 186 }) }));
vi.mock("@/lib/data/contractorCards", async () => {
  const { contractorCardFromCore } = await import("@/lib/models/contractorCard");
  const cards = ["مؤسسة ضحى القمة للمقاولات", "شركة البناء الحديث", "ورشة الإتقان للسباكة"].map((name, i) => contractorCardFromCore({
    id: `01890a5d-ac96-774b-bcce-b302099d000${i}`, slug: `c-${i}`, name, imageUrl: "", aboutMe: "", cityId: 1, regionId: 1, verified: i === 0,
    isAvailable: true, ratingCount: 4, ratingAvg: 4.5, overall: { count: 4, avg: 4.5 }, trades: [7], portfolioCount: i, responseMinutes: null,
    joinedAt: "2025-01-02",
  }, { trades: ["سباك"], city: "الرياض" }));
  return { directoryHasRatings: async () => false, listContractorCards: async () => ({ cards }) };
});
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
import { ContractorCard } from "@/components/ContractorCard";
import { contractorCardFromCore } from "@/lib/models/contractorCard";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
/** A contractor as core serves one: rated overall, in a city, with a long name. */
const contractor = (over: Partial<CoreCard> = {}): CoreCard => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "doha-alqimma-7h3k", name: "مؤسسة ضحى القمة للمقاولات العامة",
  imageUrl: "", aboutMe: "", cityId: 1, regionId: 1, verified: true, isAvailable: true, ratingCount: 4, ratingAvg: 4.5,
  overall: { count: 4, avg: 4.5 }, trades: [7, 9], portfolioCount: 3, responseMinutes: 42.5, joinedAt: "2025-01-02", ...over,
});
const contractorCard = (over: Partial<CoreCard> = {}) =>
  contractorCardFromCore(contractor(over), { trades: ["سباك", "كهربائي"], city: "الرياض" });
/** The element `open` begins, whole: its tag counted down to the close that matches it. */
function element(html: string, open: string): string {
  const start = html.indexOf(open);
  if (start === -1) return "";
  const tag = /^<(\w+)/.exec(open)?.[1] ?? "";
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return "";
}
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
  it("the properties, the sponsored adverts, then the contractors, each a snap row that is the old grid from sm", async () => {
    const rows = snapRows(renderToStaticMarkup(await Home()));
    expect(rows).toHaveLength(3);
    const [properties, ads, contractors] = rows;
    expect(properties.classes).toEqual(expect.arrayContaining(["snap-row", "grid", "sm:grid-cols-2", "lg:grid-cols-3"]));
    expect(ads.classes).toEqual(expect.arrayContaining(["snap-row", "grid", "sm:grid-cols-2", "lg:grid-cols-4"]));
    expect(contractors.classes).toEqual(expect.arrayContaining(["snap-row", "grid", "sm:grid-cols-2", "lg:grid-cols-3"]));
    // A column template written beside the row is a utility, and the utilities win over `.snap-row` (a component).
    for (const row of rows) expect(row.classes.filter((c) => /^grid-cols-/.test(c))).toEqual([]);
    // The advert row is the app's PageView: one advert to a screen, the next peeking; a contractor's card is as wide.
    expect(ads.attrs).toContain("--snap-item:88%");
    expect(contractors.attrs).toContain("--snap-item:88%");
  });

  it("the same cards, in the same order, behind the same links: every card a link, so Tab walks the row", async () => {
    const { FIXTURES, fixtureProperty } = await import("@/lib/__tests__/property-card-oracle");
    const { cardFromProperty } = await import("@/lib/models/propertyCard");
    const [properties, ads, contractors] = snapRows(renderToStaticMarkup(await Home()));
    const first = (li: string) => li.match(/<a [^>]*href="([^"]*)"/)?.[1];
    expect(properties.items.map(first)).toEqual(FIXTURES.slice(0, 6).map((f) => cardFromProperty(fixtureProperty(f)).href));
    expect(ads.items.map(first)).toEqual(["/ads/a0", "/ads/a1", "/ads/a2", "/ads/a3"]);
    expect(contractors.items.map(first)).toEqual(["/contractor/c-0", "/contractor/c-1", "/contractor/c-2"]);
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

describe("a contractor card in a snap row: the stars under the name, so the name keeps the column", () => {
  // At the card's end the stars left the name 69–92px in an 88% card at 390 and cut «مؤسسة ضحى…» (V8's measure, 19 Nov 2026).
  const render = (over: Partial<CoreCard> = {}) =>
    renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: contractorCard(over), index: 0 })));
  const column = (html: string) => element(html, '<div class="min-w-0 flex-1">');

  it("the overall's pill and its words sit in the name's column, under the name and the city, on one line", () => {
    const html = render();
    const col = column(html);
    expect(col).toContain("data-card-name");
    expect(col).toContain(">4.5 (4)<");
    expect(col).toContain(">التقييم العام<");
    expect(col.indexOf("مؤسسة ضحى القمة للمقاولات العامة")).toBeLessThan(col.indexOf(">4.5 (4)<"));
    expect(col.indexOf("الرياض")).toBeLessThan(col.indexOf(">4.5 (4)<"));
    // Nothing of the stars is left beside the column, in the avatar's row.
    expect(html.split(">4.5 (4)<")).toHaveLength(2);
    const [, wrap] = /<span class="([^"]*)" role="img" aria-label="التقييم العام 4.5 من 5، 4 تقييمات"/.exec(col) ?? [];
    expect(wrap?.split(" ")).toEqual(expect.arrayContaining(["flex", "items-center", "w-fit"]));
    expect(wrap?.split(" ")).not.toContain("flex-col");
  });

  it("the project rating's pill and words where no overall is served, and «جديد» before the first rating, in the same place", () => {
    const { overall: _o, ...older } = contractor();
    const project = renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, {
      worker: contractorCardFromCore(older as CoreCard, { trades: [], city: "الرياض" }), index: 0,
    })));
    expect(column(project)).toContain(">تقييم المشاريع<");
    const fresh = render({ overall: { count: 0, avg: null } });
    const col = column(fresh);
    const [, chip] = /<span class="([^"]*)">جديد<\/span>/.exec(col) ?? [];
    // A span among the column's blocks: inline-block, or its margin above does nothing.
    expect(chip?.split(" ")).toEqual(expect.arrayContaining(["inline-block", "mt-2", "w-fit"]));
    expect(col.indexOf("الرياض")).toBeLessThan(col.indexOf(">جديد<"));
  });
});
