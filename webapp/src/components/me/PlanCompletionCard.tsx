// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useState } from "react";
import { STAR_PATH } from "@/components/Stars";
import { allPaid, isPlanComplete, MAX_RATING_BODY, owesRating, type PlanRole, type ProjectPlan } from "@/lib/models/projectPlan";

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

/** The rating itself, chosen before it is sent (the owner, 8 Nov: "fix them all the best way" — a tap no longer files a
 *  permanent rating): the app's composer's words for the comment and the button (review_widgets.dart's
 *  ReviewComposerSheet), its hint for the customer, and the two lines the card adds — the contractor's hint, and what a
 *  sent rating is. */
export const RATING_BODY_LABEL = "اكتب تجربتك (اختياري)";
export const RATING_HINT_FOR_CUSTOMER = "ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟";
export const RATING_HINT_FOR_CONTRACTOR = "كيف كان التواصل والالتزام بالدفعات؟";
export const RATING_FINAL = "يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.";
export const RATING_SEND = "أرسل التقييم";

/** What a whole-star score is called, so the number means something as it is chosen (the app's labelForScore). */
export function scoreWord(stars: number): string {
  if (stars >= 5) return "ممتاز";
  if (stars >= 4) return "جيد جدًا";
  if (stars >= 3) return "جيد";
  if (stars >= 2) return "مقبول";
  if (stars >= 1) return "سيئ";
  return "";
}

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
 * other yet — the rating. Five stars CHOOSE a score, which can be changed; what the reader writes is optional; nothing is
 * filed until «أرسل التقييم» (F4), whose door tells the other party. A rating cannot be changed once sent, and the card
 * says so above the button. Asked once: after it, the card thanks them instead of asking again.
 *
 * The stars ascend in the reading order, as the app's do: the page is right-to-left, so the first star the eye meets —
 * the rightmost — is 1, and choosing it fills it alone.
 *
 * Every milestone paid on a schedule the database has not completed — redrafted below what the contractor agreed, and
 * not yet accepted — gets the sentence that says what completes it, and no rating.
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
  onRate: (stars: number, body: string) => void;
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
      {owesRating(role, plan) && <RatingForm role={role} busy={busy} onRate={onRate} />}
    </section>
  );
}

/** The stars, the comment, and the button that files them; also the contractor's «قيّم العميل» on the project page (RateCustomerCard). */
export function RatingForm({ role, busy, onRate }: { role: PlanRole; busy: boolean; onRate: (stars: number, body: string) => void }) {
  const [stars, setStars] = useState(0);
  const [body, setBody] = useState("");
  const id = useId();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || stars < 1) return;
        onRate(stars, body.trim());
      }}
    >
      <div className="flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            title={`${star}`}
            aria-label={`${star}`}
            aria-pressed={stars === star}
            disabled={busy}
            onClick={() => setStars(star)}
            className="grid size-11 place-items-center rounded-full text-accent transition-colors duration-fast hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            <svg width={28} height={28} viewBox="0 0 24 24" fill={star <= stars ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path d={STAR_PATH} strokeLinejoin="round" />
            </svg>
          </button>
        ))}
      </div>
      {stars > 0 && <p className="text-center text-sm font-bold text-accent">{scoreWord(stars)}</p>}
      <label htmlFor={`${id}-body`} className="text-sm font-semibold text-ink-muted">{RATING_BODY_LABEL}</label>
      <textarea
        id={`${id}-body`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={MAX_RATING_BODY}
        disabled={busy}
        placeholder={role === "contractor" ? RATING_HINT_FOR_CONTRACTOR : RATING_HINT_FOR_CUSTOMER}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
      />
      <span className="text-xs text-ink-faint">{body.length} / {MAX_RATING_BODY}</span>
      <p className="text-xs text-ink-muted">{RATING_FINAL}</p>
      <button type="submit" disabled={busy || stars < 1} className="btn btn-primary self-start px-5 py-2 text-sm disabled:opacity-60">
        {busy ? "..." : RATING_SEND}
      </button>
    </form>
  );
}
