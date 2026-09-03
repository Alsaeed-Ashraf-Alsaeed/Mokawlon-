import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myAds } from "@/lib/data/ads";
import { AdCard } from "@/components/AdCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { AD_STATUS_LABEL } from "@/lib/models/sponsoredAd";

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
        <Link
          href="/me/ads/new"
          className="shrink-0 rounded-pill bg-accent px-3.5 py-1.5 text-sm font-semibold text-white"
        >
          إعلان جديد
        </Link>
      }
    >
      {/* A rejection is only useful if the reason reaches the author. The note
          is the one thing a moderator writes for them specifically. */}
      {rejected.length > 0 && (
        <section className="mt-6 flex flex-col gap-2">
          {rejected.map((a) => (
            <div key={a.id} className="card border-red-200 p-4">
              <p className="text-sm font-semibold">
                {AD_STATUS_LABEL.rejected}: {a.title}
              </p>
              <p className="mt-1 text-sm text-ink-muted">{a.reviewNote}</p>
            </div>
          ))}
        </section>
      )}

      {ads.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان ممول بعد"
          cta={
            <Link href="/me/ads/new" className="text-accent">
              انشر إعلانك الأول
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {ads.map((a, i) => (
            <AdCard key={a.id} ad={a} index={i} showStatus />
          ))}
        </ul>
      )}
    </MeShell>
  );
}
