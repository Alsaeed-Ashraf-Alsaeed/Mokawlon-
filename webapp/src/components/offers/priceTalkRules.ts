// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A price talk's three sheets and three answers, as the app has them (mobile-app/lib/ui/widgets/quotes/price_talk_sheets.dart
// and applications_section.dart's CounterAnswers at 7ae3a4f6; the owner, 18 Nov 2026, first-hand: «when the user suggest
// another price they have to attach a message with it and the contractor can 1-accept 2-reject 3-or send another price …
// and so on till one agrees»). Every word is the Dart's (priceTalkWords.test.ts holds each to it), and the server's rules
// (0489) are asked here first, in its units, in the order the app's sheet asks them:
//   «سعر جديد»           a price above zero, not the one on the table, days optional, a message not blank by the app's trim
//                         and at most 280 CODE POINTS; on the contractor's staged offer, the milestones re-split to add up
//                         to it, sent with the round;
//   «رفض السعر»          an optional reason, at most 280 code points;
//   «عدّل مبالغ المراحل» the contractor accepting a price their milestones do not add up to: re-split, then accept, in one
//                         write, «حفظ وقبول السعر» only once they match.
// Pure: no React, so the rules are tested without a page.
import { MAX_QUOTE_DURATION_DAYS, MAX_QUOTE_PRICE, MAX_ROUND_NOTE, codePoints, type ProposedStage } from "@/lib/models/application";
import { riyals } from "@/lib/models/offerBreakdown";
import { formatRiyals } from "@/lib/models/priceTalk";

/** kNewPriceTitle: the sheet that names a new price, either side's. */
export const NEW_PRICE_TITLE = "سعر جديد";
/** kNewPriceSend: its button. */
export const NEW_PRICE_SEND = "إرسال السعر";
/** kNewPriceField: the price's field. */
export const NEW_PRICE_FIELD = "السعر الجديد";
/** kNewPriceMessageField: the message's field. */
export const NEW_PRICE_MESSAGE_FIELD = "رسالتك";
/** The days' field, optional (the sheet's _field('مدة التنفيذ (اختياري)', suffix: 'يوم')). */
export const DAYS_FIELD = "مدة التنفيذ (اختياري)";
/** A milestone's amount field (_StageAmounts.rows: _field('المبلغ', suffix: 'ريال')). */
export const AMOUNT_FIELD = "المبلغ";
/** The suffixes the fields carry. */
export const RIYAL = "ريال";
export const DAY = "يوم";

/** kSamePriceLine: the price on the table, typed again. */
export const SAME_PRICE_LINE = "هذا هو السعر الحالي، اكتب سعرًا مختلفًا";
/** kMessageRequiredLine: a new price comes with a message. */
export const MESSAGE_REQUIRED_LINE = "اكتب رسالة مع السعر";
/** kMessageTooLongLine: a message past 280 code points. */
export const MESSAGE_TOO_LONG_LINE = "الرسالة أطول من 280 حرفًا";
/** kStagesMustMatchLine: the milestones do not add up to the new price; also the heading over them on the contractor's sheet. */
export const STAGES_MUST_MATCH_LINE = "عدّل مبالغ المراحل لتساوي السعر الجديد";
/** The sheet's own line for a price that is no number in range. */
export const PRICE_INVALID_LINE = "اكتب سعرًا صحيحًا بالأرقام";
/** The sheet's own line for days past the bound. */
export const DAYS_INVALID_LINE = "اكتب مدة صحيحة بالأيام";

/** kDeclinePriceLabel: the refusal's answer, its sheet's title and its button (CounterAnswers.declineLabel). */
export const DECLINE_PRICE_LABEL = "رفض السعر";
/** kDeclineReasonField: the refusal's reason, optional. */
export const DECLINE_REASON_FIELD = "سبب الرفض (اختياري)";

/** kStagesSheetTitle and kStagesSheetSave: the contractor re-splitting their milestones to accept a price. */
export const STAGES_SHEET_TITLE = "عدّل مبالغ المراحل";
export const STAGES_SHEET_SAVE = "حفظ وقبول السعر";

/** CounterAnswers.counterLabel: the third answer, another price. */
export const COUNTER_LABEL = "سعر آخر";
/** The customer's card's footer cell: a price of their own while nobody's price waits (`offerCounter-…`). */
export const CUSTOMER_COUNTER_LABEL = "سعر مقابل";

/** What a sheet says when a write failed and the server named nothing (the cubit's lastQuoteFailure was null). */
export const PRICE_SEND_FAILED = "تعذر إرسال السعر، حاول مرة أخرى";
export const ANSWER_FAILED = "تعذر إرسال ردك، حاول مرة أخرى";

/** acceptPriceLabel: the acceptance's button, naming the price it accepts: «قبول السعر 38,000 ريال». */
export const acceptPriceLabel = (price: number): string => `قبول السعر ${formatRiyals(price)}`;

/** stagesSumLine: «المجموع 30,000 من 38,000 ريال». */
export const stagesSumLine = (sum: number, price: number): string => `المجموع ${riyals(sum)} من ${formatRiyals(price)}`;

/** The new price sheet's line under its title, while a price stands: «السعر الحالي 38,000 ريال». */
export const standingLine = (standing: number): string => `السعر الحالي ${formatRiyals(standing)}`;

/** The refusal sheet's line: «رفض السعر المقترح 38,000 ريال». */
export const declineLine = (standing: number): string => `رفض السعر المقترح ${formatRiyals(standing)}`;

/** The milestones sheet's line: «عدّل مبالغ المراحل لتطابق السعر الجديد: 38,000 ريال». */
export const stagesLine = (price: number): string => `عدّل مبالغ المراحل لتطابق السعر الجديد: ${formatRiyals(price)}`;

/**
 * What Dart's String.trim strips — the Unicode White_Space set and the BOM — which is also the server's own blank
 * (0339's app_trim: «the set the app's Dart trim() and the site's JavaScript trim() remove»). JavaScript's trim keeps
 * U+0085, so a message of nothing but it was no message to the app and to the door, and a message to this page.
 */
const BLANK = new Set<number>([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
]);

/** `text` with the app's blank cut from both ends: the 26 code units above, every one of them in the Basic Plane. */
export function appTrim(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && BLANK.has(text.charCodeAt(start))) start++;
  while (end > start && BLANK.has(text.charCodeAt(end - 1))) end--;
  return text.slice(start, end);
}

/** The price as typed: 0 for nothing, -1 for what is no number (the sheet's _typedPrice). */
export function typedPrice(raw: string): number {
  const t = raw.trim();
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : -1;
}

/** The days as typed: 0 for nothing, -1 for what is no whole number. */
export function typedDays(raw: string): number {
  const t = raw.trim();
  if (t === "") return 0;
  const n = Number(t);
  return Number.isInteger(n) ? n : -1;
}

/** A milestone's amount as its field shows it: whole riyals, or nothing for an amount of none (_StageAmounts). */
export const stageAmountText = (stage: ProposedStage): string => (stage.amount > 0 ? String(Math.round(stage.amount)) : "");

/** A milestone's amount as typed: 0 for nothing or no number (num.tryParse(…) ?? 0). */
export function stageAmountOf(raw: string): number {
  const t = raw.trim();
  const n = Number(t);
  return t === "" || !Number.isFinite(n) ? 0 : n;
}

/** The milestones' amounts, added up as typed. */
export const stagesSum = (amounts: readonly string[]): number => amounts.reduce((n, a) => n + stageAmountOf(a), 0);

/** The milestones as typed: each keeps its key, title, days and words; only its amount moves. */
export const typedStages = (stages: readonly ProposedStage[], amounts: readonly string[]): ProposedStage[] =>
  stages.map((s, i) => ({ id: s.id, title: s.title, amount: stageAmountOf(amounts[i] ?? ""), durationDays: s.durationDays, note: s.note }));

/** What the new price sheet holds. */
export interface NewPriceDraft {
  price: string;
  days: string;
  note: string;
  /** The contractor's milestones' amounts, on a staged offer whose milestones carry amounts; null otherwise. */
  amounts: readonly string[] | null;
}

/**
 * Why «إرسال السعر» sends nothing yet, as the line the sheet says — or null when it may go. In the app's order
 * (_NewPriceSheet._send): a price in range; not the price on the table (`standing`); days in range; a message, blank by
 * the app's trim; at most 280 code points, counted on what was typed; milestones that add up to the price.
 */
export function newPriceProblem(draft: NewPriceDraft, standing: number): string | null {
  const price = typedPrice(draft.price);
  if (price <= 0 || price > MAX_QUOTE_PRICE) return PRICE_INVALID_LINE;
  if (price === standing) return SAME_PRICE_LINE;
  const days = typedDays(draft.days);
  if (days < 0 || days > MAX_QUOTE_DURATION_DAYS) return DAYS_INVALID_LINE;
  if (appTrim(draft.note) === "") return MESSAGE_REQUIRED_LINE;
  if (codePoints(draft.note) > MAX_ROUND_NOTE) return MESSAGE_TOO_LONG_LINE;
  if (draft.amounts !== null && stagesSum(draft.amounts) !== price) return STAGES_MUST_MATCH_LINE;
  return null;
}

/** Why «رفض السعر» sends nothing yet — a reason past 280 code points — or null: the reason is optional. */
export const declineProblem = (note: string): string | null => (codePoints(note) > MAX_ROUND_NOTE ? MESSAGE_TOO_LONG_LINE : null);

/** A message's count as its field shows it, in code points against the door's 280: «12 / 280». */
export const messageCount = (note: string): string => `${codePoints(note)} / ${MAX_ROUND_NOTE}`;

/** Whether a message is past the door's 280 code points, so its count reads red. */
export const messageTooLong = (note: string): boolean => codePoints(note) > MAX_ROUND_NOTE;
