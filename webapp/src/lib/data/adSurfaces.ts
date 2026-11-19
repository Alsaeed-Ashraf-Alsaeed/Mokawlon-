// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The sponsored strip and an advert's page, from whichever database public pages read (9a,
 * 9b). The pages hold `AdCardView`s and an `AdDetailView`, and nothing else. The Postgres
 * half is `adSurfacesPostgres.ts`. «إعلاناتي» and the moderation queue stay on Firestore until
 * the write flip, like every `/me` and `/admin` page.
 */
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { isLive } from "@/lib/models/sponsoredAd";
import { cardFromAd, type AdCardView } from "@/lib/models/adCard";
import { detailFromAd, ownAdDetail } from "@/lib/models/adDetail";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { getAd, liveAds } from "./ads";
import { getContractor } from "./contractors";
import { adPageFromPostgres, adStripFromPostgres, type AdPageResult } from "./adSurfacesPostgres";
import { myAd_ } from "../../../../backend/core/src/ad-write.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";

export type { AdPageResult };

/** The home page's sponsored strip, as cards. */
export async function adStripCards(limit: number): Promise<AdCardView[]> {
  if (publicReadsFrom(process.env) === "postgres") {
    return adStripFromPostgres(await publicReader(), places(), trades(), limit);
  }
  return (await liveAds(limit)).map(cardFromAd);
}

/** An advert's id as the API takes one: anything else names no advert, and bound unchecked Postgres would refuse it. */
const AN_ID = new RegExp(UUID_PATTERN);

/**
 * The signed-in visitor's own advert at this id, as its page, once the board has declined the address — on the new
 * backend's sign-in only, read as its owner (core's myAd_, the API's GET /me/ads/:id), in any state: pending, refused,
 * paused, past its run. The app's notice opens SponsoredAdPage this way (`loadNotified` = `mineDetail ?? loadById`), as
 * the property and listing pages answer theirs (PILL-SIBLINGS). Anybody else's, nobody signed in, or an address that is
 * not an id is missing: the same 404 as an address no advert ever had.
 */
async function ownAdPage(segment: string): Promise<AdPageResult> {
  if (!AN_ID.test(segment)) return { kind: "missing" };
  const found = await asVisitor(async (tx) => {
    const mine = await myAd_(tx, segment);
    if (!mine) return null;
    const [names, place] = await Promise.all([
      trades().tradeNames(mine.tradeIds),
      places().cardPlaceNames({ cityId: mine.cityId, districtId: null }),
    ]);
    return ownAdDetail(mine, { trades: names, place: place.city ?? null });
  });
  return found?.value ? { kind: "page", view: found.value } : { kind: "missing" };
}

/**
 * An advert's page. A pending, refused, switched-off or expired advert is missing on both — except, on the new backend's
 * sign-in, to its owner by its id (`ownAdPage`).
 */
export async function loadAdPage(segment: string): Promise<AdPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    const found = await adPageFromPostgres(await publicReader(), places(), trades(), segment);
    if (found.kind === "missing" && signInFrom(process.env) === "api") return ownAdPage(segment);
    return found;
  }
  const ad = await getAd(segment);
  if (!ad || !isLive(ad)) return { kind: "missing" };
  // Null for a customer account: the card links to a contractor profile, and an advert
  // published by a plain customer has no page to send anyone to.
  const publisher = ad.publisherPhone ? await getContractor(ad.publisherPhone) : null;
  return { kind: "page", view: detailFromAd(ad, publisher) };
}
