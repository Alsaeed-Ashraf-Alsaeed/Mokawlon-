// منصة مقاولون — the property queue on the new backend (W-12e): core's G13, pending, fifty at most — unpaged, as G13 is
// (0327) — read in-process as the signed-in visitor in a transaction of its own after the gate's (see
// `queueCountsPostgres`), and each advertisement's city and district named from the catalogue.
//
// Narrowed and ordered by what the address asks (the owner, 10 Nov 2026; `propertyQueueFilter.ts`): core's
// `propertyQueuePage`, the very read the route makes — the rows under the filter, in the order, and a count over a limit
// of a thousand and one, so a refinement costs the same at a hundred waiting rows as at a hundred thousand. One bounded
// read per address the moderator submits, never one per keystroke: the bar changes the address and nothing else.
import "server-only";

import { propertyQueuePage, type PropertyQueueFilter as CoreFilter } from "../../../../backend/core/src/property-write.ts";
import { asVisitor } from "@/lib/auth/account";
import { propertyRow, type PropertyRowApi } from "@/lib/models/propertyQueueApi";
import { DEFAULT_QUEUE_FILTER, QUEUE_PAGE_SIZE, filterWire, type PropertyQueueFilter } from "@/lib/models/propertyQueueFilter";
import { places } from "./placeCatalogue";

export const PROPERTY_PAGE = QUEUE_PAGE_SIZE;

/** The queue as read: the rows, how many pending rows match (at most a thousand) and whether more do. */
export interface PropertyQueueRead {
  rows: PropertyRowApi[];
  total: number;
  totalCapped: boolean;
}

/**
 * The queue under `filter`, or null when no sign-in reaches the database. A filter with a problem is the caller's to
 * stop (the page says it, `queueFilterOfParams`): it is never asked here.
 */
export async function propertyQueuePostgres(filter: PropertyQueueFilter = DEFAULT_QUEUE_FILTER): Promise<PropertyQueueRead | null> {
  const found = await asVisitor((tx) =>
    propertyQueuePage(tx, { limit: PROPERTY_PAGE, filter: filterWire(filter) as CoreFilter, sort: filter.sort }));
  if (!found) return null;
  const pl = places();
  const rows = await Promise.all(found.value.items.map(async (p) =>
    propertyRow(p, await pl.cardPlaceNames({ cityId: p.cityId, districtId: p.districtId }))));
  return { rows, total: found.value.total, totalCapped: found.value.totalCapped };
}
