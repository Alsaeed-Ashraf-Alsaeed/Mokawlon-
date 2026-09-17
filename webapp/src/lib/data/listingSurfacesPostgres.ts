// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The marketplace's last public surfaces, from Postgres (6c): the sitemap's addresses (core
 * `listingSitemap`) and the homepage's count (core `liveListingCount`). Kept apart from the
 * Firestore modules so it can be tested without them.
 */
import { listingSitemap, liveListingCount } from "../../../../backend/core/src/listings.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";

/** The sitemap's listing paths — slugs — and their last change. */
export async function listingSitemapFromPostgres(db: Queryer): Promise<{ path: string; lastModified: string }[]> {
  return (await listingSitemap(db)).map((e) => ({
    path: `/marketplace/${encodeURIComponent(e.slug)}`,
    lastModified: e.updatedAt,
  }));
}

/** «عرض في سوق المواد»: the listings the market shows. */
export async function listingCountFromPostgres(db: Queryer): Promise<number> {
  return liveListingCount(db);
}
