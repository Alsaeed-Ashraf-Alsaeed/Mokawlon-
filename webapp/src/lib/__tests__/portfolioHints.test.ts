// منصة مقاولون — «أعمالي السابقة»'s add form carries the app's two hints in its boxes, word for word as the Dart writes
// them (profile_sheets.dart, the add sheet's CustomField `hint`: «أسم المشروع......», «أضف تفاصيل أكثر عن المشروع......»),
// each in its own field, under the site's labels, which stay (the lead, 19 Nov 2026).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }),
}));

import { PORTFOLIO_COPY, PortfolioEditor } from "@/components/me/PortfolioEditor";

const SHEETS = readFileSync(
  join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/profile/profile_sheets.dart"), "utf8",
);
const literally = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("the add form's hints are the app's", () => {
  it("each is its own field's hint in the Dart: the name's on the name's box, the details' on the details' box", () => {
    expect(SHEETS).toMatch(new RegExp(
      `controller: nameController,\\n\\s*maxLength: _Limits\\.goodName,\\n\\s*hint: '${literally(PORTFOLIO_COPY.titleHint)}',`,
    ));
    expect(SHEETS).toMatch(new RegExp(
      `controller: commentController,\\n\\s*hint: '${literally(PORTFOLIO_COPY.noteHint)}',`,
    ));
  });

  it("the site draws them in its boxes, under its own labels «اسم المشروع» and «تفاصيل المشروع»", () => {
    const html = renderToStaticMarkup(createElement(PortfolioEditor, { initial: [] }));
    expect(html).toMatch(new RegExp(`>اسم المشروع<input[^>]*placeholder="${literally(PORTFOLIO_COPY.titleHint)}"`));
    expect(html).toMatch(new RegExp(`>تفاصيل المشروع<textarea[^>]*placeholder="${literally(PORTFOLIO_COPY.noteHint)}"`));
  });
});
