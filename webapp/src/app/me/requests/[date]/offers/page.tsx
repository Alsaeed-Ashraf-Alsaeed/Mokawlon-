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
 * «العروض على هذا المشروع» (the app's ProjectOffersPage, 01541695): every offer on one of the customer's own projects, on a
 * page of its own, in design C — no project card on top; the count and one «ترتيب» at the very top; the offers one after
 * another; «عروض أقدم» for the rest (D11's next page). The project page's «عرض كل العروض على هذا المشروع» opens it, and so
 * does a notice about an offer; `?contractor=<account>` (a conversation's «عرض المقاول») brings that contractor's offer into
 * view and marks it. The hire's own cards (its completion, its cancel) stay on the project page (`drawsHire: false`).
 *
 * Read cost: one transaction — readMe, myRequestById, listQuotes (fifty), approvedQuote. Read again when the tab comes back
 * into view (OffersList), and after the visitor's own action (router.refresh()).
 */
type Params = {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ cursor?: string | string[]; contractor?: string | string[] }>;
};

const one = (v: string | string[] | undefined): string | null => (typeof v === "string" && v !== "" ? v : null);

export default async function ProjectOffersPage({ params, searchParams }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const query = await searchParams;
  const cursor = one(query.cursor);
  const project = `/me/requests/${encodeURIComponent(serviceDate)}`;
  const here = `${project}/offers`;
  const found = await readMyProject(serviceDate, "offers", { onNewBackend: signInFrom(process.env) === "api", cursor });
  if (!found) redirect(`/login?next=${encodeURIComponent(here)}`);
  if (found === "none") {
    // A MISS only (the review's S1): the old id of a project its customer replaced opens the replacement's offers, as the app follows
    // `replacedBy`; a project a report's takedown hid opens its read-only page, which has no offers. Anything else is not found.
    const missed = signInFrom(process.env) === "api" ? await missedProjectOf(serviceDate) : null;
    if (missed && "replacedBy" in missed) redirect(`/me/requests/${encodeURIComponent(missed.replacedBy)}/offers`);
    if (missed) redirect(project);
    notFound();
  }
  if (found === "again") redirect(here);
  const { phone, request, offers, next, total, budget, hasTrades } = found;

  return (
    // No lede: the back link names the project already (the app's page has its title alone, design C).
    <MeShell title={OFFERS_PAGE.title}>
      <Link href={project} className="link-rule text-sm text-accent">
        → {projectLabelOf(request.serviceDetails) || OFFERS_PAGE.title}
      </Link>
      <div className="mt-6">
        {/* Keyed by the page: the list holds its own state, which a client navigation to the next page would keep. */}
        <OffersList
          key={cursor ?? ""}
          offers={offers}
          customerPhone={phone}
          serviceDate={serviceDate}
          requestIsOpen={request.isOpen}
          projectStatus={request.status}
          projectCancelled={request.cancelled ?? false}
          budget={budget}
          hasTrades={hasTrades}
          projectSummary={projectLabelOf(request.serviceDetails)}
          wholeList={cursor === null && next === null}
          total={total}
          focusContractorId={one(query.contractor) ?? ""}
        />
      </div>
      {next && (
        <div className="mt-6 text-center">
          <Link href={`${here}?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            {OFFERS_PAGE.older}
          </Link>
        </div>
      )}
    </MeShell>
  );
}
