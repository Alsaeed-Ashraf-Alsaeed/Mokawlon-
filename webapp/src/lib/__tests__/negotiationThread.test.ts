// منصة مقاولون — «مسار العرض» on an offer's card, drawn as the server sends the page (the app's negotiation_thread.dart at
// df402eb95): the path on EVERY offer, talked over or not — the offer sent, each move of the price talk oldest first as a
// sentence with its time and its message in a bubble, the site visit while one is in play with its card in its step, and the
// last step: the decision, or what became of the offer (accepted, refused and closed for good, another chosen, withdrawn and
// closed for good) — to each side in its own words; above the steps, once the price was talked over, the price that stands,
// the first price struck once it moved, and where the talk stands in its tone; and the answers as the page first draws them,
// before any script, in the step that waits on them.
import { describe, it, expect, vi } from "vitest";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromJson, type QuoteRound } from "@/lib/models/application";
import type { PathOffer } from "@/lib/models/offerPath";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { PriceTalkActions } from "@/components/offers/PriceTalkActions";

const NOW = new Date("2026-11-18T10:00:00.000Z");
const round = (by: QuoteRound["by"], kind: QuoteRound["kind"], price: number, at: string, note = "", durationDays = 0): QuoteRound =>
  ({ by, kind, price, durationDays, note, at });
const offer = (rounds: QuoteRound[], extra: Record<string, unknown> = {}, lostToHire = false): PathOffer => ({
  ...applicationFromJson({ status: "pending", price: 200000, durationDays: 45, date: "2026-11-18T07:00:00.000Z", rounds, ...extra }, ""),
  apiId: "q1",
  lostToHire,
});
/** The customer's 190,000 for 30 days, then the contractor's 195,000, which the door made the offer's price. */
const talk = () => offer([
  round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z", "  أقل قليلاً  ", 30),
  round("contractor", "counter", 195000, "2026-11-18T09:00:00.000Z", "آخر سعر"),
], { price: 195000 });
const draw = (o: PathOffer, viewerIsCustomer: boolean, answers?: React.ReactNode, visit?: React.ReactNode) =>
  renderToStaticMarkup(createElement(NegotiationThread, { offer: o, viewerIsCustomer, answers, visit, now: NOW }));
/** The markup without the hoisted stylesheet, whose rules name every class. */
const body = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
/** The text of the markup, tags out. */
const words = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean);

/** The dart file as the repo at this commit has it. */
const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
/** The path's steps in the markup, top to bottom: the app's key, and whether it is the step drawn «now». */
const stepsOf = (html: string) => [...html.matchAll(/<li data-step="(\w+)"( data-now="")?/g)].map((m) => ({ key: m[1], now: m[2] !== undefined }));
/** The state line's own paragraph (role="status"), whose tone the talk's state gives. */
const pill = (html: string) => /<p role="status" class="([^"]*)"/.exec(html)?.[1] ?? null;

describe("«مسار العرض» to the customer, «مسار عرضك» to the contractor: the talk, to each side", () => {
  it("every offer has its path: no talk, the offer sent and the decision — no price header, no state line", () => {
    const html = body(draw(offer([]), true));
    expect(words(html)).toEqual(["مسار العرض", "أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات", "قرارك", "اقبل العرض أو ارفضه"]);
    expect(pill(html)).toBeNull();
    expect(html).not.toContain("السعر الحالي");
    expect(stepsOf(html)).toEqual([{ key: "talkMove0", now: false }, { key: "offerPathOutcome", now: false }]);
    expect(words(body(draw(offer([]), false)))).toEqual(
      ["مسار عرضك", "أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات", "قرار العميل", "يقبل العرض أو يختار غيره"]);
  });

  it("to the customer: the price that stands, whose answer it waits on, then every move oldest first with its time and message, the decision last", () => {
    const html = body(draw(talk(), true));
    expect(words(html)).toEqual([
      "مسار العرض",
      "السعر الحالي: 195,000 ريال",
      "بانتظار ردك",
      // The contractor's own price moved the offer's, so its first price is no longer known: none is said.
      "أرسل المقاول عرضه", "منذ 3 ساعات",
      "اقترحتَ 190,000 ريال · 30 يومًا", "منذ ساعتين", "«أقل قليلاً»",
      "اقترح المقاول 195,000 ريال", "منذ ساعة", "«آخر سعر»",
      "قرارك", "اقبل العرض أو ارفضه",
    ]);
    // Amber while it waits on the viewer, its dot breathing; no round counter.
    expect(pill(html)).toContain("text-[#B26A00]");
    expect(html).toContain("mk-talk-pulse");
    expect(html).not.toMatch(/من 20|من 8/);
    // The step of the other side's price (amber) is not «now» while no answers are drawn in it.
    expect(stepsOf(html).map((x) => x.key)).toEqual(["talkMove0", "talkMove1", "talkMove2", "offerPathOutcome"]);
  });

  it("to the contractor: the same moves in their words; the customer's answer awaited, in the secondary ink and still", () => {
    const html = body(draw(talk(), false));
    expect(words(html)).toEqual([
      "مسار عرضك",
      "السعر الحالي: 195,000 ريال",
      "بانتظار رد العميل",
      "أرسلتَ عرضك", "منذ 3 ساعات",
      "اقترح العميل 190,000 ريال · 30 يومًا", "منذ ساعتين", "«أقل قليلاً»",
      "اقترحتَ 195,000 ريال", "منذ ساعة", "«آخر سعر»",
      "قرار العميل", "يقبل العرض أو يختار غيره",
    ]);
    expect(pill(html)).toContain("text-ink-muted");
    expect(html).not.toContain("mk-talk-pulse");
    expect(pill(html)).not.toContain("text-[#B26A00]");
  });

  it("the offer's first terms said while only the customer's price moved, and nothing struck: the price that stands is still the offer's", () => {
    const html = draw(offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z")]), false);
    expect(words(html).slice(0, 5)).toEqual(["مسار عرضك", "السعر الحالي: 200,000 ريال", "بانتظار ردك", "أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات"]);
    expect(html).not.toContain("<del");
  });

  it("agreed: «تم الاتفاق على X ريال» in green with its check, the acceptance in green and a refusal of a price in blue-grey", () => {
    const agreed = offer([
      round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"),
      round("contractor", "accepted", 190000, "2026-11-18T09:00:00.000Z"),
    ], { price: 190000 });
    const html = body(draw(agreed, true));
    expect(words(html)).toEqual([
      "مسار العرض",
      "السعر الحالي: 190,000 ريال", "تم الاتفاق على 190,000 ريال", "أرسل المقاول عرضه", "منذ 3 ساعات",
      "اقترحتَ 190,000 ريال", "منذ ساعتين", "وافق المقاول على سعرك 190,000 ريال", "منذ ساعة",
      "قرارك", "اقبل العرض أو ارفضه",
    ]);
    expect(pill(html)).toContain("bg-[#2E7D32]/10 text-[#2E7D32]");
    expect(html).not.toContain("mk-talk-pulse");
    // The agreement's dot: green, as the app's handshake.
    expect(html).toContain("bg-[#E6F2E7] text-[#2E7D32]");
    const refused = body(draw(offer([round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"), round("contractor", "declined", 0, "2026-11-18T09:00:00.000Z", "أقل من التكلفة")]), true));
    // After a refusal nobody's price waits: no state line at all.
    expect(words(refused)).toEqual([
      "مسار العرض",
      "السعر الحالي: 200,000 ريال", "أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا", "منذ 3 ساعات", "اقترحتَ 190,000 ريال", "منذ ساعتين",
      "رفض المقاول السعر المقترح 190,000 ريال", "منذ ساعة", "«أقل من التكلفة»",
      "قرارك", "اقبل العرض أو ارفضه",
    ]);
    expect(pill(refused)).toBeNull();
    // A refusal of a price is the app's blue-grey, its bubble edged in the same colour; the offer itself is still undecided.
    expect(refused).toContain("bg-[#EBEFF1] text-[#546E7A]");
    expect(refused).toContain("border-[#546E7A]/50");
  });

  it("twenty rounds: «انتهت جولات التفاوض»; a decided offer waits on nobody; a moment that does not parse has no time", () => {
    const twenty = offer(Array.from({ length: 20 }, (_, i) => round(i % 2 ? "contractor" : "customer", "counter", 100000 + i, "2026-11-18T09:00:00.000Z")));
    expect(words(draw(twenty, true))[2]).toBe("انتهت جولات التفاوض");
    const decided = draw(offer([round("customer", "counter", 190000, "")], { status: "approved", date: "" }), false);
    expect(words(decided)).toEqual([
      "مسار عرضك", "السعر الحالي: 200,000 ريال", "أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا", "اقترح العميل 190,000 ريال",
      "العميل قبل عرضك", "تواصل مع العميل في المحادثة لبدء التنفيذ",
    ]);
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

describe("what became of the offer is the path's last step, to each side (0485, 0510)", () => {
  const CASES: { status: string; lost: boolean; customer: [string, string]; contractor: [string, string]; now: boolean; tone: string }[] = [
    { status: "pending", lost: false, now: false, tone: "bg-[#EFEFEF] text-[#757575]",
      customer: ["قرارك", "اقبل العرض أو ارفضه"], contractor: ["قرار العميل", "يقبل العرض أو يختار غيره"] },
    { status: "approved", lost: false, now: true, tone: "bg-[#2E7D32] text-white",
      customer: ["قبلت هذا العرض", "تواصل مع المقاول في المحادثة لبدء التنفيذ"], contractor: ["العميل قبل عرضك", "تواصل مع العميل في المحادثة لبدء التنفيذ"] },
    // Refused on its own: closed for good — the contractor edits none and sends no other (0510).
    { status: "rejected", lost: false, now: true, tone: "bg-[#C62828] text-white",
      customer: ["رفضت هذا العرض", "أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك"],
      contractor: ["رفض العميل عرضك", "أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع"] },
    { status: "rejected", lost: true, now: true, tone: "bg-[#616161] text-white",
      customer: ["اخترت عرضًا آخر", "أُغلق هذا العرض بعد قبولك عرضًا آخر"], contractor: ["اختار العميل عرضًا آخر", "شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله"] },
    // Withdrawn: closed for good — it cannot be accepted, and its contractor cannot apply again (0510).
    { status: "withdrawn", lost: false, now: true, tone: "bg-[#546E7A] text-white",
      customer: ["المقاول سحب عرضه", "لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى"],
      contractor: ["سحبت العرض", "لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى"] },
  ];
  for (const c of CASES) {
    it(`${c.status}${c.lost ? " (not picked)" : ""}: the offer sent, then «${c.customer[0]}» — last, drawn now unless it still waits`, () => {
      for (const [viewer, words_] of [[true, c.customer], [false, c.contractor]] as const) {
        const html = body(draw(offer([], { price: 40000, durationDays: 0, status: c.status }, c.lost), viewer));
        expect(words(html), String(viewer)).toEqual([
          viewer ? "مسار العرض" : "مسار عرضك",
          viewer ? "أرسل المقاول عرضه بـ 40,000 ريال" : "أرسلتَ عرضك بـ 40,000 ريال",
          "منذ 3 ساعات", ...words_,
        ]);
        // The outcome is the last step, and the only one drawn «now» unless the decision still waits.
        expect(stepsOf(html), String(viewer)).toEqual([{ key: "talkMove0", now: false }, { key: "offerPathOutcome", now: c.now }]);
        expect(html).toContain(c.tone);
        // No talk, so no price header and no state line.
        expect(html).not.toContain("السعر الحالي");
        expect(pill(html)).toBeNull();
      }
    });
  }

  it("a talked-over offer the customer then refused: the moves in order, the visit, then «رفضت هذا العرض» last", () => {
    const refused = offer([
      round("customer", "counter", 36000, "2026-11-18T08:00:00.000Z", "ميزانيتي محدودة"),
      round("contractor", "declined", 0, "2026-11-18T09:00:00.000Z"),
    ], { status: "rejected" });
    const html = body(draw(refused, true, undefined, createElement("div", { "data-visit-card": "" }, "بطاقة المعاينة")));
    // After the contractor's refusal of a price nobody's price waits, so no state line; the offer's own terms are said.
    expect(words(html).filter((w) => !w.startsWith("منذ"))).toEqual([
      "مسار العرض", "السعر الحالي: 200,000 ريال",
      "أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا", "اقترحتَ 36,000 ريال", "«ميزانيتي محدودة»", "رفض المقاول السعر المقترح 36,000 ريال",
      "زيارة الموقع", "بطاقة المعاينة",
      "رفضت هذا العرض", "أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك",
    ]);
    expect(stepsOf(html).map((x) => x.key)).toEqual(["talkMove0", "talkMove1", "talkMove2", "offerPathVisit", "offerPathOutcome"]);
    // The refusal is the last step, and no state line says anything about a price waiting on a decided offer.
    expect(stepsOf(html).at(-1)).toEqual({ key: "offerPathOutcome", now: true });
  });
});

describe("the site visit's step, with its card in it", () => {
  const card = createElement("div", { "data-visit-card": "" }, "بطاقة المعاينة");
  const AT = "2026-11-20T09:00:00.000Z"; // 12:00 on the 20th in Riyadh
  it("none drawn, no step; a visit in play, its card in its step before the decision", () => {
    expect(stepsOf(draw(offer([]), true)).map((x) => x.key)).not.toContain("offerPathVisit");
    const html = body(draw({ ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: false }, true, undefined, card));
    expect(stepsOf(html)).toEqual([{ key: "talkMove0", now: false }, { key: "offerPathVisit", now: true }, { key: "offerPathOutcome", now: false }]);
    // The card is inside the visit's own <li>.
    expect(/<li data-step="offerPathVisit"[^]*?data-visit-card[^]*?<\/li>/.test(html)).toBe(true);
    expect(html.indexOf("data-visit-card")).toBeLessThan(html.indexOf("قرارك"));
  });

  it("who proposed it, and who waits: the contractor's proposal waits on the customer, the customer's own waits on the contractor", () => {
    const theirs = words(body(draw({ ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: false }, true, undefined, card)));
    expect(theirs).toContain("المقاول اقترح زيارة الموقع");
    expect(theirs).toContain("20 نوفمبر — بانتظار تأكيدك");
    const mine = body(draw({ ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: true }, true, undefined, card));
    expect(words(mine)).toContain("اقترحت زيارة الموقع");
    expect(words(mine)).toContain("20 نوفمبر — بانتظار رد المقاول");
    expect(stepsOf(mine).find((x) => x.key === "offerPathVisit")?.now).toBe(false);
    // To the contractor the other side is the customer.
    expect(words(body(draw({ ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: false }, false, undefined, card)))).toContain("العميل اقترح زيارة الموقع");
  });

  it("confirmed: «زيارة الموقع مؤكدة» with the day; declined: «زيارة الموقع» alone, nothing waiting", () => {
    const confirmed = body(draw(offer([], { visitStatus: "confirmed", visitAt: AT }), true, undefined, card));
    expect(words(confirmed)).toEqual(expect.arrayContaining(["زيارة الموقع مؤكدة", "20 نوفمبر"]));
    expect(stepsOf(confirmed).find((x) => x.key === "offerPathVisit")?.now).toBe(false);
    const declined = body(draw(offer([], { visitStatus: "declined", visitAt: AT }), true, undefined, card));
    expect(words(declined)).toEqual(expect.arrayContaining(["زيارة الموقع"]));
    expect(words(declined)).not.toContain("زيارة الموقع مؤكدة");
    expect(stepsOf(declined).find((x) => x.key === "offerPathVisit")?.now).toBe(false);
  });
});

describe("the viewer's answers, in the step that waits on them", () => {
  it("drawn in the other side's last move, which is then the step drawn now; none handed, none drawn", () => {
    const html = draw(talk(), true, createElement("p", { "data-answers": "" }, "الأجوبة"));
    // The state line says where the talk stands; the answers are in the contractor's price's own step, under its words.
    expect(words(html).slice(0, 3)).toEqual(["مسار العرض", "السعر الحالي: 195,000 ريال", "بانتظار ردك"]);
    expect(words(html)).toContain("الأجوبة");
    expect(/<li data-step="talkMove2"[^]*?data-answers[^]*?<\/li>/.test(html)).toBe(true);
    expect(html.indexOf("data-answers")).toBeGreaterThan(html.indexOf("اقترح المقاول 195,000 ريال"));
    expect(html.indexOf("data-answers")).toBeLessThan(html.indexOf("قرارك"));
    expect(stepsOf(html).find((x) => x.key === "talkMove2")?.now).toBe(true);
    expect(draw(talk(), true)).not.toContain("empty:hidden");
    expect(stepsOf(draw(talk(), true)).find((x) => x.key === "talkMove2")?.now).toBe(false);
  });

  it("with no move of the other side's waiting on the viewer, the answers sit under the state line, not in a step", () => {
    // The viewer is the contractor, and it is the contractor's own price that waits: nothing to answer in any step.
    const html = draw(talk(), false, createElement("p", { "data-answers": "" }, "الأجوبة"));
    expect(words(html).slice(0, 4)).toEqual(["مسار عرضك", "السعر الحالي: 195,000 ريال", "بانتظار رد العميل", "الأجوبة"]);
    expect(stepsOf(html).every((x) => !x.now)).toBe(true);
  });

  it("PriceTalkActions in the slot, as the server draws the card: the three answers naming the price on the table, and no sheet yet", () => {
    const o = talk();
    const html = draw(o, true, createElement(PriceTalkActions, { side: "customer", requestId: "p1", offer: o }));
    expect(words(html)).toEqual(expect.arrayContaining(["قبول السعر 195,000 ريال", "رفض السعر", "سعر آخر"]));
    expect(words(html).indexOf("قبول السعر 195,000 ريال")).toBe(words(html).indexOf("اقترح المقاول 195,000 ريال") + 2 + 1);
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
  it("each step rises in after the one before it; the keyframes once per page however many talks it draws; reduced motion stills them", () => {
    const html = draw(talk(), true);
    expect([...html.matchAll(/class="rise-in [^"]*" style="--i:(\d)"/g)].map((m) => m[1])).toEqual(["0", "1", "2", "3"]);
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
      expect(words(html).slice(0, 3)).toEqual(["مسار العرض", "السعر الحالي: 195,000 ريال", "200,000 ريال"]);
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

describe("the words are the app's (negotiation_thread.dart at df402eb95)", () => {
  it("the outcome step's words, the customer's three closing lines, the path's titles and its keys", () => {
    const d = dart("ui/widgets/quotes/negotiation_thread.dart");
    for (const w of [
      "title: 'قرارك', sub: 'اقبل العرض أو ارفضه',", "title: 'قرار العميل', sub: 'يقبل العرض أو يختار غيره',",
      "title: 'قبلت هذا العرض', sub: 'تواصل مع المقاول في المحادثة لبدء التنفيذ',",
      "title: 'العميل قبل عرضك', sub: 'تواصل مع العميل في المحادثة لبدء التنفيذ',",
      "title: 'اخترت عرضًا آخر', sub: kCustomerNotPickedLine,", "title: 'اختار العميل عرضًا آخر', sub: kNotPickedClosedLine,",
      "title: 'رفضت هذا العرض', sub: kCustomerRefusedLine,", "title: 'رفض العميل عرضك', sub: kRefusedClosedLine,",
      "title: 'المقاول سحب عرضه', sub: kCustomerWithdrawnLine,", "title: 'سحبت العرض', sub: kWithdrawnClosedLine,",
      "const String kCustomerRefusedLine = 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك';",
      "const String kCustomerNotPickedLine = 'أُغلق هذا العرض بعد قبولك عرضًا آخر';",
      "const String kCustomerWithdrawnLine = 'لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى';",
      "viewerIsCustomer ? 'مسار العرض' : 'مسار عرضك'",
      "title: switch (q.visitStatus) {", "SiteVisitStatus.confirmed => 'زيارة الموقع مؤكدة',",
      "SiteVisitStatus.proposed => mine ? 'اقترحت زيارة الموقع' : '$other اقترح زيارة الموقع',", "_ => 'زيارة الموقع',",
      "SiteVisitStatus.proposed when at != null => '${quoteDateWord(at)} — ${mine ? 'بانتظار رد $other' : 'بانتظار تأكيدك'}',",
      "SiteVisitStatus.confirmed when at != null => quoteDateWord(at),",
      "final String other = viewerIsCustomer ? 'المقاول' : 'العميل';",
      "RoundKind.counter => (Icons.forum, mine ? AppTheme.accent : _amber),", "RoundKind.accepted => (Icons.handshake_outlined, _green),",
      "RoundKind.declined => (Icons.do_not_disturb_on_outlined, Colors.blueGrey.shade600),",
      "final bool answersInStep = answers != null && q.rounds.isNotEmpty && q.awaitingRoundFrom == me;",
      "now: q.visitStatus == SiteVisitStatus.proposed && !mine,",
    ]) expect(d.replace(/\s+/g, " "), w).toContain(w.replace(/\s+/g, " "));
    // The closing lines of the contractor's side are applications_section.dart's, which the contractor's own page draws too.
    const section = dart("ui/widgets/applications_section.dart");
    for (const w of [
      "const String kRefusedClosedLine = 'أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع';",
      "const String kWithdrawnClosedLine = 'لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى';",
      "const String kNotPickedClosedLine = 'شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله';",
    ]) expect(section, w).toContain(w);
  });
});

// The path's dots and lines as the app draws them (path_step.dart: the dot is the step's colour where the step is `now`, that
// colour at 12% over white otherwise; the line down from it is every step's but the last's), in the colours of negotiation_thread.dart.
// The words were pinned, the colours only as Dart text (B1, B2 and C1 of the second review of push #6 kept every test green: the
// two sides' prices swapped, the visit in the accent, the last step drawing a line down).
describe("the path's dots and lines, step by step (path_step.dart, negotiation_thread.dart)", () => {
  /** Each step's dot classes and whether it draws a line down, by the step's key. */
  const dots = (html: string): Record<string, { dot: string; line: boolean }> => Object.fromEntries(
    body(html).split('<li data-step="').slice(1).map((chunk) => {
      const dot = /<span aria-hidden="true" class="absolute start-0 top-0 grid size-8 place-items-center rounded-full ([^"]*)"/.exec(chunk)?.[1] ?? "";
      return [chunk.slice(0, chunk.indexOf('"')), { dot, line: chunk.includes("absolute bottom-0 start-[15px]") }];
    }));
  /** The dot of a step that is `now`: filled; and of one that is not: its colour at 12% over white, the icon in the colour. */
  const filled = (hex: string) => `bg-[${hex}] text-white shadow-soft`;
  const AMBER = "B26A00", BLUE = "1565C0";
  const ACCENT_SOFT = "bg-accent-soft text-accent";
  const AMBER_SOFT = "bg-[#FBF0E0] text-[#B26A00]";
  const BLUE_SOFT = "bg-[#E3EDF9] text-[#1565C0]";
  const AT = "2026-11-20T09:00:00.000Z";
  const card = createElement("div", { "data-visit-card": "" }, "بطاقة المعاينة");

  it("the colours are the Dart's: amber, blue, green and red as written, the greys and the blue-grey as Material's shades", () => {
    const d = dart("ui/widgets/quotes/negotiation_thread.dart");
    for (const w of [
      "const Color _amber = Color(0xFFB26A00);", "const Color _blue = Color(0xFF1565C0);", "const Color _green = Color(0xFF2E7D32);",
      "const Color _red = Color(0xFFC62828);",
      "RoundKind.counter => (Icons.forum, mine ? AppTheme.accent : _amber),",
      "RoundKind.accepted => (Icons.handshake_outlined, _green),",
      "RoundKind.declined => (Icons.do_not_disturb_on_outlined, Colors.blueGrey.shade600),",
      "      icon: Icons.event,\n      colour: _blue,",
    ]) expect(d, w).toContain(w);
  });

  it("a price is the viewer's own in the accent and the other side's in amber, to either side; the one that waits is filled", () => {
    // The customer's 190,000, then the contractor's 195,000, which waits on the customer.
    const customer = dots(draw(talk(), true, createElement("div", null, "ردود")));
    expect(customer.talkMove0.dot).toBe(ACCENT_SOFT);
    expect(customer.talkMove1.dot, "the customer's own price").toBe(ACCENT_SOFT);
    expect(customer.talkMove2.dot, "the contractor's price waits on the customer: amber, filled").toBe(filled(`#${AMBER}`));
    const contractor = dots(draw(talk(), false));
    expect(contractor.talkMove1.dot, "the customer's price, to the contractor").toBe(AMBER_SOFT);
    expect(contractor.talkMove2.dot, "the contractor's own price").toBe(ACCENT_SOFT);
  });

  it("an agreement is green and a refusal of a price blue-grey, whoever made it", () => {
    const agreed = offer([
      round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"),
      round("contractor", "accepted", 190000, "2026-11-18T09:00:00.000Z"),
    ], { price: 190000 });
    const declined = offer([
      round("customer", "counter", 190000, "2026-11-18T08:00:00.000Z"),
      round("contractor", "declined", 0, "2026-11-18T09:00:00.000Z"),
    ]);
    for (const viewer of [true, false]) {
      expect(dots(draw(agreed, viewer)).talkMove2.dot, `agreed, customer=${viewer}`).toBe("bg-[#E6F2E7] text-[#2E7D32]");
      expect(dots(draw(declined, viewer)).talkMove2.dot, `declined, customer=${viewer}`).toBe("bg-[#EBEFF1] text-[#546E7A]");
    }
  });

  it("the site visit is the app's blue, filled while it waits on the viewer, tinted once confirmed or proposed by the viewer", () => {
    const theirs = { ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: false };
    expect(dots(draw(theirs, true, undefined, card)).offerPathVisit.dot, "proposed by the other, waiting on the viewer").toBe(filled(`#${BLUE}`));
    expect(dots(draw({ ...theirs, visitProposedByMe: true }, true, undefined, card)).offerPathVisit.dot, "proposed by the viewer").toBe(BLUE_SOFT);
    expect(dots(draw(offer([], { visitStatus: "confirmed", visitAt: AT }), true, undefined, card)).offerPathVisit.dot, "confirmed").toBe(BLUE_SOFT);
  });

  it("every step draws its line down but the last, however many steps there are", () => {
    const paths = [
      draw(offer([]), true),
      draw(talk(), true),
      draw(talk(), false),
      draw({ ...offer([], { visitStatus: "proposed", visitAt: AT }), visitProposedByMe: false }, true, undefined, card),
      draw(offer([], { status: "rejected" }), false),
    ];
    for (const html of paths) {
      const steps = Object.entries(dots(html));
      expect(steps.length).toBeGreaterThanOrEqual(2);
      expect(steps.at(-1)![0]).toBe("offerPathOutcome");
      expect(steps.map(([, s]) => s.line)).toEqual([...steps.slice(0, -1).map(() => true), false]);
    }
  });
});

// PathStep is drawn by the customer's offers list, a client component: it reads its colours from a small module, not from
// QuoteJourney, the server page's component, whose imports (CountUp, the rail, the standing) it would pull into that graph
// (the second review of push #6, L6).
describe("PathStep takes its colours from the shared module, not from the server component", () => {
  const src = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");
  it("PathStep and QuoteJourney both import TONE from myQuote/tone, which imports nothing but a type", () => {
    expect(src("components/offers/PathStep.tsx")).toContain('import { TONE } from "@/components/me/myQuote/tone";');
    expect(src("components/offers/PathStep.tsx")).not.toContain("QuoteJourney");
    expect(src("components/me/myQuote/QuoteJourney.tsx")).toContain('import { TONE } from "./tone";');
    expect(src("components/me/myQuote/QuoteJourney.tsx")).not.toContain("export const TONE");
    const tone = src("components/me/myQuote/tone.ts");
    expect([...tone.matchAll(/^import .*$/gm)].map((m) => m[0])).toEqual(['import type { StepTone } from "@/lib/models/quoteJourney";']);
    expect(tone).toContain("export const TONE");
  });
});
