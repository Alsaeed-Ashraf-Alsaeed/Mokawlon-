// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect, notFound } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { signInFrom } from "@/lib/auth/signInMode";
import { readMyProject } from "@/lib/data/myProjectOffers";
import { MeShell } from "@/components/me/MeShell";
import { CompleteProject } from "@/components/me/CompleteProject";
import { CancelProject } from "@/components/me/CancelProject";
import { OFFERS_PAGE, projectHasHire } from "@/lib/models/projectOffers";
import { decodeSegment } from "@/lib/safe";

export const dynamic = "force-dynamic";

/**
 * One of my projects (the app's FullAskedServicePage, the owner's view).
 *
 * This is the page "عرض التفاصيل والعروض" on `/me/requests` used to point at. Its offers are on a page of their own now
 * (the owner, 17 Nov 2026, first-hand: «make a new page for the offers … instead of them being in the bottom of the
 * project details page»): «عرض كل العروض على هذا المشروع» opens `/me/requests/[date]/offers`, and once somebody is hired
 * «العرض المقبول» opens `/me/requests/[date]/accepted` — past review only, as the app draws the door. The hire's own cards
 * stay here: its completion and its cancel. No «خطة الدفعات»: the project's milestones replace the plan, agreed in its
 * chat (the owner, 18 Nov 2026; the app's 55877fb5).
 *
 * Everything is scoped to the visitor, never to a value from the URL (`readMyProject`). Read cost: one transaction —
 * readMe, myRequestById, approvedQuote, the place and trade catalogues; no quote list.
 */
type Params = { params: Promise<{ date: string }> };

// A project awaiting review and one turned down reach this page on the new backend, whose list links every state: in the
// list's words, never «مغلق» (the W-2o review's N1).
const STATUS_LABEL: Record<string, string> = {
  pending: "قيد المراجعة",
  rejected: "مرفوض",
  open: "مفتوح للعروض",
  inProgress: "قيد التنفيذ",
  completed: "مكتمل",
  closed: "مغلق",
  cancelled: "ملغي",
};

export default async function MyRequestPage({ params }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const base = `/me/requests/${encodeURIComponent(serviceDate)}`;
  const onNewBackend = signInFrom(process.env) === "api";
  const found = await readMyProject(serviceDate, "project", { onNewBackend });
  if (!found) {
    redirect(`/login?next=${encodeURIComponent(base)}`);
  }
  if (found === "none" || found === "again") notFound();
  const { phone, request, approved } = found;
  const hired = projectHasHire({ status: request.status, cancelled: request.cancelled ?? false });
  // The app's `_isOwner && !s.status.awaitingReview`: a project an admin still holds, or turned down, has no offers.
  const awaitingReview = request.status === "pending" || request.status === "rejected";

  return (
    <MeShell title="عروض المشروع" lede={request.serviceDetails || undefined}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-muted">
        <Link href="/me/requests" className="text-accent">
          ← طلباتي
        </Link>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            request.isOpen ? "bg-accent-soft text-accent" : "bg-black/5 text-ink-faint"
          }`}
        >
          {STATUS_LABEL[request.cancelled ? "cancelled" : request.status] ?? (request.isOpen ? "مفتوح" : "مغلق")}
        </span>
        {request.location && <span>{request.location}</span>}
        {request.views !== null && <span className="tabular-nums">{request.views} مشاهدة</span>}
        {/* By its canonical address, and only where the public page shows the project (the row's publicPath): by an id
            the new backend's page answers a redirect, and a prefetched redirect looped (the W-2n review's F1). */}
        {request.publicPath && (
          <Link
            href={request.publicPath}
            spinner={false}
            className="link-rule text-accent"
          >
            الصفحة العامة
          </Link>
        )}
      </div>

      {/* The door to the offers, where «تم العثور على مقاول» was; «العرض المقبول» once somebody is hired. */}
      {!awaitingReview && (
        <Link
          href={`${base}/${hired ? "accepted" : "offers"}`}
          data-offers-door={hired ? "accepted" : "offers"}
          className="btn btn-primary mt-8 w-full justify-center gap-2 py-3.5 text-base"
        >
          {hired ? OFFERS_PAGE.acceptedButton : OFFERS_PAGE.allOffersButton}
        </Link>
      )}

      {/* The exit from `inProgress`, which the site did not have. Accepting an
          offer writes `inProgress`, and until then nothing in `webapp/src`
          ever wrote `completed` — so a project hired through the browser stayed
          «قيد التنفيذ» permanently and never reached the contractor's completed
          work. Shown only in that state, and only to the customer whose subtree
          this is. */}
      {request.status === "inProgress" && (
        <CompleteProject
          customerPhone={phone}
          // Off the winning offer, where it is already denormalised —
          // `RequestRow` is a deliberately narrow projection and does not
          // carry it, and widening that projection to fill in a notification
          // body would cost every row on «طلباتي» the extra bytes.
          customerName={approved?.customerName ?? ""}
          serviceDate={serviceDate}
          serviceDetails={request.serviceDetails}
          contractorPhone={approved?.contractorPhone ?? ""}
        />
      )}
      {/* «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16): the customer's other exit from `inProgress`, and the way
          to a delete — a hired project's is refused until it is cancelled. The new backend's door alone. */}
      {onNewBackend && request.status === "inProgress" && <CancelProject projectId={serviceDate} />}
    </MeShell>
  );
}
