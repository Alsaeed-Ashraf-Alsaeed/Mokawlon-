// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { RequestDescription } from "@/components/RequestDescription";

/**
 * A PROJECT'S DESCRIPTION ON ITS PAGE (H5-0a): withheld, empty and written are three states,
 * and the page shows exactly one. Withheld is the database's answer to a caller who may not
 * read it (0305, the owner's AM) — it must say so, and must never render as an empty brief.
 */
const render = (details: string | null) => renderToStaticMarkup(createElement(RequestDescription, { details }));

describe("a project's description on its page", () => {
  it("WITHHELD: the section stays, says who reads the description, and offers the sign-in", () => {
    const html = render(null);
    expect(html).toContain("تفاصيل المشروع");
    expect(html).toContain("وصف المشروع يظهر للمقاولين بعد تسجيل الدخول.");
    expect(html).toContain('href="/login"');
    expect(html).not.toMatch(/null|undefined/);
  });

  it("EMPTY: a customer who wrote no brief has no section — not an empty one, and not the withheld line", () => {
    expect(render("")).toBe("");
  });

  it("WRITTEN: the brief as written, line breaks kept, and no sign-in line beside it", () => {
    const html = render("ترميم مطبخ\nمع تغيير البلاط");
    expect(html).toContain("ترميم مطبخ\nمع تغيير البلاط");
    expect(html).toContain("whitespace-pre-line");
    expect(html).not.toContain("تسجيل الدخول");
    expect(html).not.toContain('href="/login"');
  });
});
