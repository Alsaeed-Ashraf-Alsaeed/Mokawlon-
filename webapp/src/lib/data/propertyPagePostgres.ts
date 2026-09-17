// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's page from Postgres (5e): core's G5 resolution and body, and G6's
 * similar rail, as the page's own shapes. Kept apart from the Firestore module so it
 * can be tested without it.
 *
 * ## The address
 *
 * `resolveProperty` accepts the slug, the uuid, and a legacy address from
 * `legacy_slugs` — which is where a Firestore document id lands, so every property
 * URL published before the switch still reaches its advert. Anything but the
 * canonical slug is answered with a REDIRECT to it, never a second copy of the page;
 * a destination that is no longer live is missing, not a redirect to a 404.
 */
import {
  propertyById, propertyFirestoreId, resolveProperty,
} from "../../../../backend/core/src/property-detail.ts";
import { similarProperties } from "../../../../backend/core/src/property-related.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { cardFromCore, type PropertyCardView } from "@/lib/models/propertyCard";
import { detailFromCore, type PropertyDetailView } from "@/lib/models/propertyDetail";
import type { Places } from "./placeCatalogue";

export type PropertyPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: PropertyDetailView; similar: PropertyCardView[] };

export async function propertyPageFromPostgres(db: Queryer, pl: Places, segment: string): Promise<PropertyPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveProperty(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/properties/${encodeURIComponent(hit.slug)}` };
  }
  const detail = await propertyById(db, hit.id);
  if (!detail) return { kind: "missing" };
  const [names, firestoreId, related] = await Promise.all([
    pl.cardPlaceNames(detail),
    propertyFirestoreId(db, detail.id),
    similarProperties(db, detail.id),
  ]);
  const similar = await Promise.all(related.map(async (c) => cardFromCore(c, await pl.cardPlaceNames(c))));
  return { kind: "page", view: detailFromCore(detail, names, firestoreId), similar };
}
