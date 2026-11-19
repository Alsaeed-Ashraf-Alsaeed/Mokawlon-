// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One contractor's offer on one project — the site half of `ServiceApplication`.
 *
 * Stored at
 * `users/{customerPhone}/askedServices/{date}/applications/{contractorPhone}`.
 * The contractor's phone **is** the document id, which is what structurally
 * guarantees one offer per contractor per project: re-quoting edits the
 * existing document instead of queueing a second one.
 *
 * The contractor's name and photo, and the project's summary/city/customer, are
 * denormalised onto this document in both directions. That is why the customer
 * can render ten offers without ten user reads, and why `/me/offers` can render
 * a contractor's offers from a `collectionGroup` query without reading ten
 * parent projects. Offers filed before those fields existed carry none of them;
 * every reader here falls back rather than showing a blank.
 *
 * ## A quote is optional, and `price: 0` is not a price
 *
 * A general contractor cannot price a villa from a paragraph. Forcing a number
 * produces a fictional one, and a comparison built on fiction is worse than no
 * comparison. `0` means "after a site visit" — it is displayed as exactly that,
 * never as "0 ريال", and it never sets the floor of a price range.
 *
 * Ported from `mobile-app/lib/data/models/service_application_model.dart`; the
 * clamps, the predicates and the field names are that file's, and the two must
 * move together.
 */
import { asNum, asString } from "./parse";
import { builtSignIn, type SignIn } from "@/lib/auth/builtSignIn";

export type ApplicationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "withdrawn";

export type QuoteMaterials = "unspecified" | "included" | "excluded";

export type SiteVisitStatus = "none" | "proposed" | "confirmed" | "declined";

/** Ceilings on what a contractor may quote. Enforced here, in the form, and
 *  again in `firestore.rules` — a price is the one field on this document that
 *  other people make decisions with. */
export const MAX_QUOTE_PRICE = 100000000;
export const MAX_QUOTE_DURATION_DAYS = 3650;

/** The platform's cut, as stated in the usage agreement (المادة الثانية): 1%. */
export const COMMISSION_RATE = 0.01;

/** The app's form asks for 10 and takes 500 (quote_form.dart's `maxLength: 500`); `firestore.rules` and D13 take
 *  1000, so a quote filed in the app is never refused here, and the site asks no more than the app does. */
export const MIN_OFFER_MESSAGE = 10;
export const MAX_OFFER_MESSAGE = 500;

export interface Application {
  /** The quote's own address on the new backend (D11's `id`), which a decision, a round and a visit are sent by; absent
   *  on Firebase, whose offer is addressed by the contractor's phone (W-2o). */
  apiId?: string;
  /** On the new backend, whether the visit proposal is the reader's own — the API says so relative to whoever reads,
   *  never by an account id; Firebase compares `visitProposedBy` with the reader's phone (W-2o). */
  visitProposedByMe?: boolean;
  /** On the new backend, the contractor's account (D11's `contractor.id`, which the API answers the project's customer):
   *  whom «مراسلة» opens a conversation with (J2 by account, W-14c); absent on Firebase. */
  contractorId?: string;
  contractorPhone: string;
  contractorName: string;
  contractorImageUrl: string;
  message: string;
  date: string;
  status: ApplicationStatus;
  /** Riyals. `0` means no price was given — see the note above. */
  price: number;
  /** Working days. `0` means unstated. */
  durationDays: number;
  materials: QuoteMaterials;
  /** Days the price is held from `date`. `0` = open-ended. */
  validDays: number;
  projectSummary: string;
  projectLocation: string;
  customerName: string;
  visitAt: string;
  visitStatus: SiteVisitStatus;
  visitProposedBy: string;
  /** The quote's four lines. `0` means "not broken out", never "free". Four
   *  named numbers rather than a list because `firestore.rules` cannot iterate
   *  a list, so a list of lines would be unvalidatable at the boundary. */
  costLabour: number;
  costMaterials: number;
  costEquipment: number;
  costOther: number;
  vat: QuoteVat;
  /** 0–15. `0` with `excluded` means the standard rate. */
  vatRate: number;
  /** The negotiation, oldest first. Empty on every offer nobody haggled over. */
  rounds: QuoteRound[];
  negotiation: NegotiationStatus;
  /** The milestones this offer proposes, or empty for a lump sum. */
  proposedStages: ProposedStage[];
}

/**
 * Whether the quoted price includes Saudi VAT.
 *
 * Three states, mirroring `QuoteMaterials` deliberately. `unspecified` is the
 * honest reading of every offer in production: the contractor did not say.
 *
 * It is the difference between two quotes being comparable and only looking
 * comparable — see `payablePrice`.
 */
export type QuoteVat = "unspecified" | "excluded" | "included";

export const VAT_LABEL: Record<QuoteVat, string> = {
  unspecified: "الضريبة غير محددة",
  excluded: "غير شامل الضريبة",
  included: "شامل الضريبة",
};

/** The Saudi standard rate, and what `0` means when VAT is excluded — a
 *  contractor who ticked «غير شامل الضريبة» and left the rate blank meant the
 *  ordinary one, and reading it as zero would make their offer look cheaper
 *  than the one that spelled it out. */
/** How many rounds one negotiation may run to: twenty (0489; the owner, 18 Nov 2026, «… and so on till one agrees», with
 *  twenty as the bound picked for it — the app's kMaxQuoteRounds). The round door refuses a twenty-first round of ANY
 *  kind (`rounds_full`), an acceptance or a refusal included, so at twenty nothing more is offered. */
export const MAX_QUOTE_ROUNDS = 20;

/** How many milestones a contractor may propose with one offer. Twelve: a bid
 *  broken into more than that is a schedule, not a bid. */
export const MAX_PROPOSED_STAGES = 12;

/**
 * One milestone a contractor is offering to do the work in.
 *
 * The other way to bid. A lump sum answers «كم؟» and nothing else, and a
 * customer comparing two lump sums for a villa is comparing two guesses about
 * what is included. A staged bid answers «كم، ومتى، وعلى ماذا» — and it is the
 * same shape the payment plan takes after the handshake, so an accepted staged
 * offer seeds `plan/agreement` instead of the customer retyping a schedule the
 * contractor already wrote.
 */
export interface ProposedStage {
  id: string;
  title: string;
  /** `0` means not priced separately — never "free". */
  amount: number;
  /** Working days for this milestone alone. `0` means unstated. */
  durationDays: number;
  /** What it covers, in the contractor's words — the field that makes two
   *  staged bids comparable. */
  note: string;
}

/**
 * What is wrong with a staged bid's milestones, as the sentence the form shows — or null: the app's `stageProblem`
 * (quote_form.dart), word for word. A milestone with no name reaches the customer as «مرحلة»; an amount or a duration
 * past the whole quote's own bounds is refused by the API for the WHOLE save in a sentence that names no field. Said
 * here, by name, before anything is sent (W-2s).
 */
export function stageProblem(stages: readonly ProposedStage[]): string | null {
  for (const stage of stages) {
    if (stage.title.trim() === "") return "اكتب اسمًا لكل مرحلة في عرضك";
    if (stage.amount < 0 || stage.amount > MAX_QUOTE_PRICE) return "اكتب مبلغًا صحيحًا لكل مرحلة";
    if (stage.durationDays < 0 || stage.durationDays > MAX_QUOTE_DURATION_DAYS) return "اكتب مدة صحيحة بالأيام لكل مرحلة";
  }
  return null;
}

export type RoundBy = "customer" | "contractor";
/** Deliberately NOT a status: a round never touches `status`, which is what
 *  keeps the never-self-approve clause in `firestore.rules` exactly as
 *  written. */
export type RoundKind = "counter" | "accepted" | "declined";

export interface QuoteRound {
  by: RoundBy;
  kind: RoundKind;
  /** `0` means the round moved something other than the number. */
  price: number;
  /** `0` means unchanged. */
  durationDays: number;
  /** Truncated on read AND write at 280, because the rules cannot look inside
   *  a list element. */
  note: string;
  at: string;
}

export const MAX_ROUND_NOTE = 280;

export type NegotiationStatus = "none" | "countered" | "agreed" | "declined";

export const DEFAULT_VAT_RATE = 15;
export const MAX_VAT_RATE = 15;

const STATUSES: ApplicationStatus[] = [
  "pending",
  "approved",
  "rejected",
  "withdrawn",
];

const statusFrom = (raw: unknown): ApplicationStatus =>
  STATUSES.includes(raw as ApplicationStatus)
    ? (raw as ApplicationStatus)
    : "pending";

const materialsFrom = (raw: unknown): QuoteMaterials =>
  raw === "included" || raw === "excluded" ? raw : "unspecified";

/** Collapses whitespace and truncates, exactly as the app's `clampRoundNote` does: counted in CODE POINTS, as the round
 *  door counts it (0489's `round_note_long`, Ajv's `maxLength`) — cut in UTF-16 units, a message of 280 that carried an
 *  emoji lost its last letter on the way out (the app's 7ae3a4f6). */
export const clampRoundNote = (raw: string): string =>
  Array.from(raw.trim().replace(/\s+/g, " ")).slice(0, MAX_ROUND_NOTE).join("");

/** A message's length as the round door counts it: code points, not UTF-16 units. */
export const codePoints = (text: string): number => Array.from(text).length;

const roundByFrom = (raw: unknown): RoundBy =>
  // An unknown side reads as the contractor: the customer's moves are the ones
  // that can close a negotiation, so guessing that way is the expensive guess.
  raw === "customer" ? "customer" : "contractor";

const roundKindFrom = (raw: unknown): RoundKind =>
  raw === "accepted" || raw === "declined" ? raw : "counter";

const negotiationFrom = (raw: unknown): NegotiationStatus =>
  raw === "countered" || raw === "agreed" || raw === "declined"
    ? raw
    : "none";

/** Anything that is not an object is dropped: the rules bound this list's
 *  LENGTH and nothing else, so a junk element would otherwise reach a card. */
function roundsFrom(raw: unknown): QuoteRound[] {
  if (!Array.isArray(raw)) return [];
  const out: QuoteRound[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const price = asNum(r.price);
    const days = asNum(r.durationDays);
    out.push({
      by: roundByFrom(r.by),
      kind: roundKindFrom(r.kind),
      price: price <= 0 ? 0 : Math.min(price, MAX_QUOTE_PRICE),
      durationDays: days <= 0 ? 0 : Math.min(Math.trunc(days), MAX_QUOTE_DURATION_DAYS),
      note: clampRoundNote(asString(r.note)),
      at: asString(r.at),
    });
    if (out.length >= MAX_QUOTE_ROUNDS) break;
  }
  return out;
}

/** Anything that is not an object is dropped: the rules bound this list's
 *  LENGTH and nothing else. */
function proposedStagesFrom(raw: unknown): ProposedStage[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedStage[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const title = asString(r.title) || "مرحلة";
    const amount = asNum(r.amount);
    const days = asNum(r.durationDays);
    out.push({
      id: asString(r.id) || title,
      title,
      amount: amount <= 0 ? 0 : Math.min(amount, MAX_QUOTE_PRICE),
      durationDays:
        days <= 0 ? 0 : Math.min(Math.trunc(days), MAX_QUOTE_DURATION_DAYS),
      note: clampRoundNote(asString(r.note)),
    });
    if (out.length >= MAX_PROPOSED_STAGES) break;
  }
  return out;
}

const vatFrom = (raw: unknown): QuoteVat =>
  raw === "included" || raw === "excluded" ? raw : "unspecified";

/** One money line as the site will trust it: finite, non-negative, capped. */
const money = (raw: unknown): number => {
  const n = asNum(raw);
  return n <= 0 ? 0 : Math.min(n, MAX_QUOTE_PRICE);
};

const visitStatusFrom = (raw: unknown): SiteVisitStatus =>
  raw === "proposed" || raw === "confirmed" || raw === "declined"
    ? raw
    : "none";

/** Bounds a validity window. Negative or absurd values read as open-ended. */
const clampDays = (raw: number): number =>
  raw <= 0 ? 0 : Math.min(Math.trunc(raw), MAX_QUOTE_DURATION_DAYS);

/**
 * Tolerates missing and wrong-typed fields — one malformed offer must never
 * take down the whole list.
 *
 * The quote fields are clamped rather than trusted, exactly as the Dart does:
 * a negative or absurd price would otherwise flow straight into the sort order
 * and the price range the customer negotiates against.
 */
export function applicationFromJson(
  json: Record<string, unknown>,
  fallbackPhone = "",
): Application {
  const rawPrice = asNum(json.price);
  const rawDuration = asNum(json.durationDays);
  return {
    contractorPhone: asString(json.contractorPhone) || fallbackPhone,
    contractorName: asString(json.contractorName) || "مقاول",
    contractorImageUrl: asString(json.contractorImageUrl),
    message: asString(json.message),
    date: asString(json.date),
    status: statusFrom(json.status),
    price: rawPrice <= 0 ? 0 : Math.min(rawPrice, MAX_QUOTE_PRICE),
    durationDays: clampDays(rawDuration),
    materials: materialsFrom(json.materials),
    validDays: clampDays(asNum(json.validDays)),
    projectSummary: asString(json.projectSummary),
    projectLocation: asString(json.projectLocation),
    customerName: asString(json.customerName),
    visitAt: asString(json.visitAt),
    visitStatus: visitStatusFrom(json.visitStatus),
    visitProposedBy: asString(json.visitProposedBy),
    costLabour: money(json.costLabour),
    costMaterials: money(json.costMaterials),
    costEquipment: money(json.costEquipment),
    costOther: money(json.costOther),
    vat: vatFrom(json.vat),
    vatRate: Math.min(Math.max(asNum(json.vatRate), 0), MAX_VAT_RATE),
    rounds: roundsFrom(json.rounds),
    negotiation: negotiationFrom(json.negotiation),
    proposedStages: proposedStagesFrom(json.proposedStages),
  };
}

/** Still something the customer could act on, before the clock is consulted. */
export const isLive = (a: Application): boolean =>
  a.status === "pending" || a.status === "approved";

/** When the quoted price stops being held, or `null` for an open-ended offer
 *  (and for one whose `date` will not parse). */
export function validUntil(a: Application): Date | null {
  if (a.validDays <= 0) return null;
  const filed = new Date(a.date.replace(" ", "T"));
  if (Number.isNaN(filed.getTime())) return null;
  return new Date(filed.getTime() + a.validDays * 86400000);
}

export function isExpiredAt(a: Application, now: number = Date.now()): boolean {
  const until = validUntil(a);
  return until !== null && now > until.getTime();
}

/**
 * Whether the customer can still act on this offer.
 *
 * An expired offer is treated exactly like a withdrawn one: still visible,
 * because the customer should see that a bid was made, but never setting the
 * floor of a range they are about to negotiate against.
 */
export const isActionableAt = (a: Application, now: number = Date.now()) =>
  isLive(a) && !isExpiredAt(a, now);

export const hasPrice = (a: Application): boolean => a.price > 0;

export const hasQuote = (a: Application): boolean =>
  hasPrice(a) || a.durationDays > 0 || a.materials !== "unspecified";

/** The contractor may only take an offer back while nobody has acted on it.
 *  After an acceptance, walking away silently is a conversation in the chat
 *  the acceptance opened, not a status flip. */
export const canWithdraw = (a: Application): boolean => a.status === "pending";

/** The platform's 1% on this offer, or `0` when it carries no price. */
export const commission = (a: Application): number =>
  hasPrice(a) ? a.price * COMMISSION_RATE : 0;

export const MATERIALS_LABEL: Record<QuoteMaterials, string> = {
  included: "شامل المواد",
  excluded: "بدون مواد",
  unspecified: "المواد غير محددة",
};

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  pending: "قيد المراجعة",
  approved: "مقبول",
  rejected: "مرفوض",
  withdrawn: "مسحوب",
};

/**
 * The lowest actionable price among these offers, or `null`.
 *
 * Used for the "الأقل سعراً" badge. Offers with no price are not candidates —
 * `price: 0` means "after a site visit", and treating it as the cheapest would
 * put the badge on the one offer that carries no number at all.
 */
export function lowestPrice(
  offers: Application[],
  now: number = Date.now(),
): number | null {
  const prices = offers
    .filter((a) => isActionableAt(a, now) && hasPrice(a))
    // `payablePrice`, not `price` — see below. The badge is the one place the
    // number is the whole point, so it is the one place it must not lie.
    .map((a) => payablePrice(a));
  return prices.length ? Math.min(...prices) : null;
}

/** The four lines, summed. `0` when none were given. */
export const breakdownTotal = (a: Application): number =>
  a.costLabour + a.costMaterials + a.costEquipment + a.costOther;

export const hasBreakdown = (a: Application): boolean => breakdownTotal(a) > 0;

/** Whether the lines add up to the stated total, within one riyal.
 *
 *  A tolerance rather than an equality, because rounding is real. And a display
 *  decision: the rules do not enforce the arithmetic — it would cost
 *  expressions, break on rounding, and deny legacy merges — so a mismatch is a
 *  note on the card rather than a write nobody can explain. */
export const breakdownMatchesPrice = (a: Application): boolean =>
  !hasBreakdown(a) || !hasPrice(a) || Math.abs(breakdownTotal(a) - a.price) <= 1;

export const effectiveVatRate = (a: Application): number =>
  a.vat === "excluded" && a.vatRate <= 0 ? DEFAULT_VAT_RATE : a.vatRate;

/**
 * What the customer actually pays — the number two offers must be compared on.
 *
 * A 100,000 offer marked «غير شامل الضريبة» and a 110,000 marked «شامل الضريبة»
 * cost within a few hundred riyals of each other; ordering on the raw figure
 * puts the first on top and prints «الأقل سعراً» on it.
 *
 * Derived, never stored: `price` is what the contractor typed and must stay
 * exactly that. An unpriced offer stays unpriced — `0` still means «بعد
 * المعاينة» and must never sort cheapest. KEEP IN SYNC with
 * `ServiceApplication.payablePrice` in the Dart.
 */
export function payablePrice(a: Application): number {
  if (!hasPrice(a)) return 0;
  if (a.vat !== "excluded") return a.price;
  // Rounded to the riyal, as the Dart does. `100000 * 1.15` is
  // 114999.99999999999 in binary floating point, and that number would reach
  // the badge and the sort — where it is wrong to read and, worse, unstable:
  // two offers that should tie would order arbitrarily.
  return Math.round(a.price * (1 + effectiveVatRate(a) / 100));
}

/** Whether these offers disagree about VAT — every offer saying `unspecified`
 *  is not a mixture, it is a platform that never asked. */
export function vatMixed(
  offers: Application[],
  now: number = Date.now(),
): boolean {
  const stated = new Set(
    offers
      .filter((a) => isActionableAt(a, now) && hasPrice(a))
      .map((a) => a.vat)
      .filter((v) => v !== "unspecified"),
  );
  return stated.size > 1;
}

/** The last move, or null when nobody has haggled. */
export const latestRound = (a: Application): QuoteRound | null =>
  a.rounds.length ? a.rounds[a.rounds.length - 1] : null;

export const hasNegotiation = (a: Application): boolean => a.rounds.length > 0;

/** Whether the offer is still open to haggling, as the build's backend answers it (rev11's FR17 T-a). On the new
 *  backend only a pending quote: its round door has refused every round on any other since 0262
 *  (`quote_negotiable`), a rejected one included, so a rejected quote said «بانتظار ردك» and drew buttons the door
 *  refused every time. Firebase's rules let a rejected offer be re-quoted, on purpose, so a Firebase build keeps
 *  pending or rejected (the app's old `_negotiable`). */
const negotiable = (a: Application, build: SignIn): boolean =>
  a.status === "pending" || (build === "firebase" && a.status === "rejected");

/** Whether the price is agreed: the latest round is an acceptance. An agreement ends the talk (0489, `round_agreed`): the
 *  agreed price stands until the customer hires on it or refuses the offer (the app's `isAgreed`). */
export const isAgreed = (a: Application): boolean => latestRound(a)?.kind === "accepted";

/** Whether another round may be filed at all: under the cap, on an open offer (`negotiable`, by build), and not agreed
 *  (0489: nothing after an acceptance, `round_agreed`). */
export const canCounter = (a: Application, build: SignIn = builtSignIn): boolean =>
  a.rounds.length < MAX_QUOTE_ROUNDS && negotiable(a, build) && !isAgreed(a);

/** Whose move it is, or null when nobody owes one. The other side always owes
 *  the reply to a `counter`; an `accepted` or `declined` round ends the
 *  exchange, and so does the offer leaving the open states — an approved quote
 *  waits on nobody (the app's `awaitingRoundFrom`, rev22's O-3). */
export function awaitingRoundFrom(a: Application, build: SignIn = builtSignIn): RoundBy | null {
  if (!negotiable(a, build)) return null;
  const last = latestRound(a);
  if (!last || last.kind !== "counter") return null;
  return last.by === "customer" ? "contractor" : "customer";
}

/** Whether `side` may file the next counter: only when nobody owes a reply, or
 *  it is `side` that owes one — the app's `canCounterAs` (O-3). The side that
 *  countered last waits for the other's answer; the round door refuses it too
 *  (`not_your_turn`, 0356). */
export const canCounterAs = (a: Application, side: RoundBy, build: SignIn = builtSignIn): boolean => {
  const owed = awaitingRoundFrom(a, build);
  return canCounter(a, build) && (owed === null || owed === side);
};

/** The number on the table — what an acceptance is accepting. */
export function standingPrice(a: Application): number {
  for (let i = a.rounds.length - 1; i >= 0; i--) {
    if (a.rounds[i].price > 0) return a.rounds[i].price;
  }
  return a.price;
}

/** Whether this offer is broken into milestones rather than a lump sum. */
export const isStaged = (a: Application): boolean => a.proposedStages.length > 0;

/** The milestones added up. `0` when none carry a figure. */
export const stagedTotal = (a: Application): number =>
  a.proposedStages.reduce((n, s) => n + s.amount, 0);

export const stagedDurationDays = (a: Application): number =>
  a.proposedStages.reduce((n, s) => n + s.durationDays, 0);

/** Whether the milestones add up to the stated total, within one riyal. Said on
 *  the card, never enforced — the same call the cost breakdown makes. */
export const stagedMatchesPrice = (a: Application): boolean =>
  !isStaged(a) || !hasPrice(a) || Math.abs(stagedTotal(a) - a.price) <= 1;

/** Whether the milestones carry amounts, so a price the contractor proposes or anyone agrees must be met by them (0489,
 *  `stages_mismatch`: the door asks only when they sum above zero) — the app's `stagesPriced`. */
export const stagesPriced = (a: Application): boolean => isStaged(a) && stagedTotal(a) > 0;

/** What a list keys an offer by: its address on the new backend, else the contractor's phone (Firebase's document id). */
export const offerKey = (a: Application): string => a.apiId || a.contractorPhone;

/** Whether a site visit is past arranging on this offer because the project's work has ended: finished, or cancelled.
 *  A cancelled project is `closed` to both sides, and its hired offer stays `approved`, so the offer alone still reads
 *  as live; a closed project under an approved offer is the cancelled one (the app's _visitsOver, phone's walk C1). */
export const visitsOver = (a: Pick<Application, "status">, project: string): boolean =>
  project === "completed" || (a.status === "approved" && project === "closed");

/** Whether the reader proposed the visit on the table: the API's answer where it gave one, else Firebase's phone. */
export const visitIsMine = (a: Application, myPhone: string): boolean =>
  a.visitProposedByMe ?? (!!a.visitProposedBy && a.visitProposedBy === myPhone);
