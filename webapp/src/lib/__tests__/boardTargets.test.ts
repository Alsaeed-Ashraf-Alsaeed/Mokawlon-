// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Area B's targets answer a 44px finger on a phone (V14's site-wide audit, 20 Nov 2026, at 390: the hero search's offer
// pills drew 36px, its place selects 42px, its type select 23px). A target either grows to 44px below sm
// (`max-sm:min-h-11`), fills a field that is already taller, or keeps its look and takes the 44px band (`TAP_BAND`).
// The heights themselves were measured in the shots harness (V-shots/harness/sB6-probe.mjs); these hold the classes
// that give them.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
// The drawer is portalled and drawn only once the page is live: the portal draws in place, the page counts as live
// (as propertyDrawer.test.ts draws it). The search box reads its words from the board: here, words typed.
vi.mock("@/lib/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("react-dom", async (importOriginal) => ({ ...(await importOriginal<typeof import("react-dom")>()), createPortal: (n: React.ReactNode) => n }));
vi.mock("@/components/boards/BoardScope", () => ({ useBoard: () => ({ query: "النرجس", setQuery() {} }) }));

import { PropertySearch } from "@/components/properties/PropertySearch";
import { PropertyFiltersSheet } from "@/components/properties/PropertyFiltersSheet";
import { AppliedPills, FiltersButton } from "@/components/boards/AppliedPills";
import { SearchBox } from "@/components/boards/BoardBits";
import { TAP_BAND } from "@/components/boards/tapBand";
import { boardFilters, type BoardFilters } from "@/lib/models/boardFilters";

const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const classes = (cls: string) => new Set(unescape(cls).split(/\s+/).filter(Boolean));
const hasAll = (cls: string, wanted: string) => [...classes(wanted)].every((c) => classes(cls).has(c));

describe("the 44px band", () => {
  it("is 44px tall, through the middle of its target, the target's own ::before", () => {
    const band = classes(TAP_BAND);
    for (const c of ["before:absolute", "before:inset-x-0", "before:content-['']"]) expect(band.has(c), c).toBe(true);
    const inset = /^before:inset-y-\[calc\(50%-([\d.]+)rem\)\]$/.exec([...band].find((c) => c.startsWith("before:inset-y-")) ?? "");
    expect(inset, "the band's height is set from the middle").not.toBeNull();
    // From the middle, half the band each way: 2 × the inset, in px.
    expect(2 * Number(inset![1]) * 16).toBe(44);
  });
});

describe("the hero's property search on a phone", () => {
  const html = renderToStaticMarkup(createElement(PropertySearch));

  it("each offer keeps its 36px pill and takes the band, on a target that holds it (relative)", () => {
    const offers = [...html.matchAll(/<label class="([^"]*)"><input type="radio"[^>]*name="offer"/g)].map((m) => m[1]);
    expect(offers).toHaveLength(3);
    for (const cls of offers) {
      expect(hasAll(cls, TAP_BAND), cls).toBe(true);
      expect(classes(cls).has("relative"), cls).toBe(true);
    }
  });

  it("each of the three place selects is 44px below sm", () => {
    const place = [...html.matchAll(/<select[^>]*class="([^"]*)"/g)].map((m) => m[1]).filter((c) => c.includes("bg-ground"));
    expect(place).toHaveLength(3);
    for (const cls of place) expect(classes(cls).has("max-sm:min-h-11"), cls).toBe(true);
  });

  it("the type's select fills its field, under the label drawn over its top: a tap anywhere on the field opens it", () => {
    const select = /<select name="type"[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    // The full height of the field, its padding making room for the label above the value (pt-6 + 15px + pb-2 > 44).
    for (const c of ["h-full", "w-full", "pt-6", "pb-2"]) expect(classes(select).has(c), c).toBe(true);
    const field = /<label class="([^"]*)"><span class="([^"]*)">نوع العقار<\/span><select name="type"/.exec(html);
    expect(field, "the type's label wraps its caption and its select").not.toBeNull();
    // The field adds no padding of its own around the select, and its caption lets a tap through to the select.
    expect([...classes(field![1])].filter((c) => /^p[xytblrse]?-/.test(c))).toEqual([]);
    for (const c of ["absolute", "pointer-events-none"]) expect(classes(field![2]).has(c), c).toBe(true);
  });

  it("the type and «ابحث» share one row on a phone too: two columns, the button its own width", () => {
    const row = /<div class="([^"]*)"><label class="[^"]*"><span class="[^"]*">نوع العقار</.exec(html)?.[1] ?? "";
    for (const c of ["grid", "grid-cols-[1fr_auto]", "sm:flex", "sm:flex-row"]) expect(classes(row).has(c), c).toBe(true);
    expect(classes(row).has("flex-col"), row).toBe(false);
  });
});

/** The drawer as the site sends it, its portal's target a stand-in body. */
function drawer(initial: BoardFilters): string {
  const g = globalThis as { document?: unknown };
  const had = "document" in g, before = g.document;
  g.document = { body: {} };
  try {
    return renderToStaticMarkup(createElement(PropertyFiltersSheet, { initial, onClose: () => {}, onApply: () => {} }));
  } finally {
    if (had) g.document = before;
    else delete g.document;
  }
}
const buttonClass = (html: string, inner: RegExp) =>
  [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].filter((m) => inner.test(m[0])).map((m) => /class="([^"]*)"/.exec(m[1])?.[1] ?? "");

describe("the drawer on a phone (both boards': FilterDrawer and DrawerParts)", () => {
  it("its close and «مسح الكل» are 44px below sm (40px and 35.5px measured at 390)", () => {
    const html = drawer(boardFilters());
    const [close] = buttonClass(html, /aria-label="إغلاق"/);
    expect(classes(close).has("max-sm:size-11"), close).toBe(true);
    const [clear] = buttonClass(html, />مسح الكل</);
    expect(classes(clear).has("max-sm:min-h-11"), clear).toBe(true);
  });

  it("the place field's opening is its full 48px height, and its «×» and arrow are 44px below sm", () => {
    const set = drawer(boardFilters({ city: "الرياض" }));
    const [open] = buttonClass(set, />الرياض</);
    expect(classes(open).has("self-stretch"), open).toBe(true);
    const [clear] = buttonClass(set, /aria-label="كل المناطق"/);
    expect(classes(clear).has("max-sm:size-11"), clear).toBe(true);
    const [arrow] = buttonClass(drawer(boardFilters()), /tabindex="-1"/);
    expect(classes(arrow).has("max-sm:size-11"), arrow).toBe(true);
  });
});

describe("the pills of what is applied, on the board and over the map", () => {
  const tags = [{ id: "a", label: "الرياض" }, { id: "b", label: "الواجهة: شمالية، شمالية شرقية" }];
  const draw = (onMap: boolean) =>
    renderToStaticMarkup(createElement(AppliedPills, { tags, onMap, onOpen: () => {}, onRemove: () => {}, onClearAll: () => {} }));

  for (const onMap of [false, true]) {
    it(`each label, «×» and «مسح الكل» keeps its 31px look and takes the band${onMap ? ", over the map" : ""}`, () => {
      const html = draw(onMap);
      const labels = buttonClass(html, /<span class="block truncate">/);
      expect(labels).toHaveLength(2);
      const xs = buttonClass(html, /aria-label="مسح /);
      expect(xs).toHaveLength(2);
      const [all] = buttonClass(html, />مسح الكل</);
      for (const cls of [...labels, ...xs, all]) {
        expect(hasAll(cls, TAP_BAND), cls).toBe(true);
        expect(classes(cls).has("relative"), cls).toBe(true);
      }
      // A label cut short is cut inside it: a button that clips its own overflow would clip its band too.
      for (const cls of labels) expect(classes(cls).has("truncate"), cls).toBe(false);
    });
  }

  it("rows far enough apart that no pill's band reaches into the next row's (44 − 31 ≤ 14px), and the map's row tall enough to hold it", () => {
    const row = (html: string) => /<ul class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(classes(row(draw(false))).has("gap-y-3.5"), row(draw(false))).toBe(true);
    // The map's row scrolls sideways, so it clips: its padding must hold the band's 6.6px above and below a pill.
    expect(classes(row(draw(true))).has("py-2"), row(draw(true))).toBe(true);
  });

  it("«الفلاتر» takes the band: the map's compact one is 36px", () => {
    for (const compact of [false, true]) {
      const cls = /<button[^>]*class="([^"]*)"/.exec(renderToStaticMarkup(
        createElement(FiltersButton, { active: 2, open: false, onClick: () => {}, onMap: compact, compact })))?.[1] ?? "";
      expect(hasAll(cls, TAP_BAND) && classes(cls).has("relative"), cls).toBe(true);
    }
  });

  it("the search box's «×» takes the band (32px, inside the 44px box)", () => {
    const [x] = buttonClass(renderToStaticMarkup(createElement(SearchBox, { placeholder: "ابحث" })), /aria-label="مسح"/);
    expect(hasAll(x, TAP_BAND) && classes(x).has("relative"), x).toBe(true);
  });
});
