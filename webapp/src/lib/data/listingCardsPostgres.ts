// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The marketplace board as CARDS, from Postgres (6a) — the listing twin of
 * `propertyCardsPostgres.ts`, whose header argues the shape. Kept apart from
 * `listingCards.ts` so it can be tested without Firestore.
 *
 * Core's H1 (`listListings`) with the board's filters translated:
 *  - the place through `boardPlaceFilter`: a place that resolves to nothing is an EMPTY
 *    board and no query, never an unfiltered one;
 *  - a category group through `categoryKeys`: one key as `category` (equality, which
 *    `listings_board_cat` serves), several as `categories`;
 *  - a condition through `conditionLabel` — the wire name `new` is the label `isNew`, and
 *    asking Postgres for `new` is an invalid enum input rather than an empty board;
 *  - `postedAfter` (a Riyadh calendar date) as that day's Riyadh midnight;
 *  - a cursor core did not mint — a Firestore date cursor from before the switch, a
 *    hand-edited URL — restarts at the first page. Only that: any other failure throws.
 *
 * WHAT A PAGE PUBLISHES besides the cards: the cursor — base64url of [sort, the last
 * card's posted_at to the microsecond (or its price), its id]. Not a new class: the
 * Firestore cursor published `date`, and a price is on the card.
 *
 * ## Where the answers DIFFER from the Firestore board, on purpose
 *
 *  - Under a price order an unpriced listing («السعر عند الطلب») is shown LAST instead of
 *    hidden, and a posted-after window still applies — both Firestore's one-range rule, as
 *    on the property board.
 *  - A category GROUP is the whole group. Firestore sliced it to ten leaves, because an
 *    `in` beside an `array-contains` fans out one query per value. UNREACHABLE TODAY: the
 *    largest listing group has nine leaves (`mokawlon-47`, measured), so the two boards
 *    agree; the difference is written down for the day a group grows past ten.
 *  - `brand` matches the folded brand EXACTLY (`listings_brand_folded`); Firestore matched
 *    a substring of the page it had fetched. The board offers no brand control — it
 *    arrives only in a hand-written `?brand=` — so no visitor's filter changes.
 *  - Posted-after is `>` Riyadh midnight where Firestore's was `>=` the date string.
 *  - THE CITY on a card is the catalogue's name for `city_id`. Firestore printed the city as
 *    typed, so a spelling variant reads differently — and a listing whose city the loader
 *    could not resolve (`city_id` NULL, the typed string kept in `location_raw`, flagged
 *    `city_unmapped`) shows NO city here, where Firestore showed the string. Core's card does
 *    not carry `location_raw`; widening it is a disclosure decision not taken here. The
 *    count is the load's `city_unmapped` flag. (`mokawlon-47`, 6a audit.)
 *  - Delivery: the loader decides a listing whose boolean and scope disagreed as Firestore
 *    did, except a true boolean with no delivering scope, which Postgres cannot say; those
 *    drop out of the delivery filter. The count is the load's `delivery_disagrees` flag.
 *
 * Postgres mode is not switched on until the detail page reads Postgres too (6b): a card
 * links to its slug, which only that page resolves.
 */
import { listListings, type ListingQuery } from "../../../../backend/core/src/listings.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { NO_PLACE } from "../../../../backend/core/src/places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { listingCardFromCore, type ListingCardView } from "@/lib/models/listingCard";
import { PAGE_SIZE, categoryKeys, conditionLabel } from "@/lib/models/marketplaceBoard";
import type { Places } from "./placeCatalogue";
import type { ListingsOptions } from "./listings";

export interface ListingCardsPage {
  cards: ListingCardView[];
  nextCursor: string | null;
}

const orUndefined = (v: number | null | undefined): number | undefined => (v === null ? undefined : v);

/** The Postgres marketplace board, from a reader and a place catalogue — both handed in. */
export async function listingCardsFromPostgres(
  db: Queryer, pl: Places, opts: ListingsOptions = {},
): Promise<ListingCardsPage> {
  const where = await pl.boardPlaceFilter(opts.place, opts.district);
  if (where === NO_PLACE) return { cards: [], nextCursor: null };
  const keys = categoryKeys(opts.category);
  const brand = opts.brand?.trim();
  const q: ListingQuery = {
    offerGroup: opts.offerGroup ?? "sale",
    ...where,
    ...(keys.length === 1 ? { category: keys[0] } : keys.length > 1 ? { categories: keys } : {}),
    ...(opts.condition ? { condition: conditionLabel(opts.condition) } : {}),
    ...(brand ? { brand } : {}),
    ...(opts.deliveryOnly === true ? { deliveryOnly: true } : {}),
    ...(opts.postedAfter ? { postedAfter: `${opts.postedAfter}T00:00:00+03:00` } : {}),
    qtyMin: orUndefined(opts.qtyMin),
    priceMin: orUndefined(opts.priceMin),
    priceMax: orUndefined(opts.priceMax),
    sort: opts.sort ?? "newest",
    limit: opts.limit ?? PAGE_SIZE,
    ...(opts.cursor ? { cursor: opts.cursor } : {}),
  };
  let page;
  try {
    page = await listListings(db, q);
  } catch (err) {
    if (!(err instanceof BadCursorError) || q.cursor === undefined) throw err;
    const { cursor: _dropped, ...first } = q;
    page = await listListings(db, first);
  }
  const cards = await Promise.all(page.items.map(async (item) =>
    listingCardFromCore(item, { city: (await pl.cardPlaceNames(item)).city })));
  return { cards, nextCursor: page.nextCursor };
}
