// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The price talk in words, for either side (the owner, 18 Nov 2026, first-hand: «in the offers page of the one who
// published the project these details has to be displayed to the card related to it … fill it with all the details with
// proper understandable details»): one sentence per move, the same on the customer's offer card (NegotiationThread) and
// on the contractor's own page («عرضي على هذا المشروع»'s path): who did what, at what price. The app's
// negotiation_thread.dart at 74970d0a and ff3b3cf67 (talkOfferSentence, talkRoundSentence, talkStateLine, talkAgo), its
// quote_terms.dart's quoteDaysLabel and service_application_model.dart's offeredTerms, word for word. Pure: no React.
import { quoteDaysLabel, quotePeriodLabel, riyadhToday } from "./quoteTerms";
import { riyals } from "@/lib/models/offerBreakdown";
import { arabicRelativeTime } from "@/lib/models/time";
import { MAX_QUOTE_ROUNDS, awaitingRoundFrom, hasPeriod, isAgreed, latestRound, type Application, type QuoteRound } from "./application";
import { canCounter, canCounterAs, stagedTotal, stagesPriced, standingPrice, type RoundBy } from "./application";

/** «200,000 ريال»: the app's formatRiyals (plan_widgets.dart). */
export const formatRiyals = (amount: number): string => `${riyals(amount)} ريال`;

/** «45 يومًا», «يوم واحد», «يومان»: the app's quoteDaysLabel, now quote_terms.dart's (quoteTerms.ts). */
export { quoteDaysLabel };

type Filed = Pick<Application, "price" | "durationDays" | "rounds"> & Partial<Pick<Application, "filedPrice" | "filedDurationDays">>;

/**
 * The offer's own terms as filed, or null where nobody can say any more: the server's `filedPrice` when it sent one (0501),
 * else the price that stands while no round has moved it — the contractor's own new price, or any price agreed, moves it
 * (0489's `application_round`); the customer's price does not. The app's `offeredTerms`.
 */
export function offeredTerms(a: Filed): { price: number; days: number } | null {
  if ((a.filedPrice ?? 0) > 0) return { price: a.filedPrice ?? 0, days: a.filedDurationDays ?? 0 };
  const moved = a.rounds.some((r) => r.kind === "accepted" || (r.kind === "counter" && r.by === "contractor"));
  return moved ? null : { price: a.price, days: a.durationDays };
}

/** The offer's own move, first in the talk: «أرسل المقاول عرضه بـ 200,000 ريال · من 1 ديسمبر إلى 31 ديسمبر» to the
 *  customer, «أرسلتَ عرضك بـ …» to the contractor (plan §4). The price only where offeredTerms still knows it; the period
 *  always, since a talk never moves it (0501); an offer filed before the period says its days instead, where they are
 *  known. `today` is the Riyadh day the year of a day is said against. */
export function talkOfferSentence(
  a: Filed & Partial<Pick<Application, "startsOn" | "endsOn">>, viewerIsCustomer: boolean, today: string = riyadhToday(),
): string {
  const terms = offeredTerms(a);
  const period = { startsOn: a.startsOn ?? "", endsOn: a.endsOn ?? "" };
  return [
    viewerIsCustomer ? "أرسل المقاول عرضه" : "أرسلتَ عرضك",
    terms && terms.price > 0 ? ` بـ ${formatRiyals(terms.price)}` : "",
    hasPeriod(period)
      ? ` · ${quotePeriodLabel(period.startsOn, period.endsOn, today)}`
      : terms && terms.days > 0 ? ` · ${quoteDaysLabel(terms.days)}` : "",
  ].join("");
}

/** The price a round answered: the latest counter before `i` by the other side, or 0 when there is none. */
function answeredPrice(rounds: readonly QuoteRound[], i: number): number {
  const by = rounds[i].by;
  for (let j = i - 1; j >= 0; j--) {
    if (rounds[j].kind === "counter" && rounds[j].by !== by) return rounds[j].price;
  }
  return 0;
}

/**
 * Round `i` of `rounds` as one sentence, to the reader `viewerIsCustomer` names:
 *   a new price — «اقترحتَ 190,000 ريال» / «اقترح المقاول 195,000 ريال» / «اقترح العميل …» (+ «· 30 يومًا»);
 *   an agreement — «وافق المقاول على سعرك 195,000 ريال» / «وافقتَ على سعر المقاول 195,000 ريال»;
 *   a refusal — «رفض المقاول السعر المقترح 190,000 ريال» / «رفضتَ السعر المقترح …», naming the price it refused.
 */
export function talkRoundSentence(rounds: readonly QuoteRound[], i: number, viewerIsCustomer: boolean): string {
  const r = rounds[i];
  const mine = (r.by === "customer") === viewerIsCustomer;
  const who = r.by === "customer" ? "العميل" : "المقاول";
  const other = r.by === "customer" ? "المقاول" : "العميل";
  const money = (price: number) => (price > 0 ? ` ${formatRiyals(price)}` : "");
  switch (r.kind) {
    case "counter": {
      const days = r.durationDays > 0 ? ` · ${quoteDaysLabel(r.durationDays)}` : "";
      return `${mine ? "اقترحتَ" : `اقترح ${who}`}${money(r.price)}${days}`;
    }
    case "accepted": {
      const price = r.price > 0 ? r.price : answeredPrice(rounds, i);
      return mine ? `وافقتَ على سعر ${other}${money(price)}` : `وافق ${who} على سعرك${money(price)}`;
    }
    case "declined": {
      const price = answeredPrice(rounds, i);
      return mine ? `رفضتَ السعر المقترح${money(price)}` : `رفض ${who} السعر المقترح${money(price)}`;
    }
  }
}

/** Where the talk stands, to `viewerIsCustomer`: «تم الاتفاق على X ريال», «انتهت جولات التفاوض» at twenty, «بانتظار ردك»,
 *  «بانتظار رد المقاول», «بانتظار رد العميل» — or null when nobody's price waits (none yet, or after a refusal). */
export function talkStateLine(a: Application, viewerIsCustomer: boolean): string | null {
  if (isAgreed(a)) {
    const agreed = latestRound(a)!;
    return `تم الاتفاق على ${formatRiyals(agreed.price > 0 ? agreed.price : a.price)}`;
  }
  if (a.rounds.length >= MAX_QUOTE_ROUNDS) return "انتهت جولات التفاوض";
  const owed = awaitingRoundFrom(a);
  if (owed === null) return null;
  if ((owed === "customer") === viewerIsCustomer) return "بانتظار ردك";
  return owed === "contractor" ? "بانتظار رد المقاول" : "بانتظار رد العميل";
}

/** «منذ 3 ساعات», or "" for a moment that does not parse (the app's talkAgo). */
export function talkAgo(at: string, now: Date = new Date()): string {
  const d = new Date(at);
  return at === "" || Number.isNaN(d.getTime()) ? "" : arabicRelativeTime(d, now);
}

// ---- The moves each side is offered (the app's 7ae3a4f6, applications_section.dart), and the hire's question. ----------

/**
 * What the app offers `side` on this offer's price talk now (the owner, 18 Nov 2026: «1-accept 2-reject 3-or send another
 * price … and so on till one agrees»):
 *  - "answer": a price waits on them — «قبول السعر X ريال», «رفض السعر», «سعر آخر»: the customer's on their offer's card,
 *    the contractor's on their own page (`awaitingRoundFrom == side && canCounter`);
 *  - "newPrice": a price of their own — the customer's «سعر مقابل» while nobody's price waits, before any or after a refusal
 *    (`canCounterAs(customer) && awaitingRoundFrom == null`), the contractor's «سعر جديد» after a refusal by either side
 *    (`canCounterAs(contractor) && latestRound?.kind == declined`);
 *  - null: nothing — the other side's answer awaited, the price agreed, twenty rounds, or the offer decided.
 */
export type PriceTalkMove = "answer" | "newPrice";

export function priceTalkMove(offer: Application, side: RoundBy): PriceTalkMove | null {
  const owed = awaitingRoundFrom(offer);
  if (owed === side && canCounter(offer)) return "answer";
  if (owed !== null || !canCounterAs(offer, side)) return null;
  return side === "customer" || latestRound(offer)?.kind === "declined" ? "newPrice" : null;
}

/** Whether «قبول السعر» opens «عدّل مبالغ المراحل» first: the contractor's, on a staged offer whose milestones carry amounts
 *  that do not add up to the price on the table (0489's stages_mismatch otherwise; the owner, 18 Nov 2026: «modify the
 *  milestones prices so they edit then accept»). The customer's acceptance never does: a contractor's price always comes
 *  with milestones that meet it. */
export const acceptOpensStages = (offer: Application, side: RoundBy): boolean =>
  side === "contractor" && stagesPriced(offer) && stagedTotal(offer) !== standingPrice(offer);

/** Asked before a hire while the customer's own price waits on the contractor: the hire is at the contractor's price
 *  (applications_section.dart's hireOverOwnPriceLine, word for word). */
export const hireOverOwnPriceLine = (mine: number, theirs: number): string =>
  `سعرك المقترح ${formatRiyals(mine)} لم يُرد عليه بعد، سيتم القبول بسعر المقاول ${formatRiyals(theirs)}. متابعة؟`;

/**
 * The app's question before «قبول» (the hire) while the customer's own price still waits on the contractor (0489; the
 * plan's C7): «سعرك المقترح X ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول Y ريال. متابعة؟», with «إلغاء» and «متابعة»
 * as its answers — or null when no price of the customer's waits, and the hire goes on without asking. X is the customer's
 * latest price, Y the offer's own (the contractor's), as applications_section.dart's _approve reads them.
 */
export function hireWhilePriceWaits(offer: Application): string | null {
  const last = latestRound(offer);
  return awaitingRoundFrom(offer) === "contractor" && last !== null && last.price > 0
    ? hireOverOwnPriceLine(last.price, offer.price)
    : null;
}
