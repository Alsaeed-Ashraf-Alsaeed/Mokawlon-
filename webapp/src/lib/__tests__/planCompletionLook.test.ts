// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «اكتمل المشروع» and its rating, as a browser gets them (react-dom/server), after D's look pass (worker D12, 20 Nov 2026): the
// app's verified mark before the title, its check drawing itself in and the mark popping in after the card; stars that lift and
// give under a press, a filled star popping in (its glyph drawn anew as it fills); the score's word rising in at each change; the
// words' field ringed in the brand's green. The send (V's MorphButton, the app's full-width 44px button) is held in planFlow.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PlanCompletionCard, RatingForm } from "@/components/me/PlanCompletionCard";

const done = {
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", completedAt: "2026-11-01T09:00:00.000Z", canReview: true,
  stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "paid", updatedAt: "", note: "", dueAt: "", photos: [] }],
} as never;
const card = () => renderToStaticMarkup(createElement(PlanCompletionCard, { role: "customer", plan: done, busy: false, onRate: () => {} }));
const form = () => renderToStaticMarkup(createElement(RatingForm, { role: "customer", busy: false, onRate: () => {} }));
const source = readFileSync(join(__dirname, "..", "..", "components/me/PlanCompletionCard.tsx"), "utf8");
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

describe("the rating: stars, the score's word, the words' field", () => {
  it("each star answers a 44px finger, lifts under the pointer and gives under a press", () => {
    const stars = [...form().matchAll(/<button type="button" title="\d" aria-label="\d" aria-pressed="false" class="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
    expect(stars).toHaveLength(5);
    for (const c of stars) for (const k of ["size-11", "transition-[transform,scale,background-color]", "hover:scale-110", "active:scale-95"]) expect(c, k).toContain(k);
  });

  it("a star that fills pops in: its glyph is keyed by its fill, so it is drawn anew and its `starting:` scale plays; none before a choice", () => {
    expect(form()).not.toContain("starting:scale-50");
    expect(source).toContain('<svg key={star <= stars ? "on" : "off"}');
    expect(source).toContain("className={star <= stars ? STAR_FILLS : undefined}");
    expect(source).toMatch(/const STAR_FILLS = "transition-\[scale\] [^"]*starting:scale-50";/);
  });

  it("the score's word rises in at each change (keyed by the score)", () => {
    expect(source).toContain("{stars > 0 && <p key={stars} className={`text-center text-sm font-bold text-accent ${WORD_ENTER}`}>{scoreWord(stars)}</p>}");
    expect(source).toMatch(/const WORD_ENTER = "transition-\[opacity,translate\] [^"]*starting:translate-y-1 starting:opacity-0";/);
  });

  it("the words' field rings in the brand's green on focus; its count stands at the end in even figures", () => {
    const html = form();
    const field = classes(html, /<textarea [^>]*class="([^"]*)"/);
    for (const k of ["transition-[border-color,box-shadow]", "focus:border-accent", "focus:shadow-[0_0_0_3px_rgba(48,101,67,0.14)]"]) expect(field, k).toContain(k);
    expect(html).toContain('<span class="self-end text-xs tabular-nums text-ink-faint">0 / 400</span>');
  });
});
