// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Area B's targets answer a 44px finger on a phone (V14's site-wide audit, 20 Nov 2026, at 390: the hero search's offer
// pills drew 36px, its place selects 42px, its type select 23px). A target either grows to 44px below sm
// (`max-sm:min-h-11`), fills a field that is already taller, or keeps its look and takes the 44px band (`TAP_BAND`).
// The heights themselves were measured in the shots harness (V-shots/harness/sB6-probe.mjs; the map's own controls and
// the goods drawer in sB7-drive.mjs, with Mapbox's loader stubbed); these hold the classes that give them.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/properties/map" }));
// The map and the picker draw only where Mapbox is configured; Mapbox itself loads in an effect, which a render never runs.
vi.mock("@/lib/maps", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/maps")>()), mapsConfigured: () => true }));
// A state's first value, swapped for one render (`seeded`): the map's search typed in, the picker at full screen.
const seed = vi.hoisted(() => ({ swap: new Map<unknown, unknown>() }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: (first: unknown) => react.useState(seed.swap.has(first) ? seed.swap.get(first) : first) };
});
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
// The drawer is portalled and drawn only once the page is live: the portal draws in place, the page counts as live
// (as propertyDrawer.test.ts draws it). The search box reads its words from the board: here, words typed.
vi.mock("@/lib/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("react-dom", async (importOriginal) => ({ ...(await importOriginal<typeof import("react-dom")>()), createPortal: (n: React.ReactNode) => n }));
vi.mock("@/components/boards/BoardScope", () => ({ useBoard: () => ({ query: "النرجس", setQuery() {} }) }));

import { PropertySearch } from "@/components/properties/PropertySearch";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { PropertyFiltersSheet } from "@/components/properties/PropertyFiltersSheet";
import { AppliedPills, FiltersButton } from "@/components/boards/AppliedPills";
import { SearchBox } from "@/components/boards/BoardBits";
import { TAP_BAND } from "@/components/boards/tapBand";
import { PropertiesMap } from "@/components/map/PropertiesMap";
import { MapListSheet } from "@/components/map/MapListSheet";
import { LocationPicker } from "@/components/map/LocationPicker";
import { MarketFiltersSheet } from "@/components/marketplace/MarketFiltersSheet";
import { boardFilters, type BoardFilters } from "@/lib/models/boardFilters";
import { NO_MARKET_RANGES, marketFilters } from "@/lib/models/marketFilters";
import type { PropertyPin } from "@/lib/data/propertyPins";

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

/** A portalled panel as the site sends it, its portal's target a stand-in body. */
function portalled(panel: React.ReactElement): string {
  const g = globalThis as { document?: unknown };
  const had = "document" in g, before = g.document;
  g.document = { body: {} };
  try {
    return renderToStaticMarkup(panel);
  } finally {
    if (had) g.document = before;
    else delete g.document;
  }
}
const drawer = (initial: BoardFilters) =>
  portalled(createElement(PropertyFiltersSheet, { initial, onClose: () => {}, onApply: () => {} }));
/** One render with the states whose first value is a key here starting at its value instead. */
function seeded<T>(swap: [unknown, unknown][], draw: () => T): T {
  for (const [from, to] of swap) seed.swap.set(from, to);
  try {
    return draw();
  } finally {
    seed.swap.clear();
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

/** Its band, on a target that holds it: positioned (`relative`, or `absolute` where it is laid over another). */
const banded = (cls: string) => hasAll(cls, TAP_BAND) && (classes(cls).has("relative") || classes(cls).has("absolute"));

describe("the map page's own targets on a phone (measured at 390 in sB7-drive.mjs, the map stubbed)", () => {
  const map = () => renderToStaticMarkup(createElement(PropertiesMap, { filters: boardFilters() }));

  it("its search's «×» keeps its 32px look and takes the band, inside the 44px box", () => {
    expect(buttonClass(map(), /aria-label="مسح"/), "no «×» while the search is empty").toEqual([]);
    const [x] = buttonClass(seeded([["", "النرجس"]], map), /aria-label="مسح"/);
    expect(banded(x) && classes(x).has("relative"), x).toBe(true);
  });

  it("«أضف» keeps its 36px pill and takes the band", () => {
    const add = /<a\b[^>]*href="\/me\/properties\/new"[^>]*>/.exec(map())?.[0] ?? "";
    const cls = /class="([^"]*)"/.exec(add)?.[1] ?? "";
    expect(banded(cls) && classes(cls).has("relative"), cls).toBe(true);
  });

  it("a failed read's card takes a tap on itself alone, as the app's centred card: the bar stays usable meanwhile", () => {
    const html = seeded([["loading", "error"]], map);
    const layer = /<div class="([^"]*)"><div class="([^"]*)"><p[^>]*>تعذر تحميل الإعلانات</.exec(html);
    expect(layer, "the failed read's card is drawn").not.toBeNull();
    expect(classes(layer![1]).has("pointer-events-none"), layer![1]).toBe(true);
    expect(classes(layer![2]).has("pointer-events-auto"), layer![2]).toBe(true);
  });

  it("all listings and 3D are 44px round (MapButton)", () => {
    const buttons = [...map().matchAll(/<button\b([^>]*aria-pressed[^>]*)>/g)].map((m) => /class="([^"]*)"/.exec(m[1])?.[1] ?? "");
    expect(buttons).toHaveLength(2);
    for (const cls of buttons) expect(classes(cls).has("size-11"), cls).toBe(true);
  });
});

describe("the sheet a tap on the map opens (MapListSheet)", () => {
  const pin = { id: "p1", lat: 24.7, lng: 46.6, title: "شقة", price: "45,000", amount: 45000, priceUnit: "", offer: "للإيجار",
    type: "شقة", city: "الرياض", district: "النرجس", thumb: "", offerGroup: "rent" } satisfies PropertyPin;
  const html = portalled(createElement(MapListSheet, { pins: [pin], cluster: true, onClose: () => {}, onZoom: () => {}, onOpen: () => {} }));

  it("«تكبير» keeps its 36px pill and takes the band; its close is 44px below sm, as the drawer's", () => {
    const [zoom] = buttonClass(html, /تكبير/);
    expect(banded(zoom) && classes(zoom).has("relative"), zoom).toBe(true);
    const [close] = buttonClass(html, /aria-label="إغلاق"/);
    expect(classes(close).has("max-sm:size-11"), close).toBe(true);
  });
});

describe("the location picker (the property and project forms)", () => {
  const picker = () =>
    renderToStaticMarkup(createElement(LocationPicker, { lat: 24.75, lng: 46.65, onClear: () => {}, onChange: () => {} }));

  it("«موقعي الحالي» (30px), the size pair (32px) and «إزالة» (16px) keep their look and take the band", () => {
    const html = picker();
    for (const inner of [/موقعي الحالي/, /aria-label="تصغير الخريطة"/, /aria-label="تكبير الخريطة"/, />إزالة</]) {
      const found = buttonClass(html, inner);
      expect(found, String(inner)).toHaveLength(1);
      expect(banded(found[0]), `${inner} ${found[0]}`).toBe(true);
    }
  });

  it("at full screen its «تم» is 44px below sm (36px measured)", () => {
    expect(buttonClass(picker(), />تم</), "no «تم» below full screen").toEqual([]);
    const [done] = buttonClass(seeded([["regular", "full"]], picker), />تم</);
    expect(classes(done).has("max-sm:min-h-11"), done).toBe(true);
  });
});

describe("the goods drawer's own blocks (shot at 390 and 1440 in sB7-drive.mjs)", () => {
  it("the brand's «×» keeps its 36px look and takes the band, inside the 48px field", () => {
    const html = portalled(createElement(MarketFiltersSheet, {
      initial: marketFilters({ ranges: { ...NO_MARKET_RANGES, brand: "سامسونج" } }), onClose: () => {}, onApply: () => {},
    }));
    const [x] = buttonClass(html, /aria-label="مسح الماركة"/);
    expect(banded(x), x).toBe(true);
  });
});

describe("the place cascade's selects, under every caller (sign-up, the ad form, the profile, the forms, the boards)", () => {
  it("are 44px below sm, in its own look and in a caller's (41-42px measured at 390 by V15)", () => {
    const value = { city: "الرياض", district: "" };
    for (const props of [{ mode: "form" as const }, { mode: "filter" as const }, { mode: "form" as const, selectClassName: "h-10 w-full" }]) {
      const html = renderToStaticMarkup(createElement(PlaceCascade, { value, onChange: () => {}, ...props }));
      const selects = [...html.matchAll(/<select\b[^>]*class="([^"]*)"/g)].map((m) => m[1]);
      expect(selects, JSON.stringify(props)).toHaveLength(3);
      for (const cls of selects) expect(classes(cls).has("max-sm:min-h-11"), `${JSON.stringify(props)} ${cls}`).toBe(true);
    }
  });
});
