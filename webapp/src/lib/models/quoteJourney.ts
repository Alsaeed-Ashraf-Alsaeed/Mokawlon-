// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مسار عرضك»: the contractor's own offer on one project as the steps it went through, then what waits — the app's
// quote_journey.dart (design C; the owner, 16 Nov 2026: «C», of seven rendered) at 74970d0a, word for word: the offer
// sent, each move of the price talk in the talk's own sentences (priceTalk.ts), the site visit, and the customer's
// decision or its outcome; and the words of the sections under it («العرض كما أرسلته», «المراحل», «رسالتك»). How the
// offer stands, at the path's head, is the bar's own sentence (quote/myQuoteStanding.ts's quoteStanding, the app's
// myQuoteStatus). Pure: no React. The new backend's rules alone — the page exists only there — so every round rule is
// asked as the API build («api»).
import { arabicCount } from "@/lib/arabicCount";
import {
  awaitingRoundFrom,
  breakdownMatchesPrice,
  breakdownTotal,
  canCounter,
  canCounterAs,
  commission,
  hasBreakdown,
  hasPeriod,
  hasPrice,
  isStaged,
  latestRound,
  shownPriceLines,
  stagedTotal,
  visitIsMine,
  type Application,
  type QuoteMaterials,
} from "./application";
import { formatRiyals, offeredTerms, talkAgo, talkRoundSentence } from "./priceTalk";
import { quoteDaysLabel, quotePeriodWithDays, riyadhToday, stageEndLabel } from "./quoteTerms";

/** The contractor's own quote as D12 answers it: the offer, and whether a hire of ANOTHER quote turned it out (0479's
 *  `lost_to_hire_at`, the API's `lostToHire`). */
export type MyQuote = Application & { lostToHire: boolean };

/** Whether this quote was not picked: rejected by a hire of another one, not refused on its own (the app's notPicked). */
export const notPicked = (q: Pick<MyQuote, "status" | "lostToHire">): boolean => q.status === "rejected" && q.lostToHire;

/** The last step of a quote another was picked over, whatever the project's state (the owner, 18 Nov 2026, first-hand:
 *  «if the user picked another offer all the other offers should be closed and can't be modified»; 0485). */
export const NOT_PICKED_CLOSED_LINE = "شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله";

/** The lock under such a quote, where an open project's quote would draw «تعديل عرضك». */
export const NOT_PICKED_LOCK_LINE = "أُغلق هذا العرض بعد اختيار العميل عرضًا آخر، ولا يمكن تعديله أو إرساله من جديد";

/** A quote the customer refused on its own is closed for good, and so is one its contractor withdrew: neither is edited, and
 *  no other quote is sent on that project (the owner, 23 Nov 2026, first-hand: «if the offer is refused the contractor can't
 *  edit it anymore and send other offers», and of a withdrawal: «they will not be able to apply again for this»; the server's
 *  `quote_refused` and `quote_withdrawn`, 0510). The last step of «مسار عرضك» on a refused quote, and the lock under it
 *  (the app's kRefusedClosedLine, kRefusedLockLine). */
export const REFUSED_CLOSED_LINE = "أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع";
export const REFUSED_LOCK_LINE = "رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع";

/** The same two on a quote its contractor withdrew (the app's kWithdrawnClosedLine, kWithdrawnLockLine). */
export const WITHDRAWN_CLOSED_LINE = "لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى";
export const WITHDRAWN_LOCK_LINE = "سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى";

/** The sections' titles, top to bottom (design C). */
export const JOURNEY_TITLES = {
  path: "مسار عرضك",
  sent: "العرض كما أرسلته",
  stages: "المراحل",
  message: "رسالتك",
} as const;

/** «بانتظار ردك», under the customer's price that waits on the contractor's answer. */
export const WAITS_ON_YOU = "بانتظار ردك";

/** How many offers a project has (project_card.dart's offersCountLabel): «عرض واحد», «عرضان», «3 عروض», «11 عرضًا». */
export const offersCountLabel = (n: number): string =>
  arabicCount(n, { one: "عرض واحد", two: "عرضان", few: "عروض", many: "عرضًا" });

/** The app's month names (quote_journey.dart's quoteDateWord). */
const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
] as const;

/** The calendar day of a moment in Riyadh, as the visit card beside it names the same moment (SiteVisitCard). */
const RIYADH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Riyadh", day: "numeric", month: "numeric" });

/** «28 نوفمبر»: the app's quoteDateWord, on Riyadh's calendar. */
export function quoteDateWord(d: Date): string {
  const parts = RIYADH_DAY.formatToParts(d);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return `${day} ${MONTHS[month - 1]}`;
}

/** What a step's dot draws: the app's icons, by meaning. */
export type StepIcon =
  | "send" | "forum" | "handshake" | "declined" | "event" | "flag" | "check" | "cancel" | "notPicked" | "undo";

/** A step's colour, by the app's meaning: the brand, the customer's amber, an agreement's green, a refusal's grey or red,
 *  a visit's blue. */
export type StepTone = "accent" | "amber" | "green" | "blueGrey" | "blue" | "grey" | "greyDark" | "red";

/** Which of the page's three pieces a step holds: the answers to a price, the visit's card, an accepted offer's
 *  commission. */
export type StepSlot = "answers" | "visit" | "outcome";

/** One step of the path (the app's QuoteStep): `now` is the step that waits, drawn in its colour. */
export interface QuoteStep {
  title: string;
  sub: string;
  icon: StepIcon;
  tone: StepTone;
  now: boolean;
  slot: StepSlot | null;
}

/** What the page holds for the path: whether it draws answers to a price, a visit card, an outcome. */
export interface JourneyPieces {
  answers: boolean;
  visit: boolean;
  outcome: boolean;
}

/** «منذ …», or "" for a moment that does not parse. */
const ago = (at: string, now: Date) => talkAgo(at, now);

/**
 * The steps of the contractor's own offer, in the order they happened, then what waits (the app's quoteJourneySteps):
 * the offer sent; each exchange on the price; the site visit; and the customer's decision, or its outcome. The answers
 * sit in the step that waits on the contractor's answer, the visit's card in the visit's step, an accepted offer's
 * commission in its last step.
 */
export function quoteJourneySteps(
  q: MyQuote,
  project: { applicationsCount: number; isOpen: boolean },
  pieces: JourneyPieces,
  now: Date,
): QuoteStep[] {
  const steps: QuoteStep[] = [];
  const others = project.applicationsCount;
  // The offer as it was sent: a talk that moved the price has moved it from this (0489), and where nobody can say what
  // it was any more, no price is said rather than the one that stands now (offeredTerms).
  const sent = offeredTerms(q);
  steps.push({
    title: "أرسلت عرضك",
    sub: [
      sent && sent.price > 0 ? formatRiyals(sent.price) : "",
      sent && sent.days > 0 ? quoteDaysLabel(sent.days) : "",
      ago(q.date, now),
      others > 1 ? `بين ${offersCountLabel(others)}` : "",
    ].filter((s) => s !== "").join(" · "),
    icon: "send",
    tone: "accent",
    now: false,
    slot: null,
  });

  const open = canCounter(q, "api");
  const answerWaits = awaitingRoundFrom(q, "api") === "contractor" && open && pieces.answers;
  q.rounds.forEach((r, i) => {
    const customer = r.by === "customer";
    const last = i === q.rounds.length - 1;
    const icon: StepIcon = r.kind === "counter" ? "forum" : r.kind === "accepted" ? "handshake" : "declined";
    const tone: StepTone =
      r.kind === "counter" ? (customer ? "amber" : "accent") : r.kind === "accepted" ? "green" : "blueGrey";
    // The answers sit in the step that waits on the contractor: the customer's price, or — after a refusal, by either
    // side — the last step, where the contractor may name a new price (0489).
    const waits = last && ((answerWaits && customer) || (r.kind === "declined" && pieces.answers && open));
    const note = r.note.trim();
    steps.push({
      title: talkRoundSentence(q.rounds, i, false),
      sub: [note ? `«${note}»` : "", ago(r.at, now)].filter((s) => s !== "").join(" · "),
      icon,
      tone,
      now: waits,
      slot: waits ? "answers" : null,
    });
  });

  if (pieces.visit) {
    const at = q.visitAt ? new Date(q.visitAt) : null;
    const when = at && !Number.isNaN(at.getTime()) ? at : null;
    const mine = visitIsMine(q, "");
    const proposed = q.visitStatus === "proposed";
    steps.push({
      title:
        q.visitStatus === "confirmed"
          ? "زيارة الموقع مؤكدة"
          : proposed
            ? mine ? "اقترحت زيارة الموقع" : "العميل اقترح زيارة الموقع"
            : "زيارة الموقع",
      sub:
        proposed && when
          ? `${quoteDateWord(when)} — ${mine ? "بانتظار رد العميل" : "بانتظار تأكيدك"}`
          : q.visitStatus === "confirmed" && when
            ? quoteDateWord(when)
            : "اقترح موعدًا لترى الموقع قبل التنفيذ",
      icon: "event",
      tone: "blue",
      now: proposed && !mine,
      slot: "visit",
    });
  }

  switch (q.status) {
    // An offer never expires (the owner, 16 Nov 2026: «the offer should never expire»): a pending one waits on the
    // customer's decision however long ago it was sent.
    case "pending":
      steps.push({ title: "قرار العميل", sub: "يقبل العرض أو يختار غيره", icon: "flag", tone: "grey", now: false, slot: null });
      break;
    case "approved":
      steps.push({
        title: "العميل قبل عرضك",
        sub: "تواصل مع العميل في المحادثة لبدء التنفيذ",
        icon: "check",
        tone: "green",
        now: true,
        slot: pieces.outcome ? "outcome" : null,
      });
      break;
    // Turned out by a hire of another offer, or refused on its own (the owner, 17 Nov 2026: «refused or better status
    // (not picked)»). Turned out, it is closed for good, whatever the project's state (0485); refused on its own, it is closed
    // for good too, and no other offer is sent on the project (the owner, 23 Nov 2026: «if the offer is refused the contractor
    // can't edit it anymore and send other offers»; 0510), whatever the project's state.
    case "rejected": {
      const out = notPicked(q);
      steps.push({
        title: out ? "اختار العميل عرضًا آخر" : "رفض العميل عرضك",
        sub: out ? NOT_PICKED_CLOSED_LINE : REFUSED_CLOSED_LINE,
        icon: out ? "notPicked" : "cancel",
        tone: out ? "greyDark" : "red",
        now: true,
        slot: null,
      });
      break;
    }
    // Withdrawn, it is closed for good on the project as well (the owner, 23 Nov 2026: «they will not be able to apply
    // again for this»; 0510). The customer still sees it, last among the offers, marked withdrawn.
    case "withdrawn":
      steps.push({ title: "سحبت العرض", sub: WITHDRAWN_CLOSED_LINE, icon: "undo", tone: "blueGrey", now: true, slot: null });
      break;
  }
  return steps;
}

/**
 * Where the path's progress line fills to: the last step that waits or ended the offer (`now`), else — a pending offer
 * nothing waits on — the step before the customer's decision, which is what is still to come. Never below the first.
 */
export function currentStep(steps: readonly QuoteStep[]): number {
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i].now) return i;
  return Math.max(0, steps.length - 2);
}

/** «بانتظار ردك» under a step: the customer's price, waiting on the contractor's answers (the app's amber step). */
export const waitsOnYou = (s: QuoteStep): boolean => s.now && s.slot === "answers" && s.tone === "amber";

/** Whether the page draws answers to the price talk, and where (applications_section.dart's contractor view): the three
 *  answers while the customer's price waits on the contractor, or «سعر جديد» after a refusal by either side. */
export function answersShown(q: Application): boolean {
  if (awaitingRoundFrom(q, "api") === "contractor" && canCounter(q, "api")) return true;
  return canCounterAs(q, "contractor", "api") && latestRound(q)?.kind === "declined";
}

/** Who supplies the materials, as the offer's own section says it (the app's QuoteMaterials.label); unstated, no row. */
export const MATERIALS_WORD: Record<Exclude<QuoteMaterials, "unspecified">, string> = {
  included: "شامل المواد",
  excluded: "مصنعية فقط",
};

/** One row of «العرض كما أرسلته»; `block` draws its name over a text that may run long (the warranty). */
export interface SentRow {
  key: "price" | "mode" | "period" | "sent" | "warranty";
  label: string;
  value: string;
  /** The price row's riyals, whole, for a figure that counts up: `value` without «ريال». */
  amount?: number;
  block?: boolean;
}

/** «العرض كما أرسلته» (quote_journey.dart at ff3b3cf67, plan §1.4b-10, §14.3): the price AS SENT (offeredTerms; none
 *  where nobody can say it any more), «طريقة التسعير» where there are lines for the choice to be about, «مدة التنفيذ» as
 *  the period with its days (an older offer its days as sent), when it was sent, then «الضمان» as its own block. A price
 *  talk moves the price and never the way it is priced, the period, the warranty or the lines. No tax (the owner, 18 Nov
 *  2026), no validity (16 Nov: an offer never expires), no materials (plan §1.5). */
export function sentRows(q: MyQuote, now: Date): SentRow[] {
  const today = riyadhToday(now);
  const sent = offeredTerms(q);
  const sentPrice = sent?.price ?? 0;
  const sentDays = sent?.days ?? 0;
  const rows: SentRow[] = [];
  if (sentPrice > 0) rows.push({ key: "price", label: "السعر", value: formatRiyals(sentPrice), amount: Math.round(sentPrice) });
  if (sentPrice > 0 && hasBreakdown(q)) {
    rows.push({ key: "mode", label: "طريقة التسعير", value: q.priceMode === "parts" ? "سعر بالبنود" : "سعر إجمالي" });
  }
  if (hasPeriod(q)) rows.push({ key: "period", label: "مدة التنفيذ", value: quotePeriodWithDays(q, today) });
  else if (sentDays > 0) rows.push({ key: "period", label: "مدة التنفيذ", value: quoteDaysLabel(sentDays) });
  rows.push({ key: "sent", label: "أُرسل", value: ago(q.date, now) });
  if (q.warranty !== "") rows.push({ key: "warranty", label: "الضمان", value: q.warranty, block: true });
  return rows;
}

/** The bar's colours after the first (the brand's accent), in order, again from the first of them past the sixth line:
 *  the app's `_lineColours`. */
export const LINE_COLOURS = ["#6D8B74", "#B08D57", "#9AA5A0", "#5E7FA3", "#B07A8C"] as const;

/** One line of the price's split, with its share: the app's _breakdown. */
export interface BreakdownLine {
  key: string;
  label: string;
  amount: string;
  /** The rounded share of the lines' total, «50%». */
  share: string;
  /** The bar's weight, as the app's flex: a thousandth of the total, never below one. */
  weight: number;
  /** Its colour on the bar: the accent's token for the first, then LINE_COLOURS. */
  colour: string;
}

/** «تفصيل السعر»: the lines as they were sent (the contractor's own, or an older offer's four), line by line, null where
 *  the price was not broken down. `mismatch` is «مجموع البنود X لا يساوي السعر» where they do not make the price they were
 *  sent for («سعر إجمالي» may differ: the sheet asks, 0501 takes it). */
export const BREAKDOWN_TITLE = "تفصيل السعر";
export function breakdownOf(q: MyQuote): { lines: BreakdownLine[]; mismatch: string | null } | null {
  if (!hasBreakdown(q)) return null;
  const total = breakdownTotal(q);
  const lines = shownPriceLines(q).map((l, i) => ({
    key: `line-${i}`,
    label: l.label,
    amount: formatRiyals(l.amount),
    share: `${Math.round((l.amount * 100) / total)}%`,
    weight: Math.min(1000, Math.max(1, Math.round((l.amount * 1000) / total))),
    colour: i === 0 ? "var(--color-accent)" : LINE_COLOURS[(i - 1) % LINE_COLOURS.length],
  }));
  return { lines, mismatch: breakdownMatchesPrice(q) ? null : `مجموع البنود ${formatRiyals(total)} لا يساوي السعر` };
}

/** One milestone, numbered: its title and amount as it stands now (a price talk re-splits them, 0489), when it ends and
 *  its share of the price, and its note (the app's _stages). */
export interface StageLine {
  id: string;
  title: string;
  amount: string;
  detail: string;
  note: string;
}

export function stageLines(q: MyQuote, today: string = riyadhToday()): StageLine[] {
  if (!isStaged(q)) return [];
  const base = hasPrice(q) ? q.price : stagedTotal(q);
  return q.proposedStages.map((s) => ({
    id: s.id,
    title: s.title,
    amount: formatRiyals(s.amount),
    detail: [
      stageEndLabel(s, today),
      base > 0 ? `${Math.round((s.amount * 100) / base)}% من السعر` : "",
    ].filter((p) => p !== "").join(" · "),
    note: s.note.trim() ? s.note : "",
  }));
}

/** An accepted offer's commission, in its last step (the app's CommissionNote): owed the moment it is accepted (المادة
 *  الثانية: within ten days), so stated where the contractor learns they won. Null on an offer with no price. */
export function commissionLine(q: MyQuote): string | null {
  if (q.status !== "approved" || !hasPrice(q)) return null;
  return `عمولة مقاولون ١٪ على هذا الاتفاق: ${formatRiyals(commission(q))}`;
}
