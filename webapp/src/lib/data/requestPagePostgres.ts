// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A request's page from Postgres (7b): core's D2 resolution and body as the page's own
 * shape — the requests twin of `propertyPagePostgres.ts` and `listingPagePostgres.ts`.
 *
 * `resolveRequest` accepts the slug, the uuid, and a legacy address from `legacy_slugs`,
 * where the ETL put the old `/requests/{date}` URLs — which is every request address
 * published before the switch, since the date WAS the identity. Anything but the canonical
 * slug is answered with a REDIRECT to it; a destination `request_shown` does not show — a
 * pending, rejected or withdrawn request — is missing, not a redirect to a 404. A closed, hired
 * or finished request is shown, with its state (0317), and the page keeps it out of the search
 * index (`robots`, on any state but open).
 */
import { requestById, resolveRequest } from "../../../../backend/core/src/request-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { requestDetailFromCore, type RequestDetailView } from "@/lib/models/requestDetail";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

export type RequestPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: RequestDetailView };

export async function requestPageFromPostgres(
  db: Queryer, pl: Places, tr: Trades, segment: string,
): Promise<RequestPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveRequest(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/requests/${encodeURIComponent(hit.slug)}` };
  }
  const detail = await requestById(db, hit.id);
  if (!detail) return { kind: "missing" };
  const [trades, place] = await Promise.all([
    tr.tradeNames(detail.trades),
    pl.cardPlaceNames({ cityId: detail.cityId, districtId: detail.districtId, districtRaw: null }),
  ]);
  return { kind: "page", view: requestDetailFromCore(detail, { trades, city: place.city, district: place.district }) };
}
