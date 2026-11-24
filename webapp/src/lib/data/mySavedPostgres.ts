// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «المفضلة» and «الطلبات المحفوظة» on the new backend (W-2w): the visitor's four saved lists as cards (the first three the app's «المفضلة», the
 * projects its own page).
 *
 * The ids are the visitor's own, read in their transaction (core's savedIds, the API's L1, newest save first — what the
 * save toggle writes since W-2u and W-2v, and the app's API build through SavedApi). The cards are read with the public
 * reader, as the boards and the public pages read them: core's saved-cards.ts reads each list's cards in one statement,
 * the board's own card from the view the thing's public page reads. So a saved thing is drawn exactly when its page
 * would show it; one that is not — taken down, paused, awaiting review, an account suspended or gone — is left out of
 * the list and stays saved, as the app's API build leaves it (saved_contractors_page.dart, saved_requests_page.dart:
 * "nothing back is NOT taken for gone"). Nothing here unsaves anything.
 *
 * As the app leaves them out, so does this: a contractor the visitor has blocked (the app skips one by the phone C2
 * publishes; the directory's card carries no phone, and the block list answers account ids, M1). And a project whose
 * customer the visitor blocked (W-8h; the app skips one by D2's `customerBlockedByCaller`, W-8g): its card names no
 * customer, so the blocked accounts go to core's statement, which leaves those projects out. And, the same way, a
 * property or a listing whose advertiser the visitor blocked (rev11's FR15, RBC-a): a block made from its page says
 * «لن يظهر في محفوظاتك», and the boards leave a blocked advertiser out (W-8a). The app draws no saved adverts: its saved
 * pages are saved_contractors_page.dart and saved_requests_page.dart.
 *
 * Each list draws as many as the Firebase page drew — thirty contractors, twelve of each of the others — counted in
 * cards drawn, not in saves: each list's first fifty ids (core's SAVED_CARDS_MAX) are read in its one statement and the
 * cap is taken from the cards that come back, so within those fifty a saved thing that is no longer shown keeps no shown
 * one off the page. Beyond them nothing is read: when fewer of the newest fifty than the cap are shown, older shown ones
 * are not drawn. The Firebase page cut the ids before it read them, and a taken-down save took a place.
 */
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import {
  contractorCardsByIds, listingCardsByIds, propertyCardsByIds, requestCardsByIds,
} from "../../../../backend/core/src/saved-cards.ts";
import { contractorCardFromCore, type ContractorCardView } from "@/lib/models/contractorCard";
import { requestCardFromCore, type RequestCardView } from "@/lib/models/requestCard";
import { cardFromCore as propertyCardFromCore, type PropertyCardView } from "@/lib/models/propertyCard";
import { listingCardFromCore, type ListingCardView } from "@/lib/models/listingCard";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

/** The four lists as cards, in the order the page draws them. */
export interface SavedCards {
  contractors: ContractorCardView[];
  properties: PropertyCardView[];
  listings: ListingCardView[];
  requests: RequestCardView[];
}

/** The visitor's saved ids, by the API's kinds (core's SAVED_KINDS), and whom they blocked. */
export interface SavedIds {
  contractor: readonly string[];
  request: readonly string[];
  property: readonly string[];
  listing: readonly string[];
  blocked: readonly string[];
}

/** How many cards of each list the page draws: the Firebase page's caps. */
export const SAVED_SHOWN = { contractor: 30, property: 12, listing: 12, request: 12 } as const;

/** The cards for the visitor's saved ids: four statements at most, one per list that has an id to read. */
export async function savedCardsFromPostgres(db: Queryer, pl: Places, tr: Trades, ids: SavedIds): Promise<SavedCards> {
  const blocked = new Set(ids.blocked);
  const contractors = (await contractorCardsByIds(db, ids.contractor.filter((id) => !blocked.has(id))))
    .slice(0, SAVED_SHOWN.contractor);
  const properties = (await propertyCardsByIds(db, ids.property, ids.blocked)).slice(0, SAVED_SHOWN.property);
  const listings = (await listingCardsByIds(db, ids.listing, ids.blocked)).slice(0, SAVED_SHOWN.listing);
  const requests = (await requestCardsByIds(db, ids.request, ids.blocked)).slice(0, SAVED_SHOWN.request);
  // Each card named as its board names it (contractorCardsPostgres.ts, propertyCardsPostgres.ts,
  // listingCardsPostgres.ts, requestCardsPostgres.ts).
  return {
    contractors: await Promise.all(contractors.map(async (item) => contractorCardFromCore(item, {
      trades: await tr.tradeNames(item.trades),
      city: (await pl.cardPlaceNames({ cityId: item.cityId, districtId: null })).city,
    }))),
    properties: await Promise.all(properties.map(async (item) => propertyCardFromCore(item, await pl.cardPlaceNames(item)))),
    listings: await Promise.all(listings.map(async (item) =>
      listingCardFromCore(item, { city: (await pl.cardPlaceNames(item)).city }))),
    requests: await Promise.all(requests.map(async (item) => requestCardFromCore(item, {
      trades: await tr.tradeNames(item.trades),
      ...(await pl.cardPlaceNames({ cityId: item.cityId, districtId: item.districtId })),
    }))),
  };
}
