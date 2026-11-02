// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The contractor directory as CARDS, from Postgres (8a) — the directory twin of the
 * property, marketplace and requests adapters, whose headers argue the shape.
 *
 * Core's C1 (`listContractors`) with the board's filters translated:
 *  - the place through `boardPlaceFilter` (a city or a whole region); a place that resolves
 *    to nothing is an EMPTY board and no query, never an unfiltered one;
 *  - the trade through `tradeFilter`, the same way;
 *  - «موثق فقط» as `verified`, a rating floor as `minRating`, the rating order as `sort`;
 *  - «انضم خلال» (a Riyadh calendar date) as that day's Riyadh midnight, under the newest
 *    order only, as the page already decides;
 *  - a cursor core refuses restarts at the first page, and the page says so (`restarted`); any other failure throws.
 *
 * ## Where the answers DIFFER from the Firestore board, on purpose
 *
 *  - The rating ORDER and FLOOR both read core's `rating_score`, which the review trigger
 *    maintains, where Firestore read `ratingScore` off the user document. It is the same
 *    formula, the average pulled toward 4 by five phantom reviews. So «٤٫٥ فأعلى» filters on
 *    that score on both databases, not on the average the card prints (`mokawlon-47`, 8b
 *    audit: on the raw average, one five-star review, score 4.17, cleared 4.5). The two
 *    scores agree because the prior is the same (4.0 over five reviews), and the fourth-
 *    decimal rounding here never crosses an offered floor. They also need the same inputs:
 *    a contractor whose Firestore counters drifted from their reviews would score
 *    differently, and the ETL checks BOTH sides, the contractors verifier against the source
 *    counters and verifier H against a recompute from the reviews. So a drifted contractor
 *    fails the load instead of passing silently.
 *  - The city is the catalogue's name for `city_id`; Firestore printed the free-text
 *    location. A contractor whose city never resolved shows no city line.
 *  - A contractor with no name reads «مقاول», never a phone number: there is no number on
 *    this path, and on the new platform no address carries one (owner, 18 September 2026).
 *  - A response time appears only from three answered quotes — the same floor Firestore's
 *    card applied, now applied by core for both clients (8a-i).
 *  - THE RATING TAB IS A DIFFERENT SET, not only a different order. Firestore's
 *    `orderBy("ratingScore")` leaves out every contractor without a score, and core's rating
 *    order lists them LAST (NULLS LAST, argued in `contractors.ts`: nearly everyone is
 *    unrated at cutover). With no rating floor, the tab here continues past the last rated
 *    contractor into the unrated ones, where Firestore's ended. A floor removes the
 *    difference: both databases then compare the same score, and an unrated contractor has
 *    none to compare. For 8d's diff_boards this is a
 *    declared class. Its proof is a Postgres-only card with no rating, after the last rated
 *    one: the same shape as UNPRICED_UNDER_PRICE_SORT (`mokawlon-47`, 8b audit). The home
 *    strip does not inherit it, because it asks `directoryHasRatings` first.
 */
/*
 * ## Who reads it
 *
 * The directory (8a); the home strip, city, city-and-trade and trade pages (8b); and the
 * contractor page's related rail (8c, through `contractorCards.ts`). The signed-in saved
 * list, in a build for the new backend, reads core's same card by id instead
 * (`mySavedPostgres.ts`, W-2w).
 */
import {
  anyRatedContractor, listContractors, type ListQuery,
} from "../../../../backend/core/src/contractors.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { NO_PLACE } from "../../../../backend/core/src/places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { contractorCardFromCore, type ContractorCardView } from "@/lib/models/contractorCard";
import { NO_TRADE, type Trades } from "./tradeCatalogue";
import type { Places } from "./placeCatalogue";
import type { ListOptions } from "./contractors";

export interface ContractorCardsPage {
  cards: ContractorCardView[];
  nextCursor: string | null;
  /**
   * The reader was handed a cursor core refused — one it did not mint, or one whose contractor has left the directory
   * — and read page one instead (rev11's B-a on NIT-2b). A «عرض المزيد» that gets this back ends the list rather than
   * appending page one under what is shown, whatever page the visitor started on (`endsTheList`).
   */
  restarted: boolean;
}

const PAGE_SIZE = 15;

/** The Postgres directory, from a reader and the two catalogues — all handed in. */
export async function contractorCardsFromPostgres(
  db: Queryer, pl: Places, tr: Trades, opts: ListOptions = {},
): Promise<ContractorCardsPage> {
  const where = await pl.boardPlaceFilter(opts.location);
  if (where === NO_PLACE) return { cards: [], nextCursor: null, restarted: false };
  const trade = await tr.tradeFilter(opts.service);
  if (trade === NO_TRADE) return { cards: [], nextCursor: null, restarted: false };
  const byRating = opts.byRating === true || (opts.minRating ?? null) !== null;
  const q: ListQuery = {
    ...where,
    ...trade,
    ...(opts.verifiedOnly === true ? { verified: true } : {}),
    ...(opts.minRating !== null && opts.minRating !== undefined ? { minRating: opts.minRating } : {}),
    ...(!byRating && opts.joinedAfter ? { joinedAfter: `${opts.joinedAfter}T00:00:00+03:00` } : {}),
    sort: byRating ? "rating" : "newest",
    limit: opts.limit ?? PAGE_SIZE,
    ...(opts.cursor ? { cursor: opts.cursor } : {}),
  };
  let page;
  let restarted = false;
  try {
    page = await listContractors(db, q);
  } catch (err) {
    if (!(err instanceof BadCursorError) || q.cursor === undefined) throw err;
    const { cursor: _dropped, ...first } = q;
    page = await listContractors(db, first);
    restarted = true;
  }
  const cards = await Promise.all(page.items.map(async (item) => contractorCardFromCore(item, {
    trades: await tr.tradeNames(item.trades),
    city: (await pl.cardPlaceNames({ cityId: item.cityId, districtId: null })).city,
  })));
  return { cards, nextCursor: page.nextCursor, restarted };
}

/** Whether anybody in the Postgres directory is rated. */
export async function anyRatedFromPostgres(db: Queryer): Promise<boolean> {
  return anyRatedContractor(db);
}

/**
 * Whether a "load more" page is page one again, which appended under the rows already shown repeats them, with
 * duplicate React keys: the board ends the list quietly instead (`mokawlon-47`, 8a verification).
 *
 * Postgres says so itself. Core refuses a cursor whose contractor has left the directory between two pages (a
 * suspension or a deletion in those seconds), and one it cannot read (core restarted at page one itself until NIT-2b,
 * which the app appended under its list), and the reader above then reads page one and marks it `restarted` — from
 * any page the visitor started on, a later one reached by a `?after=` link included (rev11's B-a).
 *
 * Firestore's reader does not: a rating cursor that will not parse is dropped and the query reads page one
 * (`contractors.ts`). `restartedAtPageOne` is that path's guard, by the first card: `pageOneFirst` is the first card's
 * href on the page the visitor started from, when that page WAS page one, and `null` otherwise — so on Firestore a
 * visitor who arrived on a later page is not guarded, as page one is not in hand there and fetching it to compare
 * would cost a read on every "load more".
 */
export function endsTheList(page: ContractorCardsPage, pageOneFirst: string | null): boolean {
  return page.restarted || restartedAtPageOne(pageOneFirst, page.cards);
}

/** Firestore's guard, by the first card (`endsTheList`). */
export function restartedAtPageOne(
  pageOneFirst: string | null, cards: readonly ContractorCardView[],
): boolean {
  // An href is a string, so a null `pageOneFirst` never matches: no separate check.
  return cards.length > 0 && cards[0].href === pageOneFirst;
}
