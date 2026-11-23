// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect, notFound } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { signInFrom } from "@/lib/auth/signInMode";
import { readMyProject } from "@/lib/data/myProjectOffers";
import { missedProjectOf } from "@/lib/data/missedProject";
import { MeShell } from "@/components/me/MeShell";
import { OffersList } from "@/components/me/OffersList";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { OFFERS_PAGE } from "@/lib/models/projectOffers";
import { decodeSegment } from "@/lib/safe";

export const dynamic = "force-dynamic";

/**
 * «العرض المقبول» (the app's AcceptedOfferPage, 22b6aef7): the offer the customer accepted on one of their projects, alone
 * — a band with how it stands («مقبول - جارٍ», later «مقبول - مكتمل» or «ملغي»), what to do now and «مراسلة المقاول»; the
 * hired offer's card as the offers page draws it, with no «مراسلة» of its own; and a small link to every offer on the
 * project. The project page's door once somebody is hired.
 *
 * Read cost: one transaction — readMe, myRequestById, approvedQuote (the hired quote alone). Read again when the tab comes
 * back into view (OffersList).
 */
type Params = { params: Promise<{ date: string }> };

export default async function AcceptedOfferPage({ params }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const project = `/me/requests/${encodeURIComponent(serviceDate)}`;
  const here = `${project}/accepted`;
  const found = await readMyProject(serviceDate, "hired", { onNewBackend: signInFrom(process.env) === "api" });
  if (!found) redirect(`/login?next=${encodeURIComponent(here)}`);
  if (found === "none") {
    // A MISS only (the review's S1): a replaced project's old id opens the replacement's page (a new project has no hire), a taken-down
    // project's its read-only page. Anything else is not found.
    const missed = signInFrom(process.env) === "api" ? await missedProjectOf(serviceDate) : null;
    if (missed && "replacedBy" in missed) redirect(`/me/requests/${encodeURIComponent(missed.replacedBy)}`);
    if (missed) redirect(project);
  }
  if (found === "none" || found === "again") notFound();
  const { phone, request, approved, budget } = found;

  return (
    // No lede: the back link names the project already (the app's page has its title alone).
    <MeShell title={OFFERS_PAGE.acceptedButton}>
      <Link href={project} className="link-rule text-sm text-accent">
        → {projectLabelOf(request.serviceDetails) || OFFERS_PAGE.acceptedButton}
      </Link>
      <div className="mt-6">
        <OffersList
          offers={approved ? [approved] : []}
          customerPhone={phone}
          serviceDate={serviceDate}
          requestIsOpen={request.isOpen}
          projectStatus={request.status}
          projectCancelled={request.cancelled ?? false}
          // The hired card's budget verdict, as the app's `_hiredView` draws it on a project with a budget.
          budget={budget}
          projectSummary={projectLabelOf(request.serviceDetails)}
          wholeList={false}
          hiredOnly
        />
      </div>
      <div className="mt-6 text-center">
        <Link href={`${project}/offers`} className="link-rule inline-flex items-center gap-2 text-sm font-semibold text-accent relative before:absolute before:inset-x-0 before:-inset-y-3 before:content-['']">
          {OFFERS_PAGE.allOffersButton}
        </Link>
      </div>
    </MeShell>
  );
}
