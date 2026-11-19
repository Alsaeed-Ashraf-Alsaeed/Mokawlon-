// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

// THE DEAL BANNER (S-H): the site half of mobile-app/lib/ui/widgets/deals/deal_tasks_banner.dart. The app draws it at the top of
// the home shell, over every tab, for as long as `GET /me/deal-tasks` lists something for the person; the site draws it under
// the header on every page (mounted once, in the root layout), sticky, so it is there while the page scrolls. Its × hides it
// until the list is read again (5d906f2e): on every page load, when the page is shown again (the tab back in view, a back-forward
// restore), after an answer or a rating here, and when a sign-in begins. A guest, and a build for Firebase, read nothing and draw nothing. One bounded read (at most
// ten of each list) per load or return; nothing is polled.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { dealTasksDoors } from "@/lib/api/dealTasks";
import { watchShown, type ShownTab } from "@/components/nav/ReadsAgainWhenShown";
import { STAR_PATH } from "@/components/Stars";
import { scoreLabel } from "@/lib/models/reviewCompose";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import { Sheet } from "@/components/ui/Sheet";
import { toast, type ToastTone } from "@/components/ui/toastStore";
import { useMediaQuery, WIDE } from "@/components/ui/useMedia";
import {
  BOX_SENDING, DEAL_NO, DEAL_RATE_BUTTON, DEAL_RATE_NOTE, DEAL_RATE_THANKS, DEAL_REVIEW_HINT, DEAL_REVIEW_MAX, DEAL_REVIEW_NOTE,
  DEAL_REVIEW_SEND, DEAL_TASK_DISMISS, DEAL_TASK_WAITING, DealTasksStore, cutReviewWords, dealReviewTitle, dealTaskMore,
  dealTaskQuestion, dealTaskRateTitle, dealTaskRatee, dealTaskYes, dealTasksTotal, firstDealTask, firstIsQuestion,
  answerFromBanner, followSignIn, rateFromBox, type DealTask, type DealTasksSnapshot,
} from "@/lib/models/dealTasks";

/** deal_tasks.dart `DealTasks.shared`: the site's one list, so every page draws the same rows. */
const shared = new DealTasksStore(dealTasksDoors);

/** review_widgets.dart `kStarGold`. */
export const STAR_GOLD = "#E8A33D";
/** The box's failure line, review_widgets.dart `sendFailureLine`. */
export const FAILURE_RED = "#C62828";
/** A SnackBar's four seconds. */
export const TOAST_MS = 4000;

/** What the banner says goes out as the site's toast (the app's SnackBar): a rating taken is thanked, anything else is a refusal. */
export const dealToastTone = (text: string): ToastTone => (text === DEAL_RATE_THANKS ? "success" : "error");
export const sayDealToast = (text: string): void => void toast(text, { tone: dealToastTone(text), duration: TOAST_MS });

/**
 * The list read again each time the page is shown again — the tab back in view, the browser's back-forward restore (D's
 * `watchShown`, the site's half of the app's ReadsAgainWhenShown) — as the app's shell reads it when the app comes back to the
 * front (home_page.dart, `DealTasks.refreshShared`), and only while someone is signed in. Not on a move between the site's pages:
 * the app reads it on none of its own. Returns the stop.
 */
export function readTasksWhenShown(store: Pick<DealTasksStore, "refresh">, signedIn: () => boolean, doc: ShownTab, win: ShownTab): () => void {
  return watchShown(() => {
    if (signedIn()) void store.refresh();
  }, doc, win);
}

/**
 * The list read again now, as the banner's own read again does: on a build for the new backend, while someone is signed in, and
 * never a failure for its caller (the app's `DealTasks.refreshShared`: «for the places that must never fail … the banner simply
 * stays as it was»).
 */
export function refreshTasksNow(store: Pick<DealTasksStore, "refresh">, signedIn: () => boolean): void {
  if (builtSignIn !== "api") return;
  try {
    if (signedIn()) void store.refresh();
  } catch {
    // Nothing for the caller to handle: the banner stays as it was and reads again at its next return.
  }
}

/**
 * The banner's tasks read again now — the app's `DealTasks.refreshShared()`, which the chat room's deal strip runs after each of
 * its calls, landed or refused (deal_cubit.dart `_call`: «what waits on this account moved … the shell's banner reads it again,
 * whether or not this room is still open»), so a deal answered in the room leaves the banner at once, not at its next read. For
 * the site's room (ChatRoomApi's `moved`). It takes nothing, whatever its caller hands it.
 */
export const refreshDealTasks = (): void => refreshTasksNow(shared, () => gateSignedIn);

/** What the banner's listening gate last heard of the sign-in, which `refreshDealTasks` asks: the mark is read in that gate
 *  alone, which hears a sign-in ended or refused (apiDoor.test.ts: every read of the mark is a gate that listens). */
let gateSignedIn = false;

/** Told by the banner each time its gate hears the sign-in. */
export function heardSignIn(now: boolean): void {
  gateSignedIn = now;
}

/** Where the row's words open: its chat, as the app's `PushService.openChatFor`. */
export const dealTaskChatHref = (task: DealTask): string => `/me/chats/${encodeURIComponent(task.threadId)}`;

export function DealTasksBanner({ store = shared }: { store?: DealTasksStore }) {
  const pathname = usePathname();
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // A gate that listens, as the site's others do: a sign-in or out navigates and every page drawn reads the mark again
  // (`usePathname` draws this banner again with each page), and a refresh refused in place tells it (`subscribeToMark`).
  const signedIn = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const held = useRef<boolean | null>(null);
  const signedInNow = useRef(signedIn);
  signedInNow.current = signedIn;
  void pathname;
  // The row the rating box was opened for, kept while the box closes so its title does not blank on the way out.
  const [box, setBox] = useState<{ task: DealTask; open: boolean } | null>(null);

  // Only a change of sign-in reads (or clears): a page drawn under the same sign-in reads nothing.
  useEffect(() => {
    if (builtSignIn !== "api") return;
    held.current = followSignIn(store, held.current, signedIn);
    heardSignIn(signedIn);
  }, [signedIn, store]);

  // The app reads the list again when it comes back to the front; the site, when the page is shown again.
  useEffect(() => {
    if (builtSignIn !== "api") return;
    return readTasksWhenShown(store, () => signedInNow.current, document, window);
  }, [store]);

  if (builtSignIn !== "api") return null;
  const say = sayDealToast;

  return (
    <>
      <DealTasksBannerView
        snap={snap}
        onYes={(task) => void answerFromBanner(store, task.dealId, true, say)}
        onNo={(task) => void answerFromBanner(store, task.dealId, false, say)}
        onRate={(task) => setBox({ task, open: true })}
        onDismiss={() => store.dismiss()}
      />
      {box !== null && (
        <DealReviewBox
          open={box.open}
          dealId={box.task.dealId}
          name={dealTaskRatee(box.task)}
          onClose={() => setBox((was) => (was === null ? was : { ...was, open: false }))}
          onSend={(stars, words) => rateFromBox(store, box.task.dealId, stars, words, say)}
        />
      )}
    </>
  );
}

interface ViewProps {
  snap: DealTasksSnapshot;
  onYes: (task: DealTask) => void;
  onNo: (task: DealTask) => void;
  onRate: (task: DealTask) => void;
  onDismiss: () => void;
}

/** What the banner draws for a snapshot: nothing when nothing waits or it was closed, else the first row. */
export function DealTasksBannerView({ snap, onYes, onNo, onRate, onDismiss }: ViewProps) {
  const reduce = useReducedMotion();
  const task = firstDealTask(snap.data);
  const shown = task !== null && !snap.dismissed;
  return (
    <AnimatePresence>
      {shown && (
        <motion.section
          key="dealTaskBanner"
          data-deal-banner=""
          aria-label={firstIsQuestion(snap.data) ? dealTaskQuestion(task) : dealTaskRateTitle(task)}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 28, mass: 0.9 }}
          className="sticky top-[var(--header-h)] z-30 border-b border-accent/30 bg-tint/55 backdrop-blur-md"
        >
          <BannerRow
            task={task}
            question={firstIsQuestion(snap.data)}
            others={dealTasksTotal(snap.data) - 1}
            busy={snap.busy !== null}
            reduce={reduce === true}
            onYes={() => onYes(task)}
            onNo={() => onNo(task)}
            onRate={() => onRate(task)}
            onDismiss={onDismiss}
          />
        </motion.section>
      )}
    </AnimatePresence>
  );
}

interface RowProps {
  task: DealTask;
  question: boolean;
  others: number;
  busy: boolean;
  reduce: boolean;
  onYes: () => void;
  onNo: () => void;
  onRate: () => void;
  onDismiss: () => void;
}

const primary =
  "inline-flex min-h-9 items-center justify-center rounded-[10px] bg-accent px-3.5 text-[13px] font-bold text-white shadow-sm " +
  "transition-[transform,scale,opacity] duration-fast hover:opacity-90 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";
const secondary =
  "inline-flex min-h-9 items-center justify-center rounded-[10px] border border-accent/50 bg-white/60 px-3.5 text-[13px] " +
  "font-bold text-accent transition-[transform,scale,opacity] duration-fast hover:bg-white active:scale-[0.97] disabled:opacity-50";

function BannerRow({ task, question, others, busy, reduce, onYes, onNo, onRate, onDismiss }: RowProps) {
  return (
    <div className="mx-auto flex max-w-wide flex-col gap-2 px-5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <Link href={dealTaskChatHref(task)} className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-0.5">
          <Pop reduce={reduce} gold={!question}>
            {question ? <HandshakeIcon /> : <StarIcon />}
          </Pop>
          <span className="min-w-0 flex-1">
            <span data-deal-title="" className="line-clamp-2 text-sm font-bold leading-snug text-ink group-hover:underline">
              {question ? dealTaskQuestion(task) : dealTaskRateTitle(task)}
            </span>
            <span className="block text-xs leading-relaxed text-ink-muted">{question ? DEAL_TASK_WAITING : DEAL_RATE_NOTE}</span>
          </span>
          {others > 0 && (
            <span data-deal-more="" className="shrink-0 rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-bold text-accent">
              {dealTaskMore(others)}
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={DEAL_TASK_DISMISS}
          title={DEAL_TASK_DISMISS}
          className="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-[transform,scale,background-color] duration-fast hover:bg-white/70 hover:text-ink active:scale-90 sm:order-last"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {question ? (
        <div className="flex gap-2 sm:w-80 sm:shrink-0">
          <button type="button" data-deal-yes="" disabled={busy} aria-busy={busy} onClick={onYes} className={`${primary} flex-[3]`}>
            {dealTaskYes(task)}
          </button>
          <button type="button" data-deal-no="" disabled={busy} onClick={onNo} className={`${secondary} flex-1`}>
            {DEAL_NO}
          </button>
        </div>
      ) : (
        <button type="button" data-deal-rate="" disabled={busy} aria-busy={busy} onClick={onRate} className={`${primary} sm:w-40 sm:shrink-0`}>
          {DEAL_RATE_BUTTON}
        </button>
      )}
    </div>
  );
}

/** The row's icon, popping in once with a brief celebratory overshoot as the banner lands. */
function Pop({ children, reduce, gold }: { children: ReactNode; reduce: boolean; gold: boolean }) {
  return (
    <motion.span
      aria-hidden="true"
      initial={reduce ? false : { scale: 0.4, rotate: -18, opacity: 0 }}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      transition={{ delay: seconds(FAST), duration: seconds(MEDIUM * 2), ease: EASE.pop }}
      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 shadow-sm"
      style={{ color: gold ? STAR_GOLD : "var(--color-accent)" }}
    >
      {children}
    </motion.span>
  );
}

/** Material's `handshake_outlined`, as a line drawing. */
function HandshakeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m11 17 2 2a1 1 0 1 0 3-3" />
      <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
      <path d="m21 3 1 11h-2" />
      <path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" />
      <path d="M3 4h8" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px]" fill="currentColor">
      <path d={STAR_PATH} />
    </svg>
  );
}

/**
 * deal_review_sheet.dart `DealReviewSheet`, in the site's own modal: a bottom sheet on a phone, as the app's
 * `showModalBottomSheet`, and a dialog on a wide screen. Either is a modal (`useModal`): focus moves in (to the first star),
 * Escape and the scrim close it, and focus goes back to «قيّم». A new deal's box starts empty (`key`); a closing one keeps what
 * it showed until it has left.
 */
export function DealReviewBox({ open, dealId, name, onClose, onSend }: {
  open: boolean;
  dealId: string;
  name: string;
  onClose: () => void;
  onSend: (rate: number, body: string) => Promise<string | null>;
}) {
  const wide = useMediaQuery(WIDE, true);
  const form = <DealReviewForm key={dealId} onClose={onClose} onSend={onSend} />;
  return wide ? (
    <Dialog open={open} onClose={onClose} title={dealReviewTitle(name)}>
      {form}
    </Dialog>
  ) : (
    <Sheet open={open} onClose={onClose} title={dealReviewTitle(name)} placement="bottom" size="sm">
      {form}
    </Sheet>
  );
}

/**
 * The box's stars and words, nothing else, once and for good. «أرسل التقييم» is off until a star is chosen; one send at a time,
 * the button saying «جارٍ الإرسال…» while it is out; the box closes only on a send that is done (`onSend` answers null), and a
 * failure worth another try is said inside it, above its button, with what was written kept (`SendsFromBox`). The words are
 * counted and cut in code points, the route's unit.
 */
export function DealReviewForm({ onClose, onSend }: { onClose: () => void; onSend: (rate: number, body: string) => Promise<string | null> }) {
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function send() {
    if (sending || stars < 1) return;
    setSending(true);
    setFailure(null);
    const said = await onSend(stars, words.trim());
    if (!alive.current) return;
    if (said === null) {
      onClose();
      return;
    }
    setSending(false);
    setFailure(said);
  }

  return (
    <DealReviewFormView
      stars={stars}
      words={words}
      sending={sending}
      failure={failure}
      onStar={setStars}
      onWords={(typed) => setWords(cutReviewWords(typed))}
      onSend={() => void send()}
    />
  );
}

/**
 * What the box draws for where it stands. Its send is the site's MorphButton (`ui/`): «أرسل التقييم» beside the app's send
 * arrow at rest, off until a star is chosen; while the send is out, the spinner and the app's own words «جارٍ الإرسال…» beside
 * it (`showBusyLabel`, review_widgets.dart `sendingFace`), in its colour (the app's `disabledBackgroundColor: sending ? accent`),
 * focus kept on it and a second press no second send; a failure brings it back to rest with the sentence above it. It shows no
 * ✓: the box closes on its answer, and the banner's toast says what the send came to — a rating taken or why not, which a
 * button that cannot tell the two apart must not.
 */
export function DealReviewFormView({ stars, words, sending, failure, onStar, onWords, onSend }: {
  stars: number;
  words: string;
  sending: boolean;
  failure: string | null;
  onStar: (stars: number) => void;
  onWords: (typed: string) => void;
  onSend: () => void;
}) {
  const reduce = useReducedMotion();
  return (
    <div>
      <div className="flex items-center justify-center gap-1.5" dir="rtl">
        {[1, 2, 3, 4, 5].map((n) => (
          <motion.button
            key={n}
            data-autofocus={n === 1 ? "" : undefined}
            type="button"
            aria-label={`${n} من ٥`}
            aria-pressed={stars === n}
            onClick={() => onStar(n)}
            whileTap={reduce ? undefined : { scale: 0.85 }}
            animate={reduce ? undefined : { scale: n <= stars ? 1.08 : 1 }}
            transition={{ duration: seconds(FAST), ease: EASE.pop }}
            className="grid size-11 place-items-center rounded-full"
            style={{ color: n <= stars ? STAR_GOLD : "var(--color-line)" }}
          >
            <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden="true"><path d={STAR_PATH} /></svg>
          </motion.button>
        ))}
      </div>
      <p aria-live="polite" className="mt-1.5 min-h-5 text-center text-[13px] font-bold text-accent">{scoreLabel(stars)}</p>
      <textarea
        value={words}
        onChange={(e) => onWords(e.target.value)}
        rows={4}
        placeholder={DEAL_REVIEW_HINT}
        aria-label={DEAL_REVIEW_HINT}
        className="mt-3 w-full resize-none rounded-2xl border border-line bg-white p-3 text-[13px] leading-relaxed outline-none transition-[box-shadow,border-color] duration-fast focus:border-accent focus:ring-2 focus:ring-accent/25"
      />
      <div className="flex items-start justify-between gap-3 text-[11px] leading-relaxed text-ink-muted">
        <span>{DEAL_REVIEW_NOTE}</span>
        <span className="shrink-0 tabular-nums">{Array.from(words).length} / {DEAL_REVIEW_MAX}</span>
      </div>
      {failure !== null && (
        <p role="alert" className="rise-in mt-2 text-center text-xs font-semibold leading-relaxed" style={{ color: FAILURE_RED }}>{failure}</p>
      )}
      <MorphButton
        data-deal-review-send=""
        state={sending ? "busy" : "idle"}
        busyLabel={BOX_SENDING}
        showBusyLabel
        doneLabel=""
        disabled={stars < 1}
        onClick={onSend}
        className="mt-4 w-full disabled:opacity-50 disabled:shadow-none"
      >
        <SendIcon />
        {DEAL_REVIEW_SEND}
      </MorphButton>
    </div>
  );
}

/** Material's `Icons.send`, which Flutter turns to point along the reading direction: leftward in this right-to-left page. */
function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[17px] shrink-0 rtl:-scale-x-100" fill="currentColor" aria-hidden="true">
      <path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" />
    </svg>
  );
}
