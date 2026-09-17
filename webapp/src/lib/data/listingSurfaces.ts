// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The marketplace's sitemap entries and homepage count, from whichever database public
 * pages read (6c). The Postgres half is `listingSurfacesPostgres.ts`.
 *
 * TWO DIFFERENCES FROM FIRESTORE, both deliberate:
 *  - the sitemap lists SLUGS with their last change, where Firestore listed document ids
 *    with none — an id now redirects, and a sitemap of redirects is crawled as one. And it
 *    lists LIVE listings: Firestore's `allLiveListingKeys`, despite its name, selected
 *    every APPROVED document, the sold, paused and expired included (`mokawlon-47`);
 *  - the count is of LIVE listings. Firestore's counted every APPROVED document, the sold,
 *    paused and expired among them, so the homepage claimed listings a visitor could not
 *    find. It reads lower on Postgres for that reason, not because anything was lost.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { allLiveListingKeys, listingsCount } from "./listings";
import { listingCountFromPostgres, listingSitemapFromPostgres } from "./listingSurfacesPostgres";

export async function listingSitemapEntries(): Promise<{ path: string; lastModified?: string }[]> {
  if (publicReadsFrom(process.env) === "postgres") return listingSitemapFromPostgres(await publicReader());
  return (await allLiveListingKeys()).map((k) => ({ path: `/marketplace/${encodeURIComponent(k.id)}` }));
}

export async function marketplaceListingCount(): Promise<number> {
  if (publicReadsFrom(process.env) === "postgres") return listingCountFromPostgres(await publicReader());
  return listingsCount();
}
