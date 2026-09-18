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
 *  - a cursor core did not mint restarts at the first page; any other failure throws.
 *
 * ## Where the answers DIFFER from the Firestore board, on purpose
 *
 *  - The rating ORDER and FLOOR read core's `rating_score`/`rating_avg`, which the review
 *    trigger maintains, where Firestore read `ratingScore` off the user document. They are
 *    the same formula; a contractor whose Firestore counters drifted from their reviews will
 *    sort by the recomputed figure here.
 *  - The city is the catalogue's name for `city_id`; Firestore printed the free-text
 *    location. A contractor whose city never resolved shows no city line.
 *  - A contractor with no name reads «مقاول», never a phone number: there is no number on
 *    this path, and on the new platform no address carries one (owner, 18 September 2026).
 *  - A response time appears only from three answered quotes — the same floor Firestore's
 *    card applied, now applied by core for both clients (8a-i).
 */
/*
 * ## This covers `/contractors` ONLY
 *
 * Six other pages still build their contractor cards from Firestore in either mode, with the
 * phone link (see `mode.ts`). Public reads must not switch in production before 8b moves them.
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
}

const PAGE_SIZE = 15;

/** The Postgres directory, from a reader and the two catalogues — all handed in. */
export async function contractorCardsFromPostgres(
  db: Queryer, pl: Places, tr: Trades, opts: ListOptions = {},
): Promise<ContractorCardsPage> {
  const where = await pl.boardPlaceFilter(opts.location);
  if (where === NO_PLACE) return { cards: [], nextCursor: null };
  const trade = await tr.tradeFilter(opts.service);
  if (trade === NO_TRADE) return { cards: [], nextCursor: null };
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
  try {
    page = await listContractors(db, q);
  } catch (err) {
    if (!(err instanceof BadCursorError) || q.cursor === undefined) throw err;
    const { cursor: _dropped, ...first } = q;
    page = await listContractors(db, first);
  }
  const cards = await Promise.all(page.items.map(async (item) => contractorCardFromCore(item, {
    trades: await tr.tradeNames(item.trades),
    city: (await pl.cardPlaceNames({ cityId: item.cityId, districtId: null })).city,
  })));
  return { cards, nextCursor: page.nextCursor };
}

/** Whether anybody in the Postgres directory is rated. */
export async function anyRatedFromPostgres(db: Queryer): Promise<boolean> {
  return anyRatedContractor(db);
}
