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
}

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
    .map((a) => a.price);
  return prices.length ? Math.min(...prices) : null;
}
