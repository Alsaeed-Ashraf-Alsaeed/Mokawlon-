import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myRequests } from "@/lib/data/me";
import { MeShell, Empty } from "@/components/me/MeShell";
import { requestSlugFor } from "@/lib/models/askedService";
import { Reveal } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  open: "مفتوح",
  closed: "مغلق",
  completed: "مكتمل",
  cancelled: "ملغي",
};

export default async function MyRequestsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Frequests");

  const rows = await myRequests(phone);

  return (
    <MeShell
      title="طلباتي"
      action={
        <Link
          href="/request-quote"
          className="shrink-0 rounded-pill bg-accent px-3.5 py-1.5 text-sm font-semibold text-white"
        >
          طلب جديد
        </Link>
      }
    >
      {rows.length === 0 ? (
        <Empty
          text="لم تنشر أي مشروع بعد"
          cta={
            <Link href="/request-quote" className="text-accent">
              انشر مشروعاً واطلب عروض أسعار
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Reveal index={i % 6}>
                <div className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-2 flex-1 font-medium leading-relaxed">
                      {r.serviceDetails || "بدون وصف"}
                    </p>
                    <span
                      className={`shrink-0 rounded-pill px-2.5 py-0.5 text-xs ${
                        r.isOpen ? "bg-tint text-accent" : "bg-black/5 text-ink-faint"
                      }`}
                    >
                      {STATUS_LABEL[r.status] ?? (r.isOpen ? "مفتوح" : "مغلق")}
                    </span>
                  </div>

                  {r.services.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {r.services.map((s) => (
                        <li
                          key={s}
                          className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent"
                        >
                          {s}
                        </li>
                      ))}
                    </ul>
                  )}

                  <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                    {r.location && (
                      <div className="flex gap-1">
                        <dt className="sr-only">المدينة</dt>
                        <dd>{r.location}</dd>
                      </div>
                    )}
                    <div className="flex gap-1">
                      <dt>العروض</dt>
                      <dd className="font-semibold tabular-nums text-accent">
                        {r.applicationsCount}
                      </dd>
                    </div>
                    <div className="flex gap-1">
                      <dt>المشاهدات</dt>
                      <dd className="tabular-nums">{r.views}</dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <Link href={`/requests/${requestSlugFor(r.id)}`} className="text-accent">
                      عرض التفاصيل والعروض
                    </Link>
                    <Link
                      href={`/me/requests/${encodeURIComponent(r.id)}/plan`}
                      className="text-accent"
                    >
                      خطة الدفعات
                    </Link>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
