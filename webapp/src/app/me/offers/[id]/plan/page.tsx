// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { DATABLE_PENDING, owesRating, type ProjectPlan } from "@/lib/models/projectPlan";
import { planFromView } from "@/lib/data/myPlan";
import { PlanBoard } from "@/components/me/PlanBoard";
import { ratingNamesOf } from "@/components/me/myQuote/myQuotePage";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { decodeSegment } from "@/lib/safe";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { myQuote } from "../../../../../../../backend/core/src/application-write.ts";
import { planFor } from "../../../../../../../backend/core/src/plan.ts";
import { requestById } from "../../../../../../../backend/core/src/request-detail.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** A project's id as the API takes one (core's UUID_PATTERN, which D12 and E1 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** What the rating box names, as the offers page names it (`ratingNamesOf`): empty where the project was not read, and the box then says «قيّم العميل» with no chip. */
type Names = { customerName: string; projectSummary: string };
const NO_NAMES: Names = { customerName: "", projectSummary: "" };

/** The schedule to draw; null for nobody signed in, "none" for a project the visitor was not hired on. */
type Found = null | "none" | { phone: string; plan: ProjectPlan | null; names: Names };

/**
 * The hired contractor's view of a project's payment schedule (SITE-CONTRACTOR-PLAN), as the app opens it from the
 * project page once the contractor's quote is approved (applications_section.dart's PlanEntryCard, `viewerSide:
 * 'contractor'`): one transaction as the signed-in visitor — readMe, core's myQuote (D12: the visitor's own quote on
 * the project, what the API's GET /requests/:id/applications/me answers) and, only when it is the approved one, core's
 * planFor (E1, which answers either party), read as the app reads it (planFromView). A project the visitor has no
 * approved quote on reads as none — one answer for no project, no quote and a quote not chosen — and so does a schedule
 * E1 answers with the visitor on the other side. The contractor drafts nothing (E2 is the customer's): the board draws
 * the contractor's half — «أوافق على الخطة» (E3), «بدء التنفيذ» and «تم إنجاز المرحلة» (E4), and the answer to the
 * customer's ask to delete an agreed schedule (E7).
 *
 * THE NEW BACKEND ALONE: a Firebase build has no contractor's address for a schedule (it lives under the customer's
 * account), and its board was only ever reached from the customer's page.
 *
 * A submission carries what the app's two dialogs ask for — «ماذا أنجزت؟», then «صور الإنجاز» — its note, and its
 * photographs as checked `stage_evidence` uploads (`uploads`), attached by E5 before the move; never Firebase's inline
 * picker (`evidence` false), which sends addresses E5 does not take.
 *
 * THE COMPLETION CARD'S RATING is the board's (PlanCompletionCard, the chat's one rating box), and its box names the customer and the project, as
 * every project rating box does (the owner, 24 Nov 2026): «قيّم <the customer's first name>» and the project's line as its chip. None of the three
 * reads above carries them (readMe is the contractor's own account, myQuote their own quote, planFor's view names the contractor and the
 * stages), so a FOURTH read is made in the same transaction, and only when the box can open: the schedule is finished and the contractor
 * still owes its rating (`owesRating`, the card's own test). It is D2's requestById, the very read the contractor's offer page makes for its
 * project card (readMyQuotePage), and both pages take the two names from it with one function (`ratingNamesOf`), so they say the same words.
 * D2 answers for a finished project (`request_shown` holds completed projects, and the backend's own test reads one as `completed`); it
 * answers nothing for a project whose customer has since been deleted or suspended, and the box then says «قيّم العميل» with no chip, as it
 * does where a page was opened with neither. One statement, by the project's key, once per draw of a finished schedule that is owed a rating;
 * a schedule in progress, one already rated and one not yet drawn read nothing more than before.
 */
async function contractorPlan(id: string): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    if (!me) return { me, hired: false, view: null, names: NO_NAMES };
    const quote = AN_ID.test(id) ? await myQuote(tx, id) : null;
    if (!quote || quote.status !== "approved") return { me, hired: false, view: null, names: NO_NAMES };
    const view = await planFor(tx, id);
    // The rating box's names, read only when the box can open (the card's own test: a finished schedule whose rating this side still owes).
    const plan = view && view.myRole === "contractor" ? planFromView(view) : null;
    const project = plan && owesRating("contractor", plan) ? await requestById(tx, id) : null;
    return { me, hired: true, view, names: project ? ratingNamesOf(project) : NO_NAMES };
  });
  if (!found?.value.me) return null;
  const v = found.value;
  if (!v.hired || (v.view && v.view.myRole !== "contractor")) return "none";
  return { phone: v.me.phone ?? "", plan: v.view ? planFromView(v.view) : null, names: v.names };
}

export default async function ContractorPlanPage({ params }: Params) {
  const id = decodeSegment((await params).id);
  if (signInFrom(process.env) !== "api") notFound();
  const found = await contractorPlan(id);
  if (!found) redirect(`/login?next=${encodeURIComponent(`/me/offers/${encodeURIComponent(id)}/plan`)}`);
  if (found === "none") notFound();

  return (
    <MeShell title="خطة الدفعات">
      {/* The schedule read again, quietly, when the page is shown again (the app's _ProjectPlanView is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      {/* Back to the list as a quiet pill, its arrow pointing the way back (right, in Arabic). */}
      <p className="-mt-1 mb-4">
        <Link href="/me/offers" className="btn btn-quiet gap-1.5 px-3.5 py-1.5 text-sm before:text-accent before:transition-[translate] before:duration-[var(--duration-fast)] before:content-['→'] hover:before:translate-x-0.5">
          عروضي
        </Link>
      </p>
      <PlanBoard
        customerPhone=""
        serviceDate={id}
        initial={found.plan}
        viewer={found.phone}
        seed={null}
        editable={false}
        additions={false}
        dueWhile={DATABLE_PENDING}
        side="contractor"
        evidence={false}
        uploads
        customerName={found.names.customerName}
        projectLabel={found.names.projectSummary}
      />
    </MeShell>
  );
}
