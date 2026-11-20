// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أعمالي السابقة» on a phone: «حذف» and «تعديل الصور» under each work, and the add form's «صور المشروع», each answer a
// 44px finger below 640px (A15's look pass measured all three at 38px at 390), and keep their look from sm up, where a
// pointer taps them. The label is a flex row so its words sit in the middle of the taller box.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }),
}));

import { PortfolioEditor, type PortfolioRow } from "@/components/me/PortfolioEditor";
import { EDIT_PHOTOS_COPY } from "@/components/me/ProjectPhotosEditor";

const ROW: PortfolioRow = {
  id: "w1", title: "ترميم فيلا في النرجس", note: "تنفيذ كامل", imageUrl: "https://img.invalid/p1.webp", photoCount: 2,
  gallery: [], isHidden: false,
};

/** The classes of each element of `tag` whose own first words are `words`. */
function controls(html: string, tag: "button" | "label", words: string): string[][] {
  const found: string[][] = [];
  for (const m of html.matchAll(new RegExp(`<${tag}\\b[^>]*\\bclass="([^"]*)"[^>]*>((?:<(?!/?${tag}\\b)[^>]*>)*)([^<]*)`, "g"))) {
    if (m[3].trim() === words) found.push(m[1].split(/\s+/));
  }
  return found;
}

describe("«أعمالي السابقة»'s controls on a phone", () => {
  const html = renderToStaticMarkup(createElement(PortfolioEditor, { initial: [ROW, { ...ROW, id: "w2" }] }));

  it("«حذف» and «تعديل الصور» under every work answer a 44px finger below sm, and keep their look from sm up", () => {
    const remove = controls(html, "button", "حذف");
    const photos = controls(html, "button", EDIT_PHOTOS_COPY.open);
    // CONTROL: one of each under each of the two works.
    expect(remove).toHaveLength(2);
    expect(photos).toHaveLength(2);
    for (const c of [...remove, ...photos]) {
      expect(c).toContain("max-sm:min-h-11");
      // From sm up the 38px box it was: no floor of any other width.
      expect(c.filter((k) => /^(?:[a-z-]+:)*min-h-/.test(k))).toEqual(["max-sm:min-h-11"]);
      expect(c).toContain("py-2");
    }
  });

  it("the add form's «صور المشروع» answers a 44px finger below sm, its words centred in the box", () => {
    const pick = controls(html, "label", "صور المشروع");
    expect(pick).toHaveLength(1);
    expect(pick[0]).toContain("max-sm:min-h-11");
    expect(pick[0]).toContain("inline-flex");
    expect(pick[0]).toContain("items-center");
    expect(pick[0].filter((k) => /^(?:[a-z-]+:)*min-h-/.test(k))).toEqual(["max-sm:min-h-11"]);
  });

  it("none of the three names a transition, so none owes `scale` one (transitionMoves.test.ts)", () => {
    for (const c of [...controls(html, "button", "حذف"), ...controls(html, "button", EDIT_PHOTOS_COPY.open), ...controls(html, "label", "صور المشروع")]) {
      expect(c.filter((k) => /transition/.test(k))).toEqual([]);
    }
  });
});
