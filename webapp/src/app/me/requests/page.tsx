// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myRequests } from "@/lib/data/me";
import { MeShell, Empty } from "@/components/me/MeShell";
import { awaitingReview, requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { READINESS_LABEL } from "@/lib/models/completeness";
import { Reveal } from "@/components/motion/Reveal";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  pending: "قيد المراجعة",
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  closed: "مغلق",
  completed: "مكتمل",
  rejected: "مرفوض",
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
        <Link href="/me/requests/new" className="btn btn-primary px-5 py-2.5 text-sm">
          طلب جديد
        </Link>
      }
    >
      {rows.length === 0 ? (
        <Empty
          text="لم تنشر أي مشروع بعد"
          cta={
            <Link href="/me/requests/new" className="btn btn-primary">
              انشر مشروعاً واطلب عروض أسعار
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Reveal index={i % 6}>
                <div className="card flex h-full flex-col p-6">
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-2 flex-1 text-[15px] font-bold leading-relaxed">
                      {r.serviceDetails || "بدون وصف"}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                        r.status === "rejected"
                          ? "bg-red-50 text-red-800"
                          : r.status === "pending"
                            ? "bg-amber-50 text-amber-800"
                            : r.isOpen
                              ? "bg-accent-soft text-accent"
                              : "bg-black/5 text-ink-faint"
                      }`}
                    >
                      {STATUS_LABEL[r.status] ?? (r.isOpen ? "مفتوح" : "مغلق")}
                    </span>
                  </div>

                  {/* The review verdict, and only on the owner's own list —
                      a project waiting on an admin or turned down by one is on
                      no board, so there is nobody else to tell. */}
                  {awaitingReview(r.status as AskedServiceStatus) && (
                    <p
                      className={`mt-3 rounded-card p-3 text-[13px] leading-relaxed ${
                        r.status === "rejected"
                          ? "bg-red-50 text-red-900"
                          : "bg-amber-50 text-amber-900"
                      }`}
                    >
                      {r.status === "rejected"
                        ? r.reviewNote
                          ? `سبب الرفض: ${r.reviewNote} — عدّل مشروعك وأعد إرساله.`
                          : "تم رفض المشروع. عدّله وأعد إرساله."
                        : "مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة."}
                    </p>
                  )}

                  {r.isOpen && r.readiness !== "quotable" && (
                    // The owner's own list is the one place the thin buckets
                    // earn their space: this is the person who can fix it, and
                    // the link goes straight to the form that asks.
                    <Link
                      href={`/me/requests/${requestSlugFor(r.date)}/edit?enrich=1`}
                      className="mt-2 inline-block text-sm text-accent underline"
                    >
                      {READINESS_LABEL[r.readiness]} — أكمل التفاصيل لتصلك أسعار
                      بدل «السعر بعد المعاينة»
                    </Link>
                  )}

                  {r.services.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {r.services.map((s) => (
                        <li
                          key={s}
                          className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                        >
                          {s}
                        </li>
                      ))}
                    </ul>
                  )}

                  <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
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

                  <div className="mt-auto flex flex-wrap gap-5 border-t border-line/60 pt-4 text-sm">
                    {/* The customer's own view of the project, where the
                        offers actually are. This used to point at the PUBLIC
                        page, which shows a count and then tells the reader to
                        open the app. */}
                    <Link
                      href={`/me/requests/${encodeURIComponent(r.id)}`}
                      className="link-rule font-semibold text-accent"
                    >
                      العروض ({r.applicationsCount})
                    </Link>
                    <Link
                      href={`/requests/${requestSlugFor(r.id)}`}
                      spinner={false}
                      className="link-rule text-ink-muted"
                    >
                      الصفحة العامة
                    </Link>
                    <Link
                      href={`/me/requests/${encodeURIComponent(r.id)}/plan`}
                      spinner={false}
                      className="link-rule font-semibold text-accent"
                    >
                      خطة الدفعات
                    </Link>
                  </div>

                  {/* Edit, close and delete. The app has had all three on a
                      project card since `asked_services_page.dart` shipped
                      them; the site had none. */}
                  <div className="mt-3 border-t border-line/60 pt-3">
                    <MyRequestActions
                      phone={phone}
                      date={r.date}
                      status={r.status as AskedServiceStatus}
                      applicationsCount={r.applicationsCount}
                    />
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
