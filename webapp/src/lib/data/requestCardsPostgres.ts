// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *  - the tab: `status: "closed"` is the closed tab (0317); every other value, `"any"` included,
 *    is the open board — never a list of pending or rejected requests, which D1 has no tab for;
 *  - a cursor core did not mint — a Firestore date cursor from before the switch, a
 *    hand-edited URL — restarts at the first page. Only that: any other failure throws.
 *
 * ## Where the answers DIFFER from the Firestore board, on purpose
 *
 *  - TWO TABS, NOT «الكل». Postgres answers the open board (`request_board`) and the closed
 *    tab (`request_shown`'s closed, in-progress and completed requests, each card with its
 *    state; 0317, the owner's 29 September 2026), and no list of the two together. The
 *    Firestore board has «الكل» instead of the closed tab. So on Postgres the board page offers
 *    «المفتوحة» and «المغلقة» (`requestBoardTabs`, rev H5-0b-2c), and a `status=all` link
 *    still answers — the open board — rather than erroring.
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
    ...(opts.status === "closed" ? { status: "closed" as const } : {}),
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
  // The district too, for the place line («الرياض، الملقا», b53a11fa): both names from the cached catalogue, no read.
  const cards = await Promise.all(page.items.map(async (item) => requestCardFromCore(item, {
    trades: await tr.tradeNames(item.trades),
    ...(await pl.cardPlaceNames({ cityId: item.cityId, districtId: item.districtId })),
  })));
  return { cards, nextCursor: page.nextCursor };
}
