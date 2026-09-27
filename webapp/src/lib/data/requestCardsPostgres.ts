// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The requests board as CARDS, from Postgres (7a) — the requests twin of
 * `propertyCardsPostgres.ts` and `listingCardsPostgres.ts`, whose headers argue the shape.
 *
 * Core's D1 (`listRequests`) with the board's filters translated:
 *  - the place through `boardPlaceFilter`, which canonicalises spellings; a place that
 *    resolves to nothing is an EMPTY board and no query, never an unfiltered one;
 *  - the trade through `tradeFilter`, the same way: the board names a trade («سباك») and
 *    Postgres stores the id. A trade nobody has is an empty board, never no filter;
 *  - `postedAfter` (a Riyadh calendar date) as that day's Riyadh midnight;
 *  - a cursor core did not mint — a Firestore date cursor from before the switch, a
 *    hand-edited URL — restarts at the first page. Only that: any other failure throws.
 *
 * ## Where the answers DIFFER from the Firestore board, on purpose
 *
 *  - «كل الحالات» SHOWS OPEN REQUESTS ONLY. `request_board` is `WHERE status = 'open'`, so
 *    Postgres has no closed, in-progress or completed request to show. The Firestore board
 *    shows them on that tab with their status chip. A board of open jobs is what a
 *    contractor is there for (YOUR-STEPS, 27 Sep), so on Postgres the board page offers no
 *    «الكل» chip and no hint to show closed requests (`requestBoardHoldsClosed`, rev H5-0b-2c); a
 *    `status=all` link still answers — the open board — rather than erroring.
 *  - No «جاهز للتسعير» chip: it is computed from the spec answers, which D1 does not
 *    publish (`requestCard.ts`).
 *  - Posted-after is `>` Riyadh midnight where Firestore's was `>=` the date string.
 *  - The city is the catalogue's name for `city_id`; Firestore printed the free-text
 *    location as typed, so a request whose city never resolved reads «مدينة غير محددة»
 *    here.
 */
import { listRequests, type RequestQuery } from "../../../../backend/core/src/requests.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { NO_PLACE } from "../../../../backend/core/src/places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { requestCardFromCore, type RequestCardView } from "@/lib/models/requestCard";
import { NO_TRADE, type Trades } from "./tradeCatalogue";
import type { Places } from "./placeCatalogue";
import type { RequestsOptions } from "./requests";

export interface RequestCardsPage {
  cards: RequestCardView[];
  nextCursor: string | null;
}

/** The Postgres requests board, from a reader and the two catalogues — all handed in. */
export async function requestCardsFromPostgres(
  db: Queryer, pl: Places, tr: Trades, opts: RequestsOptions = {},
): Promise<RequestCardsPage> {
  const where = await pl.boardPlaceFilter(opts.location);
  if (where === NO_PLACE) return { cards: [], nextCursor: null };
  const trade = await tr.tradeFilter(opts.service);
  if (trade === NO_TRADE) return { cards: [], nextCursor: null };
  const q: RequestQuery = {
    ...where,
    ...trade,
    ...(opts.postedAfter ? { postedAfter: `${opts.postedAfter}T00:00:00+03:00` } : {}),
    ...(opts.limit ? { limit: opts.limit } : {}),
    ...(opts.cursor ? { cursor: opts.cursor } : {}),
  };
  let page;
  try {
    page = await listRequests(db, q);
  } catch (err) {
    if (!(err instanceof BadCursorError) || q.cursor === undefined) throw err;
    const { cursor: _dropped, ...first } = q;
    page = await listRequests(db, first);
  }
  const cards = await Promise.all(page.items.map(async (item) => requestCardFromCore(item, {
    trades: await tr.tradeNames(item.trades),
    city: (await pl.cardPlaceNames({ cityId: item.cityId, districtId: null })).city,
  })));
  return { cards, nextCursor: page.nextCursor };
}
