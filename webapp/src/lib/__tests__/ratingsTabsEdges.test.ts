// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The ratings tab row past the edge (V10's note: at 390 «السلع (0)» stood 77px past the edge, cut, with nothing to say more lay
// there): each end that hides a tab fades, and none does while the row fits. The page is right to left, so the row starts at the
// right and `scrollLeft` runs from 0 there to minus the hidden width at the left. Expectations are written out.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));

import { RatingsTabs, TAB_FADES, tabEdges } from "@/components/ratings/RatingsTabs";

describe("which ends of the row hide a tab", () => {
  it("none while it fits, a pixel of rounding included", () => {
    expect(tabEdges(0, 350, 350)).toBe("none");
    expect(tabEdges(0, 351, 350)).toBe("none");
  });
  it("at its start (the right), the end hides «السلع (0)»: the end alone", () => {
    expect(tabEdges(0, 427, 350)).toBe("end");
  });
  it("scrolled part way: both ends", () => {
    expect(tabEdges(-30, 427, 350)).toBe("both");
  });
  it("scrolled to its end (the left): the start alone, a pixel of rounding included", () => {
    expect(tabEdges(-77, 427, 350)).toBe("start");
    expect(tabEdges(-76.5, 427, 350)).toBe("start");
  });
});

describe("the fade over each end", () => {
  it("the end's from the left edge, the start's from the right, both from both, none when nothing hides", () => {
    expect(TAB_FADES.none).toBeUndefined();
    expect(TAB_FADES.end).toBe("linear-gradient(to right, transparent, #000 2.5rem)");
    expect(TAB_FADES.start).toBe("linear-gradient(to left, transparent, #000 2.5rem)");
    expect(TAB_FADES.both).toBe("linear-gradient(to right, transparent, #000 2.5rem, #000 calc(100% - 2.5rem), transparent)");
  });
  it("drawn on the server with no fade and no scrollbar: the fade is read in the browser, from where the row is", () => {
    const tabs = [{ key: "all", label: "الكل (7)", href: "?" }, { key: "good", label: "السلع (0)", href: "?kind=good" }];
    const html = renderToStaticMarkup(createElement(RatingsTabs, { tabs, selected: "good" }));
    expect(html).toMatch(/<nav aria-label="أنواع التقييمات" data-edges="none" class="-mx-1 overflow-x-auto px-1 pb-1 \[scrollbar-width:none\]">/);
    expect(html).not.toContain("mask-image");
  });
});
