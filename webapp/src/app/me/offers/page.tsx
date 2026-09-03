import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myOffers } from "@/lib/data/me";
import { MeShell, Empty } from "@/components/me/MeShell";
import { requestSlugFor } from "@/lib/models/askedService";
import { Reveal } from "@/components/motion/Reveal";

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

export default async function MyOffersPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Foffers");

  const offers = await myOffers(phone);

  return (
    <MeShell title="عروضي">
      {offers.length === 0 ? (
        <Empty
          text="لم تقدّم أي عرض بعد"
          cta={
            <Link href="/requests" className="text-accent">
              تصفح المشاريع المفتوحة
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {offers.map((o, i) => {
            const status = STATUS[o.status] ?? STATUS.pending;
            return (
              <li key={o.path}>
                <Reveal index={i % 6}>
                  <div className="card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="line-clamp-2 flex-1 leading-relaxed">
                        {o.message || "بدون رسالة"}
                      </p>
                      <span
                        className={`shrink-0 rounded-pill px-2.5 py-0.5 text-xs ${status.tone}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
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

                    <Link
                      href={`/requests/${requestSlugFor(o.serviceDate)}`}
                      className="mt-3 inline-block text-sm text-accent"
                    >
                      عرض المشروع
                    </Link>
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
