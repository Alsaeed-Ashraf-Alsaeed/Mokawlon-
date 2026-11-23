// منصة مقاولون — the price talk in words (the app's negotiation_thread.dart at 74970d0a): every sentence the site says
// about a move, held to the Dart's words and run through each of its branches; and 0489's rules the talk stands on — twenty
// rounds, nothing after an agreement, a message counted in code points.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationFromJson, canCounter, canCounterAs, clampRoundNote, codePoints, isAgreed, MAX_QUOTE_ROUNDS, stagesPriced, type QuoteRound } from "@/lib/models/application";
import { formatRiyals, offeredTerms, quoteDaysLabel, talkAgo, talkOfferSentence, talkRoundSentence, talkStateLine } from "@/lib/models/priceTalk";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

const round = (by: QuoteRound["by"], kind: QuoteRound["kind"], price = 0, durationDays = 0, note = ""): QuoteRound =>
  ({ by, kind, price, durationDays, note, at: "2026-11-18T10:00:00Z" });
const offer = (rounds: QuoteRound[], over: Record<string, unknown> = {}) =>
  applicationFromJson({ status: "pending", price: 200000, durationDays: 45, rounds, ...over }, "c");

describe("the words are the app's", () => {
  it("each sentence's literal parts are negotiation_thread.dart's, and the days are quote_journey.dart's forms", () => {
    const thread = dart("ui/widgets/quotes/negotiation_thread.dart");
    for (const w of ["'أرسل المقاول عرضه'", "'أرسلتَ عرضك'", "' بـ ${formatRiyals(terms.price)}'", "'اقترحتَ'", "'اقترح $who'",
      "'وافقتَ على سعر $other${money(price)}'", "'وافق $who على سعرك${money(price)}'", "'رفضتَ السعر المقترح${money(price)}'",
      "'رفض $who السعر المقترح${money(price)}'", "'تم الاتفاق على ${formatRiyals(", "'انتهت جولات التفاوض'", "'بانتظار ردك'",
      "'بانتظار رد المقاول'", "'بانتظار رد العميل'"]) expect(thread, w).toContain(w);
    // Since ff3b3cf67 the days' words are quote_terms.dart's, and the offer's sentence says its period (plan §4).
    expect(dart("ui/widgets/quotes/quote_terms.dart")).toContain("String quoteDaysLabel(int n) => arabicCounted(n, const <String>['يوم واحد', 'يومان', 'أيام', 'يومًا']);");
    expect(thread).toContain("    if (q.hasPeriod)\n      ' · ${quotePeriodLabel(q.startsOn, q.endsOn, today: today ?? riyadhToday())}'\n    else if (terms != null && terms.days > 0)\n      ' · ${quoteDaysLabel(terms.days)}',");
    // At df402eb95 the move is a PathStep (the contractor's path's step), whose title is the sentence.
    expect(thread).toContain("title: talkOfferSentence(q, viewerIsCustomer: viewerIsCustomer, today: riyadhToday(now)),");
    expect(thread).toContain("title: talkRoundSentence(q.rounds, i, viewerIsCustomer: viewerIsCustomer),");
    expect(dart("data/models/service_application_model.dart")).toContain("if (filedPrice > 0) return (price: filedPrice, days: filedDurationDays);");
    expect(dart("data/models/service_application_model.dart")).toContain("const int kMaxQuoteRounds = 20;");
  });
});

describe("one sentence per move, to each reader", () => {
  it("the offer's own move, with its first terms while no round moved them, and without once one did", () => {
    expect(talkOfferSentence(offer([]), true)).toBe("أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا");
    expect(talkOfferSentence(offer([]), false)).toBe("أرسلتَ عرضك بـ 200,000 ريال · 45 يومًا");
    // The customer's price does not move the offer's; the contractor's own price, or an agreement, does.
    expect(offeredTerms(offer([round("customer", "counter", 190000)]))).toEqual({ price: 200000, days: 45 });
    expect(offeredTerms(offer([round("contractor", "counter", 195000)]))).toBeNull();
    expect(offeredTerms(offer([round("customer", "counter", 190000), round("contractor", "accepted")]))).toBeNull();
    expect(talkOfferSentence(offer([round("contractor", "counter", 195000)]), true)).toBe("أرسل المقاول عرضه");
    expect(talkOfferSentence(offer([], { durationDays: 0 }), true)).toBe("أرسل المقاول عرضه بـ 200,000 ريال");
  });

  it("the offer's sentence says its period always, even where the price as sent is unknown; an older offer its days (ff3b3cf67)", () => {
    const dated = { startsOn: "2026-12-01", endsOn: "2026-12-31", durationDays: 31 };
    expect(talkOfferSentence(offer([], dated), true, "2026-11-23")).toBe("أرسل المقاول عرضه بـ 200,000 ريال · من 1 ديسمبر إلى 31 ديسمبر");
    expect(talkOfferSentence(offer([], dated), false, "2026-11-23")).toBe("أرسلتَ عرضك بـ 200,000 ريال · من 1 ديسمبر إلى 31 ديسمبر");
    // The contractor's own new price lost the price as sent; the period stays, since no round moves it.
    expect(talkOfferSentence(offer([round("contractor", "counter", 195000)], dated), true, "2026-11-23")).toBe("أرسل المقاول عرضه · من 1 ديسمبر إلى 31 ديسمبر");
    // A day of another year says its year.
    expect(talkOfferSentence(offer([], { startsOn: "2026-12-20", endsOn: "2027-01-10" }), true, "2026-11-23"))
      .toBe("أرسل المقاول عرضه بـ 200,000 ريال · من 20 ديسمبر إلى 10 يناير 2027");
    // The server's price as sent (0501) is said after a talk moved the price, with the offer's own days.
    const sent = offer([round("contractor", "counter", 195000)], { price: 195000, filedPrice: 200000, filedDurationDays: 45 });
    expect(offeredTerms(sent)).toEqual({ price: 200000, days: 45 });
    expect(talkOfferSentence(sent, true, "2026-11-23")).toBe("أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا");
    // Half a period is none (both or neither).
    expect(talkOfferSentence(offer([], { startsOn: "2026-12-01" }), true, "2026-11-23")).toBe("أرسل المقاول عرضه بـ 200,000 ريال · 45 يومًا");
  });

  it("a new price, an agreement and a refusal, each naming its price, from either side", () => {
    const rounds = [round("customer", "counter", 190000, 30), round("contractor", "counter", 195000), round("customer", "accepted")];
    expect(rounds.map((_, i) => talkRoundSentence(rounds, i, true))).toEqual([
      "اقترحتَ 190,000 ريال · 30 يومًا", "اقترح المقاول 195,000 ريال", "وافقتَ على سعر المقاول 195,000 ريال"]);
    expect(rounds.map((_, i) => talkRoundSentence(rounds, i, false))).toEqual([
      "اقترح العميل 190,000 ريال · 30 يومًا", "اقترحتَ 195,000 ريال", "وافق العميل على سعرك 195,000 ريال"]);
    const refused = [round("customer", "counter", 190000), round("contractor", "declined")];
    expect(talkRoundSentence(refused, 1, true)).toBe("رفض المقاول السعر المقترح 190,000 ريال");
    expect(talkRoundSentence(refused, 1, false)).toBe("رفضتَ السعر المقترح 190,000 ريال");
    // An acceptance that carries its own number names that one; a refusal with nothing before it names none.
    expect(talkRoundSentence([round("customer", "counter", 1), round("contractor", "accepted", 180000)], 1, true)).toBe("وافق المقاول على سعرك 180,000 ريال");
    expect(talkRoundSentence([round("contractor", "declined")], 0, true)).toBe("رفض المقاول السعر المقترح");
    // The answered price is the OTHER side's latest counter, never the answerer's own.
    const own = [round("customer", "counter", 170000), round("contractor", "counter", 199000), round("contractor", "declined")];
    expect(talkRoundSentence(own, 2, true)).toBe("رفض المقاول السعر المقترح 170,000 ريال");
  });

  it("where the talk stands: agreed, out of rounds, whose answer it waits on, or nothing", () => {
    expect(talkStateLine(offer([round("customer", "counter", 190000), round("contractor", "accepted")], { price: 190000 }), true)).toBe("تم الاتفاق على 190,000 ريال");
    expect(talkStateLine(offer([round("customer", "counter", 190000)]), true)).toBe("بانتظار رد المقاول");
    expect(talkStateLine(offer([round("customer", "counter", 190000)]), false)).toBe("بانتظار ردك");
    expect(talkStateLine(offer([round("contractor", "counter", 195000)]), true)).toBe("بانتظار ردك");
    expect(talkStateLine(offer([round("contractor", "counter", 195000)]), false)).toBe("بانتظار رد العميل");
    expect(talkStateLine(offer([round("customer", "counter", 190000), round("contractor", "declined")]), true)).toBeNull();
    expect(talkStateLine(offer([]), true)).toBeNull();
    const twenty = Array.from({ length: MAX_QUOTE_ROUNDS }, (_, i) => round(i % 2 ? "contractor" : "customer", "counter", 100000 + i));
    expect(talkStateLine(offer(twenty), true)).toBe("انتهت جولات التفاوض");
    // A decided offer waits on nobody.
    expect(talkStateLine(offer([round("customer", "counter", 190000)], { status: "approved" }), false)).toBeNull();
  });

  it("the time, and the money and days in the app's forms", () => {
    expect(talkAgo("2026-11-18T07:00:00Z", new Date("2026-11-18T10:00:00Z"))).toBe("منذ 3 ساعات");
    expect(talkAgo("", new Date())).toBe("");
    expect(talkAgo("not a date", new Date())).toBe("");
    expect([formatRiyals(1234567.4), quoteDaysLabel(1), quoteDaysLabel(2), quoteDaysLabel(7), quoteDaysLabel(30)])
      .toEqual(["1,234,567 ريال", "يوم واحد", "يومان", "7 أيام", "30 يومًا"]);
  });
});

describe("0489's rules the talk stands on", () => {
  it("twenty rounds; nothing after an agreement; a turn waits on the other side's answer", () => {
    expect(MAX_QUOTE_ROUNDS).toBe(20);
    const nineteen = Array.from({ length: 19 }, (_, i) => round(i % 2 ? "contractor" : "customer", "counter", 100000 + i));
    expect(canCounter(offer(nineteen), "api")).toBe(true);
    expect(canCounter(offer([...nineteen, round("contractor", "counter", 1)]), "api")).toBe(false);
    const agreed = offer([round("customer", "counter", 190000), round("contractor", "accepted")]);
    expect([isAgreed(agreed), canCounter(agreed, "api"), canCounterAs(agreed, "customer", "api")]).toEqual([true, false, false]);
    const waiting = offer([round("customer", "counter", 190000)]);
    expect([canCounterAs(waiting, "customer", "api"), canCounterAs(waiting, "contractor", "api")]).toEqual([false, true]);
    expect(canCounter(offer([], { status: "rejected" }), "api")).toBe(false);
  });

  it("a message is counted and cut in code points, as the door counts it", () => {
    const emoji = "😀";
    expect(codePoints(emoji)).toBe(1);
    expect(emoji.length).toBe(2);
    const long = `${"ب".repeat(279)}${emoji}ج`;
    expect(clampRoundNote(long)).toBe(`${"ب".repeat(279)}${emoji}`);
    expect(clampRoundNote("  سعر   مناسب \n جدًا ")).toBe("سعر مناسب جدًا");
  });

  it("milestones that carry amounts must meet a price; ones with none need not", () => {
    const stage = (amount: number) => ({ id: `s${amount}`, title: "مرحلة", amount, durationDays: 5, note: "" });
    expect(stagesPriced(offer([], { proposedStages: [stage(100000), stage(100000)] }))).toBe(true);
    expect(stagesPriced(offer([], { proposedStages: [stage(0)] }))).toBe(false);
    expect(stagesPriced(offer([]))).toBe(false);
  });
});
