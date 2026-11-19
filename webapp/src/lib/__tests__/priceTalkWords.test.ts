// منصة مقاولون — a price talk's words and rules, held to the app's (7ae3a4f6 and 74970d0a): price_talk_sheets.dart's sheets,
// applications_section.dart's three answers and the conditions each side is offered them on, the hire's question,
// negotiation_thread.dart's box, the round's write in quotes_api.dart and user_cubit.dart — and the server's own blank
// and limits (0339, D15). A word the app changes turns one of these red, so the site's copy is changed with it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as rules from "@/components/offers/priceTalkRules";
import { hireOverOwnPriceLine } from "@/lib/models/priceTalk";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");
const dart = (p: string) => repo(`mobile-app/lib/${p}`);
const SHEETS = "ui/widgets/quotes/price_talk_sheets.dart";
const SECTION = "ui/widgets/applications_section.dart";
const THREAD = "ui/widgets/quotes/negotiation_thread.dart";

/** A Dart `const String k… = '…';`'s value. */
function dartConst(source: string, name: string): string {
  const m = source.match(new RegExp(`const String ${name} = '([^']*)';`));
  if (!m) throw new Error(`${name} is not a const String in the Dart`);
  return m[1];
}

describe("price_talk_sheets.dart's words are the site's", () => {
  it("each sheet's title, field, button and line, constant for constant", () => {
    const src = dart(SHEETS);
    const pairs: Array<[string, string]> = [
      [rules.NEW_PRICE_TITLE, "kNewPriceTitle"], [rules.NEW_PRICE_SEND, "kNewPriceSend"], [rules.NEW_PRICE_FIELD, "kNewPriceField"],
      [rules.NEW_PRICE_MESSAGE_FIELD, "kNewPriceMessageField"], [rules.SAME_PRICE_LINE, "kSamePriceLine"],
      [rules.MESSAGE_REQUIRED_LINE, "kMessageRequiredLine"], [rules.MESSAGE_TOO_LONG_LINE, "kMessageTooLongLine"],
      [rules.STAGES_MUST_MATCH_LINE, "kStagesMustMatchLine"], [rules.DECLINE_PRICE_LABEL, "kDeclinePriceLabel"],
      [rules.DECLINE_REASON_FIELD, "kDeclineReasonField"], [rules.STAGES_SHEET_TITLE, "kStagesSheetTitle"],
      [rules.STAGES_SHEET_SAVE, "kStagesSheetSave"],
    ];
    for (const [site, name] of pairs) expect(site, name).toBe(dartConst(src, name));
  });

  it("the lines built round a price, the fields' labels and units, the sheet's own refusals and the fallbacks when the server named none", () => {
    const src = dart(SHEETS);
    for (const piece of [
      "String acceptPriceLabel(num price) => 'قبول السعر ${formatRiyals(price)}';",
      "String stagesSumLine(num sum, num price) => 'المجموع ${formatAmount(sum)} من ${formatRiyals(price)}';",
      "line: standing > 0 ? 'السعر الحالي ${formatRiyals(standing)}' : null,",
      "line: 'رفض السعر المقترح ${formatRiyals(widget.application.standingPrice)}',",
      "line: 'عدّل مبالغ المراحل لتطابق السعر الجديد: ${formatRiyals(_price)}',",
      "decoration: _field(kNewPriceField, suffix: 'ريال'),",
      "decoration: _field('مدة التنفيذ (اختياري)', suffix: 'يوم'),",
      "decoration: _field('المبلغ', suffix: 'ريال'),",
      "setState(() => _error = 'اكتب سعرًا صحيحًا بالأرقام');",
      "if (days < 0 || days > kMaxQuoteDurationDays) {",
      "setState(() => _error = 'اكتب مدة صحيحة بالأيام');",
      "_error = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال السعر، حاول مرة أخرى';",
      "_error = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال ردك، حاول مرة أخرى';",
      // The count in code points against the door's 280, red past it.
      "'$n / ${QuoteRound.maxNoteLength}',",
      "color: n > QuoteRound.maxNoteLength ? _errorRed : Colors.black45",
      // The sum green once it meets the price, red before; «حفظ وقبول السعر» only when it does.
      "color: sum == price ? MyStyles.c2 : _errorRed,",
      "onPressed: matches && !_sending ? _save : null,",
      // The new price sheet's milestones: the contractor's own, on a staged offer whose milestones carry amounts.
      "widget.asContractor && widget.application.stagesPriced ? _StageAmounts(widget.application.proposedStages) : null;",
      "widget.application.durationDays > 0 ? widget.application.durationDays.toString() : ''",
      "for (final ProposedStage s in stages) TextEditingController(text: s.amount > 0 ? s.amount.round().toString() : ''),",
    ]) expect(src, piece).toContain(piece);
    expect(rules.acceptPriceLabel(38000)).toBe("قبول السعر 38,000 ريال");
    expect(rules.stagesSumLine(30000, 38000)).toBe("المجموع 30,000 من 38,000 ريال");
    expect([rules.standingLine(38000), rules.declineLine(38000), rules.stagesLine(38000)]).toEqual([
      "السعر الحالي 38,000 ريال", "رفض السعر المقترح 38,000 ريال", "عدّل مبالغ المراحل لتطابق السعر الجديد: 38,000 ريال"]);
    expect([rules.DAYS_FIELD, rules.AMOUNT_FIELD, rules.RIYAL, rules.DAY]).toEqual(["مدة التنفيذ (اختياري)", "المبلغ", "ريال", "يوم"]);
    expect([rules.PRICE_INVALID_LINE, rules.DAYS_INVALID_LINE, rules.PRICE_SEND_FAILED, rules.ANSWER_FAILED]).toEqual([
      "اكتب سعرًا صحيحًا بالأرقام", "اكتب مدة صحيحة بالأيام", "تعذر إرسال السعر، حاول مرة أخرى", "تعذر إرسال ردك، حاول مرة أخرى"]);
  });

  it("«سعر جديد» asks in the app's order: price, the price on the table, days, a message, its length, the milestones", () => {
    const src = dart(SHEETS);
    const send = src.slice(src.indexOf("class _NewPriceSheetState"), src.indexOf("class _DeclineSheet "));
    const order = [...send.matchAll(/_error = (kSamePriceLine|kMessageRequiredLine|kMessageTooLongLine|kStagesMustMatchLine|'[^']+')/g)].map((m) => m[1]);
    expect(order.slice(0, 6)).toEqual(["'اكتب سعرًا صحيحًا بالأرقام'", "kSamePriceLine", "'اكتب مدة صحيحة بالأيام'", "kMessageRequiredLine", "kMessageTooLongLine", "kStagesMustMatchLine"]);
    // And the site's, the same order, each refusal only once all before it hold.
    const ok = { price: "195000", days: "40", note: "آخر سعر", amounts: ["195000"] };
    expect([
      rules.newPriceProblem({ ...ok, price: "" }, 190000), rules.newPriceProblem({ ...ok, price: "190000", days: "9999" }, 190000),
      rules.newPriceProblem({ ...ok, days: "9999", note: "" }, 190000), rules.newPriceProblem({ ...ok, note: " ", amounts: ["1"] }, 190000),
      rules.newPriceProblem({ ...ok, note: "ب".repeat(281), amounts: ["1"] }, 190000), rules.newPriceProblem({ ...ok, amounts: ["1"] }, 190000),
      rules.newPriceProblem(ok, 190000),
    ]).toEqual([rules.PRICE_INVALID_LINE, rules.SAME_PRICE_LINE, rules.DAYS_INVALID_LINE, rules.MESSAGE_REQUIRED_LINE, rules.MESSAGE_TOO_LONG_LINE, rules.STAGES_MUST_MATCH_LINE, null]);
    // The message is required by Dart's trim, and counted in code points.
    expect(send).toContain("if (_note.text.trim().isEmpty) {");
    expect(send).toContain("if (codePointCount(_note.text) > QuoteRound.maxNoteLength) {");
    expect(send).toContain("if (stages != null && stages.sum != price) {");
    // «رفض السعر»: its reason only bounded; «عدّل مبالغ المراحل»: nothing sent unless they add up.
    expect(src.slice(src.indexOf("class _DeclineSheetState"), src.indexOf("class _StagesToAcceptSheet "))).toContain("if (codePointCount(_note.text) > QuoteRound.maxNoteLength) {");
    expect(src).toContain("if (_stages.sum != _price) return;");
  });
});

describe("applications_section.dart: the answers, who is offered them, and the hire's question", () => {
  it("the three answers' words, and the customer's «سعر مقابل» in the card's own row", () => {
    const src = dart(SECTION);
    expect(src).toContain("static const String declineLabel = kDeclinePriceLabel;");
    expect(src).toContain(`static const String counterLabel = '${rules.COUNTER_LABEL}';`);
    expect(src).toContain("acceptLabel: acceptPriceLabel(application.standingPrice),");
    expect(src).toContain(`label: '${rules.CUSTOMER_COUNTER_LABEL}',`);
    expect(src).toContain("label: Text(kNewPriceTitle, style: TextStyle(fontSize: 12.r)),");
  });

  it("the conditions priceTalkMove and acceptOpensStages mirror, each as the app writes it", () => {
    const src = dart(SECTION);
    for (const condition of [
      // The customer's three answers, on their offer's card, while the contractor's price waits on them.
      "answers: _isOwner && application.awaitingRoundFrom == RoundBy.customer && application.canCounter",
      // The customer's own price, while nobody's waits.
      "if (_isOwner && application.canCounterAs(RoundBy.customer) && application.awaitingRoundFrom == null)",
      // The contractor's three answers on their page, else «سعر جديد» after a refusal.
      "answers: _mine!.awaitingRoundFrom == RoundBy.contractor && _mine!.canCounter",
      ": _mine!.canCounterAs(RoundBy.contractor) && _mine!.latestRound?.kind == RoundKind.declined",
      // The contractor's acceptance on milestones that do not meet the price opens them first.
      "if (!_isOwner && application.stagesPriced && application.stagedTotal != application.standingPrice) {",
      // An acceptance names the price on the table (roundToApi sends no number of its own).
      "price: kind == RoundKind.accepted ? application.standingPrice : 0,",
    ]) expect(src, condition).toContain(condition);
  });

  it("the hire's question while the customer's own price waits, word for word, and its two answers", () => {
    const src = dart(SECTION);
    expect(src).toContain("if (application.awaitingRoundFrom == RoundBy.contractor && last != null && last.hasPrice) {");
    expect(src).toContain("hireOverOwnPriceLine(last.price, application.price),");
    expect(src).toContain("    'سعرك المقترح ${formatRiyals(mine)} لم يُرد عليه بعد، سيتم القبول بسعر المقاول ${formatRiyals(theirs)}. متابعة؟';");
    expect(src).toContain("TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('إلغاء')),");
    expect(src).toContain("TextButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('متابعة')),");
    expect(hireOverOwnPriceLine(190000, 200000)).toBe("سعرك المقترح 190,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 200,000 ريال. متابعة؟");
  });
});

describe("the round's write: what the app sends, and only for whom", () => {
  it("roundToApi carries the milestones on a counter or an acceptance, never a refusal, in D13's shape; the cubit sends the contractor's only", () => {
    const api = dart("data/api/quotes_api.dart");
    expect(api).toContain("if (stages != null && r.kind != RoundKind.declined) 'proposedStages': stagesToApi(stages),");
    expect(api).toContain("'stageKey': s.id, 'title': s.title, 'amount': s.amount,");
    expect(api).toContain("'durationDays': s.durationDays, 'note': s.note,");
    expect(api).toContain("if (r.kind == RoundKind.counter && r.price > 0) 'price': r.price,");
    expect(api).toContain("if (r.note.isNotEmpty) 'note': r.note,");
    expect(dart("logic/users_cubit/user_cubit.dart")).toContain("side == RoundBy.contractor && kind != RoundKind.declined && stages != null ? <ProposedStage>[...stages] : null;");
    expect(dart("logic/users_cubit/user_cubit.dart")).toContain("note: clampRoundNote(note),");
  });
});

describe("negotiation_thread.dart: the box", () => {
  it("its own words, tones and icons, and its order: the price, the struck first price, the state, the answers, the moves", () => {
    const src = dart(THREAD);
    for (const piece of [
      "if (!q.hasNegotiation) return const SizedBox.shrink();",
      "final bool moved = first != null && first.price > 0 && q.hasPrice && first.price != q.price;",
      "'السعر الحالي: ${formatRiyals(q.price)}',",
      "decoration: TextDecoration.lineThrough,",
      "static const Color _amber = Color(0xFFB26A00);",
      "static const Color _green = Color(0xFF2E7D32);",
      "static const Color _red = Color(0xFFB3261E);",
      ": state == 'بانتظار ردك'",
      "icon: Icons.send_outlined,",
      "RoundKind.counter => Icons.swap_horiz,",
      "RoundKind.accepted => Icons.check_circle_outline,",
      "RoundKind.declined => Icons.cancel_outlined,",
      "note: q.rounds[i].note.trim(),",
      "'«${m.note}»',",
      "at: q.date,",
    ]) expect(src, piece).toContain(piece);
    const order = ["'talkCurrent'", "'talkFirstPrice'", "'talkState'", "answers!]", "_move(i, moves[i])"].map((k) => src.indexOf(k));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // No round counter on the card any more.
    expect(src).not.toContain("kMaxQuoteRounds}");
  });
});

describe("the server's own rules, which the sheets ask first", () => {
  it("a message is blank by app_trim (0339), whose set is the app's trim and the site's appTrim, U+0085 included", () => {
    const sql = repo("backend/db/migrations/0339_a_blank_is_what_either_client_trims.sql");
    const body = sql.slice(sql.indexOf("SELECT btrim(t, E'") + "SELECT btrim(t, E'".length, sql.indexOf("') $$;"));
    const escaped = body.replace(/'\s*\|\|\s*E'/g, "");
    const set = new Set<number>();
    for (const m of escaped.matchAll(/\\t|\\n|\\x0B|\\f|\\r|\\u([0-9A-Fa-f]{4})| /g)) {
      set.add(m[1] ? parseInt(m[1], 16) : ({ "\\t": 9, "\\n": 10, "\\x0B": 11, "\\f": 12, "\\r": 13, " ": 32 } as Record<string, number>)[m[0]]);
    }
    expect(set.size).toBe(26);
    for (const code of set) expect(rules.appTrim(`${String.fromCharCode(code)}ب${String.fromCharCode(code)}`), code.toString(16)).toBe("ب");
    // And nothing else: a letter's neighbour that is not blank stays.
    expect(rules.appTrim("​ب")).toBe("​ب");
    // JavaScript's own trim keeps U+0085, which the door takes as blank: the reason the sheet does not use it.
    expect("\u0085".trim()).toBe("\u0085");
    expect(rules.appTrim("\u0085")).toBe("");
  });

  it("D15 takes a message of 280 at most and the milestones with the round; a staged offer's price they do not meet is refused", () => {
    const routes = repo("backend/api/src/request-routes.ts");
    const d15 = routes.slice(routes.indexOf("app.post('/api/v1/requests/:id/applications/:appId/rounds'"), routes.indexOf("// D17"));
    expect(d15).toContain("note: { type: 'string', maxLength: 280 },");
    expect(d15).toContain("proposedStages: PROPOSED_STAGES_IN,");
    expect(d15).toContain("case 'stages_mismatch': return fail(reply, 409, 'conflict', { reason: 'stages_mismatch', field: 'proposedStages' });");
    const sql = repo("backend/db/migrations/0489_a_price_talk_carries_a_message_each_way.sql");
    expect(sql).toContain("IF char_length(note_) > 280 THEN");
    expect(sql).toContain("IF app_trim(note_) = '' THEN");
    expect(sql).toContain("IF rec_price = coalesce(standing, a.price) THEN");
  });
});
