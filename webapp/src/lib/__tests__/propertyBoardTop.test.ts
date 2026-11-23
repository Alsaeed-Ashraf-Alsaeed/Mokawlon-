// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property board's top, the site half of the app's a153f1b03 (owner, 20 Nov 2026: «in the properties page remove
// the title properites and make the toggle bewlo it has a lower hight and the selections for sale for rent required
// smaller too»): no title row, the list/map switch lower, the offer chips smaller and with no ✓, in the app's order —
// the switch's row, the chips, the search — and every target still 44px to a finger on a phone (V14's audit).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/properties",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("@/lib/data/propertyCards", () => ({ listPropertyCards: async () => ({ cards: [], nextCursor: null }) }));
vi.mock("@/lib/data/propertyPlaces", () => ({ MIN_FOR_PAGE: 3, propertyPlaceIndex: async () => ({ cities: [] }) }));
// The visitor's motion setting, and the transition each sliding mark (a `layoutId` span) is drawn with.
const motionSeen = vi.hoisted(() => ({ reduced: false, transitions: [] as unknown[] }));
vi.mock("motion/react", async (original) => {
  const actual = await original<typeof import("motion/react")>();
  const { createElement: h } = await import("react");
  const span = (props: Record<string, unknown>) => {
    if (!props.layoutId) return h(actual.motion.span, props);
    motionSeen.transitions.push(props.transition);
    const { layoutId: _id, transition: _t, ...rest } = props;
    return h("span", rest);
  };
  return {
    ...actual,
    useReducedMotion: () => motionSeen.reduced,
    motion: new Proxy(actual.motion, { get: (t, k) => (k === "span" ? span : Reflect.get(t, k)) }),
  };
});

import PropertiesPage from "@/app/properties/(board)/page";
import PropertiesLoading from "@/app/properties/(board)/loading";
import MarketLoading from "@/app/marketplace/(board)/loading";
import { BoardTabs, ViewSwitch } from "@/components/boards/BoardBits";
import { BoardScope } from "@/components/boards/BoardScope";
import { TAP_BAND } from "@/components/boards/tapBand";
import { PROPERTY_BOARD } from "@/lib/models/boardWords";

const app = readFileSync(join(process.cwd(), "../mobile-app/lib/ui/pages/properties_page.dart"), "utf8");
const site = (f: string) => readFileSync(join(process.cwd(), "src", f), "utf8");

const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const classes = (cls: string) => new Set(unescape(cls).split(/\s+/).filter(Boolean));
const hasAll = (cls: string, wanted: string) => [...classes(wanted)].every((c) => classes(cls).has(c));
/** A Tailwind spacing class's length in px (`h-7` 28, `p-0.5` 2): the one of [prefix] the class list holds. */
const px = (cls: string, prefix: string) => {
  const hit = [...classes(cls)].map((c) => new RegExp(`^${prefix}-([\\d.]+)$`).exec(c)).find(Boolean);
  expect(hit, `${prefix}-* in ${cls}`).toBeTruthy();
  return Number(hit![1]) * 4;
};
/** The 44px band's overhang past a target [h] px tall, each side. */
const overhang = (h: number) => (44 - h) / 2;

const board = async (offer = "sale") =>
  unescape(renderToStaticMarkup(await PropertiesPage({ searchParams: Promise.resolve({ offer }) })));

/** Each `<a>` of [html] with its class and inner markup. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    attrs: m[1], cls: /class="([^"]*)"/.exec(m[1])?.[1] ?? "", inner: m[2],
  }));

const TABS = [
  { key: "sale", label: "للبيع", href: "/properties", active: true },
  { key: "rent", label: "للإيجار", href: "/properties?offer=rent", active: false },
  { key: "wanted", label: "مطلوب", href: "/properties?offer=wanted", active: false },
  { key: "other", label: "أخرى", href: "/properties?offer=other", active: false },
];

/** The offer tabs alone, in the board's scope they navigate through. */
const drawTabs = (look?: "tabs" | "chips") =>
  unescape(renderToStaticMarkup(createElement(BoardScope, null, createElement(BoardTabs, { label: "نوع العرض", tabs: TABS, look }))));

describe("no title row (the app's build: no app bar, as the tab or pushed)", () => {
  it("the app draws none", () => {
    expect(app).not.toContain("appBar: widget.pushed");
    expect(app).not.toContain("AppTheme.appBar(context, 'عقارات')");
  });

  it("the site draws no header band, eyebrow or lede: the heading is a crawler's and a screen reader's", async () => {
    const html = await board();
    expect(html).toMatch(/<h1 class="sr-only">عقارات للبيع في السعودية<\/h1>/);
    // One heading, the screen reader's: no band's display title over the board.
    expect(html.match(/<h1\b[^>]*>/g)).toEqual(['<h1 class="sr-only">']);
    expect(html).not.toContain("لوحة العقارات");
    expect(html).not.toContain("من الغرفة إلى المجمع التجاري");
    expect(site("app/properties/(board)/page.tsx")).not.toContain("PageHero");
  });

  it("from sm the trail home holds the row's start, as the app's arrow does; on a phone it gives its place, its markup kept", async () => {
    const html = await board();
    const trail = /<div class="([^"]*)"><nav aria-label="مسار التنقل">/.exec(html);
    expect(trail, "the trail sits in its own box").not.toBeNull();
    for (const c of ["hidden", "sm:block", "flex-1"]) expect(classes(trail![1]).has(c), c).toBe(true);
    expect(html).toContain('"@type":"BreadcrumbList"');
  });
});

describe("the app's order: the switch's row, then the offer chips, then the search", () => {
  it("in the app's build", () => {
    const order = ["_topRow(),", "_offerTabs(cubit),", "_searchAndFilters(cubit),"].map((s) => app.indexOf(s));
    expect(order.every((i) => i > -1), String(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("on the site, at every width: «خريطة» and «أضف عقارك», the chips, the search box", async () => {
    const html = await board();
    const order = [
      html.indexOf('href="/properties/map"'),
      html.indexOf('href="/me/properties/new"'),
      html.indexOf('<nav aria-label="نوع العرض"'),
      html.indexOf(`placeholder="${PROPERTY_BOARD.search}"`),
    ];
    expect(order.every((i) => i > -1), String(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("the switch is drawn once, in the top row: no phone-only copy above the bar, none in the bar", async () => {
    const html = await board();
    expect(html.match(/href="\/properties\/map"/g)).toHaveLength(1);
    expect(html.match(/aria-current="page"[^>]*>(<svg[\s\S]*?<\/svg>)?قائمة</g)).toHaveLength(1);
    expect(site("components/properties/PropertyFilters.tsx")).not.toContain("ViewSwitch");
  });
});

describe("the switch is lower", () => {
  const html = unescape(renderToStaticMarkup(createElement(ViewSwitch, {
    list: PROPERTY_BOARD.listView, map: PROPERTY_BOARD.mapView, mapHref: "/properties/map",
  })));
  const rim = /^<div class="([^"]*)">/.exec(html)![1];
  const segments = [...html.matchAll(/<(?:span|a)\b[^>]*class="([^"]*inline-flex[^"]*)"/g)].map((m) => m[1]);

  it("the app's: a 2 rim, 4 round a 15 icon and a 12 label (43 -> 29)", () => {
    expect(app).toMatch(/key: const ValueKey<String>\('boardViewSwitch'\),\s+padding: EdgeInsets\.all\(2\.r\)/);
    expect(app).toContain("padding: EdgeInsets.symmetric(vertical: 4.h),");
    expect(app).toMatch(/icon,\s+size: 15\.r,/);
    expect(app).toMatch(/label,\s+style: TextStyle\(\s+fontSize: 12\.r,/);
  });

  it("the site's: 32px where it was 44 — a 2px rim round 28px segments, the app's 12px label, a 14px icon", () => {
    expect(segments).toHaveLength(2);
    expect(2 * px(rim, "p") + Math.max(...segments.map((c) => px(c, "h")))).toBe(32);
    for (const c of segments) expect(classes(c).has("text-[12px]"), c).toBe(true);
    expect(html.match(/<svg[^>]*width="14"/g)).toHaveLength(2);
  });

  it("«خريطة» answers a 44px finger through its band, on a target that holds it", () => {
    const map = anchors(html).find((a) => a.attrs.includes('href="/properties/map"'))!;
    expect(hasAll(map.cls, TAP_BAND), map.cls).toBe(true);
    expect(classes(map.cls).has("relative"), map.cls).toBe(true);
  });
});

describe("the offer chips are smaller", () => {
  const html = drawTabs("chips");
  const chips = anchors(html);
  const scroller = /^<nav aria-label="نوع العرض" class="([^"]*)"/.exec(html)![1];

  it("the app's: a 28 row, 11 labels, compact, and no ✓", () => {
    expect(app).toMatch(/Widget _offerTabs\(PropertiesCubit cubit\) \{\s+return SizedBox\(\s+height: 28\.h,/);
    expect(app).toContain("label: Text(group.label, style: TextStyle(fontSize: 11.r)),");
    expect(app).toContain("visualDensity: VisualDensity.compact,");
    expect(app).toContain("showCheckmark: false,");
  });

  it("the site's: 32px chips where the tabs are 46.5, 13px labels, each its own 44px band, unclipped by its scroller", () => {
    expect(chips.map((c) => c.inner.replace(/<[^>]+>/g, ""))).toEqual(TABS.map((t) => t.label));
    for (const { cls } of chips) {
      expect(px(cls, "h"), cls).toBe(32);
      expect(classes(cls).has("text-[13px]"), cls).toBe(true);
      expect(hasAll(cls, TAP_BAND), cls).toBe(true);
      expect(classes(cls).has("relative"), cls).toBe(true);
    }
    // The scroller clips what overflows it: room above and below each chip for its band.
    expect(px(scroller, "py")).toBeGreaterThanOrEqual(overhang(32));
  });

  it("no ✓: the chosen one is its tint fill and its bold accent label, the others outlined in their own weight", () => {
    for (const { inner } of chips) expect(inner).not.toContain("<svg");
    const [chosen, ...others] = chips;
    expect(chosen.attrs).toContain('aria-current="page"');
    for (const c of ["font-bold", "text-accent"]) expect(classes(chosen.cls).has(c), c).toBe(true);
    expect(chosen.inner).toMatch(/<span aria-hidden="true" class="[^"]*\bbg-tint\b[^"]*"/);
    for (const { cls, inner, attrs } of others) {
      expect(attrs).not.toContain("aria-current");
      expect(classes(cls).has("font-bold"), cls).toBe(false);
      expect(classes(cls).has("border-line"), cls).toBe(true);
      expect(inner).not.toContain("bg-tint");
    }
  });

  it("the chosen chip is no wider than when it is not chosen: the same padding and type size, chosen or not", () => {
    const box = (cls: string) => [...classes(cls)].filter((c) => /^(p[xse]?|h|text)-/.test(c) && !/^text-(accent|ink)/.test(c)).sort();
    for (const { cls } of chips) expect(box(cls)).toEqual(box(chips[0].cls));
  });

  it("the chosen fill slides to the chip chosen, and under reduced motion is there at once", () => {
    motionSeen.transitions.length = 0;
    drawTabs("chips");
    expect(motionSeen.transitions).toHaveLength(1);
    expect(motionSeen.transitions[0]).toMatchObject({ type: "spring" });
    motionSeen.transitions.length = 0;
    motionSeen.reduced = true;
    try {
      drawTabs("chips");
    } finally {
      motionSeen.reduced = false;
    }
    expect(motionSeen.transitions).toEqual([{ duration: 0 }]);
  });

  it("the goods board keeps its underlined tabs", () => {
    const tabs = drawTabs();
    for (const { cls } of anchors(tabs)) for (const c of ["px-5", "py-3", "text-[15px]"]) expect(classes(cls).has(c), c).toBe(true);
    expect(site("app/marketplace/(board)/page.tsx")).not.toContain('look="chips"');
  });
});

describe("«أضف عقارك» stays at the top, in the row", () => {
  it("as low as the switch beside it, and 44px to a finger", async () => {
    const add = anchors(await board()).find((a) => a.attrs.includes('href="/me/properties/new"'))!;
    expect(add.inner).toContain(PROPERTY_BOARD.addProperty);
    expect(px(add.cls, "h")).toBeLessThanOrEqual(32);
    // The buttons' 44px floor below sm (globals.css) is lifted: the band answers the finger, the row stays low.
    expect(classes(add.cls).has("max-sm:min-h-0"), add.cls).toBe(true);
    expect(hasAll(add.cls, TAP_BAND), add.cls).toBe(true);
    expect(classes(add.cls).has("relative"), add.cls).toBe(true);
  });

  it("the row's bands and the chips' do not overlap: the gap between the rows holds both overhangs' worth", async () => {
    const html = await board();
    const gap = /<div class="([^"]*)"><nav aria-label="نوع العرض"/.exec(html)![1];
    const scroller = /<nav aria-label="نوع العرض" class="([^"]*)"/.exec(html)![1];
    // Below the row the 32px targets reach 6px; the chips' bands start inside their scroller's own padding.
    expect(px(gap, "mt")).toBeGreaterThanOrEqual(overhang(32));
    expect(px(scroller, "py")).toBeGreaterThanOrEqual(overhang(32));
  });
});

describe("the skeleton is the page it stands for", () => {
  it("the property board's: no header band; the low row, four chips, the bar with no switch", () => {
    const html = renderToStaticMarkup(createElement(PropertiesLoading));
    expect(html).not.toContain("bg-ground");
    expect(html.match(/class="shimmer h-8 w-16 rounded-full/g)).toHaveLength(4);
    expect(html).not.toContain("w-44");
  });

  it("the goods board's keeps its band and its tabs", () => {
    const html = renderToStaticMarkup(createElement(MarketLoading));
    expect(html).toContain("bg-ground");
    expect(html).not.toContain("h-8 w-16");
  });
});
