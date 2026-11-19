// منصة مقاولون — the property board's drawer, as it renders: the app's BoardFiltersSheet's order, its words and its
// rules (13f86bc5, c6a5d5b2), read off the markup the site sends.
//
// The drawer is portalled and drawn only once the page is live, so the portal is drawn in place here and the page
// counts as live; everything else is the component as it ships.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("react-dom", async (importOriginal) => {
  const real = await importOriginal<typeof import("react-dom")>();
  return { ...real, createPortal: (node: React.ReactNode) => node };
});

import { PropertyFiltersSheet } from "@/components/properties/PropertyFiltersSheet";
import { boardFilters, type BoardFilters } from "@/lib/models/boardFilters";
import { BOARD_DRAWER } from "@/lib/models/boardWords";

/** The portal's target is named at render: a stand-in body, the portal itself drawing in place (mocked above). */
function render(initial: BoardFilters): string {
  const g = globalThis as { document?: unknown };
  const had = "document" in g;
  const before = g.document;
  g.document = { body: {} };
  try {
    return renderToStaticMarkup(createElement(PropertyFiltersSheet, { initial, onClose: () => {}, onApply: () => {} }));
  } finally {
    if (had) g.document = before;
    else delete g.document;
  }
}

/** The visible words, in document order. */
const words = (html: string) =>
  html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean);

const indexOf = (list: string[], word: string) => {
  const i = list.indexOf(word);
  expect(i, `«${word}» is not drawn`).toBeGreaterThanOrEqual(0);
  return i;
};

describe("the property drawer", () => {
  it("reads in the app's order: الفلترة, its four blocks, الترتيب, by time then by price, then المزيد", () => {
    const w = words(render(boardFilters()));
    const order = [
      BOARD_DRAWER.title, BOARD_DRAWER.clearAll, BOARD_DRAWER.filtering, BOARD_DRAWER.offer, BOARD_DRAWER.place,
      BOARD_DRAWER.type, BOARD_DRAWER.since, BOARD_DRAWER.ordering, BOARD_DRAWER.byTime, "الأحدث أولًا",
      "الأقدم أولًا", BOARD_DRAWER.byPrice, "من الأقل سعرًا إلى الأعلى", "من الأعلى سعرًا إلى الأقل",
      BOARD_DRAWER.priceRange, BOARD_DRAWER.more, BOARD_DRAWER.showResults,
    ].map((word) => indexOf(w, word));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("offers the four offers, every place, the seven groups and the five windows", () => {
    const w = words(render(boardFilters()));
    for (const word of ["للبيع", "للإيجار", "مطلوب", "أخرى", "كل المناطق", "سكني", "أراضٍ", "قيد الإنشاء",
      "أي وقت", "آخر ٢٤ ساعة", "آخر ٣ أشهر"]) indexOf(w, word);
  });

  it("says the unpriced come last under a price order only", () => {
    expect(render(boardFilters({ sort: "priceAsc" }))).toContain(BOARD_DRAWER.unpricedLast);
    expect(render(boardFilters({ sort: "priceDesc" }))).toContain(BOARD_DRAWER.unpricedLast);
    expect(render(boardFilters({ sort: "oldest" }))).not.toContain(BOARD_DRAWER.unpricedLast);
    expect(render(boardFilters())).not.toContain(BOARD_DRAWER.unpricedLast);
  });

  it("opens «المزيد من الفلاتر» by itself when something in it is applied, closed otherwise", () => {
    expect(render(boardFilters())).not.toContain(BOARD_DRAWER.rooms);
    const open = render(boardFilters({ ranges: { priceMin: null, priceMax: null, areaMin: 100, areaMax: null, rooms: null, baths: null } }));
    expect(open).toContain(BOARD_DRAWER.area);
    expect(open).toContain(BOARD_DRAWER.rooms);
    expect(open).toContain(BOARD_DRAWER.baths);
    expect(render(boardFilters({ ranges: { priceMin: 5, priceMax: null, areaMin: null, areaMax: null, rooms: null, baths: null } })))
      .not.toContain(BOARD_DRAWER.rooms);
  });

  it("has no rooms or bathrooms under land, and shows a group's own types once one is chosen", () => {
    const land = render(boardFilters({ type: "land", ranges: { priceMin: null, priceMax: null, areaMin: 50, areaMax: null, rooms: null, baths: null } }));
    expect(land).toContain(BOARD_DRAWER.area);
    expect(land).not.toContain(BOARD_DRAWER.rooms);
    expect(land).not.toContain(BOARD_DRAWER.baths);
    expect(render(boardFilters({ type: "villa" }))).toContain(BOARD_DRAWER.typesOf("سكني"));
    expect(render(boardFilters())).not.toContain("أنواع ");
  });

  it("names the place applied, with its «×» back to every place", () => {
    const html = render(boardFilters({ city: "الرياض", district: "النرجس" }));
    expect(html).toContain("النرجس — الرياض");
    expect(html).toContain(`aria-label="${BOARD_DRAWER.everyPlace}"`);
  });

  it("counts what will be applied on «عرض النتائج», and «مسح الكل» is off with nothing to clear", () => {
    const none = render(boardFilters({ offerGroup: "rent" }));
    expect(none).toMatch(/<button type="button" disabled=""[^>]*>مسح الكل<\/button>/);
    const two = render(boardFilters({ since: 7, sort: "oldest" }));
    expect(two).not.toMatch(/disabled=""[^>]*>مسح الكل/);
    expect(two).toMatch(new RegExp(`${BOARD_DRAWER.showResults}<span[^>]*>2</span>`));
  });

  it("shows typed ranges grouped, and «1+ … 5+» for the counts", () => {
    const html = render(boardFilters({ ranges: { priceMin: 1250000, priceMax: null, areaMin: null, areaMax: null, rooms: 3, baths: null } }));
    expect(html).toContain('value="1,250,000"');
    for (const step of ["1+", "2+", "3+", "4+", "5+"]) expect(html).toContain(`>${step}<`);
    expect(html).toMatch(/aria-pressed="true"[^>]*><span[^>]*><\/span><span class="block truncate">3\+/);
  });
});
