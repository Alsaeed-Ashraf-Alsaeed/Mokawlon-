// منصة مقاولون — the cards of what somebody saved, read by id: one statement for each list (W-2w).
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// L1 (`savedIds`, social.ts) answers a saved list as ids, newest save first, and a client that shows the list as
// cards reads each id on its own: the app's API build does, five C2 or D2 reads at a time (saved_contractors_page.dart,
// saved_requests_page.dart), and the website's «المحفوظات» would have made up to 66. Each function here reads one
// list's cards in ONE statement:
//
// - with the board's own columns and mapper (each module's CARD_COLUMNS and `card()`), so a saved card is the board's
//   card, field for field;
// - from the view the thing's PUBLIC PAGE reads, so a saved thing is drawn exactly when its page would show it. The
//   set of what may be shown is the view's, defined once, and not copied here:
//
//     contractors  contractor_directory  C2 (contractor-detail.ts) reads the same view
//     projects     request_shown         D2 (request-detail.ts): open, closed, under way and finished, each with its
//                                        own state. The board's open tab reads request_board, a subset of it.
//     properties   properties_live       G5 (property-detail.ts)
//     listings     listings_live         H3 (listing-detail.ts)
//
// Read as whoever the connection is. The website reads them with its public reader, as its public pages do; under a
// visitor's own actor, row security could count their own hidden portfolio items, which no public card counts.
//
// In the order of the ids given (array_position), which for L1's answer is newest save first. Bounded: the first
// SAVED_CARDS_MAX ids, and only ids of the uuid shape. Anything else names nothing these views hold, and on the cast
// it would be 22P02, a 500 for a caller's stale id. Each is a primary-key read: `id = ANY($1::uuid[])`.
import { UUID_PATTERN } from './ids.ts';
import { CARD_COLUMNS as CONTRACTOR_COLUMNS, card as contractorCard, type ContractorCard, type Queryer } from './contractors.ts';
import { cardColumns as requestColumns, card as requestCard, type RequestCard } from './requests.ts';
import { CARD_COLUMNS as PROPERTY_COLUMNS, card as propertyCard, type PropertyCard } from './properties.ts';
import { CARD_COLUMNS as LISTING_COLUMNS, card as listingCard, type ListingCard } from './listings.ts';

/** The most cards one call reads: each board's own page ceiling (MAX_LIMIT, 50). */
export const SAVED_CARDS_MAX = 50;

const UUID = new RegExp(UUID_PATTERN);

/** The ids a call reads: uuid-shaped, each once, the first SAVED_CARDS_MAX. */
export function cardIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => UUID.test(id)))].slice(0, SAVED_CARDS_MAX);
}

async function byIds<T>(
  db: Queryer, ids: readonly string[], columns: string, view: string, alias: string,
  card: (r: Record<string, unknown>) => T,
): Promise<T[]> {
  const wanted = cardIds(ids);
  if (wanted.length === 0) return [];
  const { rows } = await db.query(
    `SELECT ${columns}
       FROM ${view} ${alias}
      WHERE ${alias}.id = ANY($1::uuid[])
      ORDER BY array_position($1::uuid[], ${alias}.id)`,
    [wanted]);
  return rows.map(card);
}

/** Contractors' directory cards, for the ids still in the directory. */
export const contractorCardsByIds = (db: Queryer, ids: readonly string[]): Promise<ContractorCard[]> =>
  byIds(db, ids, CONTRACTOR_COLUMNS, 'contractor_directory', 'd', contractorCard);

/** Projects' board cards, for the ids a visitor may open, each with its own state. */
export const requestCardsByIds = (db: Queryer, ids: readonly string[]): Promise<RequestCard[]> =>
  byIds(db, ids, requestColumns('b.status::text'), 'request_shown', 'b', requestCard);

/** Properties' board cards, for the ids still live. */
export const propertyCardsByIds = (db: Queryer, ids: readonly string[]): Promise<PropertyCard[]> =>
  byIds(db, ids, PROPERTY_COLUMNS, 'properties_live', 'p', propertyCard);

/** Listings' board cards, for the ids still live. */
export const listingCardsByIds = (db: Queryer, ids: readonly string[]): Promise<ListingCard[]> =>
  byIds(db, ids, LISTING_COLUMNS, 'listings_live', 'l', listingCard);
