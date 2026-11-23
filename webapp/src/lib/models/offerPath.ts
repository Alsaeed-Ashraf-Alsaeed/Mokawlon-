// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مسار العرض» on an offer's card, to either side: the steps the offer went through, then what became of it. The app's
// negotiation_thread.dart at df402eb95 (the owner, 23 Nov 2026, first-hand: «The stepper looks bad in the user side make it
// like the contractor side»): the offer sent, each move of the price talk OLDEST FIRST with its message, the site visit while
// one is in play, and the last step — the customer's decision while it waits, or the offer's outcome: accepted, refused and
// closed for good, turned out by the hire of another, or withdrawn by its contractor and closed for good (0485, 0510).
// The contractor's own page draws the same outcomes through quoteJourney.ts, in the contractor's words. Pure: no React.
import {
  awaitingRoundFrom,
  visitIsMine,
  type Application,
  type QuoteRound,
} from "./application";
import { talkAgo, talkOfferSentence, talkRoundSentence } from "./priceTalk";
import { NOT_PICKED_CLOSED_LINE, REFUSED_CLOSED_LINE, WITHDRAWN_CLOSED_LINE, quoteDateWord, type StepIcon, type StepTone } from "./quoteJourney";
import { riyadhToday } from "./quoteTerms";

/** The customer's words under the last step of an offer closed for good (0485, 0510): the app's kCustomerRefusedLine,
 *  kCustomerNotPickedLine, kCustomerWithdrawnLine. */
export const CUSTOMER_REFUSED_LINE = "أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك";
export const CUSTOMER_NOT_PICKED_LINE = "أُغلق هذا العرض بعد قبولك عرضًا آخر";
export const CUSTOMER_WITHDRAWN_LINE = "لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى";

/** The path's header: the customer's, and the contractor's own (the app's offerPathTitle). */
export const OFFER_PATH_TITLE = { customer: "مسار العرض", contractor: "مسار عرضك" } as const;

/** An offer as the path reads it: the API's, with whether a hire of another quote turned it out (0479's `lostToHire`). */
export type PathOffer = Application & { lostToHire?: boolean };

/** One step of the path (the app's PathStep): `now` is what happened last, or what waits, drawn in its colour. */
export interface OfferPathStep {
  /** The app's key: talkMove0 (the offer sent), talkMove1… (each move of the talk), offerPathVisit, offerPathOutcome. */
  key: string;
  title: string;
  /** The line under the title: when, or what it means. "" for none. */
  sub: string;
  /** The message a move carried, drawn in «» in a bubble. "" for none. */
  note: string;
  icon: StepIcon;
  tone: StepTone;
  now: boolean;
  /** The piece of the page this step holds, if any: the viewer's answers to a price that waits, or the visit's own card. */
  slot: "answers" | "visit" | null;
  /** The last step draws no line down from its dot. */
  last: boolean;
}

/**
 * The last step of the offer's path, to the reader `viewerIsCustomer` names (the app's offerOutcomeStep): the customer's
 * decision while it waits, or what became of the offer — accepted, refused (closed for good), turned out by the hire of
 * another, or withdrawn by its contractor (closed for good). The owner, 23 Nov 2026, first-hand: «when the user refuse you
 * have to show in the stepper of each side card that the user refused the offer», and of a withdrawal: «the stepper in the
 * user offers card should show it».
 */
export function offerOutcomeStep(
  q: Pick<PathOffer, "status" | "lostToHire">,
  viewerIsCustomer: boolean,
): { title: string; sub: string; icon: StepIcon; tone: StepTone; now: boolean } {
  switch (q.status) {
    case "pending":
      return viewerIsCustomer
        ? { title: "قرارك", sub: "اقبل العرض أو ارفضه", icon: "flag", tone: "grey", now: false }
        : { title: "قرار العميل", sub: "يقبل العرض أو يختار غيره", icon: "flag", tone: "grey", now: false };
    case "approved":
      return viewerIsCustomer
        ? { title: "قبلت هذا العرض", sub: "تواصل مع المقاول في المحادثة لبدء التنفيذ", icon: "check", tone: "green", now: true }
        : { title: "العميل قبل عرضك", sub: "تواصل مع العميل في المحادثة لبدء التنفيذ", icon: "check", tone: "green", now: true };
    case "rejected":
      if (q.lostToHire === true) {
        return viewerIsCustomer
          ? { title: "اخترت عرضًا آخر", sub: CUSTOMER_NOT_PICKED_LINE, icon: "notPicked", tone: "greyDark", now: true }
          : { title: "اختار العميل عرضًا آخر", sub: NOT_PICKED_CLOSED_LINE, icon: "notPicked", tone: "greyDark", now: true };
      }
      return viewerIsCustomer
        ? { title: "رفضت هذا العرض", sub: CUSTOMER_REFUSED_LINE, icon: "cancel", tone: "red", now: true }
        : { title: "رفض العميل عرضك", sub: REFUSED_CLOSED_LINE, icon: "cancel", tone: "red", now: true };
    case "withdrawn":
      return viewerIsCustomer
        ? { title: "المقاول سحب عرضه", sub: CUSTOMER_WITHDRAWN_LINE, icon: "undo", tone: "blueGrey", now: true }
        : { title: "سحبت العرض", sub: WITHDRAWN_CLOSED_LINE, icon: "undo", tone: "blueGrey", now: true };
  }
}

/** Whether the viewer's answers sit in the last move's step: it is the other side's price that waits on them (the app's
 *  answersInStep). With no step to sit in they are drawn under where the talk stands. */
export function answersInStep(q: Application, viewerIsCustomer: boolean, hasAnswers: boolean): boolean {
  return hasAnswers && q.rounds.length > 0 && awaitingRoundFrom(q) === (viewerIsCustomer ? "customer" : "contractor");
}

/** The visit's step while one is in play (the app's _visit): confirmed, or proposed by whom and waiting on whom. */
function visitStep(q: Application, viewerIsCustomer: boolean, myPhone: string): OfferPathStep {
  const at = q.visitAt ? new Date(q.visitAt) : null;
  const when = at && !Number.isNaN(at.getTime()) ? at : null;
  const mine = visitIsMine(q, myPhone);
  const other = viewerIsCustomer ? "المقاول" : "العميل";
  const proposed = q.visitStatus === "proposed";
  const confirmed = q.visitStatus === "confirmed";
  return {
    key: "offerPathVisit",
    title: confirmed ? "زيارة الموقع مؤكدة" : proposed ? (mine ? "اقترحت زيارة الموقع" : `${other} اقترح زيارة الموقع`) : "زيارة الموقع",
    sub: proposed && when
      ? `${quoteDateWord(when)} — ${mine ? `بانتظار رد ${other}` : "بانتظار تأكيدك"}`
      : confirmed && when ? quoteDateWord(when) : "",
    note: "",
    icon: "event",
    tone: "blue",
    now: proposed && !mine,
    slot: "visit",
    last: false,
  };
}

/** Move `i` of the talk (the app's _round), in the contractor's path's colours: the other side's price amber, the viewer's own
 *  the accent, an agreement green, a refusal of a price blue-grey. */
function roundStep(q: Application, i: number, viewerIsCustomer: boolean, waits: boolean, now: Date): OfferPathStep {
  const r: QuoteRound = q.rounds[i];
  const mine = (r.by === "customer") === viewerIsCustomer;
  return {
    key: `talkMove${i + 1}`,
    title: talkRoundSentence(q.rounds, i, viewerIsCustomer),
    sub: talkAgo(r.at, now),
    note: r.note.trim(),
    icon: r.kind === "counter" ? "forum" : r.kind === "accepted" ? "handshake" : "declined",
    tone: r.kind === "counter" ? (mine ? "accent" : "amber") : r.kind === "accepted" ? "green" : "blueGrey",
    now: waits,
    slot: waits ? "answers" : null,
    last: false,
  };
}

/**
 * The steps of «مسار العرض», in the order they happened, then what waits (the app's NegotiationThread.build): the offer sent;
 * each move of the price talk; the site visit while its card is drawn (`visit`); and the outcome LAST. `answers` says the
 * caller has the viewer's answers to draw: they sit in the last move's step while it is the other side's price that waits on
 * the viewer. Every offer has a path, talked over or not.
 */
export function offerPathSteps(
  q: PathOffer,
  viewerIsCustomer: boolean,
  pieces: { answers?: boolean; visit?: boolean; myPhone?: string },
  now: Date,
): OfferPathStep[] {
  const inStep = answersInStep(q, viewerIsCustomer, pieces.answers === true);
  const steps: OfferPathStep[] = [
    {
      key: "talkMove0",
      title: talkOfferSentence(q, viewerIsCustomer, riyadhToday(now)),
      sub: talkAgo(q.date, now),
      note: "",
      icon: "send",
      tone: "accent",
      now: false,
      slot: null,
      last: false,
    },
    ...q.rounds.map((_, i) => roundStep(q, i, viewerIsCustomer, inStep && i === q.rounds.length - 1, now)),
  ];
  if (pieces.visit) steps.push(visitStep(q, viewerIsCustomer, pieces.myPhone ?? ""));
  steps.push({
    key: "offerPathOutcome",
    ...offerOutcomeStep(q, viewerIsCustomer),
    note: "",
    slot: null,
    last: true,
  });
  return steps;
}
