// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myOffers, type OfferRow } from "@/lib/data/me";
import { offerRowFromMine } from "@/lib/data/myOffers";
import { MeShell, Empty } from "@/components/me/MeShell";
import { Reveal } from "@/components/motion/Reveal";
import { readMe } from "../../../../../backend/core/src/me.ts";
import { myOffers as myOwnOffers } from "../../../../../backend/core/src/application-read.ts";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "قيد المراجعة", tone: "bg-tint text-accent" },
  approved: { label: "مقبول", tone: "bg-accent text-white" },
  rejected: { label: "مرفوض", tone: "bg-black/5 text-ink-faint" },
  withdrawn: { label: "مسحوب", tone: "bg-black/5 text-ink-faint" },
};

const MATERIALS: Record<string, string> = {
  included: "شامل المواد",
  excluded: "بدون مواد",
  unspecified: "المواد غير محددة",
};

/** The contractor's offers from Firebase: the fifty newest documents filed under their number; null for nobody signed in. */
async function firebaseOffers(): Promise<OfferRow[] | null> {
  const phone = await currentPhone();
  return phone ? myOffers(phone) : null;
}

/**
 * The same on the new backend (W-2q): one transaction as the signed-in visitor — readMe and core's myOffers (D19, what
 * the API's GET /me/offers answers: the visitor's own quotes on every project, newest first), the fifty newest, as
 * Firebase's list reads fifty — each read as the app's API build reads its offers (offerRowFromMine).
 */
async function apiOffers(): Promise<OfferRow[] | null> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    if (!me) return { me, offers: [] as OfferRow[] };
    const { items } = await myOwnOffers(tx, { limit: 50 });
    return { me, offers: items.map(offerRowFromMine) };
  });
  return found?.value.me ? found.value.offers : null;
}

export default async function MyOffersPage() {
  const offers = signInFrom(process.env) === "api" ? await apiOffers() : await firebaseOffers();
  if (!offers) redirect("/login?next=%2Fme%2Foffers");

  return (
    <MeShell title="عروضي" lede="العروض التي قدّمتها على مشاريع منشورة، وحالة كل واحد منها.">
      {offers.length === 0 ? (
        <Empty
          text="لم تقدّم أي عرض بعد"
          cta={
            <Link href="/requests" className="btn btn-primary">
              تصفح المشاريع المفتوحة
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {offers.map((o, i) => {
            const status = STATUS[o.status] ?? STATUS.pending;
            return (
              <li key={o.path}>
                <Reveal index={i % 6}>
                  <div className="card flex h-full flex-col p-6">
                    <div className="flex items-start justify-between gap-3">
                      <p className="line-clamp-2 flex-1 text-[15px] leading-relaxed">
                        {o.message || "بدون رسالة"}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${status.tone}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
                      {o.price !== null && (
                        <div className="flex gap-1">
                          <dt className="sr-only">السعر</dt>
                          <dd className="font-semibold tabular-nums text-accent">
                            {o.price.toLocaleString("en-US")} ريال
                          </dd>
                        </div>
                      )}
                      {o.durationDays !== null && o.durationDays > 0 && (
                        <div className="flex gap-1">
                          <dt>المدة</dt>
                          <dd className="tabular-nums">{o.durationDays} يوم</dd>
                        </div>
                      )}
                      <div className="flex gap-1">
                        <dt className="sr-only">المواد</dt>
                        <dd>{MATERIALS[o.materials] ?? MATERIALS.unspecified}</dd>
                      </div>
                    </dl>

                    {/* By its canonical address, and only where the public page shows the project (the row's href): by an
                        id the new backend's page answers a redirect, and a prefetched redirect looped (the W-2n
                        review's F1). */}
                    {o.href && (
                      <Link
                        href={o.href}
                        spinner={false}
                        className="link-rule mt-auto inline-flex pt-4 text-sm font-semibold text-accent"
                      >
                        عرض المشروع
                      </Link>
                    )}
                  </div>
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </MeShell>
  );
}
