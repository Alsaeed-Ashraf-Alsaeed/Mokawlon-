// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { DATABLE_PENDING, type ProjectPlan } from "@/lib/models/projectPlan";
import { planFromView } from "@/lib/data/myPlan";
import { PlanBoard } from "@/components/me/PlanBoard";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { decodeSegment } from "@/lib/safe";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { myQuote } from "../../../../../../../backend/core/src/application-write.ts";
import { planFor } from "../../../../../../../backend/core/src/plan.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** A project's id as the API takes one (core's UUID_PATTERN, which D12 and E1 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** The schedule to draw; null for nobody signed in, "none" for a project the visitor was not hired on. */
type Found = null | "none" | { phone: string; plan: ProjectPlan | null };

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
 * THE COMPLETION CARD'S RATING is the board's (PlanCompletionCard, the chat's one rating box). Here it opens with the box's generic head, «قيّم العميل»
 * and no project chip, because the board is handed no customer name and no project label: none of this page's three reads carries them. readMe is
 * the contractor's own account, myQuote their own quote, and planFor's view names the contractor and the stages, never the customer or the project's
 * text. The customer's page names its project from the one project it reads (the label is its details on one line, cut at 80); naming both here is one more read in this
 * transaction, D2's requestById (`posterFirstName` and `details`: any visitor reads them for a project that is not pending or rejected), and waits
 * for the lead (round 18, batch P, item 5).
 */
async function contractorPlan(id: string): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    if (!me) return { me, hired: false, view: null };
    const quote = AN_ID.test(id) ? await myQuote(tx, id) : null;
    if (!quote || quote.status !== "approved") return { me, hired: false, view: null };
    return { me, hired: true, view: await planFor(tx, id) };
  });
  if (!found?.value.me) return null;
  const v = found.value;
  if (!v.hired || (v.view && v.view.myRole !== "contractor")) return "none";
  return { phone: v.me.phone ?? "", plan: v.view ? planFromView(v.view) : null };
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
      />
    </MeShell>
  );
}
