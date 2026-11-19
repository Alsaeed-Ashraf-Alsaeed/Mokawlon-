// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's page, from whichever database public pages read (5e). The page holds
 * a `PropertyDetailView` and `PropertyCardView`s and nothing else. The Postgres half
 * is `propertyPagePostgres.ts`.
 */
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive } from "@/lib/models/property";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { detailFromProperty } from "@/lib/models/propertyDetail";
import { places } from "./placeCatalogue";
import { allApprovedPropertyKeys, getProperty, similarProperties } from "./properties";
import { sitemapFromPostgres } from "./propertySurfacesPostgres";
import { propertyPageFromPostgres, type PropertyPageResult } from "./propertyPagePostgres";
import { ownPropertyDetail } from "./myPropertyDetail";
import { myProperty } from "../../../../backend/core/src/property-write.ts";
import { readMe } from "../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf } from "../../../../backend/core/src/places.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";

export type { PropertyPageResult };

/** An ad's id as the API takes one: anything else names no ad, and bound unchecked Postgres would refuse it. */
const AN_ID = new RegExp(UUID_PATTERN);

/**
 * The signed-in visitor's own ad at this id, as its page, once the board has declined the address (PILL-SIBLINGS c) —
 * on the new backend's sign-in only, read as its owner (core's myProperty, the API's GET /me/properties/:id), in any
 * state. «عقاراتي» links an ad off the board by its id for this. Anybody else's, nobody signed in, or an address that is
 * not an id is missing: the same 404 as an address no ad ever had. No similar ads: the page is its owner's alone. Their
 * own ad names them, with their photo, from their account (core's readMe, the same transaction: no request more).
 */
async function ownPropertyPage(segment: string): Promise<PropertyPageResult> {
  if (!AN_ID.test(segment)) return { kind: "missing" };
  const found = await asVisitor(async (tx) => {
    const mine = await myProperty(tx, segment);
    if (!mine) return null;
    const me = await readMe(tx);
    return ownPropertyDetail(mine, placeNamesOf(await placeCatalogue(tx), mine), Date.now(), me && { name: me.name, imageUrl: me.imageUrl });
  });
  return found?.value ? { kind: "page", view: found.value, similar: [] } : { kind: "missing" };
}

export async function loadPropertyPage(segment: string): Promise<PropertyPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    const found = await propertyPageFromPostgres(await publicReader(), places(), segment);
    if (found.kind === "missing" && signInFrom(process.env) === "api") return ownPropertyPage(segment);
    return found;
  }
  const p = await getProperty(segment);
  // A pending, rejected, paused or licence-lapsed listing is readable by id but is
  // not a public page.
  if (!p || !isLive(p)) return { kind: "missing" };
  const similar = (await similarProperties(p)).map(cardFromProperty);
  return { kind: "page", view: detailFromProperty(p), similar };
}

/**
 * The property pages the sitemap lists, from the database public pages read (5f). On
 * Postgres: live adverts by slug, with their last change. On Firestore: approved
 * documents by id, as before.
 */
export async function propertySitemapEntries(): Promise<{ path: string; lastModified?: string }[]> {
  if (publicReadsFrom(process.env) === "postgres") return sitemapFromPostgres(await publicReader());
  return (await allApprovedPropertyKeys()).map((k) => ({ path: `/properties/${encodeURIComponent(k.id)}` }));
}

