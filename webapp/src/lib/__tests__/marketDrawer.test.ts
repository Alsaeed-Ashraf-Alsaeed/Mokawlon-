// منصة مقاولون — the goods board's drawer, as it renders: the app's MarketFiltersSheet's order, words and rules
// (96270aa8), read off the markup the site sends. The portal is drawn in place and the page counts as live.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("react-dom", async (importOriginal) => {
  const real = await importOriginal<typeof import("react-dom")>();
  return { ...real, createPortal: (node: React.ReactNode) => node };
});

import { MarketFiltersSheet } from "@/components/marketplace/MarketFiltersSheet";
import { NO_MARKET_RANGES, marketFilters, type MarketFilters } from "@/lib/models/marketFilters";
import { BOARD_DRAWER, MARKET_DRAWER } from "@/lib/models/boardWords";
import { groupsInFamily, typesInGroup } from "@/lib/generated/listingSchema";

function render(initial: MarketFilters): string {
  const g = globalThis as { document?: unknown };
  const had = "document" in g;
  const before = g.document;
  g.document = { body: {} };
  try {
    return renderToStaticMarkup(createElement(MarketFiltersSheet, { initial, onClose: () => {}, onApply: () => {} }));
  } finally {
    if (had) g.document = before;
    else delete g.document;
  }
}

const words = (html: string) => html.replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean);

const indexOf = (list: string[], word: string) => {
  const i = list.indexOf(word);
  expect(i, `«${word}» is not drawn`).toBeGreaterThanOrEqual(0);
  return i;
};

describe("the goods drawer", () => {
  it("reads in the app's order: الفلترة, its five blocks, الترتيب by time then by price, then المزيد", () => {
    const w = words(render(marketFilters()));
    const order = [
      BOARD_DRAWER.title, BOARD_DRAWER.filtering, BOARD_DRAWER.offer, BOARD_DRAWER.place, MARKET_DRAWER.category,
      MARKET_DRAWER.condition, BOARD_DRAWER.since, BOARD_DRAWER.ordering, BOARD_DRAWER.byTime, "الأحدث أولًا",
      "الأقدم أولًا", BOARD_DRAWER.byPrice, "من الأقل سعرًا إلى الأعلى", "من الأعلى سعرًا إلى الأقل",
      BOARD_DRAWER.priceRange, BOARD_DRAWER.more, BOARD_DRAWER.showResults,
    ].map((word) => indexOf(w, word));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("offers the three offers, the five families and the conditions but «لم تُذكر»", () => {
    const w = words(render(marketFilters()));
    for (const word of ["للبيع", "للإيجار", "مطلوب", "مواد بناء", "معدات", "عدد وأدوات", "قطع غيار", "جديد",
      "شبه جديد", "مستعمل", "مجدّد", "سكراب"]) indexOf(w, word);
    expect(render(marketFilters())).not.toContain("لم تُذكر");
  });

  it("a family alone filters nothing: its groups under it, the hint to choose one, no types yet", () => {
    // A category's family opens on what is applied; a family with no group chosen shows the hint.
    const group = groupsInFamily("equipment")[0];
    const html = render(marketFilters({ category: group.key }));
    expect(html).toContain(MARKET_DRAWER.groupsOf("معدات"));
    expect(html).not.toContain(MARKET_DRAWER.familyHint);
    expect(html).toContain(BOARD_DRAWER.typesOf(group.label));
    for (const t of typesInGroup(group.key)) expect(html).toContain(`>${t.label}<`);
    const none = render(marketFilters());
    expect(none).not.toContain(MARKET_DRAWER.familyHint);
    expect(none).not.toContain("فئات ");
  });

  it("says the unpriced come last under a price order only", () => {
    expect(render(marketFilters({ sort: "priceAsc" }))).toContain(MARKET_DRAWER.unpricedLast);
    expect(render(marketFilters({ sort: "oldest" }))).not.toContain(MARKET_DRAWER.unpricedLast);
  });

  it("opens «المزيد من الفلاتر» by itself when the quantity, the brand or delivery is applied", () => {
    expect(render(marketFilters())).not.toContain(MARKET_DRAWER.qty);
    for (const ranges of [
      { ...NO_MARKET_RANGES, qtyMin: 50 }, { ...NO_MARKET_RANGES, brand: "كاتر" }, { ...NO_MARKET_RANGES, deliveryOnly: true },
    ]) {
      const html = render(marketFilters({ ranges }));
      for (const word of [MARKET_DRAWER.qty, MARKET_DRAWER.brand, MARKET_DRAWER.brandNote, MARKET_DRAWER.deliveryOnly]) {
        expect(html).toContain(word);
      }
    }
    expect(render(marketFilters({ ranges: { ...NO_MARKET_RANGES, priceMax: 9 } }))).not.toContain(MARKET_DRAWER.qty);
  });

  it("shows the brand applied with its clear, the switch on, and counts nine kinds on «عرض النتائج»", () => {
    const html = render(marketFilters({
      city: "جدة", category: "binders", condition: "new", since: 1, sort: "priceDesc",
      ranges: { priceMin: 10, priceMax: null, qtyMin: 5, brand: "كاتربيلر", deliveryOnly: true },
    }));
    expect(html).toContain('value="كاتربيلر"');
    expect(html).toContain(`aria-label="${MARKET_DRAWER.clearBrand}"`);
    expect(html).toContain('role="switch" aria-checked="true"');
    expect(html).toMatch(new RegExp(`${BOARD_DRAWER.showResults}<span[^>]*>9</span>`));
  });
});
