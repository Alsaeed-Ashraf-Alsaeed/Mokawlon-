// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * a destination that is no longer live is missing, not a redirect to a 404. The redirect
 * is for good from an old address and only for now from the id, which is the owner's own
 * page once the ad leaves the board (`propertyAddress.ts`, PILL-SIBLINGS).
 */
import {
  propertyById, propertyFirestoreId, resolveProperty,
} from "../../../../backend/core/src/property-detail.ts";
import { similarProperties } from "../../../../backend/core/src/property-related.ts";
import { publicProfile } from "../../../../backend/core/src/profiles.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { cardFromCore, type PropertyCardView } from "@/lib/models/propertyCard";
import { detailFromCore, type PropertyDetailView } from "@/lib/models/propertyDetail";
import type { Places } from "./placeCatalogue";

export type PropertyPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string; permanent: boolean }
  | { kind: "page"; view: PropertyDetailView; similar: PropertyCardView[] };

export async function propertyPageFromPostgres(db: Queryer, pl: Places, segment: string): Promise<PropertyPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveProperty(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/properties/${encodeURIComponent(hit.slug)}`, permanent: hit.matchedBy !== "id" };
  }
  const detail = await propertyById(db, hit.id);
  if (!detail) return { kind: "missing" };
  const [names, firestoreId, related, publisher] = await Promise.all([
    pl.cardPlaceNames(detail),
    propertyFirestoreId(db, detail.id),
    similarProperties(db, detail.id),
    // The publisher as their public profile shows them, through this ad (the app's `_profiles.load(ProfileDoor.property,
    // id)`, GET /profiles/property/:id): their «نفاذ» and «حساب موثق». One query; a read that fails costs those marks,
    // never the page (the app's catchError → null).
    publicProfile(db, "property", detail.id).catch(() => null),
  ]);
  const similar = await Promise.all(related.map(async (c) => cardFromCore(c, await pl.cardPlaceNames(c))));
  return { kind: "page", view: detailFromCore(detail, names, firestoreId, publisher), similar };
}
