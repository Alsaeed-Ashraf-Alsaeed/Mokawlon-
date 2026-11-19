// منصة مقاولون — the landing page in its 2026 look (19 Nov 2026; the owner: «the looks the site should look as a
// modern site with animations», and properties are the lead product). What the redesign may not change is held here on
// the page as the server draws it: the same reads, every link, the figures with their labels and their conditions, the
// board first and largest among the pillars, and the trades strip drawn from the data the page already has.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const data = vi.hoisted(() => ({
  stats: { contractors: 1240, cities: 186 } as { contractors: number; cities: number } | null,
  goods: 320 as number | null,
  reads: [] as string[],
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/data/siteStats", () => ({ stripStats: async () => (data.reads.push("stripStats"), data.stats) }));
vi.mock("@/lib/data/contractorCards", () => ({
  directoryHasRatings: async () => (data.reads.push("directoryHasRatings"), false),
  listContractorCards: async (o: unknown) => (data.reads.push(`listContractorCards ${JSON.stringify(o)}`), { cards: [] }),
}));
vi.mock("@/lib/data/listingSurfaces", () => ({ marketplaceListingCount: async () => (data.reads.push("marketplaceListingCount"), data.goods) }));
vi.mock("@/lib/data/adSurfaces", () => ({ adStripCards: async (n: number) => (data.reads.push(`adStripCards ${n}`), []) }));
vi.mock("@/lib/data/propertyCards", () => ({ livePropertyCards: async (n: number) => (data.reads.push(`livePropertyCards ${n}`), []) }));

import Home from "@/app/page";
import { TOP_TRADES } from "@/lib/generated/services";

const draw = async () => {
  data.reads = [];
  return renderToStaticMarkup(await Home());
};
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const bento = (html: string) => html.slice(html.indexOf('<ul class="reveal-stagger grid auto-rows'), html.indexOf("</ul></div></section>", html.indexOf('<ul class="reveal-stagger grid auto-rows')));

describe("the landing page keeps what it said and read", () => {
  it("the same six reads with the same limits", async () => {
    await draw();
    expect(data.reads.sort()).toEqual([
      "adStripCards 4", "directoryHasRatings", 'listContractorCards {"limit":6}', "livePropertyCards 6", "marketplaceListingCount", "stripStats",
    ]);
  });

  it("every link it had, and the headline word for word", async () => {
    const html = await draw();
    for (const href of [
      "/me/properties/new", "/properties", "/properties?offer=sale", "/properties?offer=rent", "/properties?offer=wanted",
      "/support", "/trades", "/marketplace", "/request-quote", `/trades/${encodeURIComponent(TOP_TRADES[0])}`,
    ]) expect(html, href).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    expect(html).toContain(`href="/properties?type=`);
    expect(html).toContain(`href="/contractors/`);
    expect(text(html)).toContain("اعرض عقارك، واعثر على عقارك القادم");
    expect(text(html)).toContain("مجاناً · بدون عمولة · يُراجَع الإعلان خلال 24 ساعة".split(" · ")[2]);
  });
});

describe("the pillars: the board first and largest, the figures in their tiles", () => {
  it("the first tile is the board, two columns by two rows; then its map, the contractors, quotes, the market, ideas", async () => {
    const html = bento(await draw());
    // The first item of the grid, before any other: the board's tile, spanning two by two.
    expect(html).toMatch(/^<ul class="reveal-stagger grid[^"]*"><li class="sm:col-span-2 lg:row-span-2">/);
    const doors = [...new Set([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !h.includes("?offer=")))];
    expect(doors).toEqual(["/properties", "/properties/map", "/contractors", "/request-quote", "/marketplace", "/ideas"]);
  });

  it("each figure is drawn true on the server, beside its label, in its own tile", async () => {
    const html = bento(await draw());
    const tile = (href: string) => html.slice(html.indexOf(`href="${href}"`), html.indexOf("</li>", html.indexOf(`href="${href}"`)));
    expect(text(tile("/contractors"))).toMatch(/1,240\+ ?مقاول مسجّل/);
    expect(text(tile("/marketplace"))).toMatch(/320\+ ?عرض في سوق المواد/);
    expect(text(tile("/properties/map"))).toMatch(/186\+ ?منطقة ومدينة/);
  });

  it("with no figures the tiles stay doors and say no number", async () => {
    data.stats = null;
    data.goods = null;
    const html = bento(await draw());
    data.stats = { contractors: 1240, cities: 186 };
    data.goods = 320;
    for (const label of ["مقاول مسجّل", "عرض في سوق المواد", "منطقة ومدينة"]) expect(html).not.toContain(label);
    for (const href of ["/contractors", "/marketplace", "/properties/map"]) expect(html).toContain(`href="${href}"`);
  });
});

describe("the trades drift past, from the data the page has", () => {
  it("two strips: the featured trades in order, then others; each item once for a reader, its copy inert", async () => {
    const html = await draw();
    const strips = html.split('<div role="region" aria-label="التخصصات"').slice(1);
    expect(strips).toHaveLength(2);
    const live = (s: string) => s.slice(0, s.indexOf("data-copy"));
    const names = (s: string) => [...live(s).matchAll(/href="\/trades\/([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));
    expect(names(strips[0])).toEqual([...TOP_TRADES]);
    expect(names(strips[1]).length).toBeGreaterThanOrEqual(TOP_TRADES.length);
    expect(names(strips[1]).filter((n) => (TOP_TRADES as readonly string[]).includes(n))).toEqual([]);
    expect(strips[1]).toContain('data-reverse=""');
    expect(strips[0]).toMatch(/aria-hidden="true" inert="" data-copy=""/);
  });
});
