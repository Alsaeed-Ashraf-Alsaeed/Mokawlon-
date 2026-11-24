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
import { PROPERTY_GROUPS } from "@/lib/generated/propertySchema";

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
    expect(html).toMatch(/^<ul class="reveal-stagger grid[^"]*"><li class="col-span-2 lg:row-span-2">/);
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

// The phone home's length (V11, 19 Nov: 11,528px at 390, now 10,457; 1440 unchanged at 9,916, harness sV9-public `home`): the
// three blocks no app strip governs — the bento, the type tiles, the steps — fold on a phone, and keep their wide look from sm/md.
describe("on a phone the home folds: the bento two columns, the types three to a row, each step a row", () => {
  type Tag = { tag: string; cls: string[]; open: number };
  /** Every opening tag of `html` with its classes, in order. */
  const tags = (html: string): Tag[] =>
    [...html.matchAll(/<([a-z][\w-]*)([^>]*)>/g)].map((m) => ({ tag: m[1], cls: (/ class="([^"]*)"/.exec(m[2])?.[1] ?? "").split(" ").filter(Boolean), open: m.index ?? 0 }));
  /** The items directly inside the list that opens at `at` (React's markup is well formed). */
  function items(html: string, at: number): string[] {
    const out: string[] = [];
    let depth = 0, from = -1;
    for (const m of html.slice(at).matchAll(/<(\/?)(ul|ol|li)\b[^>]*>/g)) {
      const close = m[1] === "/", tag = m[2];
      if (!close && tag === "li" && depth === 1) from = at + (m.index ?? 0);
      if (close && tag === "li" && depth === 1 && from >= 0) out.push(html.slice(from, at + (m.index ?? 0)));
      depth += close ? -(tag === "li" ? 0 : 1) : tag === "li" ? 0 : 1;
      if (depth === 0) break;
    }
    return out;
  }
  const classes = (fragment: string) => (/ class="([^"]*)"/.exec(fragment)?.[1] ?? "").split(" ");

  it("the bento is two columns from the phone up; the board and the map span both, the four doors one each, as before from sm", async () => {
    const html = await draw();
    const at = html.indexOf('<ul class="reveal-stagger grid auto-rows');
    const ul = classes(html.slice(at));
    expect(ul).toEqual(expect.arrayContaining(["grid-cols-2", "gap-3", "sm:gap-4", "lg:grid-cols-4", "sm:auto-rows-[minmax(11.5rem,auto)]"]));
    expect(ul).not.toContain("grid-cols-1");
    const tiles = items(html, at);
    expect(tiles).toHaveLength(6);
    expect(tiles.map((li) => classes(li).filter((c) => /col-span|row-span/.test(c)).join(" "))).toEqual([
      "col-span-2 lg:row-span-2", "col-span-2", "", "", "sm:col-span-2", "sm:col-span-2",
    ]);
  });

  it("on a phone each tile says less: the board's first four icons (one row), no second line under the contractors or the request", async () => {
    const html = await draw();
    const tiles = items(html, html.indexOf('<ul class="reveal-stagger grid auto-rows'));
    const icons = items(tiles[0], tiles[0].indexOf('<ul aria-hidden="true"'));
    expect(icons).toHaveLength(Math.min(8, PROPERTY_GROUPS.length));
    expect(icons.map((li) => classes(li).includes("max-sm:hidden"))).toEqual(icons.map((_, i) => i >= 4));
    expect(icons.length).toBeGreaterThan(4);
    expect(tiles[2]).toMatch(/<span class="[^"]*max-sm:hidden[^"]*">بحسب المدينة والتخصص<\/span>/);
    expect(tiles[3]).toMatch(/<span class="[^"]*max-sm:hidden[^"]*">\s*اشرح مشروعك مرة واحدة/);
    // CONTROL: the doors' names stay on every width.
    for (const name of ["دليل المقاولين", "اطلب عروض أسعار", "سوق المواد", "أفكار وأعمال سابقة"]) {
      expect(html).toMatch(new RegExp(`<span class="(?![^"]*max-sm:hidden)[^"]*">${name}</span>`));
    }
  });

  it("the market and the ideas stand their picture on top on a phone, beside the words from sm, at the size they had", async () => {
    const html = await draw();
    const tiles = items(html, html.indexOf('<ul class="reveal-stagger grid auto-rows'));
    for (const li of [tiles[4], tiles[5]]) {
      const door = classes(li.slice(li.indexOf("<a ")));
      expect(door).toEqual(expect.arrayContaining(["flex-col-reverse", "items-start", "justify-between", "p-5", "sm:flex-row", "sm:items-end", "sm:gap-6", "sm:p-7"]));
    }
    expect(tiles[4]).toContain("size-11 shrink-0 place-items-center rounded-2xl bg-surface text-accent shadow-raised sm:size-20 sm:rounded-[1.6rem]");
    expect(tiles[4]).toMatch(/<svg class="size-6 sm:size-\[38px\]" width="38" height="38"/);
    expect(tiles[5]).toContain("grid h-14 w-24 shrink-0 grid-cols-3 grid-rows-2 gap-1 sm:h-24 sm:w-40 sm:gap-1.5");
  });

  it("the types are three to a row on a phone (each group and «كل الأنواع»), four from lg, their icons the size they were from sm", async () => {
    const html = await draw();
    const at = html.search(/<ul class="reveal-stagger grid grid-cols-3/);
    expect(at).toBeGreaterThan(0);
    expect(classes(html.slice(at))).toEqual(["reveal-stagger", "grid", "grid-cols-3", "gap-2.5", "sm:gap-4", "lg:grid-cols-4"]);
    const doors = items(html, at);
    expect(doors).toHaveLength(PROPERTY_GROUPS.length + 1);
    for (const li of doors) {
      const t = tags(li);
      expect(t.find((x) => x.tag === "a")!.cls).toEqual(expect.arrayContaining(["items-center", "text-center", "p-3.5", "sm:items-start", "sm:text-start", "sm:p-5"]));
      expect(t.find((x) => x.tag === "span")!.cls).toEqual(expect.arrayContaining(["size-11", "sm:size-12"]));
    }
  });

  it("each step is a row below md (its number at the start, its words beside it) and the card it was from md", async () => {
    const html = await draw();
    const at = html.indexOf('<ol class="reveal-stagger relative grid');
    const steps = items(html, at);
    expect(steps).toHaveLength(3);
    for (const li of steps) {
      const [, panel, badge, words, title, text] = tags(li);
      expect(panel.cls).toEqual(expect.arrayContaining(["flex", "items-start", "gap-4", "p-5", "md:block", "md:p-7"]));
      expect(panel.cls).not.toContain("text-center");
      expect(badge.cls).toEqual(expect.arrayContaining(["size-11", "shrink-0", "md:size-14", "md:rounded-2xl", "md:text-xl"]));
      expect(badge.cls).not.toContain("mx-auto");
      expect(words.cls).toEqual(["min-w-0"]);
      expect([title.tag, text.tag]).toEqual(["h3", "p"]);
      expect(title.cls).toEqual(expect.arrayContaining(["text-lg", "md:mt-5", "md:text-h3"]));
      expect(text.cls).toEqual(expect.arrayContaining(["max-md:text-[15px]", "md:mt-2.5"]));
    }
  });
});

describe("the hero's film is shorter on a phone (worker V12, 19 Nov 2026)", () => {
  const classes = (html: string, open: RegExp) => (open.exec(html)?.[1] ?? "").split(/\s+/).filter(Boolean);
  it("one 2:1 frame at every width, the phone's room scaled to it, and the caption on the top edge from 360px (below that the frame is too short for it to stay clear of the card, so it is not drawn)", async () => {
    const html = await draw();
    const frame = classes(html, /<div class="(pf [^"]*)"/);
    expect(frame.filter((c) => c.includes("aspect-"))).toEqual(["aspect-[2/1]"]);
    // The room on a phone: at rest, where its settle ends and where its drift starts, one scale (a jump otherwise).
    const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).find((s) => s.includes(".pf-world{")) ?? "";
    const phone = css.slice(0, css.indexOf("@media (min-width: 640px)"));
    expect(phone.length).toBeGreaterThan(0);
    const rest = /\.pf-world\{[^}]*scale\(([\d.]+)\)/.exec(phone)?.[1];
    const settled = /@keyframes pf-settle\{[\s\S]*?to\s*\{[^}]*scale\(([\d.]+)\)/.exec(phone)?.[1];
    const drifting = /@keyframes pf-drift\{\s*from\{[^}]*scale\(([\d.]+)\)/.exec(phone)?.[1];
    expect([rest, settled, drifting]).toEqual([".5", ".5", ".5"]);
    // The caption rides the top edge on a phone and the bottom row from sm; the card keeps the bottom row: at the RIGHT (`start`) on a phone, its width capped
    // clear of Mapbox's wordmark and «i» at the top left (round 18, F3: mapOrnaments.test.ts measures it), and at the left (`end`) from sm.
    const caption = classes(html, /<p class="(absolute [^"]*bg-black\/45[^"]*)"/);
    expect(caption).toEqual(expect.arrayContaining(["top-3", "start-3", "sm:top-auto", "sm:bottom-6", "sm:start-6", "max-[360px]:hidden"]));
    expect(caption.filter((c) => /^bottom-/.test(c))).toEqual([]);
    expect(classes(html, /<div class="(pf-card [^"]*)"/)).toEqual(expect.arrayContaining(["bottom-3", "start-3", "sm:bottom-6", "sm:start-auto", "sm:end-6"]));
    // And the film sits closer under the promises on a phone.
    expect(html).toContain('<div class="mx-auto mt-10 max-w-5xl sm:mt-14"><div class="film-tilt glass');
  });
});

describe("the quick links under the shelf arrive as a wave (worker V15, 20 Nov 2026)", () => {
  it("their row, under the latest properties and below the first screen, is a scroll-driven stagger like every list there", async () => {
    const html = await draw();
    // The second «عقارات للبيع»: the first is the board tile's own row, inside the bento's wave.
    const at = html.indexOf('href="/properties?offer=sale"', html.indexOf('href="/properties?offer=sale"') + 1);
    expect(at).toBeGreaterThan(0);
    const row = html.lastIndexOf("<div ", at);
    expect(html.slice(row, html.indexOf(">", row) + 1)).toBe('<div class="reveal-stagger mt-10 flex flex-wrap gap-2.5">');
    // Its four links are the row's own children, the elements the stagger moves.
    expect(html.slice(row).match(/^<div [^>]*>(?:<a [^>]*>[\s\S]*?<\/a>){4}<\/div>/)).not.toBeNull();
  });
});
