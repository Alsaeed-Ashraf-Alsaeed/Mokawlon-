/**
 * The user document, ported from `mobile-app/lib/data/models/company_model.dart`.
 *
 * One collection holds both sides of the marketplace: `wasCustomer === false`
 * is a contractor, `true` is a customer. The document id is the phone number,
 * which is also the Firebase uid, which is also `request.auth.uid` in a
 * security rule — the same string all the way down.
 */
import {
  asBool,
  asNullableNum,
  asNum,
  asString,
  asStringList,
} from "./parse";

/** `mobile-app/lib/data/models/verification.dart`. */
export type VerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";

const STATUSES: VerificationStatus[] = [
  "unverified",
  "pending",
  "verified",
  "rejected",
];

/** Anything unrecognised reads as unverified — the safe direction. */
export function verificationStatusFrom(v: unknown): VerificationStatus {
  const raw = asString(v).trim() as VerificationStatus;
  return STATUSES.includes(raw) ? raw : "unverified";
}

/** Arabic labels, from `VerificationStatus.label`. */
export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  unverified: "غير موثق",
  pending: "قيد المراجعة",
  verified: "موثق",
  rejected: "مرفوض",
};

/** Only `verified` earns the public badge. */
export const isVerified = (s: VerificationStatus): boolean => s === "verified";

export interface UserModel {
  phone: string;
  name: string;
  location: string;
  /** Written as `DateTime.now().toString()` at signup — an ISO-ish **string**,
   *  not a Firestore Timestamp. Lexicographic descending is newest-first. */
  date: string;
  serial: string;
  imageUrl: string;
  hourlyRate: string;
  aboutMe: string;
  /** Semantically numeric, stored as text. */
  stars: string;
  wasCustomer: boolean;
  isAvailable: boolean;
  services: string[];
  jobsDone: string[];
  assessments: unknown[];
  projects: unknown[];
  comments: unknown[];
  goods: unknown[];
  commulativeRating: number | null;
  /** Absent until the aggregates migration ran. */
  ratingCount: number | null;
  /** Written only by `onReviewWritten`, and **deleted** when a contractor's
   *  review count reaches zero. Ordering by it therefore drops unrated
   *  accounts for free, with no isNull clause and no extra index. */
  ratingScore: number | null;
  criteriaAvg: Record<string, unknown>;
  quoteResponses: number;
  quoteResponseMinutes: number;
  verificationStatus: VerificationStatus;
  verifiedAt: string;
  verificationNote: string;
}

export function userFromJson(
  e: Record<string, unknown>,
  id?: string,
): UserModel {
  return {
    // The document id is authoritative: `phone` is validated against it by the
    // rules on create, but older documents predate that check.
    phone: id ?? asString(e.phone),
    name: asString(e.name),
    location: asString(e.location),
    date: asString(e.date),
    serial: asString(e.serial),
    imageUrl: asString(e.imageUrl),
    hourlyRate: asString(e.hourlyRate),
    aboutMe: asString(e.aboutMe),
    stars: asString(e.stars),
    wasCustomer: asBool(e.wasCustomer),
    // Absent field means available.
    isAvailable: asBool(e.isAvailable, true),
    services: asStringList(e.services),
    jobsDone: asStringList(e.jobsDone),
    assessments: Array.isArray(e.assessments) ? e.assessments : [],
    projects: Array.isArray(e.projects) ? e.projects : [],
    comments: Array.isArray(e.comments) ? e.comments : [],
    goods: Array.isArray(e.goods) ? e.goods : [],
    commulativeRating: asNullableNum(e.commulativeRating),
    ratingCount:
      e.ratingCount === null || e.ratingCount === undefined
        ? null
        : Math.trunc(asNum(e.ratingCount)),
    ratingScore: asNullableNum(e.ratingScore),
    criteriaAvg:
      typeof e.criteriaAvg === "object" && e.criteriaAvg !== null
        ? (e.criteriaAvg as Record<string, unknown>)
        : {},
    quoteResponses: Math.trunc(asNum(e.quoteResponses)),
    quoteResponseMinutes: asNum(e.quoteResponseMinutes),
    verificationStatus: verificationStatusFrom(e.verificationStatus),
    verifiedAt: asString(e.verifiedAt),
    verificationNote: asString(e.verificationNote),
  };
}

/** `UserModel.reviewCount` — the aggregate when present, else the legacy array. */
export const reviewCount = (u: UserModel): number =>
  u.ratingCount ?? u.assessments.length;

/**
 * `UserModel.responseMinutes`.
 *
 * Three answered quotes is the floor, and it is a deliberate one: one fast
 * answer is luck and two is a coincidence, so a badge drawn off either would be
 * a claim the app cannot stand behind — and this is shown to customers choosing
 * who to call. Null means "not enough evidence", not "slow".
 */
export function responseMinutes(u: UserModel): number | null {
  if (u.quoteResponses < 3 || u.quoteResponseMinutes <= 0) return null;
  const avg = u.quoteResponseMinutes / u.quoteResponses;
  return Number.isFinite(avg) ? avg : null;
}

/**
 * "خلال ساعة", "خلال 3 ساعات", "خلال يومين" — or null when unknown.
 *
 * Arabic has a dual, so one/two/many days are three separate forms rather than
 * a count and a noun. Reproduced exactly from the Dart.
 */
export function responseLabel(u: UserModel): string | null {
  const minutes = responseMinutes(u);
  if (minutes === null) return null;
  if (minutes < 90) return "خلال ساعة";
  if (minutes < 60 * 24) return `خلال ${Math.round(minutes / 60)} ساعات`;
  const days = Math.round(minutes / (60 * 24));
  if (days === 1) return "خلال يوم";
  if (days === 2) return "خلال يومين";
  return `خلال ${days} أيام`;
}

/** Whether they answer inside a working day — the threshold worth drawing
 *  attention to. */
export function respondsFast(u: UserModel): boolean {
  const minutes = responseMinutes(u);
  return minutes !== null && minutes <= 60 * 8;
}
