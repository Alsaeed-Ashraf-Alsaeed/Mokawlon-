// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
import { badgeFrom } from "@/lib/nafath";
import { ARABIC_DAY_FORMS, ARABIC_HOUR_FORMS, arabicCount } from "@/lib/arabicCount";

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

/** What a verified contractor is told before renaming, on the new backend: the badge is given for a name and a
 *  registration checked together, so a rename takes it away (0110, Decision Y) and nothing sends it back to review.
 *  The app's `kRenameUnverifies` (profile_sheets.dart, rev22's API-ONLY W-2), word for word. */
export const RENAME_UNVERIFIES = "حسابك موثق، وتغيير الاسم يلغي التوثيق. تحتاج بعده إلى طلب توثيق جديد بالاسم الجديد.";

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

  /**
   * النفاذ الوطني الموحد — whether the state has asserted who this account
   * belongs to (المادة الثامنة/٢).
   *
   * Server-owned: `firestore.rules` refuses it from every client, so a badge
   * here means the Nafath callback wrote it and nothing else could have. That
   * asymmetry is the entire reason it is worth rendering.
   *
   * A boolean and nothing more. رقم الهوية itself lives in
   * `users/{phone}/private/identity`, which no client may read — this document
   * is `allow read: if true`, and a national ID on it would be a national ID
   * published to the open internet.
   */
  nafathVerified: boolean;
  nafathVerifiedAt: string;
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
    // `badgeFrom`, not `asBool` — see its doc. This one grants the right to
    // publish a regulated advertisement, so only a real boolean counts.
    nafathVerified: badgeFrom(e.nafathVerified),
    nafathVerifiedAt: asString(e.nafathVerifiedAt),
  };
}

/** `UserModel.reviewCount` — the aggregate when present, else the legacy array.
 *  Kept faithful to the Dart. For *display*, use {@link earnedRating}. */
export const reviewCount = (u: UserModel): number =>
  u.ratingCount ?? u.assessments.length;

/**
 * The rating to show, or null when there isn't an earned one.
 *
 * Deliberately stricter than {@link reviewCount}, because of what the live data
 * actually looks like. 35 contractors still carry a legacy `assessments` entry
 * from 2023, but every one of them has `commulativeRating: 0`, an empty
 * `stars`, and no `ratingCount` — the reviews migration zeroed those aggregates
 * on purpose, having audited the survivors and concluded (step 9 of
 * REVIEWS_MIGRATION.md) that they "should not have been kept either".
 *
 * Rendering those naively produces "0 stars from 1 review", which is worse than
 * showing nothing: it is a public claim about a contractor's work, shown to a
 * customer deciding who to call, derived from a rating the project already
 * decided was unearned. So a rating is shown only when a server-written
 * aggregate says there is one.
 *
 * `ratingCount` is written only by `onReviewWritten`, so this starts working by
 * itself the moment real reviews exist.
 */
export function earnedRating(
  u: UserModel,
): { value: number; count: number } | null {
  if (!u.ratingCount || u.ratingCount <= 0) return null;
  const value = u.commulativeRating;
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  return { value, count: u.ratingCount };
}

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
  return minutes === null ? null : responseWords(minutes);
}

/**
 * The app's responseLabel over a number of minutes (company_model.dart), the count as the number agrees: «خلال
 * ساعتين», «خلال 5 ساعات», «خلال 23 ساعة», «خلال يومين», «خلال 12 يومًا» (phone's batch B1, 9 Nov: it said «خلال 23
 * ساعات»). The hour runs to 90 minutes, so no count of one hour is ever said.
 */
export function responseWords(minutes: number): string {
  if (minutes < 90) return "خلال ساعة";
  if (minutes < 60 * 24) return `خلال ${arabicCount(Math.round(minutes / 60), ARABIC_HOUR_FORMS)}`;
  return `خلال ${arabicCount(Math.round(minutes / (60 * 24)), ARABIC_DAY_FORMS)}`;
}

/**
 * The badge's whole sentence, from `responseLabel` («خلال 3 أيام»): «يرد عادةً خلال 3 أيام» — «usually answers within three days»
 * (the app's `responseBadgeWords`, response_badge.dart; pathwalk F04, item 15; the owner, 23 Nov 2026: «fix it»). «عادةً»
 * because the figure is an average over the projects he answered, not a promise. One sentence on the card and on the
 * profile page, so the same contractor reads the same in both. The card used to say «يرد خلال …».
 */
export function responseBadgeWords(label: string): string {
  return `يرد عادةً ${label}`;
}

/** Whether they answer inside a working day — the threshold worth drawing
 *  attention to. */
export function respondsFast(u: UserModel): boolean {
  const minutes = responseMinutes(u);
  return minutes !== null && minutes <= 60 * 8;
}
