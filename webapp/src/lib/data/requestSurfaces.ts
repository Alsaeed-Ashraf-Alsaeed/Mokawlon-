// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The requests board's sitemap entries, from whichever database public pages read (7c).
 *
 * TWO DIFFERENCES FROM FIRESTORE, both deliberate:
 *  - the entries are SLUGS with their last change, where Firestore listed the date that
 *    WAS the request's identity. A date address now redirects, and a sitemap of redirects
 *    is crawled as one.
 *  - the set is `request_board`'s: open requests, as before — Firestore filtered the same
 *    way in `requestIsOpen`, over a 2,000-document collection-group read every hour.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { requestSitemap } from "../../../../backend/core/src/requests.ts";
import { requestSlugFor } from "@/lib/models/askedService";
import { allOpenRequestDates } from "./requests";

export async function requestSitemapEntries(): Promise<{ path: string; lastModified?: string }[]> {
  if (publicReadsFrom(process.env) === "postgres") {
    const db = await publicReader();
    return (await requestSitemap(db)).map((e) => ({
      path: `/requests/${encodeURIComponent(e.slug)}`,
      lastModified: e.updatedAt,
    }));
  }
  return (await allOpenRequestDates()).map((date) => ({ path: `/requests/${requestSlugFor(date)}` }));
}
