// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor as the directory shows one (8a) — the directory twin of `propertyCard.ts`,
 * `listingCard.ts` and `requestCard.ts`, whose headers argue the shape.
 *
 * The card took the whole Firestore `UserModel`, whose document id IS the phone: the link
 * was `/contractor/<phone>`, and a contractor with no name was headlined by their number.
 * Core's C1 (`backend/core/src/contractors.ts`) carries no phone at all — `contractor_directory`
 * has none. So both databases map INTO this shape and nothing else reaches a card; the key
 * list is pinned, literally, in `contractor-card.test.ts`.
 *
 * ## No phone in any address, on the new platform (owner, 18 September 2026)
 *
 * A Postgres card links to the contractor's NAME address. A Firestore card keeps today's
 * phone link, because that is the live site's address until the switch — and the owner's
 * answer on the live path is to leave it. A Postgres card with no name reads «مقاول», never
 * a number.
 *
 * ## What it deliberately does not carry
 *
 * The phone, every other way to reach the contractor, the "about me" free text (the page is
 * where a customer reads it), the rating SCORE that orders the board, the hourly rate, the
 * portfolio photos themselves, and all verification state beyond the badge.
 */
import {
  earnedRating, isVerified, responseLabel, responseWords, respondsFast, type UserModel,
} from "./user";
import { parseStamp } from "./askedService";
import { ratingsCounted } from "@/lib/arabicCount";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

export interface ContractorCardView {
  /** The contractor's page, which is also the card's React key. */
  href: string;
  /**
   * The contractor's own account id, what the heart saves by (L2 takes this and nothing else: the app's `SavedContractors.idOf`,
   * «the API's own id; a row with none offers no heart»). `null` on a Firestore card, whose address is a phone and names nothing
   * the API serves. An account id is not a phone, and the directory already answers it to anybody (C1).
   */
  saveId: string | null;
  name: string;
  imageUrl: string;
  verified: boolean;
  /** The city as a person reads it, or `null` when none is known. */
  city: string | null;
  /** Stars and how many reviews, or `null` before the first review. */
  /**
   * The card's stars (the owner, 15 Nov 2026: «use the starts on hte cards and this should be the over all rating which is the
   * avrage of the three ratings types»): the OVERALL the server counts (0456), «★ 4.8 (12)» under «التقييم العام», with every
   * rating it is made of; `overall: false` only where no overall is served (a Firestore card), and then it is the project rating,
   * no count, under «تقييم المشاريع» (the app's cardStarsOf). `null` before the first rating: the card says «جديد».
   */
  rating: CardStars | null;
  /** False for a contractor who said they are busy: the card says «غير متاح حاليًا» under the name, beside the city. */
  available: boolean;
  /** The trades offered, as labels, primary first. The card shows three and a count. */
  trades: string[];
  portfolioCount: number;
  /** «خلال ساعة»…, or `null` below the evidence floor. */
  response: string | null;
  /** Whether the response is inside a working day — the card accents it. */
  respondsFast: boolean;
  joinedAt: Date | null;
}

/** A Firestore contractor, as a card — the live site's card, link and all, unchanged. */
export function cardFromUser(u: UserModel): ContractorCardView {
  return {
    href: `/contractor/${encodeURIComponent(u.phone)}`,
    saveId: null,
    // The live card's own fallback. The Postgres card has no number to fall back to.
    name: u.name || u.phone,
    imageUrl: u.imageUrl,
    verified: isVerified(u.verificationStatus),
    city: u.location ? u.location : null,
    rating: projectStars(earnedRating(u)),
    available: u.isAvailable,
    trades: u.services,
    portfolioCount: u.projects.length,
    response: responseLabel(u),
    respondsFast: respondsFast(u),
    joinedAt: parseStamp(u.date),
  };
}

/** `responseLabel`'s wording over a number of minutes. Shared with the contractor's page (8c). */
export function labelOf(minutes: number | null): string | null {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
  return responseWords(minutes);
}

/**
 * A Postgres contractor (core's C1), as a card: with its trade labels and its city name.
 *
 * `responseMinutes` arrives already floored at three answers (8a-i), so the label is read
 * straight off it. The rating is shown from the first review with a positive average, as
 * `earnedRating` does. The link is the SLUG; a row with none has no page to link to, and
 * links to its id, which the page (8c) resolves.
 */
export function contractorCardFromCore(
  c: CoreCard, names: { trades: string[]; city: string | null },
): ContractorCardView {
  const minutes = c.responseMinutes;
  const joined = riyadhDay(c.joinedAt);
  return {
    href: `/contractor/${encodeURIComponent(c.slug ?? c.id)}`,
    saveId: c.id,
    name: c.name.trim() || "مقاول",
    imageUrl: c.imageUrl,
    verified: c.verified,
    city: names.city,
    rating: cardStarsOf(c),
    available: c.isAvailable,
    trades: names.trades,
    portfolioCount: c.portfolioCount,
    response: labelOf(minutes),
    respondsFast: fastResponse(minutes),
    joinedAt: joined,
  };
}

/** Inside a working day: the card and the page accent it. */
export function fastResponse(minutes: number | null): boolean {
  return minutes !== null && minutes > 0 && minutes <= 60 * 8;
}

/**
 * Core publishes a join DAY in Riyadh (`YYYY-MM-DD`), never the instant; read it as that
 * day's Riyadh midnight. Anything else is not a date to print, and is null, never an
 * Invalid Date. Shared with the contractor's page (8c).
 */
export function riyadhDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T00:00:00+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** What the card's stars are: the overall with how many ratings it is made of, or, where none is served, the project rating. */
export interface CardStars {
  value: number;
  /** How many ratings [value] is made of; drawn only when [overall]. */
  count: number;
  overall: boolean;
}

/** The words under the stars: the overall's, or the project rating's where no overall is served (the app's kOverallRatingWord and
 *  RatingKind.project.ratingOf). */
export const OVERALL_RATING_WORD = "التقييم العام";
export const PROJECT_RATING_WORD = "تقييم المشاريع";
/** An unrated contractor's pill, never «0.0» (contractor_card.dart's _ratingPill). */
export const NEW_CONTRACTOR = "جديد";
/** The «busy» pill (contractor_card.dart's _busyPill). */
export const BUSY_NOW = "غير متاح حاليًا";

/**
 * The app's cardStarsOf (reputation_badge.dart): the overall C1 serves (0456), with every rating in it, and null for none; a card
 * with no overall served keeps the project rating (an older server; the Firestore card).
 */
export function cardStarsOf(c: Pick<CoreCard, "ratingCount" | "ratingAvg"> & { overall?: CoreCard["overall"] }): CardStars | null {
  const o = c.overall;
  if (o) return o.count > 0 && o.avg !== null && o.avg > 0 ? { value: Math.min(5, o.avg), count: o.count, overall: true } : null;
  return projectStars(c.ratingCount > 0 && c.ratingAvg !== null && c.ratingAvg > 0 ? { value: c.ratingAvg, count: c.ratingCount } : null);
}

function projectStars(r: { value: number; count: number } | null): CardStars | null {
  return r ? { value: r.value, count: r.count, overall: false } : null;
}

/** The pill's words and its screen reader's sentence: «4.8 (12)» and «التقييم العام 4.8 من 5، 12 تقييمًا» for the overall; «4.6»
 *  under «تقييم المشاريع», read as drawn, where none is served (contractor_card.dart's _ratingPill, its Semantics label). */
export function cardStarsWords(s: CardStars): { pill: string; under: string; spoken: string | null } {
  const n = s.value.toFixed(1);
  if (!s.overall) return { pill: n, under: PROJECT_RATING_WORD, spoken: null };
  return { pill: `${n} (${s.count})`, under: OVERALL_RATING_WORD, spoken: `${OVERALL_RATING_WORD} ${n} من 5، ${ratingsCounted(s.count)}` };
}

/** The line a shared contractor carries about their stars: the card's, in words (the app's cardStarsShareLine, reputation_badge.dart;
 *  the owner, 15 Nov 2026). «التقييم: 4.8 من 5، 12 تقييمًا» for the overall with every rating it is made of, «التقييم: 4.6 من 5» for
 *  the project rating where no overall is served, and null when there is no rating to say. */
export function cardStarsShareLine(s: CardStars | null): string | null {
  if (!s || !(s.value > 0)) return null;
  const n = Math.min(5, Math.max(0, s.value)).toFixed(1);
  return s.overall ? `التقييم: ${n} من 5، ${ratingsCounted(s.count)}` : `التقييم: ${n} من 5`;
}
