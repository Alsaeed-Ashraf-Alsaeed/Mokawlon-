// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect, notFound } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { myRequest, requestOffers } from "@/lib/data/me";
import { MeShell } from "@/components/me/MeShell";
import { OffersList } from "@/components/me/OffersList";
import { decodeSegment } from "@/lib/safe";
import { requestSlugFor } from "@/lib/models/askedService";

export const dynamic = "force-dynamic";

/**
 * One of my projects, and the offers on it.
 *
 * This is the page "عرض التفاصيل والعروض" on `/me/requests` used to point at.
 * It pointed at the PUBLIC project page instead, which shows the offer *count*
 * and then tells the reader to open the app — so the one link promising a
 * customer their offers was the one link that could not show them.
 *
 * Everything is scoped to the phone on the session cookie, never to a value
 * from the URL: `myRequest` and `requestOffers` are both addressed by
 * `users/{me}/askedServices/{date}`, so editing the URL reaches nothing but
 * your own projects.
 */
type Params = { params: Promise<{ date: string }> };

const STATUS_LABEL: Record<string, string> = {
  open: "مفتوح للعروض",
  inProgress: "قيد التنفيذ",
  completed: "مكتمل",
  closed: "مغلق",
  cancelled: "ملغي",
};

export default async function MyRequestPage({ params }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const phone = await currentPhone();
  if (!phone) {
    redirect(
      `/login?next=${encodeURIComponent(`/me/requests/${encodeURIComponent(serviceDate)}`)}`,
    );
  }

  const [request, offers] = await Promise.all([
    myRequest(phone, serviceDate),
    requestOffers(phone, serviceDate),
  ]);
  if (!request) notFound();

  return (
    <MeShell
      title="عروض المشروع"
      lede={request.serviceDetails || undefined}
      action={
        <Link
          href={`/me/requests/${encodeURIComponent(serviceDate)}/plan`}
          className="btn btn-primary px-5 py-2.5 text-sm"
        >
          خطة الدفعات
        </Link>
      }
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-muted">
        <Link href="/me/requests" className="text-accent">
          ← طلباتي
        </Link>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            request.isOpen ? "bg-accent-soft text-accent" : "bg-black/5 text-ink-faint"
          }`}
        >
          {STATUS_LABEL[request.status] ?? (request.isOpen ? "مفتوح" : "مغلق")}
        </span>
        {request.location && <span>{request.location}</span>}
        <span className="tabular-nums">{request.views} مشاهدة</span>
        <Link
          href={`/requests/${requestSlugFor(request.id)}`}
          spinner={false}
          className="link-rule text-accent"
        >
          الصفحة العامة
        </Link>
      </div>

      <h2 className="mt-9 text-h3 font-bold">
        العروض{" "}
        <span className="tabular-nums text-ink-faint">({offers.length})</span>
      </h2>

      <div className="mt-5">
        <OffersList
          offers={offers}
          customerPhone={phone}
          serviceDate={serviceDate}
          requestIsOpen={request.isOpen}
        />
      </div>
    </MeShell>
  );
}
