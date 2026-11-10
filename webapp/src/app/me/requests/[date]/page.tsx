// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect, notFound } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myRequest, requestOffers, type RequestRow } from "@/lib/data/me";
import { requestRowFromMine } from "@/lib/data/myRequestDetail";
import { applicationFromQuote } from "@/lib/data/myQuotes";
import type { Application } from "@/lib/models/application";
import { UUID_PATTERN } from "../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../../../backend/core/src/places.ts";
import { myRequestById } from "../../../../../../backend/core/src/request-write.ts";
import { approvedQuote, listQuotes, QUOTES_PAGE } from "../../../../../../backend/core/src/application-read.ts";
import { BadCursorError } from "../../../../../../backend/core/src/cursor.ts";
import { MeShell } from "@/components/me/MeShell";
import { OffersList } from "@/components/me/OffersList";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { CompleteProject } from "@/components/me/CompleteProject";
import { CancelProject } from "@/components/me/CancelProject";
import { decodeSegment } from "@/lib/safe";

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
 * your own projects. On the new backend (W-2o) the segment is the project's id,
 * read as its owner with its quotes (core's myRequestById and listQuotes, D10
 * and D11): a project that is not the visitor's reads as none.
 */
type Params = { params: Promise<{ date: string }>; searchParams: Promise<{ cursor?: string | string[] }> };

/** A project's id as the API takes one (core's UUID_PATTERN, which D10 and D11 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/**
 * The project and a page of its offers, from whichever sign-in this build runs; null for nobody signed in, "none" for no
 * such project of the visitor's, "again" for a cursor that is not D11's or is past quotes since removed. `next` is the
 * cursor for the next page (null after the last, and always on Firebase, which pages none); `approved` the accepted
 * offer wherever it sits in the list; `total` how many the project has, the list's own count, not the page's.
 */
type Found = null | "none" | "again" | {
  phone: string; request: RequestRow; offers: Application[]; next: string | null; approved: Application | null; total: number;
};

async function firebaseProject(serviceDate: string): Promise<Found> {
  const phone = await currentPhone();
  if (!phone) return null;
  const [request, offers] = await Promise.all([myRequest(phone, serviceDate), requestOffers(phone, serviceDate)]);
  return request
    ? { phone, request, offers, next: null, approved: offers.find((o) => o.status === "approved") ?? null, total: offers.length }
    : "none";
}

/**
 * The same on the new backend (W-2o): one transaction as the signed-in visitor — readMe, core's myRequestById (the
 * project as its owner), core's listQuotes (D11: its quotes, newest first, each with its negotiation, fifty a page by
 * D11's own cursor, `?cursor=`: D11-PAGE, rev11's FR14-a), core's approvedQuote (the accepted one, wherever it sits) and,
 * for the card's city, the place catalogue — each quote read as the app's API build reads it for the customer's offers
 * (applicationFromQuote), which keeps out of the page the account ids core's row carries and the API drops. The count
 * is the project's own, `applications_count` (every quote row, as D11 lists them), not the page's.
 */
async function apiProject(id: string, cursor: string | null): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const mine = AN_ID.test(id) ? await myRequestById(tx, id) : null;
    if (!me || !mine) return { me, mine: null };
    let page;
    try {
      page = await listQuotes(tx, id, { cursor, limit: QUOTES_PAGE });
    } catch (error) {
      if (error instanceof BadCursorError) return { me, mine, again: true as const };
      throw error;
    }
    const won = await approvedQuote(tx, id);
    const city = placeNamesOf(await placeCatalogue(tx), { cityId: mine.cityId, districtId: null }).city;
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    return { me, mine, page: page ?? { items: [], nextCursor: null }, won, city, labels };
  });
  if (!found?.value.me) return null;
  const v = found.value;
  if (!v.mine) return "none";
  // A cursor that is not D11's, or one past quotes since removed, starts again from the first page.
  if ("again" in v || (cursor !== null && v.page.items.length === 0)) return "again";
  const phone = v.me.phone ?? "";
  return {
    phone, request: requestRowFromMine(v.mine, v.city, v.labels, phone), offers: v.page.items.map(applicationFromQuote),
    next: v.page.nextCursor, approved: v.won ? applicationFromQuote(v.won) : null, total: v.mine.applicationsCount,
  };
}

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

export default async function MyRequestPage({ params, searchParams }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const onNewBackend = signInFrom(process.env) === "api";
  const found = onNewBackend ? await apiProject(serviceDate, cursor) : await firebaseProject(serviceDate);
  if (!found) {
    redirect(
      `/login?next=${encodeURIComponent(`/me/requests/${encodeURIComponent(serviceDate)}`)}`,
    );
  }
  if (found === "none") notFound();
  if (found === "again") redirect(`/me/requests/${encodeURIComponent(serviceDate)}`);
  const { phone, request, offers, next, approved, total } = found;

  return (
    <MeShell
      title="عروض المشروع"
      lede={request.serviceDetails || undefined}
      action={
        // On the new backend once somebody is hired, as the app draws its plan card on the owner's view («مراحل
        // المشروع والدفعات», applications_section.dart): before that there is no second party to agree with, and E2
        // refuses a draft (`no_hire`). Firebase's site has always offered it.
        onNewBackend && !approved ? undefined : (
          <Link
            href={`/me/requests/${encodeURIComponent(serviceDate)}/plan`}
            className="btn btn-primary px-5 py-2.5 text-sm"
          >
            خطة الدفعات
          </Link>
        )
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

      <h2 className="mt-9 text-h3 font-bold">
        العروض{" "}
        <span className="tabular-nums text-ink-faint">({total})</span>
      </h2>

      <div className="mt-5">
        {/* Keyed by the page: the list holds its own state, which a client navigation to the next page would keep. */}
        <OffersList
          key={cursor ?? ""}
          offers={offers}
          customerPhone={phone}
          serviceDate={serviceDate}
          requestIsOpen={request.isOpen}
          projectStatus={request.status}
          projectSummary={projectLabelOf(request.serviceDetails)}
          wholeList={cursor === null && next === null}
        />
      </div>
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/requests/${encodeURIComponent(serviceDate)}?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            عروض أقدم
          </Link>
        </div>
      )}

      {/* The exit from `inProgress`, which the site did not have. Accepting an
          offer here writes `inProgress`, and until now nothing in `webapp/src`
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
