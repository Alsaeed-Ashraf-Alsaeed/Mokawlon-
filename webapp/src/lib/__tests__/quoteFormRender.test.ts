// منصة مقاولون — the quote sheet, its send button, the project page's bar and «تعديل عرضك» rendered by React's own server
// renderer (no stand-ins for its hooks), so what the function-run tests read is also what React draws: the five
// sections with their words and fields, no tax and no validity, the three faces of the send, the bar's skeleton while
// the quote is read, and a closed sheet drawing nothing on the server.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }) }));

describe("drawn by React", () => {
  it("the sheet's body: the title, the five sections in order, the fields, the summary, the send — and nothing of tax, validity or «شروط السعر»", async () => {
    const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
    const { initialValues } = await import("@/components/quote/quoteSheetModel");
    const initial = { ...initialValues(null, ""), total: 950000 };
    const context = { today: "2026-11-23", lockLine: null, wasDays: 0, budget: { budgetMin: 20000, budgetMax: 40000 }, startWindow: "خلال أسبوع" };
    const html = renderToStaticMarkup(h(QuoteSheetBody, { editing: false, mine: null, initial, context, send: async () => ({ ok: true as const }), onSent: () => {}, onClose: () => {} }));
    expect(html).toContain('id="quote-sheet-title"');
    expect(html).toContain("تقديم عرض سعر");
    const order = ["سعر إجمالي", "سعر بالبنود", "السعر الإجمالي", "ميزانية العميل: من 20,000 إلى 40,000 ريال", 'id="quote-total"', "أعلى من الميزانية بـ 910,000 ريال",
      "تفصيل السعر (اختياري)", "أضف بندًا", "مدة التنفيذ", "موعد البدء الذي طلبه العميل: خلال أسبوع", "تاريخ البدء", "تاريخ الانتهاء",
      "اتركها فارغة إذا كانت المدة بعد المعاينة", "المراحل (اختياري)", "حدد السعر والمدة أولًا لتقسيمهما على مراحل", "الضمان (اختياري)",
      "رسالتك للعميل", "950,000 ريال", "إرسال العرض"].map((t) => html.indexOf(t));
    expect(order.every((n) => n > 0), JSON.stringify(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The two first lines, pre-named; the quick names left.
    expect(html).toContain('value="المصنعية"');
    expect(html).toContain('value="المواد"');
    expect(html).toContain('data-quick="المعدات"');
    expect(html).not.toContain('data-quick="المصنعية"');
    expect(html).toContain('role="radiogroup"');
    for (const gone of ["الضريبة", "سريان", "ساري", "شروط السعر", "طريقة العرض", "alertdialog"]) expect(html, gone).not.toContain(gone);
  });

  it("«سعر بالبنود» with a period and a dated milestone: the locked sum, the period's days, the milestone's span and the live sum", async () => {
    const { QuoteSheetBody } = await import("@/components/quote/QuoteSheet");
    const { initialValues } = await import("@/components/quote/quoteSheetModel");
    const initial = { ...initialValues(null, ""), mode: "parts" as const, lines: [{ label: "المصنعية", amount: 50000 }],
      startsOn: "2026-12-01", endsOn: "2026-12-31", stages: [{ id: "p1", title: "الهدم", amount: 30000, durationDays: 0, note: "", endsOn: "2026-12-14" }] };
    const context = { today: "2026-11-23", lockLine: "بانتظار رد العميل على سعرك", wasDays: 0 };
    const html = renderToStaticMarkup(h(QuoteSheetBody, { editing: true, mine: null, initial, context, send: async () => ({ ok: true as const }), onSent: () => {}, onClose: () => {} }));
    for (const w of ["تعديل عرضك", "يُحسب تلقائيًا من مجموع البنود", "البنود", "المدة: 31 يومًا", "1 ديسمبر", "31 ديسمبر", 'value="الهدم"',
      "من 1 ديسمبر إلى 14 ديسمبر", "مجموع المراحل 30,000 من 50,000 · المتبقي 20,000 ريال", "بانتظار رد العميل على سعرك", "50,000 ريال · من 1 ديسمبر إلى 31 ديسمبر"]) {
      expect(html, w).toContain(w);
    }
    // The price is the lines' sum: no total to type, and no sum line under the lines.
    expect(html).not.toContain('id="quote-total"');
    expect(html).not.toContain("مجموع البنود 50,000");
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
