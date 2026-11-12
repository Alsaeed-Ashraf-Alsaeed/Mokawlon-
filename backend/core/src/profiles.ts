// منصة مقاولون — S-C1: a person's public profile and the ratings they received, opened THROUGH a thing (owner, 10 Nov 2026, item 14:
// «any where the avatar of any user should be seen as a profile when pressed», a full profile without any contact; 12 Nov: «I want
// that the same rating to appear to the users main profile so other users can see it»).
//
// The door is the thing the avatar sits on: a property ad, a goods listing, a project, a chat thread (the OTHER party), a rating (its
// RATER), a contractor's address. Migration 0427's definers resolve the person from it by the set the thing's own public page serves,
// and answer nothing for a miss of any kind, a deleted or suspended person included, which the route sends as ONE 404. No account id
// comes in and none goes out: not the person's, not a rater's.
//
// The card is the one GET /me carries (ratings.ts: count-weighted overall, one decimal half away from zero, null at nothing) and the
// list is /me/ratings' item, shaped by the same function (ratingItemFrom). 20 a page, newest first, keyset; a cursor names its door,
// its key and its kind, so a page of one profile or kind cannot resume another's.
import { createHash } from 'node:crypto';
import type { Queryer } from './properties.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
import {
  ratingItemFrom, ratingSummaryColumns, ratingSummaryFrom, RATINGS_PAGE_SIZE, NO_NAME,
  type RatingKind, type RatingsPage, type RatingSummary,
} from './ratings.ts';

/** The things a profile is opened through, as the database names them (0427's profile_subject). */
export const PROFILE_DOORS = ['property', 'listing', 'request', 'review', 'thread', 'contractor'] as const;
export type ProfileDoor = typeof PROFILE_DOORS[number];

export interface PublicProfile {
  /** Never empty: «أحد المستخدمين» when the person set none. */
  name: string;
  imageUrl: string | null;
  /** 'contractor' when the person has a profile in the directory, else 'customer'. */
  kind: 'customer' | 'contractor';
  /** The account's own city, by name; null when none is set. */
  city: string | null;
  /** The day the account was made, Riyadh time, YYYY-MM-DD (as the contractor page has it). */
  joinedAt: string;
  verified: boolean;
  nafathVerified: boolean;
  /** The contractor page's address; null for a customer. */
  contractorSlug: string | null;
  ratings: RatingSummary;
}

/** The profile behind `key` through `door`, or null: one answer for every miss. */
export async function publicProfile(tx: Queryer, door: ProfileDoor, key: string): Promise<PublicProfile | null> {
  const { rows: [r] } = await tx.query(
    `SELECT p.name, p.image_url, p.kind, p.city, p.joined_on, p.verified, p.nafath_verified, p.contractor_slug,
            ${ratingSummaryColumns('p')}
       FROM public_profile($1, $2) p`, [door, key]);
  if (!r) return null;
  return {
    name: typeof r.name === 'string' && r.name !== '' ? r.name : NO_NAME,
    imageUrl: typeof r.image_url === 'string' ? r.image_url : null,
    kind: r.kind === 'contractor' ? 'contractor' : 'customer',
    city: typeof r.city === 'string' ? r.city : null,
    joinedAt: String(r.joined_on),
    verified: r.verified === true,
    nafathVerified: r.nafath_verified === true,
    contractorSlug: r.kind === 'contractor' && typeof r.contractor_slug === 'string' ? r.contractor_slug : null,
    ratings: ratingSummaryFrom(r),
  };
}

/** A short, stable name for (door, key, kind): a slug may be 200 characters, a cursor is at most 400. */
const listName = (door: ProfileDoor, key: string, kind: RatingKind | undefined): string =>
  `profile:${door}:${createHash('sha256').update(key).digest('base64url').slice(0, 16)}:${kind ?? 'all'}`;

/**
 * The ratings the person behind `key` received, newest first, with their card; null when there is no such profile (the route's 404).
 * `kind` narrows the list, never the card. A cursor this list (of this door, key and kind) did not mint throws BadCursorError.
 */
export async function publicRatings(
  tx: Queryer, door: ProfileDoor, key: string, q: { kind?: RatingKind; cursor?: string } = {},
): Promise<RatingsPage | null> {
  const name = listName(door, key, q.kind);
  let after: { key: string; id: string } | null = null;
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, name, 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    after = { key: c.key, id: c.id };
  }
  const profile = await publicProfile(tx, door, key);
  if (profile === null) return null;
  const { rows } = await tx.query(
    'SELECT * FROM public_ratings($1, $2, $3, $4::timestamptz, $5::uuid, $6)',
    [door, key, q.kind ?? null, after?.key ?? null, after?.id ?? null, RATINGS_PAGE_SIZE + 1]);
  const kept = rows.slice(0, RATINGS_PAGE_SIZE);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    summary: profile.ratings,
    items: kept.map(ratingItemFrom),
    nextCursor: rows.length > RATINGS_PAGE_SIZE && last !== null ? cursorFor(last, name) : null,
  };
}
