// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myAds } from "@/lib/data/ads";
import { AdCard } from "@/components/AdCard";
import { cardFromAd } from "@/lib/models/adCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { AD_STATUS_LABEL } from "@/lib/models/sponsoredAd";
import { Notice } from "@/components/me/Notice";
import { MyAdActions } from "@/components/me/MyAdActions";

export const dynamic = "force-dynamic";

export default async function MyAdsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fads");

  const ads = await myAds(phone);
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
          {ads.map((a, i) => (
            <li key={a.id} className="flex flex-col gap-3">
              {/* `AdCard` renders its own `<li>`, so it is wrapped in a plain
                  list rather than nested — the actions belong to the row, not
                  inside the card, which is a link. */}
              <ul>
                <AdCard ad={cardFromAd(a)} index={i} status={a.status} />
              </ul>
              <MyAdActions ad={a} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
