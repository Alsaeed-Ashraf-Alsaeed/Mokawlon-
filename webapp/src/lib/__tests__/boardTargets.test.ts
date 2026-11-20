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

import { PropertySearch } from "@/components/properties/PropertySearch";
import { TAP_BAND } from "@/components/boards/tapBand";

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
