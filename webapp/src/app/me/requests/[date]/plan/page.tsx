// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { adminDb } from "@/lib/firebase/admin";
import {
  DATABLE_PENDING,
  DATABLE_UNPAID,
  planFromJson,
  type ProjectPlan,
  type StageStatus,
} from "@/lib/models/projectPlan";
import { planFromView } from "@/lib/data/myPlan";
import { MY_PROJECTS_TITLE } from "@/lib/models/myProject";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { applicationFromQuote } from "@/lib/data/myQuotes";
import { PlanBoard } from "@/components/me/PlanBoard";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { missedProjectOf } from "@/lib/data/missedProject";
import { decodeSegment } from "@/lib/safe";
import { applicationFromJson, type Application } from "@/lib/models/application";
import type { SeedStage } from "@/components/me/PlanBoard";
import { UUID_PATTERN } from "../../../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../../../backend/core/src/me.ts";
import { tradeCatalogue } from "../../../../../../../backend/core/src/places.ts";
import { myRequestById } from "../../../../../../../backend/core/src/request-write.ts";
import { approvedQuote } from "../../../../../../../backend/core/src/application-read.ts";
import { planFor } from "../../../../../../../backend/core/src/plan.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ date: string }> };

/** A project's id as the API takes one (core's UUID_PATTERN, which E1 and D10 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

type Seed = {
  stages: SeedStage[];
  trade: string;
  total: number;
  contractorPhone: string;
  contractorName: string;
};

/** The plan to draw, from whichever sign-in this build runs; null for nobody signed in, "none" for no such project of
 *  the visitor's. */
type Found = null | "none" | {
  phone: string;
  plan: ProjectPlan | null;
  seed: Seed | null;
  editable: boolean;
  /** G6 (0381): the project was handed over, and the customer may add work after it — on the new backend alone. */
  additions: boolean;
  dueWhile: readonly StageStatus[];
  /** The project's one-line label (the app's `projectLabelOf`), for the rating box's chip: from the project this page already read
   *  (D10, as its owner), so nothing more is read. Empty on Firebase, whose schedule says nothing of reviews. */
  projectLabel: string;
};

/**
 * The first draft opens on the winning offer — only when there is no plan yet, so never on a repeat visit. A staged
 * offer already IS a schedule: the contractor wrote it, the customer compared it against rivals, and accepting it agreed
 * to it. Making them re-enter it would also throw away the per-milestone descriptions, which are the only thing that
 * made the bid comparable in the first place. The trade decides which template a lump-sum offer opens on: seeding a
 * تشطيب job with «الأساسات والقواعد» is how a plan stops being a record of anything.
 */
function seedFrom(won: Application, trade: string): Seed {
  return {
    stages: won.proposedStages.map((st) => ({ id: st.id, title: st.title, amount: st.amount, note: st.note })),
    trade,
    total: won.price,
    // Who won. On Firebase the board stamps this onto the plan it creates — without it the contractor is an observer
    // of their own project — and addresses the «خطة دفعات جديدة» notification to it. On the new backend the quote
    // carries no phone, and the hire is the server's to know.
    contractorPhone: won.contractorPhone,
    contractorName: won.contractorName,
  };
}

/**
 * Scoped to the signed-in user's own project. The plan lives under `users/{customerPhone}/askedServices/{date}/plan/
 * agreement`, and taking the customer phone from the session rather than the URL is what stops this page being "show
 * me anybody's payment schedule". The winning offer is read only when there is no plan yet: one extra read, once per
 * project.
 */
async function firebasePlan(serviceDate: string): Promise<Found> {
  const phone = await currentPhone();
  if (!phone) return null;
  const project = adminDb().collection("users").doc(phone).collection("askedServices").doc(serviceDate);
  const snap = await project.collection("plan").doc("agreement").get();
  const plan = snap.exists ? planFromJson(snap.data() as Record<string, unknown>) : null;
  let seed: Seed | null = null;
  if (!plan) {
    const offers = await project.collection("applications").where("status", "==", "approved").limit(1).get();
    const request = await project.get();
    const won = offers.docs[0];
    if (won) {
      const services = request.data()?.services;
      seed = seedFrom(
        applicationFromJson(won.data() as Record<string, unknown>, won.id),
        Array.isArray(services) && typeof services[0] === "string" ? services[0] : "",
      );
    }
  }
  return { phone, plan, seed, editable: true, additions: false, dueWhile: DATABLE_UNPAID, projectLabel: "" };
}

/**
 * The same on the new backend (W-2p), as the app's API build opens it from the owner's project page: one transaction
 * as the signed-in visitor — readMe, core's myRequestById (D10: the project as its owner, so this page stays the
 * customer's own; a project that is not the visitor's reads as none), and core's planFor (E1, what the API's GET
 * /requests/:id/plan answers), read as the app reads it (planFromView). With no plan yet, the winning quote from core's
 * approvedQuote (the accepted one of D11's quotes, wherever it sits in D11's pages) and the trades' names seed the first draft, as the app's plan card hands its page the accepted
 * quote's stages, price and first trade. A plan is drafted only while the project is in progress (the app's
 * `editsFinished` false: E2 refuses every draft otherwise), and a milestone's due date set only before it starts (E2's
 * `stage_started_frozen` otherwise).
 */
async function apiPlan(id: string): Promise<Found> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    const mine = AN_ID.test(id) ? await myRequestById(tx, id) : null;
    if (!me || !mine) return { me, mine: null };
    const view = await planFor(tx, id);
    if (view) return { me, mine, view, won: null, trade: "" };
    // The accepted quote wherever it sits: D11 pages (D11-PAGE), and one accepted past the fiftieth is not on page one.
    const won = await approvedQuote(tx, id);
    if (!won) return { me, mine, view: null, won: null, trade: "" };
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    return { me, mine, view: null, won, trade: mine.tradeIds.map((t) => labels.get(t)).find((l) => !!l) ?? "" };
  });
  if (!found?.value.me) return null;
  const v = found.value;
  if (!v.mine || !("view" in v)) return "none";
  return {
    phone: v.me.phone ?? "",
    plan: v.view ? planFromView(v.view) : null,
    seed: v.won ? seedFrom(applicationFromQuote(v.won), v.trade) : null,
    editable: v.mine.status === "inProgress",
    // G6 (0381): a completed project takes work after the handover — new milestones after the handed-over ones, which
    // E2 keeps as they were (`handover_kept`) — and, with no schedule yet, opens one of additions alone.
    additions: v.mine.status === "completed",
    dueWhile: DATABLE_PENDING,
    projectLabel: projectLabelOf(v.mine.details),
  };
}

export default async function PlanPage({ params }: Params) {
  const serviceDate = decodeSegment((await params).date);
  const onNewBackend = signInFrom(process.env) === "api";
  const found = onNewBackend ? await apiPlan(serviceDate) : await firebasePlan(serviceDate);
  if (!found) {
    redirect(`/login?next=${encodeURIComponent(`/me/requests/${encodeURIComponent(serviceDate)}/plan`)}`);
  }
  if (found === "none") {
    // A MISS only (the review's S1): a replaced project's old id opens the replacement's page, a taken-down project's its read-only page.
    const missed = onNewBackend ? await missedProjectOf(serviceDate) : null;
    if (missed && "replacedBy" in missed) redirect(`/me/requests/${encodeURIComponent(missed.replacedBy)}`);
    if (missed) redirect(`/me/requests/${encodeURIComponent(serviceDate)}`);
    notFound();
  }
  const { phone, plan, seed, editable, additions, dueWhile, projectLabel } = found;

  return (
    <MeShell title="خطة الدفعات">
      {/* The schedule read again, quietly, when the page is shown again (the app's _ProjectPlanView is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      {/* Back to the list as a quiet pill, its arrow pointing the way back (right, in Arabic). */}
      <p className="-mt-1 mb-4">
        {/* Back to the list by the title the list wears (the app's cab3fd12a), as the project page's link says it. */}
        <Link href="/me/requests" className="btn btn-quiet gap-1.5 px-3.5 py-1.5 text-sm before:text-accent before:transition-[translate] before:duration-[var(--duration-fast)] before:content-['→'] hover:before:translate-x-0.5">
          {MY_PROJECTS_TITLE}
        </Link>
      </p>
      <PlanBoard
        customerPhone={phone}
        serviceDate={serviceDate}
        initial={plan}
        viewer={phone}
        seed={seed}
        editable={editable}
        additions={additions}
        dueWhile={dueWhile}
        projectLabel={projectLabel}
      />
    </MeShell>
  );
}
