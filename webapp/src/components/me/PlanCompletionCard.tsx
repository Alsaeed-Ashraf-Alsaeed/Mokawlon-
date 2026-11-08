// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { STAR_PATH } from "@/components/Stars";
import { allPaid, isPlanComplete, owesRating, type PlanRole, type ProjectPlan } from "@/lib/models/projectPlan";

/** The app's words for a finished schedule (plan_widgets.dart's PlanCompletionCard, project_plan_model.dart's
 *  kPlanPaidAwaitingAcceptance), each held to the Dart in planFlow.test.ts. */
export const PLAN_COMPLETE_TITLE = "اكتمل المشروع";
export const RATE_CONTRACTOR_ASK = "تم سداد كل المراحل. كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.";
export const RATED_CONTRACTOR = "شكرًا، تم تسجيل تقييمك لهذا المقاول.";
export const RATE_CUSTOMER_ASK = "تم سداد كل المراحل. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.";
export const RATED_CUSTOMER = "شكرًا، تم تسجيل تقييمك لهذا العميل.";
/** What the card says to a reader it asks nothing of. */
export const PLAN_COMPLETE_FACT = "تم اعتماد كل المراحل وسدادها.";
export const PLAN_PAID_AWAITING_ACCEPTANCE = "كل الدفعات مسددة، ويكتمل المشروع حين يوافق المقاول على الخطة المعدّلة.";

/** The card's sentence for this reader (the app's `_subtitle`): the ask, or the thanks once their rating is on record. A
 *  schedule that says nothing of reviews (Firebase's) states the fact and asks for nothing. */
export function completionLine(role: PlanRole, plan: Pick<ProjectPlan, "canReview">): string {
  if (plan.canReview === undefined) return PLAN_COMPLETE_FACT;
  if (role === "customer") return plan.canReview ? RATE_CONTRACTOR_ASK : RATED_CONTRACTOR;
  if (role === "contractor") return plan.canReview ? RATE_CUSTOMER_ASK : RATED_CUSTOMER;
  return PLAN_COMPLETE_FACT;
}

/**
 * Shown once the job is over (the app's PlanCompletionCard): «اكتمل المشروع», and — to a party who has not rated the
 * other yet — five stars. One tap files the rating (F4); the door tells the other party. Asked once: after it, the card
 * thanks them instead of asking again.
 *
 * The stars ascend in the reading order, as the app's do: the page is right-to-left, so the first star the eye meets —
 * the rightmost — is 1. A descending row would put 5 where the reader expects 1, and file a permanent one-star rating on
 * a tap meant as the best.
 *
 * Every milestone paid on a schedule the database has not completed — redrafted below what the contractor agreed, and
 * not yet accepted — gets the sentence that says what completes it, and no stars.
 */
export function PlanCompletionCard({
  role,
  plan,
  busy,
  onRate,
}: {
  role: PlanRole;
  plan: ProjectPlan;
  busy: boolean;
  onRate: (stars: number) => void;
}) {
  if (!isPlanComplete(plan)) {
    if (!allPaid(plan)) return null;
    return (
      <div role="status" className="card bg-tint p-4 text-sm leading-relaxed">
        {PLAN_PAID_AWAITING_ACCEPTANCE}
      </div>
    );
  }
  return (
    <section className="card flex flex-col gap-2 bg-tint p-4" aria-label={PLAN_COMPLETE_TITLE}>
      <h2 className="font-bold">{PLAN_COMPLETE_TITLE}</h2>
      <p className="text-sm leading-relaxed text-ink-muted">{completionLine(role, plan)}</p>
      {owesRating(role, plan) &&
        (busy ? (
          <p className="text-center text-sm text-ink-muted">...</p>
        ) : (
          <div className="flex justify-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                title={`${star}`}
                aria-label={`${star}`}
                onClick={() => onRate(star)}
                className="grid size-11 place-items-center rounded-full text-accent transition-colors duration-fast hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                  <path d={STAR_PATH} strokeLinejoin="round" />
                </svg>
              </button>
            ))}
          </div>
        ))}
    </section>
  );
}
