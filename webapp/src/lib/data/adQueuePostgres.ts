// منصة مقاولون — the sponsored ads queue on the new backend (W-12c): core's I10, pending, oldest first, fifty at most —
// unpaged, as I10 is (0327) — read in-process as the signed-in visitor in a transaction of its own after the gate's (see
// `queueCountsPostgres`), and each ad's city named from the catalogue.
import "server-only";

import { adQueue } from "../../../../backend/core/src/ad-write.ts";
import { asVisitor } from "@/lib/auth/account";
import { adRow, type AdRowApi } from "@/lib/models/adQueueApi";
import { places } from "./placeCatalogue";

export const AD_PAGE = 50;

/** The queue, or null when no sign-in reaches the database. */
export async function adQueuePostgres(): Promise<AdRowApi[] | null> {
  const found = await asVisitor((tx) => adQueue(tx, { limit: AD_PAGE }));
  if (!found) return null;
  const pl = places();
  return Promise.all(found.value.map(async (a) => adRow(a, (await pl.cardPlaceNames({ cityId: a.cityId, districtId: null })).city)));
}
