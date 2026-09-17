// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The place catalogue for pages that read Postgres: ids to names and back
 * (`backend/core/src/places.ts`).
 *
 * Read once per server process. It is reference data — 13 regions, 138 cities,
 * 612 districts — changed only by a migration, which ships with a deploy and so
 * with a new process. A failed read is not kept: the next caller asks again.
 *
 * Only for `postgres` mode: `publicReader` refuses to open while public pages read
 * Firestore, which is the point.
 */
import { placeCatalogue, type PlaceCatalogue } from "../../../../backend/core/src/places.ts";
import { publicReader } from "@/lib/postgres/reader";

let loaded: Promise<PlaceCatalogue> | undefined;

export function places(): Promise<PlaceCatalogue> {
  loaded ??= publicReader().then((db) => placeCatalogue(db)).catch((err: unknown) => {
    loaded = undefined;
    throw err;
  });
  return loaded;
}
