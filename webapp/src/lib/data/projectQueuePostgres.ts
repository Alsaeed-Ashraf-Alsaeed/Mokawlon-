// منصة مقاولون — the project queue on the new backend (W-12f): core's D20, pending, oldest first, fifty at most —
// unpaged, as D20 is (0327) — read in-process as the signed-in visitor in a transaction of its own after the gate's (see
// `queueCountsPostgres`), and each project's city and trades named from the catalogues.
import "server-only";

import { requestQueue } from "../../../../backend/core/src/request-admin.ts";
import { asVisitor } from "@/lib/auth/account";
import { projectRow, type ProjectRowApi } from "@/lib/models/projectQueueApi";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";

export const PROJECT_PAGE = 50;

/** The queue, or null when no sign-in reaches the database. */
export async function projectQueuePostgres(): Promise<ProjectRowApi[] | null> {
  const found = await asVisitor((tx) => requestQueue(tx, { limit: PROJECT_PAGE }));
  if (!found) return null;
  const pl = places();
  const tr = trades();
  return Promise.all(found.value.map(async (r) => {
    const [place, services] = await Promise.all([
      pl.cardPlaceNames({ cityId: r.cityId, districtId: r.districtId }), tr.tradeNames(r.tradeIds),
    ]);
    return projectRow(r, { place: place.city, services });
  }));
}
