// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The city index the property board and the city pages read, from Postgres (5d):
 * core's G4 (`propertyPlaces`), one `GROUP BY` over the live board, in the shape the
 * Firestore index already has. Kept apart from `propertyPlaces.ts` so it can be tested
 * without Firestore.
 *
 * Core counts only live adverts and names each city canonically, so nothing is folded
 * here. Its `unplaced` figure has no reader on the website yet and is not carried.
 */
import { propertyPlaces } from "../../../../backend/core/src/property-places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import type { PropertyPlaceIndex } from "./propertyPlaces";

export async function placeIndexFromPostgres(db: Queryer): Promise<PropertyPlaceIndex> {
  const { items } = await propertyPlaces(db);
  return {
    cities: items.map((c) => ({ city: c.name, count: c.total, byOffer: { ...c.byOffer } })),
  };
}
