// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The sponsored strip and an advert's page, from Postgres (9a, 9b): core's I1 and I2 as the
 * website's own shapes — the ads twin of `listingSurfacesPostgres.ts` and
 * `listingPagePostgres.ts`.
 *
 * `resolveAd` accepts the slug, the uuid and a legacy address from `legacy_slugs`, where the
 * ETL put the old `/ads/<Firestore id>` URLs. Anything but the canonical slug is a REDIRECT
 * to it; an advert `sponsored_ads_live` does not show is missing.
 *
 * The place is the catalogue's city and district names, never the district the advertiser
 * typed (`districtRaw`), as for a property card: a typed place is not what a card names.
 */
import { adById, adStrip, resolveAd } from "../../../../backend/core/src/ads.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { adCardFromCore, type AdCardView } from "@/lib/models/adCard";
import { adDetailFromCore, type AdDetailView } from "@/lib/models/adDetail";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

export type AdPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: AdDetailView };

async function placeOf(
  pl: Places, row: { cityId: number | null; districtId: number | null }, withDistrict: boolean,
): Promise<string | null> {
  const names = await pl.cardPlaceNames({ cityId: row.cityId, districtId: row.districtId, districtRaw: null });
  const parts = [names.city, withDistrict ? names.district : null].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The sponsored strip: core's order, which is what the advertiser bought, then newest. */
export async function adStripFromPostgres(
  db: Queryer, pl: Places, tr: Trades, limit: number,
): Promise<AdCardView[]> {
  const cards = await adStrip(db, { limit });
  return Promise.all(cards.map(async (c) => adCardFromCore(c, {
    trades: await tr.tradeNames(c.tradeIds),
    place: await placeOf(pl, c, false),
  })));
}

export async function adPageFromPostgres(
  db: Queryer, pl: Places, tr: Trades, segment: string,
): Promise<AdPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveAd(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/ads/${encodeURIComponent(hit.slug)}` };
  }
  const detail = await adById(db, hit.id);
  if (!detail) return { kind: "missing" };
  const [trades, place] = await Promise.all([tr.tradeNames(detail.tradeIds), placeOf(pl, detail, true)]);
  return { kind: "page", view: adDetailFromCore(detail, { trades, place }) };
}
