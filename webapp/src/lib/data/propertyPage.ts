// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A property's page, from whichever database public pages read (5e). The page holds
 * a `PropertyDetailView` and `PropertyCardView`s and nothing else. The Postgres half
 * is `propertyPagePostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive } from "@/lib/models/property";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { detailFromProperty } from "@/lib/models/propertyDetail";
import { places } from "./placeCatalogue";
import { allApprovedPropertyKeys, getProperty, similarProperties } from "./properties";
import { sitemapFromPostgres } from "./propertySurfacesPostgres";
import { propertyPageFromPostgres, type PropertyPageResult } from "./propertyPagePostgres";

export type { PropertyPageResult };

export async function loadPropertyPage(segment: string): Promise<PropertyPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return propertyPageFromPostgres(await publicReader(), places(), segment);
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

