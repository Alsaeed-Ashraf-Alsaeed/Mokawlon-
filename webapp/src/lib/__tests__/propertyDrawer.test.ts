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

describe("the drawer follows the ONE type picked (the app's 9008b09c4)", () => {
  const before = (w: string[], a: string, b: string) => expect(indexOf(w, a)).toBeLessThan(indexOf(w, b));
  /** A set as the board would hold it, the drawer's «المزيد» opened by what it holds. */
  const open = (f: BoardFilters, ranges: Partial<BoardFilters["ranges"]> = {}) => ({ ...f, ranges: { ...f.ranges, ...ranges } });

  it("«مواصفات {النوع}» follows «نوع العقار»: «المزايا», then each question, in the catalogue's order", () => {
    const w = words(render(boardFilters({ offerGroup: "rent", type: "apartment" })));
    before(w, BOARD_DRAWER.type, BOARD_DRAWER.specsOf("شقة"));
    before(w, BOARD_DRAWER.specsOf("شقة"), BOARD_DRAWER.features);
    before(w, BOARD_DRAWER.features, "مصعد");
    before(w, "مصعد", "الدور");
    before(w, "الدور", "الفئة");
    before(w, BOARD_DRAWER.specsOf("شقة"), BOARD_DRAWER.since);
    // A floor at most: the ground floor, then «حتى n»; who it is let to: every option it offers.
    for (const word of [BOARD_DRAWER.ground, "حتى 1", "حتى 3", "حتى 5", "عوائل", "عزّاب", "الجميع", "التأثيث"]) indexOf(w, word);
  });

  it("none for a group, every type, or a type with no list of its own", () => {
    for (const type of ["", "residential", "showroom"]) {
      const html = render(boardFilters({ offerGroup: "rent", type }));
      expect(html, type).not.toContain("مواصفات ");
      expect(html, type).not.toContain(BOARD_DRAWER.features);
    }
  });

  it("only what the type is asked under the tab, its retired options left out", () => {
    const sale = words(render(boardFilters({ offerGroup: "sale", type: "apartment" })));
    expect(sale).not.toContain("الفئة");
    indexOf(sale, "مصعد");
    const bed = words(render(boardFilters({ offerGroup: "rent", type: "bedSpace" })));
    indexOf(bed, "عزّاب");
    indexOf(bed, "عازبات");
    expect(bed).not.toContain("عوائل");
    // «الجميع» is retired from who a bed is let to, and stays an answer to «نوع السكن»: once, not twice.
    expect(bed.filter((word) => word === "الجميع")).toHaveLength(1);
  });

  it("the type chips are only those the tab can hold", () => {
    const sale = words(render(boardFilters({ offerGroup: "sale", type: "residential" })));
    const rent = words(render(boardFilters({ offerGroup: "rent", type: "residential" })));
    for (const t of ["سرير في سكن مشترك", "غرفة"]) {
      expect(sale, t).not.toContain(t);
      indexOf(rent, t);
    }
    expect(words(render(boardFilters({ offerGroup: "rent", type: "underConstruction" })))).not.toContain("مشروع على الخارطة");
    indexOf(words(render(boardFilters({ offerGroup: "sale", type: "underConstruction" }))), "مشروع على الخارطة");
  });

  it("a yes, an option and a step applied are drawn pressed", () => {
    const html = render(boardFilters({
      offerGroup: "rent", type: "apartment", specs: { elevator: true, allowedOccupants: ["عزّاب"], floorNumber: { max: 0 } },
    }));
    expect(html).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*مصعد/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*عزّاب/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>(?:(?!<\/button>).)*عوائل/);
    expect(html).toMatch(new RegExp(`aria-pressed="true"[^>]*><span[^>]*></span><span class="block truncate">${BOARD_DRAWER.ground}<`));
  });

  it("«المزيد من الفلاتر» names the area in the type's words, and hides it, the rooms and the bathrooms for a bed", () => {
    const apt = render(open(boardFilters({ offerGroup: "rent", type: "apartment" }), { areaMin: 80 }));
    expect(apt).toContain(">مساحة الشقة<");
    expect(apt).not.toContain(`>${BOARD_DRAWER.area}<`);
    // The counts in the type's own words too: an apartment's rooms are its bedrooms.
    expect(apt).toContain(">عدد غرف النوم<");
    expect(apt).toContain(">عدد دورات المياه<");
    expect(render(open(boardFilters({ offerGroup: "rent", type: "residential" }), { areaMin: 80 }))).toContain(`>${BOARD_DRAWER.rooms}<`);
    // A bed space holds an area the rule would drop; the drawer opens on it and shows nothing to fill.
    const bed = render(open(boardFilters({ offerGroup: "rent", type: "bedSpace" }), { areaMin: 80 }));
    for (const word of ["مساحة", BOARD_DRAWER.area, BOARD_DRAWER.rooms, BOARD_DRAWER.baths]) expect(bed, word).not.toContain(word);
    // A seeker's area is what they need: «المساحة».
    expect(render(open(boardFilters({ offerGroup: "wanted", type: "apartment" }), { areaMin: 80 }))).toContain(`>${BOARD_DRAWER.area}<`);
  });

  it("the counts sit under «المزيد من الفلاتر», never among the type's own questions", () => {
    const html = render(boardFilters({ offerGroup: "rent", type: "villa" }));
    const block = html.slice(html.indexOf('data-type-specs="villa"'), html.indexOf(BOARD_DRAWER.since));
    expect(block).toContain("مسبح");
    for (const count of ["عدد غرف النوم", "عدد دورات المياه", "عدد الأدوار"]) expect(block, count).not.toContain(count);
  });

  it("an area span the type cannot hold holds «عرض النتائج» shut only while the area is shown", () => {
    const apply = new RegExp(`<button type="button" disabled=""[^>]*>(?:(?!</button>).)*${BOARD_DRAWER.showResults}`);
    const backwards = { areaMin: 500, areaMax: 100 };
    expect(render(open(boardFilters({ offerGroup: "rent", type: "apartment" }), backwards))).toMatch(apply);
    expect(render(open(boardFilters({ offerGroup: "rent", type: "bedSpace" }), backwards))).not.toMatch(apply);
  });

  it("every pill in the drawer answers a 44px finger on a phone, 40px from sm up (the order rows are taller)", () => {
    const html = render(boardFilters({ offerGroup: "rent", type: "apartment" }));
    const pressable = [...html.matchAll(/<button type="button"[^>]*aria-pressed="(?:true|false)"[^>]*>/g)].map((m) => m[0])
      .filter((b) => b.includes("rounded-full"));
    expect(pressable.length).toBeGreaterThan(30);
    for (const b of pressable) expect(b, b).toMatch(/class="[^"]*\bmin-h-11\b[^"]*\bsm:min-h-10\b/);
  });

  it("«عرض النتائج» counts each of the type's filters, as the board's badge does", () => {
    const html = render(boardFilters({ offerGroup: "rent", type: "apartment", specs: { elevator: true, floorNumber: { max: 3 } } }));
    expect(html).toMatch(new RegExp(`${BOARD_DRAWER.showResults}<span[^>]*>3</span>`));
  });

  it("the counts in the type's own steps, floors beside them, and the section opens on floors applied", () => {
    const villa = render(boardFilters({ offerGroup: "sale", type: "villa", specs: { floors: { min: 2 } } }));
    expect(villa).toContain(">مساحة الأرض<");
    expect(villa).toContain(">عدد الأدوار<");
    expect(villa).toMatch(/aria-pressed="true"[^>]*><span[^>]*><\/span><span class="block truncate">2\+</);
    const hotel = render(open(boardFilters({ offerGroup: "sale", type: "hotel" }), { rooms: 20 }));
    for (const step of ["10+", "20+", "30+", "50+"]) expect(hotel).toContain(`>${step}<`);
    expect(hotel).not.toContain(">1+<");
    expect(hotel).not.toContain(BOARD_DRAWER.baths);
    expect(render(open(boardFilters({ offerGroup: "rent", type: "room" }), { areaMin: 9 }))).not.toContain(BOARD_DRAWER.rooms);
  });
});
