// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { RequestDescription } from "@/components/RequestDescription";

/**
 * A PROJECT'S DESCRIPTION ON ITS PAGE: public since 0316 (the owner, 29 September 2026, reversing
 * AM), so there are two states, empty and written, and the page shows exactly one. The line 0305's
 * gate drew in the text's place is asserted gone, written out rather than trusted to have gone with
 * the branch that drew it.
 */
const render = (details: string) => renderToStaticMarkup(createElement(RequestDescription, { details }));

describe("a project's description on its page", () => {
  it("EMPTY: a customer who wrote no brief has no section — not an empty one", () => {
    expect(render("")).toBe("");
  });

  it("WRITTEN: the brief as written, to every visitor — line breaks kept, and no line about who may read it", () => {
    const html = render("ترميم مطبخ\nمع تغيير البلاط");
    expect(html).toContain("تفاصيل المشروع");
    expect(html).toContain("ترميم مطبخ\nمع تغيير البلاط");
    expect(html).toContain("whitespace-pre-line");
    expect(html).not.toContain("وصف المشروع يظهر للمقاولين");
    expect(html).not.toContain("تسجيل الدخول");
    expect(html).not.toContain('href="/login"');
  });
});
