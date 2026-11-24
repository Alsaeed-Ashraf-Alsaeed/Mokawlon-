// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { RateBoxProps } from "@/components/chat/RateInChat";
import { LazyBoxBoundary } from "@/components/LazyBoxBoundary";
import type { ReviewFiled } from "@/components/reviewForm/reviewFormEngine";
import { MorphButton } from "@/components/ui/MorphButton";
import type { RateView } from "@/lib/models/chatAbout";
import { PLAN_RATING_FAILED, allPaid, isPlanComplete, owesRating, type PlanRole, type ProjectPlan, type RatingSent } from "@/lib/models/projectPlan";
import { TILE_WORDS } from "@/lib/models/ratings";
import { RATE_CONTRACTOR_TITLE, RATE_CUSTOMER_TITLE, type ReviewCriteria } from "@/lib/models/reviewCompose";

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
/** What the page says (the app's toast, project_plan_page.dart's `onRated`) once a rating is on record and its box has closed: with the
 *  tanween, as the chat's thanks is (review F4). */
export const PLAN_RATED_TOAST = "شكرًا على تقييمك";

/** The card's sentence for this reader (the app's `_subtitle`): the ask, or the thanks once their rating is on record. A
 *  schedule that says nothing of reviews (Firebase's) states the fact and asks for nothing. */
export function completionLine(role: PlanRole, plan: Pick<ProjectPlan, "canReview">): string {
  if (plan.canReview === undefined) return PLAN_COMPLETE_FACT;
  if (role === "customer") return plan.canReview ? RATE_CONTRACTOR_ASK : RATED_CONTRACTOR;
  if (role === "contractor") return plan.canReview ? RATE_CUSTOMER_ASK : RATED_CUSTOMER;
  return PLAN_COMPLETE_FACT;
}

/** The button's words for this reader (the app's `isCustomer ? kRateContractorTitle : kRateCustomerTitle`): the customer rates the
 *  contractor, the contractor the customer. */
export const rateButtonLabel = (role: PlanRole): string => (role === "customer" ? RATE_CONTRACTOR_TITLE : RATE_CUSTOMER_TITLE);

/** What the button says to a screen reader while the box's code is still on its way (the site's own loading word). */
export const SHELL_LOADING = "جارٍ التحميل…";

/** The shell as the card draws it: the chat's own, and it tells the card the moment it has mounted. */
type LoadedProps = RateBoxProps & { onShellReady: () => void };

/** The app's one rating box, in the chat's own shell: fetched the first time it opens, never on the board's first paint. The first
 *  press has to wait for that code, which on a slow network is long enough to read as a dead button, so the card shows the button's
 *  spinner until the shell tells it (`onShellReady`) that it is up (the Opus review of hH, L5). If the code cannot be fetched at all,
 *  `next/dynamic` (React.lazy) rethrows while the page renders; the card's LazyBoxBoundary catches it, closes the box (which ends the
 *  spinner) and says `PLAN_RATING_FAILED`, and the rest of the page stays. It is not a retry: the bundler never fetches a failed chunk
 *  again, so a press after a failure fails at once and says it again. */
export const RateBox = dynamic<LoadedProps>(
  () =>
    import("@/components/chat/RateInChat").then((m) => {
      const Shell = ({ onShellReady, ...box }: LoadedProps) => {
        // Once, when the shell is first on screen.
        useEffect(() => {
          onShellReady();
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);
        return <m.RateBox {...box} />;
      };
      return Shell;
    }),
  { ssr: false },
);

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

/** The app's rate_review_outlined, before the button's words. */
function RateIcon() {
  return (
    <svg data-icon="rate_review_outlined" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" className="size-[17px] shrink-0">
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z" />
      <path d="m12 7 .9 1.9 2.1.3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.4 2.1-.3z" />
    </svg>
  );
}

/**
 * Shown once the job is over (the app's PlanCompletionCard): «اكتمل المشروع» behind the app's verified mark, and — to a party
 * who has not rated the other yet — ONE button, «قيّم المقاول» for the customer and «قيّم العميل» for the contractor, that opens the
 * box the project's other pages open (the owner, 23 Nov 2026: «projetc rating anywhere should be the same with the four criteria»):
 * the customer's, «قيّم هذا المقاول» (ReviewFormLive: the stars, «تقييم تفصيلي (اختياري)» with the contractor's four, the words,
 * «أقر…» and «أرسل التقييم»), and the contractor's, «قيّم العميل» (RateCustomerCard's CustomerRatingBox: the customer's four, the
 * words, the note, «أقر…»), both in the chat's shell (RateInChat's RateBox). Nothing of the form is written here, so its words
 * cannot drift from the boxes' own. The box's code is fetched when the button is first pressed.
 *
 * `onRate` sends what the box composed — the stars, the words and the rated side's four — through F4 (the board's rating) and says
 * what it came to (the app's `RatingSend`): on record, which closes the box and the PAGE thanks (`onRated`), once, after it has
 * closed; refused for good (the store refused it by name, or the schedule no longer owes it), which closes it too and the page says
 * it (`onNotTaken`), once; or worth another try (no answer, the server's fault, a meter), which the BOX says itself while it stays
 * open with everything written in it, and the page says nothing — twice is once too many. A box closed while its send is out still
 * ends in its answer: a failure worth another try is then said by the page, since the box is gone. The button waits while the box is
 * up or a send is out (`busy`), so a second press opens no second box. Asked once: after it, the card thanks them instead of asking again.
 *
 * Every milestone paid on a schedule the database has not completed — redrafted below what the contractor agreed, and
 * not yet accepted — gets the sentence that says what completes it, and no rating.
 */
export function PlanCompletionCard({
  role,
  plan,
  requestId,
  customerName = "",
  projectLabel = "",
  busy,
  onRate,
  onRated,
  onNotTaken,
}: {
  role: PlanRole;
  plan: ProjectPlan;
  /** The project the schedule is on: what the box rates (F4 reads the other party off the caller's own hire). */
  requestId: string;
  /** The customer's name and the project's one-line label, as the project the schedule belongs to holds them (the app's
   *  `PlanCompletionCard.customerName` and `projectLabel`), for the contractor's box to head itself with («قيّم <name>» and the chip); the
   *  customer's box takes the label too. Empty where the page was opened with neither: «قيّم العميل», and no chip. */
  customerName?: string;
  projectLabel?: string;
  busy: boolean;
  onRate: (stars: number, body: string, criteria: ReviewCriteria) => Promise<RatingSent>;
  /** The rating is on record: the page thanks, once the box has closed. */
  onRated: () => void;
  /** What the box could not say: a refusal for good, once the box has closed on it, and a failure worth another try when the box was
   *  closed while its send was out (a box still up says its failure itself, so the page does not say it twice). */
  onNotTaken: (say: string) => void;
}) {
  // The box is up: its button waits. A ref beside the state, so two presses in one tick open one box, not two.
  const [open, setOpen] = useState(false);
  const up = useRef(false);
  // Whether the box is on screen as the answer to a send arrives (a closure from an earlier draw cannot say).
  const shown = useRef(false);
  // The box's code is fetched once it is first opened, and kept so it can close with its own exit.
  const [wanted, setWanted] = useState(false);
  // A failure worth another try, said inside the box, which stays open (the app's BoxSend returns the sentence).
  const [said, setSaid] = useState<string | null>(null);
  // The shell's code has mounted once (it stays fetched): until then a press that has opened the box is waiting for it.
  const [shellReady, setShellReady] = useState(false);

  if (!isPlanComplete(plan)) {
    if (!allPaid(plan)) return null;
    return (
      <div role="status" className="card bg-tint p-4 text-sm leading-relaxed">
        {PLAN_PAID_AWAITING_ACCEPTANCE}
      </div>
    );
  }

  const owes = owesRating(role, plan);
  const closeBox = () => {
    up.current = false;
    shown.current = false;
    setOpen(false);
    setSaid(null);
  };
  // The box's code could not be fetched (or the box threw while it drew): it is closed, and the page says so, as it says a send
  // that failed and has no box to say it in (`settle`).
  const boxFailed = () => {
    closeBox();
    onNotTaken(PLAN_RATING_FAILED);
  };
  const openBox = () => {
    if (up.current || busy) return;
    up.current = true;
    shown.current = true;
    setSaid(null);
    setWanted(true);
    setOpen(true);
  };
  // What one send came to, however the box was closed meanwhile (the app's `_send` and `_openBox`): on record or refused for good closes
  // the box and the page says it, once, after it; a failure worth another try is said by the box while it is up, and by the page when
  // it is gone. A send that threw says nothing of its own: it is worth another try.
  const settle = async (stars: number, body: string, criteria: ReviewCriteria): Promise<RatingSent> => {
    let came: RatingSent;
    try {
      came = await onRate(stars, body, criteria);
    } catch {
      came = { kind: "retry", say: PLAN_RATING_FAILED };
    }
    if (came.kind === "taken") {
      closeBox();
      onRated();
    } else if (came.kind === "refused") {
      closeBox();
      onNotTaken(came.say);
    } else if (shown.current) {
      setSaid(came.say);
    } else {
      onNotTaken(came.say);
    }
    return came;
  };
  // The contractor's box: «أرسل التقييم» hands out the stars, the words and the customer's four.
  const sendFromBox = (stars: number, body: string, criteria: ReviewCriteria) => {
    setSaid(null);
    void settle(stars, body, criteria);
  };
  // The customer's box files by the plan's own door too (F4, by the project): a failure worth another try is the form's own to say inside
  // itself (`again`), and a refusal for good closes it (`again: false`: the form tells its opener, which closes the box). A refusal is
  // said by the PAGE, once, as the box closes on it (`settle`), so the form is handed no sentence of its own: the closing box is kept
  // on screen for its exit (MilestoneDialog's 260 ms), and would repeat the toast in red while it fades (the Opus review of hH, L1).
  const fileFromBox = async (stars: number, body: string, criteria: ReviewCriteria): Promise<ReviewFiled> => {
    const came = await settle(stars, body, criteria);
    if (came.kind === "taken") return { ok: true };
    return came.kind === "retry" ? { ok: false, message: came.say, again: true } : { ok: false, message: "", again: false };
  };
  const loadingShell = open && !shellReady;
  const view: RateView = { on: null, box: open ? { requestId, role: role === "contractor" ? "contractor" : "customer" } : null, sending: busy, boxSaid: said, thanked: false, said: null };

  return (
    <>
      <section className="card flex flex-col gap-2 border-accent/15 bg-tint p-4 sm:p-5" aria-label={PLAN_COMPLETE_TITLE}>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full bg-surface text-accent shadow-[var(--shadow-ring)] ${MARK_ENTER}`}>
            <VerifiedMark />
          </span>
          <h2 className="font-extrabold text-ink">{PLAN_COMPLETE_TITLE}</h2>
        </div>
        <p className="text-sm leading-relaxed text-ink-muted">{completionLine(role, plan)}</p>
        {owes && (
          // The offers page's own button (outlined, the rate_review mark), which opens the box. It waits while the box is up, and
          // shows the spinner while a send the box no longer holds is out (a box closed with its send under way).
          <MorphButton
            data-plan-rate=""
            state={(busy && !open) || loadingShell ? "busy" : "idle"}
            busyLabel={loadingShell ? SHELL_LOADING : TILE_WORDS.sending}
            doneLabel=""
            variant="outline"
            disabled={busy || open}
            onClick={openBox}
            className="mt-1 min-h-11 w-full justify-center rounded-2xl px-5 text-sm font-bold sm:w-auto sm:min-w-44 sm:self-start"
          >
            <RateIcon />
            {rateButtonLabel(role)}
          </MorphButton>
        )}
      </section>
      {wanted && (
        <LazyBoxBoundary open={open} onFailed={boxFailed}>
          <RateBox
            view={view}
            otherName={plan.contractorName}
            customerName={customerName}
            projectTitle={projectLabel}
            file={fileFromBox}
            onShellReady={() => setShellReady(true)}
            onClose={closeBox}
            onRate={sendFromBox}
            onReviewed={closeBox}
            onReviewRefused={closeBox}
            onReviewSending={() => {}}
          />
        </LazyBoxBoundary>
      )}
    </>
  );
}
