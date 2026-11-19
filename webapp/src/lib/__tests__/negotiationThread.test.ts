// منصة مقاولون — the price talk on an offer's card, drawn as the server sends the page (the app's negotiation_thread.dart at
// 74970d0a): the price that stands, the first price struck once it moved, where the talk stands in its tone, the viewer's
// answers under it, then every move oldest first as a sentence with its time and its message in a bubble — to each side
// in its own words; and the answers as the page first draws them, before any script.
import { describe, it, expect, vi } from "vitest";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { applicationFromJson, type Application, type QuoteRound } from "@/lib/models/application";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { PriceTalkActions } from "@/components/offers/PriceTalkActions";

const NOW = new Date("2026-11-18T10:00:00.000Z");
const round = (by: QuoteRound["by"], kind: QuoteRound["kind"], price: number, at: string, note = "", durationDays = 0): QuoteRound =>
  ({ by, kind, price, durationDays, note, at });
const offer = (rounds: QuoteRound[], extra: Record<string, unknown> = {}): Application => ({
  ...applicationFromJson({ status: "pending", price: 200000, durationDays: 45, date: "2026-11-18T07:00:00.000Z", rounds, ...extra }, ""),
  apiId: "q1",
});
/** The customer's 190,000 for 30 days, then the contractor's 195,000, which the door made the offer's price. */
const talk = () => offer([
  round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z", "  أقل قليلاً  ", 30),
  round("contractor", "counter", 195000, "2026-11-18T09:00:00.000Z", "آخر سعر"),
], { price: 195000 });
const draw = (o: Application, viewerIsCustomer: boolean, answers?: React.ReactNode) =>
  renderToStaticMarkup(createElement(NegotiationThread, { offer: o, viewerIsCustomer, answers, now: NOW }));
/** The markup without the hoisted stylesheet, whose rules name every class. */
const body = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
/** The text of the markup, tags out. */
const words = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean);

describe("the talk, to each side", () => {
  it("no talk, no box", () => {
    expect(draw(offer([]), true)).toBe("");
  });

  it("to the customer: the price that stands, whose answer it waits on, then every move oldest first with its time and message", () => {
    const html = body(draw(talk(), true));
    expect(words(html)).toEqual([
      "السعر الحالي: 195,000 ريال",
      "بانتظار ردك",
      // The contractor's own price moved the offer's, so its first price is no longer known: none is said.
      "أرسل المقاول عرضه", "منذ 3 ساعات",
      "اقترحتَ 190,000 ريال · 30 يومًا", "منذ ساعتين", "«أقل قليلاً»",
      "اقترح المقاول 195,000 ريال", "منذ ساعة", "«آخر سعر»",
    ]);
    // Amber while it waits on the viewer, its dot breathing; no round counter.
    expect(html).toContain("text-[#B26A00]");
    expect(html).toContain("mk-talk-pulse");
    expect(html).not.toMatch(/من 20|من 8/);
  });

  it("to the contractor: the same moves in their words; the customer's answer awaited, in the secondary ink and still", () => {
    const html = body(draw(talk(), false));
    expect(words(html)).toEqual([
      "السعر الحالي: 195,000 ريال",
      "بانتظار رد العميل",
      "أرسلتَ عرضك", "منذ 3 ساعات",
      "اقترح العميل 190,000 ريال · 30 يومًا", "منذ ساعتين", "«أقل قليلاً»",
      "اقترحتَ 195,000 ريال", "منذ ساعة", "«آخر سعر»",
    ]);
    expect(html).toContain("text-ink-muted");
    expect(html).not.toContain("mk-talk-pulse");
    expect(html).not.toContain("text-[#B26A00]");
  });

  it("the offer's first terms said while only the customer's price moved, and nothing struck: the price that stands is still the offer's", () => {
    const html = draw(offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z")]), false);
    expect(words(html).slice(0, 4)).toEqual(["السعر الحالي: 200,000 ريال", "بانتظار ردك", "أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات"]);
    expect(html).not.toContain("<del");
  });

  it("agreed: «تم الاتفاق على X ريال» in green with its check, the acceptance in green and a refusal in red", () => {
    const agreed = offer([
      round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"),
      round("contractor", "accepted", 190000, "2026-11-18T09:00:00.000Z"),
    ], { price: 190000 });
    const html = body(draw(agreed, true));
    expect(words(html)).toEqual([
      "السعر الحالي: 190,000 ريال", "تم الاتفاق على 190,000 ريال", "أرسل المقاول عرضه", "منذ 3 ساعات",
      "اقترحتَ 190,000 ريال", "منذ ساعتين", "وافق المقاول على سعرك 190,000 ريال", "منذ ساعة",
    ]);
    expect(html).toContain("bg-[#2E7D32]/10 text-[#2E7D32]");
    expect(html).not.toContain("mk-talk-pulse");
    const refused = body(draw(offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"), round("contractor", "declined", 0, "2026-11-18T09:00:00.000Z", "أقل من التكلفة")]), true));
    // After a refusal nobody's price waits: no state line at all.
    expect(words(refused)).toEqual([
      "السعر الحالي: 200,000 ريال", "أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات", "اقترحتَ 190,000 ريال", "منذ ساعتين",
      "رفض المقاول السعر المقترح 190,000 ريال", "منذ ساعة", "«أقل من التكلفة»",
    ]);
    expect(refused).toContain("bg-[#B3261E]/10 text-[#B3261E]");
    expect(refused).toContain("border-[#B3261E]/50");
  });

  it("twenty rounds: «انتهت جولات التفاوض»; a decided offer waits on nobody; a moment that does not parse has no time", () => {
    const twenty = offer(Array.from({ length: 20 }, (_, i) => round(i % 2 ? "contractor" : "customer", "counter", 100000 + i, "2026-11-18T09:00:00.000Z")));
    expect(words(draw(twenty, true))[1]).toBe("انتهت جولات التفاوض");
    const decided = draw(offer([round("customer", "counter", 190000, "")], { status: "approved", date: "" }), false);
    expect(words(decided)).toEqual(["السعر الحالي: 200,000 ريال", "أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا", "اقترح العميل 190,000 ريال"]);
  });

  it("a message as it reached the card, trimmed in its bubble; a message of nothing but spaces has no bubble", () => {
    // Not through the parser, which trims on read: the box trims too, as the app's does (`note.trim()`).
    const raw = { ...offer([]), rounds: [round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z", "  \n أقل قليلاً \t "), round("contractor", "counter", 195000, "2026-11-18T09:00:00.000Z", "   ")] };
    const html = body(draw(raw, true));
    expect(words(html).filter((w) => w.startsWith("«"))).toEqual(["«أقل قليلاً»"]);
    expect(html.match(/border-s-\[2\.5px\]/g)).toHaveLength(1);
  });

  it("no price on the offer (after a visit): no «السعر الحالي»", () => {
    expect(draw(offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z")], { price: 0 }), true)).not.toContain("السعر الحالي");
  });
});

describe("the viewer's answers, under where the talk stands", () => {
  it("drawn between the state line and the moves; none handed, none drawn", () => {
    const html = draw(talk(), true, createElement("p", { "data-answers": "" }, "الأجوبة"));
    expect(words(html).slice(0, 3)).toEqual(["السعر الحالي: 195,000 ريال", "بانتظار ردك", "الأجوبة"]);
    expect(draw(talk(), true)).not.toContain("empty:hidden");
  });

  it("PriceTalkActions in the slot, as the server draws the card: the three answers naming the price on the table, and no sheet yet", () => {
    const o = talk();
    const html = draw(o, true, createElement(PriceTalkActions, { side: "customer", requestId: "p1", offer: o }));
    expect(words(html).slice(0, 5)).toEqual(["السعر الحالي: 195,000 ريال", "بانتظار ردك", "قبول السعر 195,000 ريال", "رفض السعر", "سعر آخر"]);
    expect(html).not.toContain('role="dialog"');
    // Nothing to answer: the slot is drawn empty and hidden by the stylesheet, so it holds no space.
    const theirs = draw(o, false, createElement(PriceTalkActions, { side: "contractor", requestId: "p1", offer: o }));
    expect(theirs).toContain('<div class="mt-3 empty:hidden"></div>');
  });

  it("the contractor's «سعر جديد» after a refusal; the customer's «سعر مقابل» before any price, where no talk is drawn", () => {
    const refused = offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"), round("contractor", "declined", 0, "2026-11-18T09:00:00.000Z")]);
    expect(words(renderToStaticMarkup(createElement(PriceTalkActions, { side: "contractor", requestId: "p1", offer: refused })))).toEqual(["سعر جديد"]);
    expect(words(renderToStaticMarkup(createElement(PriceTalkActions, { side: "customer", requestId: "p1", offer: offer([]) })))).toEqual(["سعر مقابل"]);
    expect(renderToStaticMarkup(createElement(PriceTalkActions, { side: "contractor", requestId: "p1", offer: offer([]) }))).toBe("");
  });
});

describe("the motion is the stylesheet's, and hides nothing", () => {
  it("each move rises in after the one before it; the keyframes once per page however many talks it draws; reduced motion stills them", () => {
    const html = draw(talk(), true);
    expect([...html.matchAll(/class="rise-in [^"]*" style="--i:(\d)"/g)].map((m) => m[1])).toEqual(["0", "1", "2"]);
    const page = renderToStaticMarkup(createElement(Fragment, null,
      createElement(NegotiationThread, { offer: talk(), viewerIsCustomer: true, now: NOW }),
      createElement(NegotiationThread, { offer: talk(), viewerIsCustomer: false, now: NOW })));
    expect(page.match(/data-href="mk-negotiation-thread"/g)).toHaveLength(1);
    const css = page.slice(page.indexOf("<style"), page.indexOf("</style>"));
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^]*\.mk-talk-strike::after \{ animation: none; transform: none; \}[^]*\.mk-talk-pulse \{ animation: none; opacity: 0; \}/);
    // Transform and opacity only.
    for (const kf of css.match(/@keyframes [^{]+\{[^@]*?\}\s*\}/g) ?? []) expect(kf.replace(/transform|opacity/g, "")).not.toMatch(/\b(width|height|top|left|margin|padding)\s*:/);
  });
});

describe("the first price, struck once the talk moved it", () => {
  it("beside the price that stands, only where offeredTerms still knows it, and never when it is the price that stands", async () => {
    vi.resetModules();
    vi.doMock("@/lib/models/priceTalk", async (original) => ({
      ...(await original<object>()),
      // A server that says what the offer was filed at (the app's filedPrice): no server does yet.
      offeredTerms: () => ({ price: 200000, days: 45 }),
    }));
    try {
      const { NegotiationThread: Struck } = await import("@/components/offers/NegotiationThread");
      const html = renderToStaticMarkup(createElement(Struck, { offer: talk(), viewerIsCustomer: true, now: NOW }));
      expect(words(html).slice(0, 2)).toEqual(["السعر الحالي: 195,000 ريال", "200,000 ريال"]);
      expect(html).toMatch(/<del class="mk-talk-strike[^"]*">200,000 ريال<\/del>/);
      // The same first price as the one that stands is not struck.
      const same = renderToStaticMarkup(createElement(Struck, { offer: { ...talk(), price: 200000 }, viewerIsCustomer: true, now: NOW }));
      expect(same).not.toContain("<del");
    } finally {
      vi.doUnmock("@/lib/models/priceTalk");
      vi.resetModules();
    }
  });
});
