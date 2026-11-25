// منصة مقاولون — the cards of what somebody saved, read by id: one statement for each list (W-2w).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
// A PROJECT WHOSE CUSTOMER THE VISITOR BLOCKED IS LEFT OUT (W-8h), as the app's saved projects screen leaves it out by
// D2's `customerBlockedByCaller` (W-8g) and the board leaves it out of both tabs. The card names no customer, so the
// website cannot skip one by id as it skips a blocked contractor: it hands the visitor's blocked accounts (M1, read as
// the visitor) to the statement, which is still read as nobody. One direction, as D1: whom the customer blocked is not
// asked. With nobody blocked the statement is the one it was.
//
// SO IS A PROPERTY OR A LISTING WHOSE ADVERTISER THE VISITOR BLOCKED (REPORT-BY-CONTENT; rev11's FR15, RBC-a), by the
// same accounts on `owner_id`: a block made from an advert's page says «لن يظهر في محفوظاتك» of the advert on the page,
// and the boards already leave a blocked advertiser out (W-8a). The cards publish no owner (properties.ts, listings.ts);
// the column is read in the statement and never selected.
//
// In the order of the ids given (array_position), which for L1's answer is newest save first. Bounded: the first
// SAVED_CARDS_MAX ids, and only ids of the uuid shape. Anything else names nothing these views hold, and on the cast
// it would be 22P02, a 500 for a caller's stale id. Each is a primary-key read: `id = ANY($1::uuid[])`.
import { UUID_PATTERN } from './ids.ts';
import { CARD_COLUMNS as CONTRACTOR_COLUMNS, card as contractorCard, type ContractorCard, type Queryer } from './contractors.ts';
import { cardColumns as requestColumns, card as requestCard, type RequestCard } from './requests.ts';
import { CARD_COLUMNS as PROPERTY_COLUMNS, card as propertyCard, type PropertyCard, withLicenceChecks } from './properties.ts';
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
  except?: { column: string; accounts: readonly string[] },
): Promise<T[]> {
  const wanted = cardIds(ids);
  if (wanted.length === 0) return [];
  // Every uuid-shaped account given, not the first SAVED_CARDS_MAX: the cap bounds what is read, not what is skipped.
  const skip = except ? [...new Set(except.accounts.filter((id) => UUID.test(id)))] : [];
  // `customer_id` and `owner_id` are NOT NULL, so `<> ALL` keeps every row whose column names none of them.
  const { rows } = await db.query(
    `SELECT ${columns}
       FROM ${view} ${alias}
      WHERE ${alias}.id = ANY($1::uuid[])${skip.length > 0 ? `
        AND ${alias}.${except!.column} <> ALL($2::uuid[])` : ''}
      ORDER BY array_position($1::uuid[], ${alias}.id)`,
    skip.length > 0 ? [wanted, skip] : [wanted]);
  return rows.map(card);
}

/** Contractors' directory cards, for the ids still in the directory. */
export const contractorCardsByIds = (db: Queryer, ids: readonly string[]): Promise<ContractorCard[]> =>
  byIds(db, ids, CONTRACTOR_COLUMNS, 'contractor_directory', 'd', contractorCard);

/**
 * Projects' board cards, for the ids a visitor may open, each with its own state — less those whose customer is one of
 * [blocked], the visitor's own blocks (W-8h).
 */
export const requestCardsByIds = (
  db: Queryer, ids: readonly string[], blocked: readonly string[] = [],
): Promise<RequestCard[]> =>
  byIds(db, ids, requestColumns('b.status::text'), 'request_shown', 'b', requestCard,
    { column: 'customer_id', accounts: blocked });

/** Properties' board cards, for the ids still live — less those whose owner is one of [blocked], the visitor's own. */
export const propertyCardsByIds = async (
  db: Queryer, ids: readonly string[], blocked: readonly string[] = [],
): Promise<PropertyCard[]> =>
  withLicenceChecks(db,
    await byIds(db, ids, PROPERTY_COLUMNS, 'properties_live', 'p', propertyCard, { column: 'owner_id', accounts: blocked }));

/** Listings' board cards, for the ids still live — less those whose owner is one of [blocked], the visitor's own. */
export const listingCardsByIds = (
  db: Queryer, ids: readonly string[], blocked: readonly string[] = [],
): Promise<ListingCard[]> =>
  byIds(db, ids, LISTING_COLUMNS, 'listings_live', 'l', listingCard, { column: 'owner_id', accounts: blocked });
