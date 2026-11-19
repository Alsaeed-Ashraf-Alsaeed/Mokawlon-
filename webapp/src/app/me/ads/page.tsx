// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myAds } from "@/lib/data/ads";
import { BadCursorError, myAds as myAdsOnTheNewBackend } from "../../../../../backend/core/src/ad-write.ts";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { AdCard } from "@/components/AdCard";
import { adCardFromMine, cardFromAd, type AdCardView } from "@/lib/models/adCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { AD_STATUS_LABEL, myAdStanding, statusFrom, type AdStatus } from "@/lib/models/sponsoredAd";
import { parseStamp } from "@/lib/models/askedService";
import { Notice } from "@/components/me/Notice";
import { MyAdActions } from "@/components/me/MyAdActions";
import { TakenDownCard } from "@/components/me/TakenDownCard";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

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
  /** How many have seen it (I7's counter on the new backend, VIEW-COUNTS); drawn above none, as the app's «إعلاناتي» draws it. */
  views: number;
  /** TAKEDOWN-RO (0384), the new backend's alone: a report's takedown hid it — drawn read-only, with no link and no action. */
  takenDown: boolean;
}

/** How many ads a page draws: I8's largest page. */
const SHOWN = 50;

/** A page of the publisher's ads, and the cursor for the next; null after the last, and always on Firebase. */
type Listed = { ads: Mine[]; next: string | null };

async function firebaseMine(): Promise<Listed | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { ads: (await myAds(phone)).map((a) => ({
    id: a.id, title: a.title, status: a.status, reviewNote: a.reviewNote, isActive: a.isActive,
    // A `DateTime.now().toString()` stamp on a Riyadh clock, read as isLive reads it; one that does not parse never ends.
    expires: parseStamp(a.expiresAt), card: cardFromAd(a), views: a.views, takenDown: false,
  })), next: null };
}

/**
 * The same on the new backend (W-5a): the publisher's ads in every status, newest first, fifty to a page and the next
 * page by I8's cursor (`?cursor=`, MINE-CURSOR), read as the signed-in visitor (core's myAds, the API's GET /me/ads, as
 * the app's API build reads «إعلاناتي»). Each card is a Postgres card (adCardFromMine): the city's name and the trades'
 * labels from the catalogues, the advertiser's words for the price, the first photo the cover, linked by the slug.
 */
async function apiMine(cursor: string | null): Promise<Listed | "again" | null> {
  const found = await asVisitor(async (tx) => {
    try {
      return await myAdsOnTheNewBackend(tx, { cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) return null;
  // A cursor that is not the list's, or one past rows since removed, starts again from the first page.
  if (!found.value || (cursor !== null && found.value.items.length === 0)) return "again";
  const pl = places();
  const tr = trades();
  const ads = await Promise.all(found.value.items.map(async (m) => {
    const [names, place] = await Promise.all([
      tr.tradeNames(m.tradeIds),
      pl.cardPlaceNames({ cityId: m.cityId, districtId: null }),
    ]);
    return {
      id: m.id, title: m.title, status: statusFrom(m.status), reviewNote: m.reviewNote, isActive: m.isActive,
      expires: m.expiresAt === null ? null : new Date(m.expiresAt),
      card: adCardFromMine(m, { trades: names, place: place.city }), views: m.views, takenDown: m.takenDown,
    };
  }));
  return { ads, next: found.value.nextCursor };
}

export default async function MyAdsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const onApi = signInFrom(process.env) === "api";
  const listed = onApi ? await apiMine(cursor) : await firebaseMine();
  if (!listed) redirect("/login?next=%2Fme%2Fads");
  if (listed === "again") redirect("/me/ads");
  const { ads, next } = listed;
  // Read once, so every card and its controls agree on whether a run has ended.
  const now = Date.now();

  // A row a takedown hid is drawn on its own, read-only (TAKEDOWN-RO): no notice of a rejection it can no longer act on.
  const rejected = ads.filter((a) => !a.takenDown && a.status === "rejected" && a.reviewNote);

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
        <section className="stagger-in flex flex-col gap-3">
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
            if (a.takenDown) return (
              <li key={a.id} className="flex flex-col gap-3">
                <ul>
                  <TakenDownCard title={a.title} image={a.card.coverImage} line={a.card.price ?? undefined} index={i} />
                </ul>
              </li>
            );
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
                {a.views > 0 && (
                  <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-card-edge bg-ground px-2.5 py-1 text-xs text-ink-faint tabular-nums">
                    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
                    {a.views} مشاهدة
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/ads?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            إعلانات أقدم
          </Link>
        </div>
      )}
      {/* The list read again, quietly, when the page is shown again (the app's MySponsoredAdsPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}
