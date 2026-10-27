// منصة مقاولون — the marketplace queue on the new backend (W-12d): core's H10, pending, oldest first, fifty at most —
// unpaged, as H10 is (0327) — read in-process as the signed-in visitor in a transaction of its own after the gate's (see
// `queueCountsPostgres`), and each listing's city named from the catalogue.
import "server-only";

import { listingQueue } from "../../../../backend/core/src/listing-write.ts";
import { asVisitor } from "@/lib/auth/account";
import { listingRow, type ListingRowApi } from "@/lib/models/listingQueueApi";
import { places } from "./placeCatalogue";

export const LISTING_PAGE = 50;

/** The queue, or null when no sign-in reaches the database. */
export async function listingQueuePostgres(): Promise<ListingRowApi[] | null> {
  const found = await asVisitor((tx) => listingQueue(tx, { limit: LISTING_PAGE }));
  if (!found) return null;
  const pl = places();
  return Promise.all(found.value.map(async (l) => listingRow(l, (await pl.cardPlaceNames({ cityId: l.cityId, districtId: null })).city)));
}
