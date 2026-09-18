// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The sponsored strip and an advert's page, from whichever database public pages read (9a,
 * 9b). The pages hold `AdCardView`s and an `AdDetailView`, and nothing else. The Postgres
 * half is `adSurfacesPostgres.ts`. «إعلاناتي» and the moderation queue stay on Firestore until
 * the write flip, like every `/me` and `/admin` page.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive } from "@/lib/models/sponsoredAd";
import { cardFromAd, type AdCardView } from "@/lib/models/adCard";
import { detailFromAd } from "@/lib/models/adDetail";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { getAd, liveAds } from "./ads";
import { getContractor } from "./contractors";
import { adPageFromPostgres, adStripFromPostgres, type AdPageResult } from "./adSurfacesPostgres";

export type { AdPageResult };

/** The home page's sponsored strip, as cards. */
export async function adStripCards(limit: number): Promise<AdCardView[]> {
  if (publicReadsFrom(process.env) === "postgres") {
    return adStripFromPostgres(await publicReader(), places(), trades(), limit);
  }
  return (await liveAds(limit)).map(cardFromAd);
}

/** An advert's page. A pending, refused, switched-off or expired advert is missing on both. */
export async function loadAdPage(segment: string): Promise<AdPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return adPageFromPostgres(await publicReader(), places(), trades(), segment);
  }
  const ad = await getAd(segment);
  if (!ad || !isLive(ad)) return { kind: "missing" };
  // Null for a customer account: the card links to a contractor profile, and an advert
  // published by a plain customer has no page to send anyone to.
  const publisher = ad.publisherPhone ? await getContractor(ad.publisherPhone) : null;
  return { kind: "page", view: detailFromAd(ad, publisher) };
}
