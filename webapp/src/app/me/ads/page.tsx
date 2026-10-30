// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myAds } from "@/lib/data/ads";
import { myAds as myAdsOnTheNewBackend } from "../../../../../backend/core/src/ad-write.ts";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { AdCard } from "@/components/AdCard";
import { adCardFromMine, cardFromAd, type AdCardView } from "@/lib/models/adCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { AD_STATUS_LABEL, myAdStanding, statusFrom, type AdStatus } from "@/lib/models/sponsoredAd";
import { parseStamp } from "@/lib/models/askedService";
import { Notice } from "@/components/me/Notice";
import { MyAdActions } from "@/components/me/MyAdActions";

export const dynamic = "force-dynamic";

/** One of the publisher's ads, from whichever sign-in this build runs: what the page, its card and its controls read. */
interface Mine {
  id: string;
  title: string;
  status: AdStatus;
  reviewNote: string;
  isActive: boolean;
  /** When its run ends; null for one that never does (and for one waiting with no run held, R22-W13-2). */
  expires: Date | null;
  card: AdCardView;
}

async function firebaseMine(): Promise<Mine[] | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return (await myAds(phone)).map((a) => ({
    id: a.id, title: a.title, status: a.status, reviewNote: a.reviewNote, isActive: a.isActive,
    // A `DateTime.now().toString()` stamp on a Riyadh clock, read as isLive reads it; one that does not parse never ends.
    expires: parseStamp(a.expiresAt), card: cardFromAd(a),
  }));
}

/**
 * The same on the new backend (W-5a): the publisher's ads in every status, newest first, fifty at most, read as the
 * signed-in visitor (core's myAds, the API's GET /me/ads, as the app's API build reads «إعلاناتي»). Each card is a
 * Postgres card (adCardFromMine): the city's name and the trades' labels from the catalogues, the advertiser's words for
 * the price, the first photo the cover, linked by the slug.
 */
async function apiMine(): Promise<Mine[] | null> {
  const found = await asVisitor((tx) => myAdsOnTheNewBackend(tx, 50));
  if (!found) return null;
  const pl = places();
  const tr = trades();
  return Promise.all(found.value.map(async (m) => {
    const [names, place] = await Promise.all([
      tr.tradeNames(m.tradeIds),
      pl.cardPlaceNames({ cityId: m.cityId, districtId: null }),
    ]);
    return {
      id: m.id, title: m.title, status: statusFrom(m.status), reviewNote: m.reviewNote, isActive: m.isActive,
      expires: m.expiresAt === null ? null : new Date(m.expiresAt),
      card: adCardFromMine(m, { trades: names, place: place.city }),
    };
  }));
}

export default async function MyAdsPage() {
  const onApi = signInFrom(process.env) === "api";
  const ads = onApi ? await apiMine() : await firebaseMine();
  if (!ads) redirect("/login?next=%2Fme%2Fads");
  // Read once, so every card and its controls agree on whether a run has ended.
  const now = Date.now();

  const rejected = ads.filter((a) => a.status === "rejected" && a.reviewNote);

  return (
    <MeShell
      title="إعلاناتي الممولة"
      action={
        <Link href="/me/ads/new" className="btn btn-primary px-5 py-2.5 text-sm">
          إعلان جديد
        </Link>
      }
    >
      {/* A rejection is only useful if the reason reaches the author. The note
          is the one thing a moderator writes for them specifically. */}
      {rejected.length > 0 && (
        <section className="flex flex-col gap-3">
          {rejected.map((a) => (
            <Notice
              key={a.id}
              tone="danger"
              title={`${AD_STATUS_LABEL.rejected}: ${a.title}`}
              body={a.reviewNote}
            />
          ))}
        </section>
      )}

      {ads.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان ممول بعد"
          cta={
            <Link href="/me/ads/new" className="btn btn-primary">
              انشر إعلانك الأول
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {ads.map((a, i) => {
            const standing = myAdStanding(a.status, a.isActive, a.expires, now);
            const approved = a.status === "approved";
            return (
              <li key={a.id} className="flex flex-col gap-3">
                {/* `AdCard` renders its own `<li>`, so it is wrapped in a plain
                    list rather than nested — the actions belong to the row, not
                    inside the card, which is a link. */}
                <ul>
                  <AdCard ad={a.card} index={i} status={a.status} statusLabel={standing.label} />
                </ul>
                {/* Handed only what they use: a client component's props are in the page. «إعادة النشر» on the
                    new backend alone (R22-W13-2): the Firebase build's renewal is the old build's, left. */}
                <MyAdActions
                  ad={{ id: a.id, isActive: a.isActive, approved, ended: standing.ended, renewable: onApi && approved && standing.ended }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
