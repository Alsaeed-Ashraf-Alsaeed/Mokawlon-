// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
  earnedRating, isVerified, responseLabel, respondsFast, type UserModel,
} from "./user";
import { parseStamp } from "./askedService";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

export interface ContractorCardView {
  /** The contractor's page, which is also the card's React key. */
  href: string;
  name: string;
  imageUrl: string;
  verified: boolean;
  /** The city as a person reads it, or `null` when none is known. */
  city: string | null;
  /** Stars and how many reviews, or `null` before the first review. */
  rating: { value: number; count: number } | null;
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
    // The live card's own fallback. The Postgres card has no number to fall back to.
    name: u.name || u.phone,
    imageUrl: u.imageUrl,
    verified: isVerified(u.verificationStatus),
    city: u.location ? u.location : null,
    rating: earnedRating(u),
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
  if (minutes < 90) return "خلال ساعة";
  if (minutes < 60 * 24) return `خلال ${Math.round(minutes / 60)} ساعات`;
  const days = Math.round(minutes / (60 * 24));
  if (days === 1) return "خلال يوم";
  if (days === 2) return "خلال يومين";
  return `خلال ${days} أيام`;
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
    name: c.name.trim() || "مقاول",
    imageUrl: c.imageUrl,
    verified: c.verified,
    city: names.city,
    rating: c.ratingCount > 0 && c.ratingAvg !== null && c.ratingAvg > 0
      ? { value: c.ratingAvg, count: c.ratingCount } : null,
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
