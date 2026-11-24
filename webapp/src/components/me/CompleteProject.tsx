// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The exit from `inProgress`, on the customer's own project page.
 *
 * On the new backend it is the app's card «إنجاز المشروع» (A-a; the owner, 19 Nov 2026, first-hand: «A-a», then «1-yes 2 a»; the
 * app's 231f6dbcf, applications_section.dart's `_completionCard`): «تم إنجاز المشروع» no longer finishes the project alone while
 * the contractor can answer. It asks the close in the hire's chat, as the chat's «إغلاق المشروع» does, after C1's warning naming
 * a milestone not done, and says «تم إرسال طلب الإغلاق إلى X» at the top. The card follows where that close stands, from the
 * hire's page (`hire.page`, read by the server with the project, and again with every read again of the page): nothing asked;
 * mine waiting, with «سحب الطلب»; theirs waiting, with «تأكيد الإغلاق» (the page read first, C-a's warning, the answer naming the
 * close's revision) and «فتح المحادثة»; and a contractor who can no longer answer, when «تم إنجاز المشروع» finishes the project
 * alone (D6) after its own warning. «إلغاء المشروع» (`children`, the page's CancelProject) stays beside each state, and waits
 * while a step of this card is out, as every exit of the app's card waits for the other. Each step morphs its button (spinner,
 * then ✓), says its line at the top (V's toast, as the app's SnackBar), and the project is read again where its state moved.
 *
 * Once the hire has ended (`hire.ended`), the same card says how: «اكتمل المشروع» or «تم إلغاء المشروع», and with whom, or thanks
 * for a review written, or asks «كيف كان أداء X؟» while one may be. And whenever the store says a review of the contractor may be
 * written (`hire.review`, F2, read with the project), the card offers «قيّم المقاول»: the box the project's chat opens (RateInChat's
 * RateBox: the contractor page's review form, ReviewFormLive, handed THIS project), fetched the first time it opens. Filed, the card
 * thanks, for good; refused by name, it says why, and after «already» the page is read again (the app's `_openReviewComposer`).
 * Right after a step of the card finished the project (D6 alone, or the contractor's close accepted), the box opens by itself
 * once the page is read again, while one may be written: the app opens its composer then, after `_finishAlone` and
 * `_acceptCloseFromCard` (a cancel only asks the store again).
 *
 * On Firebase it stays the card it was: the status, the job credit and the notice (`offers/offersChoice.ts`, W-2o), ported from
 * `completeAskedServiceFromCubit` in `user_cubit.dart`, in the order that function commits things and for the same reasons.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { loadOffersEngine } from "@/components/offers/offersChoice";
import { useConfirmStep } from "@/components/milestones/ConfirmStep";
import { AppLink as Link } from "@/components/nav/AppLink";
import { CancelSending } from "@/components/me/cancelSending";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import { toast } from "@/components/ui/toastStore";
import type { MorphState } from "@/components/ui/logic";
import { openChat } from "@/lib/api/chat";
import { answerProjectAsk, askProjectClose, readMilestones, withdrawProjectAsk } from "@/lib/api/milestones";
import { RATE_SEND_FAILED, RATE_THANKS, STEP_DONE_MS, rateStart } from "@/lib/models/chatAbout";
import type { ChatWith } from "@/lib/models/chatOpen";
import {
  FINISH_ALONE_WORDS, HIRE_CLOSE_LABELS, HIRE_CLOSE_TITLE, HIRE_ENDED_TITLE, RATE_CONTRACTOR, hireCloseLine, hireCloseOf,
  hireEndedLine, mayReview, reviewDoorAfter, reviewDoorFirst, reviewOpensAfter, type HireEnded, type HireStep, type ReviewDoor,
  type ReviewEvent, type ReviewOnCard,
} from "@/lib/models/hireClose";
import type { MilestonesPage } from "@/lib/models/projectMilestones";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import {
  acceptCloseSteps, askCloseSteps, finishAloneSteps, withdrawCloseSteps, type AskOutcome, type HireCloseDoors, type HireCloseHands,
} from "./hireCloseSteps";
import type { RateBoxProps } from "@/components/chat/RateInChat";
import { LazyBoxBoundary } from "@/components/LazyBoxBoundary";

/** The review's box, the chat's own: fetched the first time it opens, never on the page's first paint. If its code cannot be fetched,
 *  `next/dynamic` (React.lazy) rethrows while the page renders; the card's LazyBoxBoundary catches it, so the page stays: the box
 *  closes and, for a press on «قيّم المقاول», the card says the box's own failure sentence (`RATE_SEND_FAILED`); a box the card
 *  opened by itself closes without a word, as the app's does when what it needs cannot be had. Not a retry: a failed chunk is never
 *  fetched again. */
const RateBox = dynamic<RateBoxProps>(() => import("@/components/chat/RateInChat").then((m) => m.RateBox), { ssr: false });

/** What the server read of the hire for the card (the new backend's alone). */
export interface HireOnCard {
  /** The hired contractor, as the accepted offer names them. */
  contractorName: string;
  /** Their account, by which J2 opens the pair's chat about the project when the hire has none yet (the app's `_chatParty`);
   *  null once the chat is known, so the page hands it on only when a step needs it. */
  contractorId: string | null;
  /** The chat the close is asked in (D10's hireChatId); null while the pair has no chat about the project. */
  chatId: string | null;
  /** That chat's page as the server read it; null with no chat, or none there for the visitor (a block closed it). */
  page: MilestonesPage | null;
  /** The project's line in a conversation about it (projectLabelOf), for a chat opened here, and at the top of the review's box. */
  projectSummary: string;
  /** How the project ended, once it has: the card then says so, and offers no step. Absent or null while the work is under way. */
  ended?: HireEnded | null;
  /** Where the visitor stands on reviewing the contractor (F2), with their account while the review may be written. */
  review?: ReviewOnCard;
}

/** How long a line at the top stays: the app's SnackBar and showDoneToast, four seconds. */
const SAID_MS = 4000;

export function CompleteProject({
  customerPhone,
  customerName,
  serviceDate,
  serviceDetails,
  contractorPhone,
  hire = null,
  children,
}: {
  customerPhone: string;
  customerName: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  serviceDetails: string;
  /** The approved offer's contractor. Empty when no offer was accepted. */
  contractorPhone: string;
  /** The new backend's hire, which draws the app's card; null on Firebase, which keeps its own. */
  hire?: HireOnCard | null;
  /** «إلغاء المشروع», drawn under the card's own buttons. */
  children?: ReactNode;
}) {
  // A step that finished the project (D6 alone, or the contractor's close accepted) asks for the review next: the app opens its
  // composer right after (`_openReviewComposer`). Kept here, above both cards, so it outlives the read again that turns the card
  // into the ended one.
  const [rateNext, setRateNext] = useState(false);
  if (hire === null) {
    return (
      <FirebaseComplete
        customerPhone={customerPhone}
        customerName={customerName}
        serviceDate={serviceDate}
        serviceDetails={serviceDetails}
        contractorPhone={contractorPhone}
      />
    );
  }
  if (hire.ended) return <HireEndedCard ended={hire.ended} projectId={serviceDate} hire={hire} rateFirst={rateNext} />;
  return (
    <HireCloseCard
      project={{ customerPhone, id: serviceDate, customerName }}
      details={serviceDetails}
      contractorPhone={contractorPhone}
      hire={hire}
      onFinished={() => setRateNext(true)}
    >
      {children}
    </HireCloseCard>
  );
}

/** The card once the hire has ended (the app's `_completionCard` for a completed or cancelled project): how it ended and with
 *  whom, or the review's thanks or question, and «قيّم المقاول» while the review may be written. No step, and no cancel. */
function HireEndedCard({ ended, projectId, hire, rateFirst = false }: {
  ended: HireEnded;
  projectId: string;
  hire: HireOnCard;
  /** The step that ended the hire here asked for the review: the box opens at once while one may be written. */
  rateFirst?: boolean;
}) {
  const reduced = useReducedMotion() ?? false;
  const titleId = useId();
  const [door, act] = useReviewDoor(hire.review ?? null, rateFirst);
  const line = hireEndedLine(ended, hire.contractorName, door.standing);
  return (
    <section
      data-hire-ended={ended}
      aria-labelledby={titleId}
      className="rise-in relative mt-6 overflow-hidden rounded-3xl border border-card-edge bg-card p-5 shadow-soft sm:p-6"
    >
      <span aria-hidden="true" className="pointer-events-none absolute -end-20 -top-24 size-60 rounded-full bg-accent/12 opacity-60 blur-3xl" />
      <h2 id={titleId} className="relative flex items-center gap-2.5 text-base font-bold text-ink">
        {/* Drawn by the server as it stands (no hidden first frame): the done mark's tick draws itself in (V's check-draw). */}
        <span className="grid size-8 place-items-center rounded-xl bg-tint text-accent">
          {ended === "completed" ? <VerifiedIcon /> : <EndedIcon />}
        </span>
        {HIRE_ENDED_TITLE[ended]}
      </h2>
      <LineSwap line={line} reduced={reduced} />
      <ReviewDoorView door={door} act={act} review={hire.review ?? null} name={hire.contractorName} projectId={projectId} projectTitle={hire.projectSummary} />
    </section>
  );
}

/** The card's line, cross-faded when it changes (a review filed turns the question into the thanks). */
function LineSwap({ line, reduced }: { line: string; reduced: boolean }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.p
        key={line}
        data-hire-close-line
        className="relative mt-3 text-[15px] leading-relaxed text-ink-muted"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: seconds(MEDIUM), ease: EASE.glide }}
      >
        {line}
      </motion.p>
    </AnimatePresence>
  );
}

/** The review's door, kept by the card: the server's standing (a read again of the page replaces it), the box, a send out; open
 *  from the first draw when the step that finished the project asked for it. */
function useReviewDoor(review: ReviewOnCard, asked = false): [ReviewDoor, (event: ReviewEvent) => void] {
  const [served, setServed] = useState<ReviewOnCard>(review);
  const [door, setDoor] = useState<ReviewDoor>(() => reviewDoorFirst(review, asked));
  if (review !== served) {
    setServed(review);
    setDoor((d) => ({ ...d, standing: review }));
  }
  return [door, (event) => setDoor((d) => reviewDoorAfter(d, event))];
}

/** «قيّم المقاول» while the review may be written, and its box (the app's `_openReviewComposer`). */
export function ReviewDoorView({ door, act, review, name, projectId, projectTitle }: {
  door: ReviewDoor;
  act: (event: ReviewEvent) => void;
  review: ReviewOnCard;
  name: string;
  projectId: string;
  projectTitle: string;
}) {
  const router = useRouter();
  // The box's code is fetched once it is first opened, and kept so it can close with its own exit.
  const [wanted, setWanted] = useState(false);
  if (door.open && !wanted) setWanted(true);
  // Whether «قيّم المقاول» has been pressed. The box opens by itself only at the card's first draw (the step that finished the project
  // asks for it), before any press, so while this is false an open box is the one that opened by itself. The app opens its composer
  // by itself too (`_openReviewComposer` after `_finishAlone` and `_acceptCloseFromCard`), and when what it needs cannot be had it
  // offers nothing, says nothing, and logs the failure (`_askReviewStanding`: «the review store could not be asked», `debugPrint`).
  // So a box nobody pressed that cannot load closes without a word (the boundary has told the console), and the failure sentence is
  // for a press: the visitor asked, and is told.
  const pressed = useRef(false);
  const account = review?.account ?? null;
  return (
    <>
      {mayReview(door.standing) && account !== null && (
        <div className="relative mt-4">
          <MorphButton
            data-hire-step="review"
            state={door.sending ? "busy" : "idle"}
            doneLabel=""
            variant="outline"
            onClick={() => {
              pressed.current = true;
              act("open");
            }}
            className="min-h-11 w-full justify-center rounded-2xl px-5 text-sm font-bold sm:w-auto sm:min-w-44"
          >
            <RateIcon />
            {RATE_CONTRACTOR}
          </MorphButton>
        </div>
      )}
      {wanted && account !== null && (
        <LazyBoxBoundary
          open={door.open}
          onFailed={() => {
            act("close");
            if (pressed.current) toast(RATE_SEND_FAILED, { tone: "error", duration: SAID_MS });
          }}
        >
          <RateBox
            view={{ ...rateStart(null), box: door.open ? { requestId: projectId, role: "customer" } : null, sending: door.sending }}
            otherId={account}
            otherName={name}
            projectTitle={projectTitle}
            onClose={() => act("close")}
            onRate={() => {}}
            onReviewed={() => {
              act("reviewed");
              toast(RATE_THANKS, { duration: SAID_MS });
            }}
            onReviewRefused={(refused) => {
              act("refused");
              toast(refused.message, { tone: "error", duration: SAID_MS });
              // «already»: the store says what that review is now (shown, or taken down), never «written» on the refusal's word.
              if (refused.already) router.refresh();
            }}
            onReviewSending={(settled) => {
              act("sending");
              void settled.then(() => act("settled"));
            }}
          />
        </LazyBoxBoundary>
      )}
    </>
  );
}

/** A step of the card's, by its button. */
type Step = HireStep;

/** What a step left to do once it settles: the page it drew last, and whether the project is read again. */
interface Left { page?: MilestonesPage; refresh: boolean }

function HireCloseCard({ project, details, contractorPhone, hire, onFinished, children }: {
  project: { customerPhone: string; id: string; customerName: string };
  details: string;
  contractorPhone: string;
  hire: HireOnCard;
  /** A step finished the project here (`reviewOpensAfter`): the ended card then opens the review's box. */
  onFinished?: () => void;
  children?: ReactNode;
}) {
  const router = useRouter();
  const reduced = useReducedMotion() ?? false;
  const titleId = useId();
  const [confirm, question] = useConfirmStep();
  // The hire's page: the server's, and each step's answer after it. A read again of the page (a new server page) replaces it.
  const [page, setPage] = useState<MilestonesPage | null>(hire.page);
  const [served, setServed] = useState<MilestonesPage | null>(hire.page);
  if (hire.page !== served) {
    setServed(hire.page);
    setPage(hire.page);
  }
  // A chat a step opened, until the page's own read names it.
  const [opened, setOpened] = useState<string | null>(null);
  const chatId = hire.chatId ?? opened;
  // The step out (every button waits for it, the cancel too), and the one whose ✓ is showing.
  const [busy, setBusy] = useState<Step | null>(null);
  // «إلغاء المشروع» below tells this card while its cancel is out (D's CancelSending): every exit waits, as the app's `_cancelling`.
  const [cancelling, setCancelling] = useState(false);
  const [landed, setLanded] = useState<Step | null>(null);
  // State 4's question before the project is finished alone.
  const [alone, setAlone] = useState(false);
  const hold = useRef<number | null>(null);
  // A second press in the same moment, before the busy state has drawn, is not a second step.
  const out = useRef(false);
  useEffect(() => () => { if (hold.current !== null) window.clearTimeout(hold.current); }, []);

  const name = hire.contractorName;
  const close = hireCloseOf(page);
  const [door, act] = useReviewDoor(hire.review ?? null);
  const to: ChatWith | null = hire.contractorId ? { otherUserId: hire.contractorId, requestId: project.id } : null;
  const doors: HireCloseDoors = {
    page: (id) => readMilestones(id),
    askClose: (id) => askProjectClose(id),
    withdraw: (id) => withdrawProjectAsk(id),
    accept: (id, revision) => answerProjectAsk(id, { accept: true, revision }),
    openChat: (with_) => openChat(with_, hire.projectSummary),
  };

  /** One step at a time: its button spins while it is out; once it landed, its ✓ is read before the card moves on. */
  async function run(step: Step, go: (h: HireCloseHands) => Promise<boolean>) {
    if (out.current) return;
    out.current = true;
    setBusy(step);
    const left: Left = { refresh: false };
    const hands: HireCloseHands = {
      confirm,
      say: (text, tone) => void toast(text, { tone, duration: SAID_MS }),
      show: (p) => { left.page = p; },
      refresh: () => { left.refresh = true; },
      opened: setOpened,
    };
    let done = false;
    try {
      done = await go(hands);
    } catch {
      done = false;
    }
    const settle = () => {
      out.current = false;
      if (left.page !== undefined) setPage(left.page);
      setLanded(null);
      setBusy(null);
      if (left.refresh) router.refresh();
    };
    if (!done) return settle();
    if (reviewOpensAfter(step)) onFinished?.();
    setLanded(step);
    hold.current = window.setTimeout(settle, reduced ? 300 : STEP_DONE_MS);
  }

  async function ask() {
    const came: { outcome: AskOutcome } = { outcome: "stopped" };
    await run("ask", async (h) => (came.outcome = await askCloseSteps(chatId, name, to, doors, h)) === "asked");
    // The contractor can no longer answer: the project is finished alone instead, after its own warning.
    if (came.outcome === "alone") setAlone(true);
  }

  async function finishAlone() {
    // The server says WHICH refusal (a plan still unpaid, the contractor able to answer again…), and the project is read again with
    // the hire's page: the card draws what the server said.
    await run("alone", (h) => finishAloneSteps(async () => (await loadOffersEngine()).complete(project, details, contractorPhone), h));
  }

  const morph = (step: Step): MorphState => (landed === step ? "done" : busy === step ? "busy" : "idle");
  const waits = (step: Step) => cancelling || (busy !== null && busy !== step);
  const button = (step: Step, label: string, icon: ReactNode, onClick: () => void, variant: "primary" | "outline" = "primary") => (
    <MorphButton
      key={step}
      data-hire-step={step}
      state={morph(step)}
      doneLabel=""
      variant={variant}
      disabled={waits(step)}
      onClick={onClick}
      className="min-h-11 w-full justify-center rounded-2xl px-5 text-sm font-bold sm:w-auto sm:min-w-44 disabled:opacity-60"
    >
      {icon}
      {label}
    </MorphButton>
  );
  const waiting = close.stands === "mine" || close.stands === "theirs";

  return (
    <section
      data-hire-close={close.stands}
      aria-labelledby={titleId}
      className="rise-in relative mt-6 overflow-hidden rounded-3xl border border-card-edge bg-card p-5 shadow-soft sm:p-6"
    >
      {/* A soft brand glow behind the card's corner, brighter while a close waits on somebody. */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -end-20 -top-24 size-60 rounded-full blur-3xl transition-opacity duration-slow ${close.stands === "theirs" ? "bg-[#f5a524]/20" : "bg-accent/12"} ${waiting ? "opacity-100" : "opacity-60"}`}
      />
      <h2 id={titleId} className="relative flex items-center gap-2.5 text-base font-bold text-ink">
        <span className="grid size-8 place-items-center rounded-xl bg-tint text-accent"><FlagIcon /></span>
        {HIRE_CLOSE_TITLE}
        {waiting && (
          <span aria-hidden="true" className="relative ms-1 inline-flex size-2.5">
            {!reduced && <span className={`absolute inset-0 animate-ping rounded-full ${close.stands === "theirs" ? "bg-[#f5a524]" : "bg-accent"} opacity-60`} />}
            <span className={`relative inline-flex size-2.5 rounded-full ${close.stands === "theirs" ? "bg-[#f5a524]" : "bg-accent"}`} />
          </span>
        )}
      </h2>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={close.stands}
          className="relative"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.glide }}
        >
          <p data-hire-close-line className="mt-3 text-[15px] leading-relaxed text-ink-muted">{hireCloseLine(close, name, door.standing)}</p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            {close.stands === "none" && button("ask", HIRE_CLOSE_LABELS.done, <CheckIcon />, () => void ask())}
            {close.stands === "mine" && button("withdraw", HIRE_CLOSE_LABELS.withdraw, <UndoIcon />, () => {
              if (chatId !== null) void run("withdraw", (h) => withdrawCloseSteps(close.closing, chatId, doors, h));
            }, "outline")}
            {close.stands === "theirs" && (
              <>
                {button("accept", HIRE_CLOSE_LABELS.accept, <CheckIcon />, () => {
                  if (chatId !== null) void run("accept", (h) => acceptCloseSteps(chatId, doors, h));
                })}
                {/* To refuse it with a reason, or talk first: the refusal's sheet is the chat's. */}
                {chatId !== null && (
                  <Link
                    href={`/me/chats/${encodeURIComponent(chatId)}`}
                    data-hire-step="chat"
                    aria-disabled={busy !== null || cancelling || undefined}
                    className={`btn btn-outline min-h-11 w-full justify-center gap-2 rounded-2xl px-5 text-sm font-bold sm:w-auto sm:min-w-44 ${busy !== null || cancelling ? "pointer-events-none opacity-60" : ""}`}
                  >
                    <ChatIcon />
                    {HIRE_CLOSE_LABELS.chat}
                  </Link>
                )}
              </>
            )}
            {close.stands === "gone" && button("alone", HIRE_CLOSE_LABELS.done, <CheckIcon />, () => setAlone(true))}
          </div>
        </motion.div>
      </AnimatePresence>
      {/* «إلغاء المشروع» beside each state; it waits while a step of this card is out (a disabled fieldset holds its button). */}
      {children && (
        <CancelSending.Provider value={setCancelling}>
          <fieldset disabled={busy !== null} className="relative m-0 min-w-0 border-0 p-0">
            {children}
          </fieldset>
        </CancelSending.Provider>
      )}
      <ReviewDoorView door={door} act={act} review={hire.review ?? null} name={name} projectId={project.id} projectTitle={hire.projectSummary} />
      {question}
      <Dialog
        open={alone}
        onClose={() => setAlone(false)}
        role="alertdialog"
        tone="danger"
        title={FINISH_ALONE_WORDS.title}
        description={FINISH_ALONE_WORDS.body}
        actions={
          <>
            <button
              type="button"
              data-finish-alone="yes"
              className="btn btn-primary min-h-11 rounded-full px-6 text-sm font-extrabold"
              onClick={() => {
                setAlone(false);
                void finishAlone();
              }}
            >
              {FINISH_ALONE_WORDS.yes}
            </button>
            <button type="button" data-finish-alone="no" className="btn btn-outline min-h-11 rounded-full px-6 text-sm font-bold" onClick={() => setAlone(false)}>
              {FINISH_ALONE_WORDS.no}
            </button>
          </>
        }
      />
    </section>
  );
}

const ICON = "size-[1.15em] shrink-0";

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 21V4m0 0h11l-1.6 4L16 12H5" />
    </svg>
  );
}

/** The app's verified_outlined: a project done. */
function VerifiedIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l2.2 1.6 2.7-.2.9 2.6 2.3 1.5-.8 2.6.8 2.6-2.3 1.5-.9 2.6-2.7-.2L12 21l-2.2-1.6-2.7.2-.9-2.6-2.3-1.5.8-2.6-.8-2.6 2.3-1.5.9-2.6 2.7.2z" />
      <g className="check-draw"><path d="m8.8 12.2 2.2 2.2 4.3-4.6" /></g>
    </svg>
  );
}

/** The app's cancel_outlined: a project cancelled. */
function EndedIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </svg>
  );
}

/** The app's rate_review_outlined: «قيّم المقاول». */
function RateIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z" />
      <path d="m12 7 .9 1.9 2.1.3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.4 2.1-.3z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.3 2.4 2.4 4.6-5" />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 000 11H13" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v8a2.5 2.5 0 01-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 014 13.5z" />
    </svg>
  );
}

/** Firebase's card, as it was: «تأكيد إنجاز المشروع», asked once, then the build's engine. */
function FirebaseComplete({
  customerPhone,
  customerName,
  serviceDate,
  serviceDetails,
  contractorPhone,
}: {
  customerPhone: string;
  customerName: string;
  serviceDate: string;
  serviceDetails: string;
  contractorPhone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function complete() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadOffersEngine()).complete(
        { customerPhone, id: serviceDate, customerName }, serviceDetails, contractorPhone,
      );
      if (!done.ok) {
        setError(done.message);
        setBusy(false);
        // A project already finished in another tab, or not under way: read again (the W-2o review's N2).
        router.refresh();
        return;
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر تأكيد الإنجاز، برجاء المحاولة مرة أخرى");
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="mt-6">
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white"
        >
          تأكيد إنجاز المشروع
        </button>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-xl border border-black/10 p-4">
      <p className="text-sm">
        هل أنجز المقاول العمل؟ سيُغلق المشروع ويُضاف إلى أعماله المنجزة، ولا
        يمكن التراجع عن ذلك.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={complete}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? "جارٍ التأكيد…" : "نعم، تم الإنجاز"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setAsking(false)}
          className="rounded-xl border border-black/10 px-4 py-2.5 text-sm"
        >
          إلغاء
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
