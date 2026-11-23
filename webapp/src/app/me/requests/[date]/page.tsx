// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect, notFound } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { signInFrom } from "@/lib/auth/signInMode";
import { readMyProject, replacedProjectOf } from "@/lib/data/myProjectOffers";
import { MeShell } from "@/components/me/MeShell";
import { CompleteProject } from "@/components/me/CompleteProject";
import { CancelProject } from "@/components/me/CancelProject";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { ProjectGallery } from "@/components/project/ProjectGallery";
import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import {
  DescriptionCard, HeroWords, PageBand, PublisherBlock, ReferenceStrip, SpecsCard,
} from "@/components/project/ProjectSections";
import { OFFERS_PAGE, projectHasHire } from "@/lib/models/projectOffers";
import {
  PROJECT_PAGE, heroPhotos, offersMeta, placeLine, priceSentence, publicHeading, scopeLabelOf, startOf,
} from "@/lib/models/projectPage";
import { MY_PROJECTS_TITLE, ownerMayEdit, workUnderWay } from "@/lib/models/myProject";
import { TakenDownPill } from "@/components/project/TakenDownPill";
import { briefOf } from "@/lib/models/requestDetail";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { projectEndedOf, reviewOnCard } from "@/lib/models/hireClose";
import { arabicRelativeTime } from "@/lib/models/time";
import { projectOwnerHref } from "@/lib/models/publicProfile";
import { decodeSegment, safeImageUrl } from "@/lib/safe";

export const dynamic = "force-dynamic";

/**
 * One of my projects (the app's FullAskedServicePage, the owner's view), in design F (the owner, 16 Nov 2026,
 * first-hand: «F», of six rendered designs): the project's photos at the top, crossfading, with its status, its place and
 * its price written on them; «مشروعك»; the publisher right under them; the door to the offers; «وصف المشروع», then
 * «مواصفات المشروع»; the reference photos. The hire's own cards, its
 * completion and its cancel, sit right under the status and «مشروعك», above the publisher and every specification (the owner,
 * 22 Nov 2026, «4-fix it»; the app's f6239dfca: they were the page's last block). «عدّل وأعد الإرسال» and «حذف» at the
 * top, as the app's round buttons are. «عدّل وأعد الإرسال» only on a project a moderator refused or took down, and never once an
 * offer is accepted (0511 and E-a, `ownerMayEdit`): D4 answers `edit_locked` or `edit_hired` otherwise; the «أضف صور الموقع» card
 * is gone (nobody edits a posted project: the photographs are asked for in the post form); and no «حذف» while the work is under way (`workUnderWay`): the server refuses a hired project's
 * delete (`request_hired`), and the hire's card offers «إلغاء المشروع».
 *
 * Its offers are on a page of their own (the owner, 17 Nov 2026, first-hand: «make a new page for the offers … instead of
 * them being in the bottom of the project details page»): «عرض كل العروض على هذا المشروع» opens `/me/requests/[date]/offers`,
 * and once somebody is hired «العرض المقبول» opens `/me/requests/[date]/accepted` — past review only, as the app draws the
 * door. No «خطة الدفعات»: the project's milestones replace the plan, agreed in its chat (the owner, 18 Nov 2026; 55877fb5).
 *
 * Everything is scoped to the visitor, never to a value from the URL (`readMyProject`). Read cost: one transaction —
 * readMe, myRequestById, approvedQuote, the place and trade catalogues; no quote list; and while the work is under way with a
 * chat for its hire, that chat's page (core's threadMilestones: four statements), for «إنجاز المشروع» (A-a). Read again when
 * the tab comes back.
 */
type Params = { params: Promise<{ date: string }> };

// A project awaiting review and one turned down reach this page on the new backend, whose list links every state: in the
// list's words, never «مغلق» (the W-2o review's N1). The app's `statusLabel` (AskedServiceStatus.label, «ملغي» once
// cancelled), the words its badge writes on the photo and «مشاريعي» writes on the card.
const STATUS_LABEL: Record<string, string> = {
  pending: "قيد المراجعة",
  rejected: "مرفوض",
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  completed: "مكتمل",
  closed: "مغلق",
  cancelled: "ملغي",
};

/** A text link's reach for a finger: 12px above and below its words, drawn by nothing (`link-rule` keeps its ::after). */
const FINGER = "relative transition-opacity duration-fast hover:opacity-80 before:absolute before:inset-x-0 before:-inset-y-3 before:content-['']";

export default async function MyRequestPage({ params }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const base = `/me/requests/${encodeURIComponent(serviceDate)}`;
  const onNewBackend = signInFrom(process.env) === "api";
  const found = await readMyProject(serviceDate, "project", { onNewBackend });
  if (!found) {
    redirect(`/login?next=${encodeURIComponent(base)}`);
  }
  // The old address of a project its customer replaced (0511): the replacement's own page, as the app's read follows `replacedBy`.
  if (found === "none" && onNewBackend) {
    const to = await replacedProjectOf(serviceDate);
    if (to) redirect(`/me/requests/${encodeURIComponent(to)}`);
  }
  if (found === "none" || found === "again") notFound();
  const { phone, request, approved, mine } = found;
  // A project a report's takedown hid and that still stands (0384): READ-ONLY, with «عدّل وأعد الإرسال» alone (0511, the review's L3; the app's
  // full_asked_service_page.dart: `s.takenDown` guards). It draws its takedown line in place of the hire's card, and has no offers door, no
  // hire's card, no cancel, no «حذف» and no public page; the page reads it (`myRequestOrTakedownById`) so its owner can open it from a
  // notice, and its content, its publisher block and its status are drawn as they were.
  const takenDown = request.takenDown === true;
  const ended = projectEndedOf(request);
  const hired = projectHasHire({ status: request.status, cancelled: request.cancelled ?? false });
  // The app's `_isOwner && !s.status.awaitingReview`: a project an admin still holds, or turned down, has no offers.
  const awaitingReview = request.status === "pending" || request.status === "rejected";
  // 0511 (the owner, 23 Nov 2026): the edit is a refused or taken-down project's alone, and E-a (19 Nov): never once an offer is
  // accepted. The one door to the form asks it, as the app's `ownerMayEdit` does: «عدّل وأعد الإرسال» at the top.
  const mayEdit = ownerMayEdit(request.status, request.cancelled ?? false, takenDown);
  // The work is under way: no «حذف» at the top (the server refuses it, `request_hired`), «إلغاء المشروع» on the hire's card.
  const underWay = workUnderWay(request.status);
  const status = STATUS_LABEL[request.cancelled ? "cancelled" : request.status] ?? (request.isOpen ? "مفتوح" : "مغلق");

  const brief = mine ? briefOf(mine.projectTypeKey, mine.contractScope, mine.specs) : null;
  // The app's `projectCardTitle`: the project type's own name, else the trades, else «طلب مشروع».
  const title = brief?.typeLabel ?? (request.services.length > 0 ? request.services.join(" · ") : "طلب مشروع");
  const top = heroPhotos(
    (mine?.sitePhotos ?? []).map((p) => p.url),
    (mine?.inspirationPhotos ?? []).map((p) => p.url),
  );
  const posted = Number.isNaN(Date.parse(request.date)) ? null : arabicRelativeTime(new Date(request.date));

  return (
    <MeShell title={title}>
      <ReadsAgainWhenShown />
      {/* The way back and the public page. The status, the place and the views are design F's own, on the photo and
          under the publisher, so this row does not say them a second time. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        {/* Back to the list, by the title the list wears; «→» is back in a right-to-left page. */}
        {/* Both answer a 44px finger (a clear ::before above and below), the row as tall as its words. */}
        <Link href="/me/requests" className={`text-accent ${FINGER}`}>
          → {MY_PROJECTS_TITLE}
        </Link>
        {/* By its canonical address, and only where the public page shows the project (the row's publicPath): by an id
            the new backend's page answers a redirect, and a prefetched redirect looped (the W-2n review's F1). */}
        {request.publicPath && (
          <Link
            href={request.publicPath}
            spinner={false}
            className={`link-rule text-accent ${FINGER}`}
          >
            الصفحة العامة
          </Link>
        )}
      </div>

      <div className="mt-6 space-y-4">
        <div className="relative">
          <ProjectGallery photos={top.photos.map((u) => safeImageUrl(u))} alt={title}>
            <HeroWords
              urgent={request.isUrgent && request.isOpen}
              status={<span className="rounded-full bg-white/90 px-2.5 py-1 text-accent-strong">{status}</span>}
              reference={top.reference}
              place={placeLine(scopeLabelOf(mine?.contractScope), request.location || "مدينة غير محددة", found.district)}
              price={priceSentence(mine?.budgetMin, mine?.budgetMax)}
              onPhoto={top.photos.length > 0}
            />
          </ProjectGallery>
          {/* No «حذف» while the work is under way (the server refuses a hired project's delete; the hire's card below offers
              «إلغاء المشروع»): a project in progress has no edit either, so its bar draws nothing. */}
          <div className="absolute end-3 top-3 sm:end-4 sm:top-4">
            <ProjectOwnerActions phone={phone} projectId={serviceDate} editHref={mayEdit ? `${base}/edit` : null} deletable={!underWay && !takenDown} takenDown={takenDown} />
          </div>
        </div>

        {/* «تم إلغاء هذا المشروع» for the project's parties (owner, 10 Nov), then «مشروعك», to its publisher. */}
        {request.cancelled && <PageBand tone="cancelled">{PROJECT_PAGE.cancelledBanner}</PageBand>}
        <PageBand tone="own">{PROJECT_PAGE.ownBanner}</PageBand>

        {/* The takedown line, where the hire's card would be (`if (_isOwner && s.takenDown) … TakenDownPill()`): the one thing the page says of a
            project a report hid, with «عدّل وأعد الإرسال» at the top. */}
        {takenDown && <TakenDownPill />}

        {/* The hire's card, right under the status and «مشروعك», above the publisher and every specification (the app's
            `if (_isOwner) section`, f6239dfca; the owner, 22 Nov 2026, «4-fix it»: it was the page's last block, six screens down).
            Its own top margin is the column's gap here, and a page with no card draws no gap (`empty:hidden`). */}
        <div className="empty:hidden [&>*]:mt-0!">
          {/* The exit from `inProgress`, which the site did not have. Accepting an
              offer writes `inProgress`, and until then nothing in `webapp/src`
              ever wrote `completed` — so a project hired through the browser stayed
              «قيد التنفيذ» permanently and never reached the contractor's completed
              work. Shown only in that state, and only to the customer whose subtree
              this is. Firebase's card, as it was; the new backend's is the app's below. */}
          {!onNewBackend && !takenDown && request.status === "inProgress" && (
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
          {/* «إنجاز المشروع» (A-a; the app's 231f6dbcf `_completionCard`, drawn for the hire): where the hire's close stands, from its
              chat's page, read with the project. «تم إنجاز المشروع» asks the contractor to close; the project is finished alone
              only once they can no longer answer. The contractor's account is handed on only while the hire has no chat, for J2
              to open it (the app's `_chatParty`). «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16), the customer's other exit
              from `inProgress` and the way to a delete (a hired project's is refused until it is cancelled), stays beside each
              state, inside the card as the app's is. The new backend's doors alone. Its first warning names the hired
              contractor, as the app's `confirmCancelProject(contractorName: approved.contractorName)` does — from the accepted
              quote this page already reads («المقاول» for one that names nobody); with no accepted quote there is no card, as
              the app draws none, and the cancel stands alone. Once the hire has ended (done, or cancelled) the card stays, as the
              app's does, saying how and with whom, with «قيّم المقاول» while the review may be written; no step, no cancel. */}
          {onNewBackend && !takenDown && (request.status === "inProgress" || (ended && approved)) && (approved ? (
            <CompleteProject
              customerPhone={phone}
              customerName={approved.customerName ?? ""}
              serviceDate={serviceDate}
              serviceDetails={request.serviceDetails}
              contractorPhone={approved.contractorPhone ?? ""}
              hire={{
                contractorName: approved.contractorName,
                contractorId: ended || found.hire?.chatId ? null : approved.contractorId || null,
                chatId: found.hire?.chatId ?? null,
                page: found.hire?.page ?? null,
                projectSummary: projectLabelOf(request.serviceDetails),
                ended,
                review: reviewOnCard(found.review, approved.contractorId ?? ""),
              }}
            >
              {!ended && <CancelProject projectId={serviceDate} contractorName={approved.contractorName} />}
            </CompleteProject>
          ) : (
            <CancelProject projectId={serviceDate} contractorName="" />
          ))}
        </div>

        <PublisherBlock
          // The app's `heading` on the owner's own row, which names no customer: the job itself.
          heading={publicHeading(request.services)}
          picture={found.picture || null}
          offers={offersMeta(request.applicationsCount, request.isOpen)}
          views={request.views ?? 0}
          start={startOf(mine?.specs)}
          posted={posted}
          // Their public profile through the project, as the app's block opens it on a row the API answered — none for a project a report's takedown
          // hid, whose public side is gone (the block is drawn as the app draws it, with no link).
          href={onNewBackend && !takenDown ? projectOwnerHref(serviceDate) : null}
        />

        {/* The door to the offers, where «تم العثور على مقاول» was; «العرض المقبول» once somebody is hired. */}
        {!awaitingReview && !takenDown && (
          <Link
            href={`${base}/${hired ? "accepted" : "offers"}`}
            data-offers-door={hired ? "accepted" : "offers"}
            className="btn btn-primary w-full justify-center gap-2 py-3.5 text-base shadow-lift transition-transform duration-fast after:transition-transform after:duration-fast after:content-['←'] hover:-translate-y-0.5 hover:after:-translate-x-1 active:scale-[0.99]"
          >
            {hired ? OFFERS_PAGE.acceptedButton : OFFERS_PAGE.allOffersButton}
          </Link>
        )}

        <DescriptionCard details={request.serviceDetails} trades={request.services} />
        <SpecsCard brief={brief} />
        <ReferenceStrip photos={(mine?.inspirationPhotos ?? []).map((p) => p.url)} />
      </div>
    </MeShell>
  );
}
