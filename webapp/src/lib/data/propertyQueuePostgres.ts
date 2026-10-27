// منصة مقاولون — the property queue on the new backend (W-12e): core's G13, pending, oldest first, fifty at most —
// unpaged, as G13 is (0327) — read in-process as the signed-in visitor in a transaction of its own after the gate's (see
// `queueCountsPostgres`), and each advertisement's city and district named from the catalogue.
import "server-only";

import { propertyQueue } from "../../../../backend/core/src/property-write.ts";
import { asVisitor } from "@/lib/auth/account";
import { propertyRow, type PropertyRowApi } from "@/lib/models/propertyQueueApi";
import { places } from "./placeCatalogue";

export const PROPERTY_PAGE = 50;

/** The queue, or null when no sign-in reaches the database. */
export async function propertyQueuePostgres(): Promise<PropertyRowApi[] | null> {
  const found = await asVisitor((tx) => propertyQueue(tx, { limit: PROPERTY_PAGE }));
  if (!found) return null;
  const pl = places();
  return Promise.all(found.value.map(async (p) =>
    propertyRow(p, await pl.cardPlaceNames({ cityId: p.cityId, districtId: p.districtId }))));
}
