// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useState } from "react";
import { STAR_PATH } from "@/components/Stars";
import { MorphButton } from "@/components/ui/MorphButton";
import { allPaid, isPlanComplete, MAX_RATING_BODY, owesRating, type PlanRole, type ProjectPlan } from "@/lib/models/projectPlan";
import { TILE_WORDS } from "@/lib/models/ratings";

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

/** The card's mark settles in after the card: a small pop (the plan board's MARK_ENTER), at once under reduced motion. */
const MARK_ENTER = "transition-[opacity,scale] delay-[var(--duration-fast)] duration-[var(--duration-deliberate)] ease-[var(--ease-pop)] starting:scale-50 starting:opacity-0 motion-reduce:delay-0";

/** The app's verified_outlined beside «اكتمل المشروع» (the plan board's own path): the rosette, its check drawing itself in. */
function VerifiedMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
      className="size-[18px] shrink-0">
      <path d="M12 3l2.4 1.8 3-.2.9 2.9 2.4 1.8-1 2.7 1 2.7-2.4 1.8-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.4-1.8 1-2.7-1-2.7 2.4-1.8.9-2.9 3 .2z" />
      <g className="check-draw"><path d="M8.8 12.2l2.2 2.2 4.2-4.2" /></g>
    </svg>
  );
}

/**
 * Shown once the job is over (the app's PlanCompletionCard): «اكتمل المشروع» behind the app's verified mark, and — to a party
 * who has not rated the other yet — the rating. Five stars CHOOSE a score, which can be changed; what the reader writes is
 * optional; nothing is filed until «أرسل التقييم» (F4), whose door tells the other party. A rating cannot be changed once sent,
 * and the card says so above the button. Asked once: after it, the card thanks them instead of asking again.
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
    <section className="card flex flex-col gap-2 border-accent/15 bg-tint p-4 sm:p-5" aria-label={PLAN_COMPLETE_TITLE}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full bg-surface text-accent shadow-[var(--shadow-ring)] ${MARK_ENTER}`}>
          <VerifiedMark />
        </span>
        <h2 className="font-extrabold text-ink">{PLAN_COMPLETE_TITLE}</h2>
      </div>
      <p className="text-sm leading-relaxed text-ink-muted">{completionLine(role, plan)}</p>
      {owesRating(role, plan) && <RatingForm role={role} busy={busy} onRate={onRate} />}
    </section>
  );
}

/** A star: 44px to a finger, it lifts under the pointer and gives under a press (A's «قيّم العميل» box's stars). */
const STAR_BUTTON = "grid size-11 place-items-center rounded-full text-accent transition-[transform,scale,background-color] duration-fast hover:scale-110 hover:bg-surface active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-60";
/** A star filling pops in from half its size on the site's pop curve (its glyph is drawn anew as it fills). */
const STAR_FILLS = "transition-[scale] duration-[var(--duration-medium)] ease-[var(--ease-pop)] starting:scale-50";
/** The score's word rises in each time it changes. */
const WORD_ENTER = "transition-[opacity,translate] duration-[var(--duration-medium)] ease-[var(--ease-enter)] starting:translate-y-1 starting:opacity-0";

/** The stars, the comment, and the button that files them (the plan's card, and the chat's «قيّم العميل» box, RateInChat). */
export function RatingForm({ role, busy, onRate }: { role: PlanRole; busy: boolean; onRate: (stars: number, body: string) => void }) {
  const [stars, setStars] = useState(0);
  const [body, setBody] = useState("");
  const id = useId();
  return (
    <form
      className="mt-1 flex flex-col gap-3"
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
            className={STAR_BUTTON}
          >
            <svg key={star <= stars ? "on" : "off"} width={28} height={28} viewBox="0 0 24 24" fill={star <= stars ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} aria-hidden="true"
              className={star <= stars ? STAR_FILLS : undefined}>
              <path d={STAR_PATH} strokeLinejoin="round" />
            </svg>
          </button>
        ))}
      </div>
      {stars > 0 && <p key={stars} className={`text-center text-sm font-bold text-accent ${WORD_ENTER}`}>{scoreWord(stars)}</p>}
      <label htmlFor={`${id}-body`} className="text-sm font-semibold text-ink-muted">{RATING_BODY_LABEL}</label>
      <textarea
        id={`${id}-body`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={MAX_RATING_BODY}
        disabled={busy}
        placeholder={role === "contractor" ? RATING_HINT_FOR_CONTRACTOR : RATING_HINT_FOR_CUSTOMER}
        className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-3 leading-relaxed outline-none transition-[border-color,box-shadow] duration-fast placeholder:text-ink-faint hover:border-accent/50 focus:border-accent focus:shadow-[0_0_0_3px_rgba(48,101,67,0.14)] disabled:opacity-70"
      />
      <span className="self-end text-xs tabular-nums text-ink-faint">{body.length} / {MAX_RATING_BODY}</span>
      <p className="text-xs leading-relaxed text-ink-muted">{RATING_FINAL}</p>
      {/* The app's full-width 44px button, its words giving way to the app's spinner while the rating is sent (V's MorphButton:
          the same width throughout, a second press sends nothing). Nothing to send before a star. A sent rating turns the card
          to its thanks, so the button has no ✓ of its own. */}
      <MorphButton
        type="submit"
        state={busy ? "busy" : "idle"}
        busyLabel={TILE_WORDS.sending}
        doneLabel=""
        disabled={stars < 1}
        className="min-h-11 w-full text-sm disabled:opacity-60"
      >
        {RATING_SEND}
      </MorphButton>
    </form>
  );
}
