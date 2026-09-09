// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

/** `firestore.rules` caps `message` at 1000; the app's form asks for 10. */
export const MIN_OFFER_MESSAGE = 10;
export const MAX_OFFER_MESSAGE = 1000;

export interface Application {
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
