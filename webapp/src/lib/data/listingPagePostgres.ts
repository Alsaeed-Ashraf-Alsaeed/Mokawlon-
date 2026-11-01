// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A marketplace listing's page from Postgres (6b): core's H3 resolution and body as the
 * page's own shape — the listing twin of `propertyPagePostgres.ts`.
 *
 * `resolveListing` accepts the slug, the uuid, and a legacy address from `legacy_slugs`,
 * where the ETL put both old forms: a listing's Firestore document id and the old
 * marketplace's `{phone}__{date}`. Anything but the canonical slug is answered with a
 * REDIRECT to it; a destination that is no longer live is missing, not a redirect to a 404.
 * The redirect is for good from an old address and only for now from the id, which is the
 * seller's own page once the listing leaves the board (`listingAddress.ts`, PILL-SIBLINGS).
 */
import { listingAddressHeld, listingById, resolveListing } from "../../../../backend/core/src/listing-detail.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { listingDetailFromCore, type ListingDetailView } from "@/lib/models/listingDetail";
import type { Places } from "./placeCatalogue";

export type ListingPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string; permanent: boolean }
  | { kind: "page"; view: ListingDetailView };

/** Whether Postgres holds any listing, live or not, at this legacy address (a Firestore id). */
export async function postgresHoldsListingAddress(db: Queryer, segment: string): Promise<boolean> {
  return listingAddressHeld(db, segment.trim());
}

export async function listingPageFromPostgres(db: Queryer, pl: Places, segment: string): Promise<ListingPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveListing(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/marketplace/${encodeURIComponent(hit.slug)}`, permanent: hit.matchedBy !== "id" };
  }
  const detail = await listingById(db, hit.id);
  if (!detail) return { kind: "missing" };
  return { kind: "page", view: listingDetailFromCore(detail, await pl.cardPlaceNames(detail)) };
}
