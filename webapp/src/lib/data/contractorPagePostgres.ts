// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor's page from Postgres (8c): core's C2 resolution and body, and the newest
 * reviews (C3), as the page's own shape — the contractor twin of `requestPagePostgres.ts`.
 *
 * `resolveContractor` accepts the slug, the uuid, and a legacy address from `legacy_slugs`,
 * where the ETL put the old `/contractor/+9665…` URLs: every contractor address published
 * before the switch, because the phone WAS the address. Anything but the canonical slug is
 * answered with a REDIRECT to it (owner, 18 September 2026: no phone in any address on the
 * new platform); a destination the directory does not show is missing, not a redirect to a
 * 404. The proxy redirects first (`contractorAddress.ts`); this is the page's own answer for
 * a request that reaches it anyway.
 */
import { contractorById, resolveContractor } from "../../../../backend/core/src/contractor-detail.ts";
import { contractorReviews } from "../../../../backend/core/src/contractor-reviews.ts";
import { contractorSitemap, SITEMAP_MAX, type Queryer } from "../../../../backend/core/src/contractors.ts";
import {
  contractorDetailFromCore, tradeOrder, type ContractorDetailView,
} from "@/lib/models/contractorDetail";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

export type ContractorPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: ContractorDetailView };

/** As many reviews as the Firestore page shows (`listReviews`'s default). */
export const REVIEWS_ON_PAGE = 12;

export async function contractorPageFromPostgres(
  db: Queryer, pl: Places, tr: Trades, segment: string,
): Promise<ContractorPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveContractor(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/contractor/${encodeURIComponent(hit.slug)}` };
  }
  const detail = await contractorById(db, hit.id, hit.matchedBy);
  if (!detail) return { kind: "missing" };
  const [reviews, trades, place] = await Promise.all([
    contractorReviews(db, detail.id, { limit: REVIEWS_ON_PAGE }),
    tr.tradeNames(tradeOrder(detail.trades)),
    pl.cardPlaceNames({ cityId: detail.cityId, districtId: null }),
  ]);
  return {
    kind: "page",
    view: contractorDetailFromCore(detail, reviews.items, { trades, city: place.city }),
  };
}

/**
 * The sitemap's contractor entries from Postgres (8d): name addresses only, from core's
 * directory enumerator. `truncated` is true when the directory filled the cap, the one
 * signal that the sitemap is short. C2's header records the Firestore sitemap truncating
 * silently at the same 5,000.
 */
export async function contractorSitemapFromPostgres(
  db: Queryer,
): Promise<{ paths: string[]; truncated: boolean }> {
  const entries = await contractorSitemap(db);
  return {
    paths: entries.map((e) => `/contractor/${encodeURIComponent(e.slug)}`),
    truncated: entries.length >= SITEMAP_MAX,
  };
}
