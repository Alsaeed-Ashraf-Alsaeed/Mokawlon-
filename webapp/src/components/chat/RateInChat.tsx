// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE RATING IN THE CHAT (R3; the app's ChatRateCard and the room's `_rate`, milestone_chat_cards.dart and chat_room_page.dart,
 * 55877fb5): once a project's hire has ended, closed in the chat or cancelled, a card at the foot of the conversation asks «كيف كان
 * تعاملك مع …؟» for as long as the hire's page says this person may rate the other side (`RoomRating`, chatAbout.ts, which the room
 * keeps). «قيّم …» opens the box the project's page opens:
 *
 *  - the contractor's of the customer: the box of the project's page («قيّم العميل», RateCustomerCard's CustomerRatingBox: the stars,
 *    the customer's four detailed scores, the words, the note and the «أقر…» confirmation; a tap with no star or no confirmation
 *    says which over the button), sent by the project through F4 with the four (reviews.ts's fileCustomerReview) —
 *    `sendCustomerRating`, which also says whether a refusal may be tried again, in the box (over its button, as the app's
 *    SendsFromBox says it), or is said by the room once the box closes;
 *  - the customer's of the contractor: the review form of the contractor's page (ReviewFormLive: the stars, the detailed scores, the
 *    words), filed by the contractor's account through F1 on THIS project — handed it, so nothing is asked and no job picker is drawn
 *    (the app's `_rate` opens the composer on the chat's project). It tells the room what its send came to, as the app's
 *    RatingBoxOutcome does: filed (`onReviewed`), the thanks; refused by name (`onReviewRefused`), said by the room once the box is
 *    closed; a failure worth another try stays the form's own, with every word kept. And it tells the room when a send starts
 *    (`onReviewSending`), so the card waits for a send still out after the box was closed, as the app's `_rating` waits for
 *    `outcome.settled`.
 *
 * The same two boxes open from the finished payment plan's card (PlanCompletionCard: «قيّم المقاول» / «قيّم العميل», fixH; the owner, 23 Nov
 * 2026: «projetc rating anywhere should be the same with the four criteria»), through this shell, which then files by the plan's own door
 * (F4 by the project: `file` for the customer's form, `onRate` for the contractor's box) and names no contractor's account.
 *
 * Taken: the card cross-fades into «شكرًا على تقييمك», for good in this room. The card rises in with a soft spring; its star turns
 * and its stars light in a wave under a pointer; the button morphs to its spinner while a send the box no longer holds is out.
 * Transform and opacity only; under reduced motion, nothing travels.
 */
import { useRef, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { DELIBERATE, EASE, FAST, MEDIUM, STAGGER, seconds } from "@/lib/motion";
import type { ApiResult } from "@/lib/api/client";
import { fileCustomerReview } from "@/lib/api/reviews";
import {
  RATE_THANKS, RATE_TITLE, chatRateLabel, chatRateQuestion, mayBeTriedAgain, type RateOn, type RateSent, type RateView,
} from "@/lib/models/chatAbout";
import { BACK_LABEL } from "@/lib/models/projectMilestones";
import { RATE_CUSTOMER_PURPOSE, rateCustomerBoxTitle, type ReviewCriteria } from "@/lib/models/reviewCompose";
import { CustomerRatingBox, type RateCustomer } from "@/components/RateCustomerCard";
import { ProjectChip, RatingBoxHeader } from "@/components/ratings/RatingBoxHeader";
import { MilestoneButton } from "@/components/milestones/MilestoneButton";
import { MilestoneDialog, useDialogId } from "@/components/milestones/MilestoneDialog";
import type { ReviewRefused } from "@/components/ReviewFormLive";
import type { ReviewFile } from "@/components/reviewForm/reviewFormEngine";

/** The customer's box: fetched when it is first opened, never on the room's first paint (ReviewForm.tsx loads it the same way). */
const ReviewFormLive = dynamic(() => import("@/components/ReviewFormLive").then((m) => m.ReviewFormLive), { ssr: false });

/** The app's star gold (review_widgets.dart's kStarGold). */
export const STAR_GOLD = "#E8A33D";

/** F4 as the chat's box files it: the stars, the words and the customer's scores by name, by the project (reviews.ts's
 *  fileCustomerReview; the finished plan's own door, plans.ts's rateOtherParty, carries them the same way). */
const fileByProject: RateCustomer = (project, rate, body, criteria) => fileCustomerReview(project, { rate, body, criteria });

/**
 * F4 from the chat's box, by the project: RateCustomerCard's sendRating — taken, already on record («سبق أن قيّمت هذا المشروع»), or
 * refused in the API's sentence («تعذر إضافة التقييم، حاول مرة أخرى» for no answer at all) — and whether a refusal may be tried
 * again (`mayBeTriedAgain`): no answer, the server's own failure, the meter. The customer's four scores ride with the stars and the
 * words (`criteria`, none when none were chosen). Loaded at the send, so the room's first paint carries none of it. Never throws.
 */
export async function sendCustomerRating(
  requestId: string,
  stars: number,
  body: string,
  criteria: ReviewCriteria = {},
  rate: RateCustomer = fileByProject,
): Promise<RateSent> {
  const seen: { answer: ApiResult<{ id: string }> | null } = { answer: null };
  const { sendRating } = await import("@/components/RateCustomerCard");
  const sent = await sendRating(requestId, stars, body, async (project, r, b, c) => (seen.answer = await rate(project, r, b, c)), criteria);
  if (sent.ok) return { taken: true };
  if (sent.already) return { taken: false, already: true, message: sent.message, again: false };
  const answer = seen.answer;
  return { taken: false, already: false, message: sent.message, again: answer === null || (!answer.ok && mayBeTriedAgain(answer)) };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The card at the foot of the conversation
// ---------------------------------------------------------------------------------------------------------------------------------

function StarShape({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={filled ? 0 : 1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The app's rate_review mark, before the button's words. */
function ReviewMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[1.05em] transition-transform duration-[var(--duration-medium)] ease-[var(--ease-emphasized)] group-hover/button:-rotate-12">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z"
        fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" />
      <path d="M12 6.6l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z" fill="currentColor" />
    </svg>
  );
}

/** Five quiet stars under the question that light, one after another, under a pointer: what the button opens. Drawn only. */
function StarWave() {
  return (
    <span aria-hidden="true" className="flex justify-center gap-1" style={{ color: STAR_GOLD }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="relative grid size-5 place-items-center">
          <StarShape filled={false} className="size-5 text-ink-faint/45" />
          <span
            className="absolute inset-0 grid scale-50 place-items-center opacity-0 transition-[opacity,scale] duration-[var(--duration-medium)] ease-[var(--ease-emphasized)] group-hover:scale-100 group-hover:opacity-100"
            style={{ transitionDelay: `${i * STAGGER}ms` }}
          >
            <StarShape filled className="size-5" />
          </span>
        </span>
      ))}
    </span>
  );
}

export interface RateInChatProps {
  view: RateView;
  /** The card is drawn: offered, and the other account is here (the app's `_rateOn != null && !_otherGone`). */
  offered: boolean;
  otherName: string;
  onOpen: () => void;
}

/** The foot of the conversation: the card while it is offered, the thanks once a rating was taken here, and what the room said
 *  once the box closed («already», or a refusal by name). */
/** The foot's first rise, from below with a little give, as the card's own spring did: plays on first paint, stilled under reduced
 *  motion with every transition. */
export const RATE_ENTER =
  "transition-[opacity,translate,scale] duration-[var(--duration-deliberate)] ease-[var(--ease-spring)] starting:translate-y-[22px] starting:scale-[0.94] starting:opacity-0";

export function RateInChat({ view, offered, otherName, onOpen }: RateInChatProps) {
  const reduced = useReducedMotion() ?? false;
  // The box is up, or its send is out: the card's button waits; with its spinner only while a send the box no longer holds is out.
  const waits = view.box !== null || view.sending;
  const card = offered && !view.thanked;
  return (
    <div data-rate-foot="" className="flex w-full flex-col items-center gap-2.5">
      {/* The card and the thanks share one cell, so one cross-fades into the other in place. The card rises in on the room's first
          paint too: it is the newest thing in the conversation. That first rise is the cell's own CSS entrance (`starting:`), which
          plays without a script; motion's `initial` was written into the server's HTML as `opacity:0` and left the card blank until
          the page hydrated (D10, 19 Nov), so it is held back for the first render, and motion keeps the swaps and the exits. */}
      <div data-rate-cell="" className={`grid w-full place-items-center [&>*]:[grid-area:1/1] ${RATE_ENTER}`}>
        <AnimatePresence initial={false}>
          {card && (
            <motion.article
              key="card"
              data-rate-card=""
              aria-label={RATE_TITLE}
              initial={reduced ? false : { opacity: 0, y: 22, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: reduced ? 1 : 0.96, transition: { duration: seconds(FAST), ease: EASE.exit } }}
              transition={reduced ? { duration: seconds(FAST) } : { type: "spring", duration: seconds(DELIBERATE), bounce: 0.3 }}
              className="group relative w-full max-w-[19rem] overflow-hidden rounded-[20px] border border-accent/30 bg-surface shadow-[0_1px_2px_rgba(16,40,27,0.06),0_14px_34px_rgba(16,40,27,0.10)] transition-[box-shadow,border-color] duration-[var(--duration-medium)] hover:border-accent/50 hover:shadow-[0_2px_4px_rgba(16,40,27,0.08),0_20px_44px_rgba(48,101,67,0.16)]"
            >
              <header className="flex items-center gap-2 bg-linear-to-l from-tint/70 via-tint/40 to-tint/20 px-3.5 py-2 text-accent">
                <span className="grid place-items-center transition-transform duration-[var(--duration-medium)] ease-[var(--ease-emphasized)] group-hover:rotate-[18deg] group-hover:scale-110">
                  <motion.span
                    className="grid place-items-center"
                    style={{ color: STAR_GOLD }}
                    initial={reduced ? false : { opacity: 0, scale: 0.4, rotate: -40 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    transition={{ delay: reduced ? 0 : seconds(MEDIUM), duration: seconds(MEDIUM), ease: EASE.pop }}
                  >
                    <StarShape filled className="size-4" />
                  </motion.span>
                </span>
                <span className="text-[12px] font-extrabold">{RATE_TITLE}</span>
              </header>
              <div className="flex flex-col items-stretch gap-3 px-4 pb-4 pt-3.5 text-center">
                <p data-rate-question="" className="text-[13.5px] font-semibold leading-relaxed text-ink">{chatRateQuestion(otherName)}</p>
                <StarWave />
                <MilestoneButton
                  tone="filled"
                  label={chatRateLabel(otherName)}
                  icon={<ReviewMark />}
                  phase={view.sending && view.box === null ? "busy" : "idle"}
                  disabled={waits}
                  onClick={onOpen}
                  block
                  className="group/button"
                />
              </div>
            </motion.article>
          )}
          {view.thanked && (
            <motion.p
              key="thanks"
              role="status"
              data-rate-thanks=""
              initial={reduced ? false : { opacity: 0, scale: 0.9, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.pop, delay: reduced ? 0 : seconds(FAST) }}
              className="flex items-center gap-2 rounded-full border border-accent/20 bg-accent-soft px-4 py-2 text-[13px] font-bold text-accent shadow-[0_6px_18px_rgba(48,101,67,0.14)]"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
                <motion.path
                  d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
                  initial={{ pathLength: reduced ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: seconds(MEDIUM), ease: EASE.enter, delay: reduced ? 0 : seconds(MEDIUM) }}
                />
              </svg>
              {RATE_THANKS}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence initial={false}>
        {view.said && (
          <motion.p
            key={view.said.n}
            role="status"
            data-rate-said=""
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            className="mx-auto max-w-[22rem] rounded-2xl bg-[#eef1ef] px-3.5 py-1.5 text-center text-[12.5px] font-semibold text-ink"
          >
            {view.said.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The box
// ---------------------------------------------------------------------------------------------------------------------------------

export interface RateBoxProps {
  view: RateView;
  /** The other party's account: the contractor F1 rates, when the visitor is the customer. None when `file` files by the project
   *  (the finished plan's card): nothing then names a contractor. */
  otherId?: string;
  otherName: string;
  /** The customer's name as the door holds it, for the contractor's box to head itself with («قيّم <name>», the app's `customerName`):
   *  the chat's other side, the project's poster's first name. None, or blank: «قيّم العميل». Nothing is read for it. */
  customerName?: string;
  /** The project's title, shown at the top of both boxes as the app's composer and its `RatingBoxHeader` show it. */
  projectTitle: string;
  onClose: () => void;
  /** The customer's review filed by the opener's own door, in place of F1 by `otherId`: the finished plan's F4, by the project
   *  (ApiPlanStore.rate). The form says a failure inside the box and stays open with everything written. */
  file?: ReviewFile;
  /** The contractor's «أرسل التقييم»: the stars, the words and the customer's scores by name (none chosen: `{}`). */
  onRate: (stars: number, body: string, criteria: ReviewCriteria) => void;
  /** The customer's review filed (the app's `outcome.taken`): the room closes the box and thanks, for good. */
  onReviewed: () => void;
  /** The customer's review refused by name (`outcome.already`, `outcome.refused`): the room closes the box and says it. */
  onReviewRefused: (refused: ReviewRefused) => void;
  /** The customer's send started (the form's `onSending`): the room's card waits until `settled`, as the app's `_rating` waits for
   *  `outcome.settled`, however the box closed meanwhile. */
  onReviewSending: (settled: Promise<void>) => void;
}

/** The box, in the milestones' dialog shell: a sheet that rises on a phone's width, a panel from `sm` up. */
export function RateBox(p: RateBoxProps) {
  const id = useDialogId();
  // What the box was opened for, kept through its exit so the panel does not empty as it leaves.
  const last = useRef<RateOn | null>(p.view.box);
  if (p.view.box) last.current = p.view.box;
  const box = p.view.box ?? last.current;
  return (
    <MilestoneDialog open={p.view.box !== null} onClose={p.onClose} labelledBy={id} size={box?.role === "contractor" ? "sm" : "md"}>
      {box && <RateBoxBody {...p} box={box} headingId={id} />}
    </MilestoneDialog>
  );
}

/** The box's own ✕: a 36px circle that answers a 44px press, a band 4px past it (D12's), round as the Sheet's ✕'s is: the
 *  press is the circle the ✕ is drawn as, 8px wider. */
function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={BACK_LABEL}
      className="relative grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-[transform,scale,background-color,color] duration-[var(--duration-fast)] before:absolute before:-inset-1 before:rounded-full before:content-[''] hover:bg-ink/5 hover:text-ink active:scale-90"
    >
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    </button>
  );
}

/** What the box holds, for one side: the contractor's stars and words, or the customer's review of the contractor. */
export function RateBoxBody({
  view, box, headingId, otherId, otherName, customerName, projectTitle, file, onClose, onRate, onReviewed, onReviewRefused, onReviewSending,
}: RateBoxProps & { box: RateOn; headingId: string }) {
  let body: ReactNode;
  if (box.role === "contractor") {
    body = (
      <div data-rate-box="contractor" className="px-5 pb-5 pt-3 sm:px-7 sm:pb-7 sm:pt-6">
        <div className="flex items-start justify-between gap-4">
          {/* The app's `RatingBoxHeader`: «قيّم <the customer>» («قيّم العميل» where no name is known), what the rating is for, and the
              project's chip, as the customer's box names the contractor and the project. */}
          <RatingBoxHeader headingId={headingId} title={rateCustomerBoxTitle(customerName)} purpose={RATE_CUSTOMER_PURPOSE} projectSummary={projectTitle} />
          <CloseButton onClose={onClose} />
        </div>
        {/* The project page's own box, as the app's CustomerReviewSheet is the one box wherever it opens. A failure worth another
            try is its line over the button, where the reader is looking, and the box stays open with everything written. */}
        <div className="mt-4">
          <CustomerRatingBox busy={view.sending} error={view.boxSaid} onRate={onRate} />
        </div>
      </div>
    );
  } else {
    body = (
      <div data-rate-box="customer" className="px-3 pb-3 pt-2 sm:px-4 sm:pb-4 sm:pt-3">
        <div className="flex items-center justify-between gap-3 px-2">
          <h2 id={headingId} className="sr-only">{chatRateLabel(otherName)}</h2>
          {projectTitle.trim() !== "" ? <div className="min-w-0 flex-1"><ProjectChip summary={projectTitle} /></div> : <span />}
          <CloseButton onClose={onClose} />
        </div>
        {/* The form's code is fetched when the box first opens: a skeleton in its shape stands in until it is drawn. Handed this
            project, it asks nothing first. */}
        <div className="peer/review mt-1 empty:hidden [&>form]:mb-0 [&>form]:shadow-none">
          <ReviewFormLive
            subject={otherId ? { from: "api", account: otherId } : undefined}
            subjectName={otherName}
            projectId={box.requestId}
            file={file}
            onSent={onReviewed}
            onRefused={onReviewRefused}
            onSending={onReviewSending}
          />
        </div>
        <div data-rate-skeleton="" aria-hidden="true" className="mt-2 hidden flex-col gap-3 p-4 peer-empty/review:flex">
          <span className="shimmer h-5 w-40 rounded-full" />
          <span className="shimmer h-4 w-56 rounded-full" />
          <span className="mt-2 flex gap-1.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="shimmer size-10 rounded-full" />)}</span>
          <span className="shimmer mt-2 h-24 w-full rounded-xl" />
          <span className="shimmer h-11 w-32 rounded-full" />
        </div>
      </div>
    );
  }
  return body;
}
