// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «اكتمل المشروع» as a browser gets it (react-dom/server), after D's look pass (worker D12, 20 Nov 2026): the app's verified mark
// before the title, its check drawing itself in and the mark popping in after the card. And its rating, which is ONE button since
// fixH (the owner, 23 Nov 2026: «projetc rating anywhere should be the same with the four criteria»): the app's outlined «قيّم …»
// with the rate_review mark, in the site's own look, opening the app's one box. The box's own look (stars that lift and give, the
// score's word, the words' field, the send) is held where the box is: customerRatingBox.test.ts, chatRatingBox.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanCompletionCard } from "@/components/me/PlanCompletionCard";

const done = {
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", completedAt: "2026-11-01T09:00:00.000Z", canReview: true,
  stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "paid", updatedAt: "", note: "", dueAt: "", photos: [] }],
} as never;
const card = (role: "customer" | "contractor" = "customer") =>
  renderToStaticMarkup(createElement(PlanCompletionCard, { role, plan: done, requestId: "p", busy: false, onRate: async () => ({ kind: "taken" as const }), onRated: () => {}, onNotTaken: () => {} }));
const classes = (html: string, re: RegExp) => (html.match(re)?.[1] ?? "").split(/\s+/);

describe("«اكتمل المشروع»: the app's verified mark", () => {
  it("stands before the title (the app's Row: the icon, then the words), in a disc that pops in after the card, its check drawing in", () => {
    const html = card();
    const head = html.slice(0, html.indexOf("</h2>"));
    expect(head).toMatch(
      /<span aria-hidden="true" class="[^"]*"><svg aria-hidden="true" viewBox="0 0 24 24"[^>]*><path d="M12 3l2\.4 1\.8[^"]*"><\/path><g class="check-draw"><path d="M8\.8 12\.2l2\.2 2\.2 4\.2-4\.2"><\/path><\/g><\/svg><\/span><h2 class="[^"]*">اكتمل المشروع$/,
    );
    // Drawn in that order too: a plain row, and neither the mark nor the title moved by an order or a reversed row.
    expect(head).toContain('<div class="flex items-center gap-3"><span aria-hidden="true"');
    expect(head.slice(head.indexOf('<div class="flex items-center gap-3">'))).not.toMatch(/(?:^|[\s"])(?:-?order-|flex-row-reverse|flex-col-reverse)/);
    const disc = classes(head, /<span aria-hidden="true" class="([^"]*)"><svg/);
    for (const k of ["text-accent", "transition-[opacity,scale]", "starting:scale-50", "starting:opacity-0", "motion-reduce:delay-0"]) expect(disc, k).toContain(k);
  });
});

describe("the rating: one outlined button, in the site's own look", () => {
  it("the button is full width on a phone and sits at the start from `sm`, a finger tall, outlined, round as the cards are", () => {
    for (const role of ["customer", "contractor"] as const) {
      const c = classes(card(role), /<button [^>]*data-plan-rate=""[^>]*class="([^"]*)"/);
      for (const k of ["btn", "btn-outline", "min-h-11", "w-full", "sm:w-auto", "sm:self-start", "rounded-2xl", "justify-center", "font-bold"]) expect(c, `${role} ${k}`).toContain(k);
    }
  });

  it("the app's rate_review mark stands before the words (the Row: the icon, then the label), drawn once and never read out", () => {
    const html = card();
    expect(html).toMatch(/<svg data-icon="rate_review_outlined" aria-hidden="true" viewBox="0 0 24 24"[^>]*class="size-\[17px\] shrink-0">[\s\S]*?<\/svg>قيّم المقاول<\/span>/);
    expect(html.match(/data-icon="rate_review_outlined"/g)).toHaveLength(1);
  });

  it("the card holds no form of its own: no star, no field, no count, no send", () => {
    const html = card();
    for (const form of ["<textarea", "<form", "aria-pressed", "type=\"submit\"", "/ 400"]) expect(html, form).not.toContain(form);
  });

  it("the button sits under the card's line, in the card (the app's Column: the title row, the line, the button)", () => {
    const html = card();
    expect(html.indexOf("</h2>")).toBeLessThan(html.indexOf("<p "));
    expect(html.indexOf("<p ")).toBeLessThan(html.indexOf("data-plan-rate"));
    expect(html.indexOf("data-plan-rate")).toBeLessThan(html.indexOf("</section>"));
  });
});
