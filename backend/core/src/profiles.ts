// منصة مقاولون — S-C1: a person's public profile and the ratings they received, opened THROUGH a thing (owner, 10 Nov 2026, item 14:
// «any where the avatar of any user should be seen as a profile when pressed», a full profile without any contact; 12 Nov: «I want
// that the same rating to appear to the users main profile so other users can see it»).
//
// The door is the thing the avatar sits on: a property ad, a goods listing, a project, a chat thread (the OTHER party), a rating (its
// RATER), a contractor's address. Migration 0427's definers resolve the person from it by the set the thing's own public page serves,
// and answer nothing for a miss of any kind, a deleted or suspended person included, which the route sends as ONE 404. No account id
// comes in and none goes out: not the person's, not a rater's.
//
// The card is the one GET /me carries (ratings.ts: the overall is the average of the three, one decimal half away from zero, null at nothing) and the
// list is /me/ratings' item, shaped by the same function (ratingItemFrom). 20 a page, newest first, keyset; a cursor names its door,
// its key and its kind, so a page of one profile or kind cannot resume another's.
//
// S-C2 (0429): the rest of a FULL profile, what the person publishes: their live property ads, live goods listings and published
// projects, each item the very card its board serves. public_items gives the ids of the person's items (newest first, keyset, empty
// when the caller blocked the person), and each card is then read AS THE CALLER from the board's own view (saved-cards.ts), so an item
// the caller's board would not show is not here either. 15 a page, the boards' own; a cursor names its door, key and list.
//
// S-C3b (0432; owner, 12 Nov: «the admin page should have the same avatar»): one more door, `account`, for a MODERATOR alone. An
// item waiting for review is in no public set, so its own door names nobody; the queue row already gave the moderator the person's
// id, and this door takes it. For anybody else it names nobody: the same 404 as every miss (a guest is refused first, 401, as on
// thread). It is the one door an id comes IN through, from a caller who already held it; none goes out, as through every door.
//
// 0460 (the owner, 15 Nov 2026: «… and when reply push a notifcation to the one who got replied»): one more door, `rated`, the
// SUBJECT of a live rating, by the rating's id, for the person who WROTE it alone. The notice of a reply carries the rating's id
// (`ratingGiven`), and its tap opens the rated person's ratings page on that rating. For anybody else it names nobody, the same 404
// as every miss; a guest is refused first, 401, as at thread and account.
import { createHash } from 'node:crypto';
import type { PropertyCard, Queryer } from './properties.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
import {
  attachCriteria, ratingItemFrom, ratingSummaryColumns, ratingSummaryFrom, RATINGS_PAGE_SIZE, NO_NAME,
  type RatingKind, type RatingsPage, type RatingSummary,
} from './ratings.ts';
import { listingCardsByIds, propertyCardsByIds, requestCardsByIds } from './saved-cards.ts';
import type { ListingCard } from './listings.ts';
import type { RequestCard } from './requests.ts';

/** The things a profile is opened through, as the database names them (0427's profile_subject; `account`, a moderator's, 0432;
 * `rated`, a rating's subject for the rating's own rater, 0460). */
export const PROFILE_DOORS = ['property', 'listing', 'request', 'review', 'thread', 'contractor', 'account', 'rated'] as const;
/** The doors a guest is refused at, before the database is asked: a chat thread is the caller's, an account id is a moderator's,
 * and a rating names whom it is about to the person who wrote it. */
export const SIGNED_DOORS: ReadonlySet<ProfileDoor> = new Set<ProfileDoor>(['thread', 'account', 'rated']);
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
  /** 0488 (owner, 18 Nov 2026: «yes»): the account's FAL is verified at REGA and current («مرخّص من فال»). A badge, never the number. */
  falVerified: boolean;
  /** The contractor page's address; null for a customer. */
  contractorSlug: string | null;
  ratings: RatingSummary;
}

/** The profile behind `key` through `door`, or null: one answer for every miss. */
export async function publicProfile(tx: Queryer, door: ProfileDoor, key: string): Promise<PublicProfile | null> {
  const { rows: [r] } = await tx.query(
    `SELECT p.name, p.image_url, p.kind, p.city, p.joined_on, p.verified, p.nafath_verified, p.fal_verified, p.contractor_slug,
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
    falVerified: r.fal_verified === true,
    contractorSlug: r.kind === 'contractor' && typeof r.contractor_slug === 'string' ? r.contractor_slug : null,
    ratings: ratingSummaryFrom(r),
  };
}

/** A short, stable name for (door, key, kind): a slug may be 200 characters, a cursor is at most 400. */
const keyHash = (key: string): string => createHash('sha256').update(key).digest('base64url').slice(0, 16);
const listName = (door: ProfileDoor, key: string, kind: RatingKind | undefined): string =>
  `profile:${door}:${keyHash(key)}:${kind ?? 'all'}`;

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
    items: await attachCriteria(tx, kept.map(ratingItemFrom)),
    nextCursor: rows.length > RATINGS_PAGE_SIZE && last !== null ? cursorFor(last, name) : null,
  };
}

/** What a person publishes, as the wire names each list, and public_items' name for it (0429). */
export const PROFILE_LISTS = { properties: 'property', listings: 'listing', projects: 'request' } as const;
export type ProfileList = keyof typeof PROFILE_LISTS;
/** A page of a profile's own items: the boards' own page (DEFAULT_LIMIT, 15). */
export const PROFILE_ITEMS_PAGE_SIZE = 15;

export interface ProfileItemsPage {
  items: PropertyCard[] | ListingCard[] | RequestCard[];
  nextCursor: string | null;
}

/** A list of a profile's own items, by door, key and list; a ratings list's name ends in a kind, this one in `list:`. */
const itemsName = (door: ProfileDoor, key: string, list: ProfileList): string =>
  `profile:${door}:${keyHash(key)}:list:${list}`;

/**
 * The person's own live items of one list, newest first, as their boards' cards; null when there is no such profile (the route's
 * 404). A caller who blocked the person gets an empty page. A cursor this list (of this door, key and list) did not mint throws
 * BadCursorError.
 */
export async function publicItems(
  tx: Queryer, door: ProfileDoor, key: string, list: ProfileList, q: { cursor?: string } = {},
): Promise<ProfileItemsPage | null> {
  const name = itemsName(door, key, list);
  let after: { key: string; id: string } | null = null;
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, name, 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    after = { key: c.key, id: c.id };
  }
  if (await publicProfile(tx, door, key) === null) return null;
  const { rows } = await tx.query(
    'SELECT id, sort_key FROM public_items($1, $2, $3, $4::timestamptz, $5::uuid, $6)',
    [door, key, PROFILE_LISTS[list], after?.key ?? null, after?.id ?? null, PROFILE_ITEMS_PAGE_SIZE + 1]);
  const kept = rows.slice(0, PROFILE_ITEMS_PAGE_SIZE);
  const ids = kept.map((r) => String(r.id));
  const items = list === 'properties' ? await propertyCardsByIds(tx, ids)
    : list === 'listings' ? await listingCardsByIds(tx, ids)
    : await requestCardsByIds(tx, ids);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return { items, nextCursor: rows.length > PROFILE_ITEMS_PAGE_SIZE && last !== null ? cursorFor(last, name) : null };
}
