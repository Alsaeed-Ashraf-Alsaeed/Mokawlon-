// منصة مقاولون — «مسار عرضك» (the app's quote_journey.dart at 74970d0a, design C): the contractor's own offer as the steps
// it went through, in the order they happened — sent, each move of the price talk in the talk's own sentences, the site
// visit, the customer's decision or its outcome — the step that waits holding its piece, the line filling to where the
// offer stands, and the words of the sections under it. Each rule with a fixture where the wrong answer exists. The Dart
// pins read quote_journey.dart and applications_section.dart as 74970d0a has them: red at the base (e7a27cde), green
// once integrated.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applicationFromJson, type QuoteRound } from "@/lib/models/application";
import { QuoteJourney } from "@/components/me/myQuote/QuoteJourney";
import {
  BREAKDOWN_TITLE,
  JOURNEY_TITLES,
  MATERIALS_WORD,
  NOT_PICKED_CLOSED_LINE,
  NOT_PICKED_LOCK_LINE,
  REFUSED_CLOSED_LINE,
  REFUSED_LOCK_LINE,
  WAITS_ON_YOU,
  WITHDRAWN_CLOSED_LINE,
  WITHDRAWN_LOCK_LINE,
  answersShown,
  breakdownOf,
  commissionLine,
  currentStep,
  notPicked,
  offersCountLabel,
  quoteDateWord,
  quoteJourneySteps,
  sentRows,
  stageLines,
  waitsOnYou,
  type JourneyPieces,
  type MyQuote,
} from "@/lib/models/quoteJourney";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

/** 16 Nov 2026, noon in Riyadh. */
const NOW = new Date("2026-11-16T09:00:00Z");
const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const ask = (price: number, note = "هل يمكن أقل؟"): QuoteRound =>
  ({ by: "customer", kind: "counter", price, durationDays: 0, note, at: at(5 * HOUR) });
const move = (by: QuoteRound["by"], kind: QuoteRound["kind"], price = 0, ago = 2 * HOUR): QuoteRound =>
  ({ by, kind, price, durationDays: 0, note: "", at: at(ago) });

function quote(over: Record<string, unknown> = {}, lostToHire = false): MyQuote {
  return {
    ...applicationFromJson({
      status: "pending", price: 36000, durationDays: 21, validDays: 14, date: at(2 * DAY), message: "رسالتي للعميل", ...over,
    }),
    apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b",
    lostToHire,
  };
}

const NONE: JourneyPieces = { answers: false, visit: false, outcome: false };
const project = (offers = 5, isOpen = true) => ({ applicationsCount: offers, isOpen });
const steps = (q: MyQuote, pieces: Partial<JourneyPieces> = {}, p = project()) =>
  quoteJourneySteps(q, p, { ...NONE, ...pieces }, NOW);
const titles = (q: MyQuote, pieces: Partial<JourneyPieces> = {}, p = project()) => steps(q, pieces, p).map((s) => s.title);

describe("the words are the app's", () => {
  it("every step's words, the visit's, the sections' and the offer's rows are quote_journey.dart's at 74970d0a", () => {
    const j = dart("ui/widgets/quotes/quote_journey.dart");
    for (const w of [
      "title: 'أرسلت عرضك'", "if (others > 1) 'بين ${offersCountLabel(others)}'",
      "'زيارة الموقع مؤكدة'", "mine ? 'اقترحت زيارة الموقع' : 'العميل اقترح زيارة الموقع'", "_ => 'زيارة الموقع'",
      "'${quoteDateWord(at)} — ${mine ? 'بانتظار رد العميل' : 'بانتظار تأكيدك'}'", "_ => 'اقترح موعدًا لترى الموقع قبل التنفيذ'",
      "title: 'قرار العميل',", "sub: 'يقبل العرض أو يختار غيره',", "title: 'العميل قبل عرضك',",
      "sub: 'تواصل مع العميل في المحادثة لبدء التنفيذ',", "title: notPicked ? 'اختار العميل عرضًا آخر' : 'رفض العميل عرضك',",
      // At df402eb95 (0510): refused on its own, or withdrawn, the offer is closed for good, whatever the project's state.
      "sub: notPicked ? kNotPickedClosedLine : kRefusedClosedLine,",
      "steps.add((title: 'سحبت العرض', sub: kWithdrawnClosedLine,",
      "_section('مسار عرضك'", "_section('العرض كما أرسلته'", "_section('المراحل'", "_section('رسالتك'",
      // At ff3b3cf67: the price AS SENT, how it is priced, the period, the warranty as a block; the lines are the shown ones.
      "if (sentPrice > 0) _kv('السعر', formatRiyals(sentPrice), bold: true, key: 'quoteSentPrice'),",
      "if (sentPrice > 0 && q.hasBreakdown)\n            _kv('طريقة التسعير', q.priceMode == QuotePriceMode.parts ? 'سعر بالبنود' : 'سعر إجمالي',",
      "_kv('مدة التنفيذ', quotePeriodWithDays(q, today: today), icon: Icons.date_range_outlined, key: 'quoteSentPeriod')",
      "else if (sentDays > 0)\n            _kv('مدة التنفيذ', quoteDaysLabel(sentDays), icon: Icons.timer_outlined, key: 'quoteSentPeriod'),",
      "_kv('أُرسل', _ago(q.date)", "_block('الضمان', q.warranty, icon: Icons.verified_user_outlined, key: 'quoteSentWarranty'),",
      "final List<QuotePriceLine> shown = q.shownPriceLines;", "child: Text('تفصيل السعر',", "stageEndLabel(st[i], today: today),",
      "Color(0xFF6D8B74), Color(0xFFB08D57), Color(0xFF9AA5A0), Color(0xFF5E7FA3), Color(0xFFB07A8C),",
      "'مجموع البنود ${formatRiyals(total)} لا يساوي السعر'", "'${(st[i].amount * 100 / base).round()}% من السعر'",
      // The step is PathStep's now (the owner, 23 Nov 2026: the customer's card draws the same path); its tag says whose move it is.
      "tag: s.now && s.child != null && s.colour == _amber ? 'بانتظار ردك' : '',", "'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',",
    ]) expect(j, w).toContain(w);
    expect(JOURNEY_TITLES).toEqual({ path: "مسار عرضك", sent: "العرض كما أرسلته", stages: "المراحل", message: "رسالتك" });
    expect(WAITS_ON_YOU).toBe("بانتظار ردك");
  });

  it("at 74970d0a: the path's moves are the price talk's sentences, and the page's answers are the app's own condition", () => {
    // Red at the base (e7a27cde), whose quote_journey.dart and applications_section.dart predate 74970d0a and 7ae3a4f6.
    expect(dart("ui/widgets/quotes/quote_journey.dart")).toContain(
      "final String title = talkRoundSentence(q.rounds, i, viewerIsCustomer: false);");
    const section = dart("ui/widgets/applications_section.dart");
    expect(section).toContain("answers: _mine!.awaitingRoundFrom == RoundBy.contractor && _mine!.canCounter");
    expect(section).toContain(": _mine!.canCounterAs(RoundBy.contractor) && _mine!.latestRound?.kind == RoundKind.declined");
  });

  it("the closed offer's two lines, the commission and the materials' word are the app's", () => {
    const section = dart("ui/widgets/applications_section.dart");
    expect(section).toContain(`const String kNotPickedClosedLine = '${NOT_PICKED_CLOSED_LINE}';`);
    expect(section).toContain(`const String kNotPickedLockLine = '${NOT_PICKED_LOCK_LINE}';`);
    // 0510's two more closed offers: refused on its own, withdrawn — each with its path's line and its lock.
    expect(section).toContain(`const String kRefusedClosedLine = '${REFUSED_CLOSED_LINE}';`);
    expect(section).toContain(`const String kRefusedLockLine = '${REFUSED_LOCK_LINE}';`);
    expect(section).toContain(`const String kWithdrawnClosedLine = '${WITHDRAWN_CLOSED_LINE}';`);
    expect(section).toContain(`const String kWithdrawnLockLine = '${WITHDRAWN_LOCK_LINE}';`);
    expect(section).toContain("outcome: _mine!.isApproved && _mine!.hasPrice ? CommissionNote(application: _mine!) : null,");
    expect(dart("ui/widgets/quotes/quote_widgets.dart")).toContain("'عمولة مقاولون ١٪ على هذا الاتفاق: '");
    const model = dart("data/models/service_application_model.dart");
    expect(model).toContain("        return 'شامل المواد';\n      case QuoteMaterials.excluded:\n        return 'مصنعية فقط';");
    expect(MATERIALS_WORD).toEqual({ included: "شامل المواد", excluded: "مصنعية فقط" });
    expect(dart("ui/widgets/project_card.dart")).toContain(
      "String offersCountLabel(int n) => arabicCounted(n, const <String>['عرض واحد', 'عرضان', 'عروض', 'عرضًا']);");
    expect([1, 2, 5, 11].map(offersCountLabel)).toEqual(["عرض واحد", "عرضان", "5 عروض", "11 عرضًا"]);
  });
});

describe("the path, in order", () => {
  it("sent (price, days, when, among how many), each exchange, then the customer's decision; one offer alone says no «بين»", () => {
    const s = steps(quote({ rounds: [ask(32000)], negotiation: "countered" }));
    expect(s.map((x) => x.title)).toEqual(["أرسلت عرضك", "اقترح العميل 32,000 ريال", "قرار العميل"]);
    expect(s[0].sub).toBe("36,000 ريال · 21 يومًا · منذ يومين · بين 5 عروض");
    expect(s[1].sub).toBe("«هل يمكن أقل؟» · منذ 5 ساعات");
    // No «صالح حتى»: an offer never expires (the owner, 16 Nov 2026).
    expect(s[2]).toMatchObject({ sub: "يقبل العرض أو يختار غيره", now: false, slot: null });
    expect(steps(quote(), {}, project(1))[0].sub).toBe("36,000 ريال · 21 يومًا · منذ يومين");
    expect(steps(quote(), {}, project(2))[0].sub.endsWith("بين عرضان")).toBe(true);
  });

  it("the first terms only while no round moved them: the contractor's own price moves them, and then none is said", () => {
    expect(steps(quote({ rounds: [ask(32000), move("contractor", "counter", 34000)] }))[0].sub).toBe("منذ يومين · بين 5 عروض");
    expect(steps(quote({ rounds: [ask(32000)] }))[0].sub.startsWith("36,000 ريال · 21 يومًا")).toBe(true);
  });

  it("the step that waits: the customer's price holds the answers only while they are the contractor's to give", () => {
    const theirs = steps(quote({ rounds: [ask(32000)] }), { answers: true })[1];
    expect(theirs).toMatchObject({ now: true, slot: "answers", tone: "amber" });
    expect(waitsOnYou(theirs)).toBe(true);
    // Without answers drawn, nothing waits in the path.
    expect(steps(quote({ rounds: [ask(32000)] }))[1]).toMatchObject({ now: false, slot: null });
    // The contractor's own price waits on the customer: «اقترحتَ …», holding nothing.
    const mine = steps(quote({ rounds: [ask(32000), move("contractor", "counter", 34000)] }), { answers: true })[2];
    expect(mine).toMatchObject({ title: "اقترحتَ 34,000 ريال", now: false, slot: null, tone: "accent" });
    // Only the LAST move waits: an older price of the customer's holds nothing.
    const older = steps(quote({ rounds: [ask(30000), move("contractor", "counter", 34000), ask(32000)] }), { answers: true });
    expect(older.map((x) => x.slot)).toEqual([null, null, null, "answers", null]);
    // A rejected quote answers nothing.
    expect(steps(quote({ status: "rejected", rounds: [ask(32000)] }), { answers: true })[1].slot).toBeNull();
  });

  it("after a refusal by either side, the last step holds «سعر جديد»; no «بانتظار ردك» on a refusal", () => {
    const refused = steps(quote({ rounds: [ask(32000), move("contractor", "declined")] }), { answers: true });
    expect(refused[2]).toMatchObject({ title: "رفضتَ السعر المقترح 32,000 ريال", now: true, slot: "answers", tone: "blueGrey" });
    expect(waitsOnYou(refused[2])).toBe(false);
    const theirs = steps(quote({ rounds: [move("contractor", "counter", 40000), move("customer", "declined")] }), { answers: true });
    expect(theirs[2]).toMatchObject({ title: "رفض العميل السعر المقترح 40,000 ريال", now: true, slot: "answers" });
    // Agreed, nothing more: the agreement is a step, and it waits on nobody.
    const agreed = steps(quote({ rounds: [ask(32000), move("contractor", "accepted")] }), { answers: true });
    expect(agreed[2]).toMatchObject({ title: "وافقتَ على سعر العميل 32,000 ريال", now: false, slot: null, tone: "green" });
  });

  it("the outcome replaces the decision: accepted (its commission in it), another chosen, refused, withdrawn; an old offer still waits", () => {
    const won = steps(quote({ status: "approved" }), { outcome: true });
    expect(won.at(-1)).toMatchObject({ title: "العميل قبل عرضك", sub: "تواصل مع العميل في المحادثة لبدء التنفيذ", now: true, slot: "outcome" });
    expect(steps(quote({ status: "approved" })).at(-1)?.slot).toBeNull();
    // Refused on its own, or withdrawn: closed for good (0510; the owner, 23 Nov 2026), on an open project and on a closed one.
    for (const open of [true, false]) {
      expect(steps(quote({ status: "rejected" }), {}, project(5, open)).at(-1)).toMatchObject({
        title: "رفض العميل عرضك", sub: REFUSED_CLOSED_LINE, tone: "red", icon: "cancel", now: true });
      expect(steps(quote({ status: "withdrawn" }), {}, project(5, open)).at(-1)).toMatchObject({
        title: "سحبت العرض", sub: WITHDRAWN_CLOSED_LINE, tone: "blueGrey", icon: "undo", now: true });
    }
    expect(REFUSED_CLOSED_LINE).not.toBe(WITHDRAWN_CLOSED_LINE);
    // Sent twenty days ago with a fourteen-day window: still «قرار العميل», never «انتهت صلاحية العرض».
    expect(titles(quote({ date: at(20 * DAY) })).at(-1)).toBe("قرار العميل");
  });

  it("another offer picked: closed for good, whatever the project says — on an open project too", () => {
    for (const open of [true, false]) {
      expect(steps(quote({ status: "rejected" }, true), {}, project(5, open)).at(-1)).toMatchObject({
        title: "اختار العميل عرضًا آخر", sub: NOT_PICKED_CLOSED_LINE, tone: "greyDark", icon: "notPicked", now: true });
    }
    expect(notPicked(quote({ status: "rejected" }, true))).toBe(true);
    // The mark counts only on a rejected quote.
    expect(notPicked(quote({ status: "pending" }, true))).toBe(false);
    expect(notPicked(quote({ status: "rejected" }, false))).toBe(false);
  });

  it("the visit has a step only where its card is drawn; whose proposal it is says who waits", () => {
    const visit = (mine: boolean, status = "proposed") =>
      quote({ visitAt: new Date(NOW.getTime() + 2 * DAY).toISOString(), visitStatus: status, visitProposedBy: "" }, false);
    const withMine = (mine: boolean) => ({ ...visit(mine), visitProposedByMe: mine });
    expect(titles(withMine(false))).not.toContain("العميل اقترح زيارة الموقع");
    const theirs = steps(withMine(false), { visit: true })[1];
    expect(theirs).toMatchObject({ title: "العميل اقترح زيارة الموقع", sub: "18 نوفمبر — بانتظار تأكيدك", now: true, slot: "visit", tone: "blue" });
    const mine = steps(withMine(true), { visit: true })[1];
    expect(mine).toMatchObject({ title: "اقترحت زيارة الموقع", sub: "18 نوفمبر — بانتظار رد العميل", now: false });
    expect(steps({ ...visit(false, "confirmed"), visitProposedByMe: false }, { visit: true })[1]).toMatchObject({
      title: "زيارة الموقع مؤكدة", sub: "18 نوفمبر", now: false });
    expect(steps(quote(), { visit: true })[1]).toMatchObject({ title: "زيارة الموقع", sub: "اقترح موعدًا لترى الموقع قبل التنفيذ" });
    // After the visit's step, the decision.
    expect(titles(withMine(false), { visit: true }).at(-1)).toBe("قرار العميل");
  });

  it("the visit's day is Riyadh's: a visit at 01:30 in Riyadh is that day, not the day before in UTC", () => {
    expect(quoteDateWord(new Date("2026-11-27T22:30:00Z"))).toBe("28 نوفمبر");
    expect(quoteDateWord(new Date("2026-01-01T09:00:00Z"))).toBe("1 يناير");
  });
});

describe("where the line fills to", () => {
  it("the step that waits; else, on a pending offer, the step before the decision; a decided offer, its last step", () => {
    const waiting = steps(quote({ rounds: [ask(32000)] }), { answers: true });
    expect(currentStep(waiting)).toBe(1);
    expect(currentStep(steps(quote()))).toBe(0);
    expect(currentStep(steps(quote({ rounds: [ask(32000), move("contractor", "counter", 34000)] }), { answers: true }))).toBe(2);
    for (const status of ["approved", "rejected", "withdrawn"]) {
      const s = steps(quote({ status, rounds: [ask(32000)] }), { answers: true });
      expect(currentStep(s), status).toBe(s.length - 1);
    }
    // A visit the customer proposed waits after the customer's price: the line runs on to it.
    const both = steps({ ...quote({ rounds: [ask(32000)], visitAt: new Date(NOW.getTime() + DAY).toISOString(), visitStatus: "proposed" }), visitProposedByMe: false }, { answers: true, visit: true });
    expect(both.map((s) => s.now)).toEqual([false, true, true, false]);
    expect(currentStep(both)).toBe(2);
  });
});

describe("the price talk's answers on this page", () => {
  it("while the customer's price waits on the contractor, or after a refusal; never once agreed, decided or at twenty rounds", () => {
    expect(answersShown(quote({ rounds: [ask(32000)] }))).toBe(true);
    expect(answersShown(quote({ rounds: [ask(32000), move("contractor", "counter", 34000)] }))).toBe(false);
    expect(answersShown(quote({ rounds: [ask(32000), move("contractor", "declined")] }))).toBe(true);
    expect(answersShown(quote({ rounds: [move("contractor", "counter", 40000), move("customer", "declined")] }))).toBe(true);
    expect(answersShown(quote({ rounds: [ask(32000), move("contractor", "accepted")] }))).toBe(false);
    expect(answersShown(quote())).toBe(false);
    for (const status of ["approved", "rejected", "withdrawn"]) expect(answersShown(quote({ status, rounds: [ask(32000)] })), status).toBe(false);
    const twenty = Array.from({ length: 20 }, (_, i) => (i % 2 ? move("contractor", "counter", 34000 + i) : ask(32000 + i)));
    expect(answersShown(quote({ rounds: twenty }))).toBe(false);
    expect(answersShown(quote({ rounds: twenty.slice(0, 19) }))).toBe(true);
  });
});

describe("the offer as sent, its stages and its commission", () => {
  it("the price as sent, the days and when; no materials (plan §1.5), no tax and no validity", () => {
    const rows = sentRows(quote({ materials: "excluded", vat: "excluded", vatRate: 15 }), NOW);
    expect(rows.map((r) => [r.label, r.value])).toEqual([["السعر", "36,000 ريال"], ["مدة التنفيذ", "21 يومًا"], ["أُرسل", "منذ يومين"]]);
    expect(rows[0].amount).toBe(36000);
    expect(sentRows(quote({ price: 0, durationDays: 0 }), NOW).map((r) => r.key)).toEqual(["sent"]);
  });

  it("ff3b3cf67: the price AS SENT (none where nobody can say it), «طريقة التسعير» only with lines, the period, the warranty last", () => {
    const y = Number(NOW.toISOString().slice(0, 4));
    const dated = quote({ price: 34000, filedPrice: 36000, filedDurationDays: 31, startsOn: `${y + 1}-01-01`, endsOn: `${y + 1}-01-31`,
      priceMode: "parts", priceLines: [{ label: "المصنعية", amount: 20000 }, { label: "النقل", amount: 16000 }], warranty: "سنة على السباكة" });
    expect(sentRows(dated, NOW).map((r) => [r.key, r.label, r.value])).toEqual([
      ["price", "السعر", "36,000 ريال"], ["mode", "طريقة التسعير", "سعر بالبنود"],
      ["period", "مدة التنفيذ", `من 1 يناير ${y + 1} إلى 31 يناير ${y + 1} · 31 يومًا`], ["sent", "أُرسل", "منذ يومين"],
      ["warranty", "الضمان", "سنة على السباكة"]]);
    expect(sentRows(dated, NOW).find((r) => r.key === "warranty")?.block).toBe(true);
    // A total with lines says «سعر إجمالي»; no lines, no mode; a talk that moved the price with no price as sent kept: none.
    expect(sentRows(quote({ costLabour: 36000 }), NOW).find((r) => r.key === "mode")?.value).toBe("سعر إجمالي");
    expect(sentRows(quote(), NOW).some((r) => r.key === "mode")).toBe(false);
    expect(sentRows(quote({ price: 34000, rounds: [move("contractor", "counter", 34000)] }), NOW).map((r) => r.key)).toEqual(["sent"]);
    // The lines as sent: the own lines in their order, coloured from the accent on; their sum against the price as sent.
    const split = breakdownOf(dated)!;
    expect(split.lines.map((l) => [l.label, l.share, l.colour])).toEqual([["المصنعية", "56%", "var(--color-accent)"], ["النقل", "44%", "#6D8B74"]]);
    expect(split.mismatch).toBeNull();
    expect(breakdownOf(quote({ priceLines: [{ label: "أ", amount: 1000 }] }))!.mismatch).toBe("مجموع البنود 1,000 ريال لا يساوي السعر");
  });

  it("the breakdown's shares and the bar's weights; a total that is not the price says so", () => {
    const split = breakdownOf(quote({ costLabour: 18000, costMaterials: 18000 }))!;
    expect(split.lines.map((l) => [l.label, l.share, l.amount, l.weight])).toEqual([
      ["المصنعية", "50%", "18,000 ريال", 500], ["المواد", "50%", "18,000 ريال", 500]]);
    expect(split.mismatch).toBeNull();
    expect(breakdownOf(quote({ costLabour: 20000, costOther: 10000 }))!.mismatch).toBe("مجموع البنود 30,000 ريال لا يساوي السعر");
    expect(breakdownOf(quote())).toBeNull();
    // A sliver keeps a sliver of the bar.
    expect(breakdownOf(quote({ price: 0, costLabour: 100000, costOther: 1 }))!.lines[1].weight).toBe(1);
  });

  it("the stages: each ends «حتى D» where it is dated (ff3b3cf67), at the amounts that stand now", () => {
    const st = stageLines(quote({ proposedStages: [
      { id: "s1", title: "الهدم", amount: 9000, durationDays: 0, endsOn: "2026-12-15" },
      { id: "s2", title: "التشطيب", amount: 27000, durationDays: 0, endsOn: "2027-01-05" },
      { id: "s3", title: "التسليم", amount: 0, durationDays: 0 },
    ] }), "2026-11-23");
    expect(st.map((s) => s.detail)).toEqual(["حتى 15 ديسمبر · 25% من السعر", "حتى 5 يناير 2027 · 75% من السعر", "0% من السعر"]);
  });

  it("the stages: the title, the amount, the days and the share of the price", () => {
    const st = stageLines(quote({ proposedStages: [
      { id: "s1", title: "المرحلة الأولى", amount: 9000, durationDays: 7 },
      { id: "s2", title: "المرحلة الثانية", amount: 27000, durationDays: 14, note: "التشطيب" },
    ] }));
    expect(st.map((s) => [s.title, s.amount, s.detail, s.note])).toEqual([
      ["المرحلة الأولى", "9,000 ريال", "7 أيام · 25% من السعر", ""],
      ["المرحلة الثانية", "27,000 ريال", "14 يومًا · 75% من السعر", "التشطيب"]]);
    expect(stageLines(quote())).toEqual([]);
  });

  it("an accepted offer's commission, 1% of its price; none while it waits, none with no price", () => {
    expect(commissionLine(quote({ status: "approved" }))).toBe("عمولة مقاولون ١٪ على هذا الاتفاق: 360 ريال");
    expect(commissionLine(quote())).toBeNull();
    expect(commissionLine(quote({ status: "approved", price: 0 }))).toBeNull();
  });
});

// «تفصيل السعر», the breakdown's title: its word is the Dart's, and it is drawn over the breakdown, and only where there is one
// (M14 and M18 of the review of push #6: neither the word nor its place was pinned).
describe("«تفصيل السعر»: the title over the offer's breakdown", () => {
  const drawn = (q: MyQuote) => renderToStaticMarkup(createElement(QuoteJourney, { quote: q, project: project(), pieces: NONE, now: NOW }));

  it("is the word of quote_journey.dart's `quoteBreakdownTitle` Text", () => {
    const j = dart("ui/widgets/quotes/quote_journey.dart");
    expect(j).toMatch(new RegExp(`Text\\('${BREAKDOWN_TITLE}',\\s+key: const ValueKey<String>\\('quoteBreakdownTitle'\\)`));
  });

  it("is drawn at the head of the breakdown, and not where the offer has no lines", () => {
    const html = drawn(quote({ costLabour: 20000, costOther: 16000 }));
    expect(html).toMatch(new RegExp(`<div data-breakdown="" [^>]*><p [^>]*>${BREAKDOWN_TITLE}</p>`));
    const none = drawn(quote());
    expect(none).not.toContain("data-breakdown");
    expect(none).not.toContain(BREAKDOWN_TITLE);
  });
});
