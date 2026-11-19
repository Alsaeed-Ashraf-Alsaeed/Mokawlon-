// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The place picker in a filter bar sits on the bar's one baseline, as FilterSelect and SinceSelect do: its rungs'
// names are for a screen reader only, and its selects keep the browser's arrow (V8, 19 Nov 2026: /requests' and
// /contractors' bars stood on two baselines, and these were the only selects in them with no arrow). In a form the
// names show: there each rung is a question.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));

import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { PropertySearch } from "@/components/properties/PropertySearch";

type Props = Parameters<typeof PlaceCascade>[0];
const draw = (over: Partial<Props>) =>
  renderToStaticMarkup(createElement(PlaceCascade, { value: { city: "", district: "" }, onChange: () => {}, ...over }));
/** Each rung's name and the class its span carries, in order. */
const names = (html: string) => [...html.matchAll(/<span class="([^"]*)">([^<]+)<\/span>/g)].map((m) => [m[2], m[1]]);
const selects = (html: string) => [...html.matchAll(/<select[^>]*class="([^"]*)"/g)].map((m) => m[1]);

describe("PlaceCascade in a filter bar", () => {
  it("names its three rungs for a screen reader only, as the bar's other selects do", () => {
    expect(names(draw({ mode: "filter" }))).toEqual([
      ["المنطقة", "sr-only"],
      ["المدينة", "sr-only"],
      ["الحي", "sr-only"],
    ]);
  });

  it("and each first option says what it narrows, so the names are not lost to a sighted reader", () => {
    const html = draw({ mode: "filter", districts: false });
    expect(names(html).map(([n]) => n)).toEqual(["المنطقة", "المدينة"]);
    expect(html).toContain('<option value="" selected="">كل المناطق</option>');
    expect(html).toContain('<option value="" selected="">كل المدن</option>');
  });

  it("keeps the browser's arrow on every select, in a bar and in a form", () => {
    for (const mode of ["filter", "form"] as const) {
      const classes = selects(draw({ mode }));
      expect(classes, mode).toHaveLength(3);
      for (const c of classes) expect(c, mode).not.toContain("appearance-none");
    }
  });

  it("a caller's own label class still wins in a bar (the home search names its rungs)", () => {
    const html = draw({ mode: "filter", labelClassName: "mb-1 block text-[11px] font-bold text-ink-faint" });
    for (const [, cls] of names(html)) expect(cls).toBe("mb-1 block text-[11px] font-bold text-ink-faint");
  });

  it("the home search's three place selects keep their arrow too", () => {
    const html = renderToStaticMarkup(createElement(PropertySearch));
    const place = selects(html).filter((c) => c.includes("bg-ground"));
    expect(place).toHaveLength(3);
    for (const c of place) expect(c).not.toContain("appearance-none");
  });
});

describe("PlaceCascade in a form", () => {
  it("shows each rung's name above its select", () => {
    for (const [n, cls] of names(draw({ mode: "form" }))) {
      expect(cls, n).toBe("mb-1 block text-[11px] font-bold text-ink-faint");
    }
  });
});
