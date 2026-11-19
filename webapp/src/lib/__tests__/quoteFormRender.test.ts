// منصة مقاولون — the quote sheet, its send button, the project page's bar and «تعديل عرضك» rendered by React's own server
// renderer (no stand-ins for its hooks), so what the function-run tests read is also what React draws: the five
// sections with their words and fields, no tax and no validity, the three faces of the send, the bar's skeleton while
// the quote is read, and a closed sheet drawing nothing on the server.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }) }));

describe("drawn by React", () => {
  it("the sheet's body: the title, the five sections in order, the fields, the send — and no tax or validity", async () => {
    const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
    const { fieldsFor } = await import("@/components/quote/quoteSheetModel");
    const html = renderToStaticMarkup(h(QuoteSheetBody, {
      editing: false, mine: null, initial: { ...fieldsFor(null, { message: "", materials: "unspecified" }), labour: "600000", price: "950000" },
      send: async () => ({ ok: true as const }), onSent: () => {}, onClose: () => {},
    }));
    expect(html).toContain('id="quote-sheet-title"');
    expect(html).toContain("تقديم عرض سعر");
    const order = ["السعر والمدة", "شروط السعر", "تفصيل التكلفة (اختياري)", "طريقة العرض", "رسالتك للعميل"].map((t) => html.indexOf(t));
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))).toBe(true);
    for (const w of ["اتركه فارغًا إذا كان السعر بعد المعاينة", "يُملأ تلقائيًا من تفصيل التكلفة، ويمكنك تعديله", "لم يحدد", "شامل المواد", "مصنعية فقط",
      "أخرى (نقل، تصاريح)", "عرض إجمالي", "عرض على مراحل", "سعر المشروع كاملًا", "هو نفسه السعر الإجمالي في الأعلى", "إرسال العرض",
      "مجموع البنود 600,000 ريال، والمبلغ المعلن 950,000 ريال", "خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر", "0/500"]) {
      expect(html, w).toContain(w);
    }
    expect(html).toContain('id="offer-price"');
    expect(html).toContain('role="radiogroup"');
    for (const gone of ["الضريبة", "سريان", "ساري", "صالح", "alertdialog"]) expect(html, gone).not.toContain(gone);
  });

  it("with milestones: the locked sums and the milestone's fields", async () => {
    const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
    const { fieldsFor, setStages } = await import("@/components/quote/quoteSheetModel");
    const initial = setStages(fieldsFor(null, { message: "", materials: "unspecified" }), [{ id: "p1", title: "الهدم", amount: 30000, durationDays: 14, note: "" }]);
    const html = renderToStaticMarkup(h(QuoteSheetBody, { editing: true, mine: null, initial, send: async () => ({ ok: true as const }), onSent: () => {}, onClose: () => {} }));
    for (const w of ["تعديل عرضك", "30,000 ريال", "14 يوم", "يُحسب تلقائيًا من مجموع أسعار المراحل", "يُحسب تلقائيًا من مجموع أيام المراحل", "المرحلة 1",
      "اسم المرحلة", "المدة بالأيام", "ماذا تشمل هذه المرحلة؟", "أضف مرحلة", "المجموع 30,000 ريال · 14 يوم"]) {
      expect(html, w).toContain(w);
    }
    expect(html).not.toContain("اتركه فارغًا إذا كان السعر بعد المعاينة");
  });

  it("the send's three faces", async () => {
    const { SendButton } = await import("@/components/quote/SendButton");
    const face = (phase: "idle" | "sending" | "sent") => renderToStaticMarkup(h(SendButton, { phase, onPress: () => {} }));
    expect(face("idle")).toContain("إرسال العرض");
    expect(face("idle")).not.toMatch(/\sdisabled=""/);
    expect(face("sending")).toContain("animate-spin");
    expect(face("sending")).toContain('aria-busy="true"');
    expect(face("sending")).toMatch(/\sdisabled=""/);
    expect(face("sent")).toContain("تم إرسال عرضك");
    expect(face("sent")).toContain('data-phase="sent"');
  });

  it("the project page's bar while its quote is read, and «تعديل عرضك» with its sheet closed", async () => {
    const { OfferFormLive } = await import("@/components/OfferFormLive");
    const bar = renderToStaticMarkup(h(OfferFormLive, { customerPhone: "", serviceDate: "p", customerName: "", projectSummary: "", projectLocation: "" }));
    expect(bar).toContain('aria-busy="true"');
    const { EditMyOffer } = await import("@/components/quote/EditMyOffer");
    expect(renderToStaticMarkup(h(EditMyOffer, { requestId: "p", filed: true }))).toContain("تعديل عرضك");
    const fresh = renderToStaticMarkup(h(EditMyOffer, { requestId: "p", filed: false }));
    expect(fresh).toContain("تقديم عرض سعر");
    expect(fresh).not.toContain("quote-sheet-title");
  });
});
