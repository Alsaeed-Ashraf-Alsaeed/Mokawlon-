// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

// THE DEAL BANNER (S-H): the site half of mobile-app/lib/ui/widgets/deals/deal_tasks_banner.dart. The app draws it at the top of
// the home shell, over every tab, for as long as `GET /me/deal-tasks` lists something for the person; the site draws it under
// the header on every page (mounted once, in the root layout), sticky, so it is there while the page scrolls. Its × hides it
// until the list is read again (5d906f2e): on every page load, when the tab comes back into view, after an answer or a rating
// here, and when a sign-in begins. A guest, and a build for Firebase, read nothing and draw nothing. One bounded read (at most
// ten of each list) per load or return; nothing is polled.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { dealTasksDoors } from "@/lib/api/dealTasks";
import { readAgainOnReturn } from "@/components/me/notifications/NoticesReadAgain";
import { STAR_PATH } from "@/components/Stars";
import { scoreLabel } from "@/lib/models/reviewCompose";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import {
  BOX_SENDING, DEAL_NO, DEAL_RATE_BUTTON, DEAL_RATE_NOTE, DEAL_REVIEW_HINT, DEAL_REVIEW_MAX, DEAL_REVIEW_NOTE,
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
const TOAST_MS = 4000;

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
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [rating, setRating] = useState<DealTask | null>(null);

  // Only a change of sign-in reads (or clears): a page drawn under the same sign-in reads nothing.
  useEffect(() => {
    if (builtSignIn !== "api") return;
    held.current = followSignIn(store, held.current, signedIn);
  }, [signedIn, store]);

  // The app reads the list again when it comes back to the front; the site, when the tab comes back into view.
  useEffect(() => {
    if (builtSignIn !== "api") return;
    return readAgainOnReturn(() => {
      if (signedInNow.current) void store.refresh();
    });
  }, [store]);

  useEffect(() => {
    if (toast === null) return;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  if (builtSignIn !== "api") return null;
  const say = (text: string) => setToast((was) => ({ text, n: (was?.n ?? 0) + 1 }));

  return (
    <>
      <DealTasksBannerView
        snap={snap}
        onYes={(task) => void answerFromBanner(store, task.dealId, true, say)}
        onNo={(task) => void answerFromBanner(store, task.dealId, false, say)}
        onRate={setRating}
        onDismiss={() => store.dismiss()}
      />
      <AnimatePresence>
        {rating !== null && (
          <DealReviewBox
            key={rating.dealId}
            name={dealTaskRatee(rating)}
            onClose={() => setRating(null)}
            onSend={(stars, words) => rateFromBox(store, rating.dealId, stars, words, say)}
          />
        )}
      </AnimatePresence>
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[72] flex justify-center px-4">
        <AnimatePresence>
          {toast !== null && (
            <motion.p
              key={toast.n}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
              className="max-w-md rounded-2xl bg-ink px-4 py-3 text-center text-sm font-medium text-white shadow-lg"
            >
              {toast.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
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
  "transition-[transform,opacity] duration-fast hover:opacity-90 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";
const secondary =
  "inline-flex min-h-9 items-center justify-center rounded-[10px] border border-accent/50 bg-white/60 px-3.5 text-[13px] " +
  "font-bold text-accent transition-[transform,opacity] duration-fast hover:bg-white active:scale-[0.97] disabled:opacity-50";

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
          className="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-[transform,background-color] duration-fast hover:bg-white/70 hover:text-ink active:scale-90 sm:order-last"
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
 * deal_review_sheet.dart `DealReviewSheet`: the stars and the words, nothing else, once and for good. «أرسل التقييم» is off
 * until a star is chosen; one send at a time, the button saying «جارٍ الإرسال…» while it is out; the box closes only on a send
 * that is done (`onSend` answers null), and a failure worth another try is said inside it, above its button, with what was
 * written kept (`SendsFromBox`). The words are counted and cut in code points, the route's unit.
 */
export function DealReviewBox({ name, onClose, onSend }: { name: string; onClose: () => void; onSend: (rate: number, body: string) => Promise<string | null> }) {
  const reduce = useReducedMotion();
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    first.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      alive.current = false;
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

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
    <motion.div
      className="fixed inset-0 z-[71] flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: seconds(FAST) }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deal-review-title"
        initial={reduce ? { opacity: 0 } : { y: 48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: 32, opacity: 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 32 }}
        className="w-full max-w-md rounded-t-[20px] bg-card p-4 shadow-2xl sm:rounded-[20px] sm:p-6"
      >
        <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-full bg-black/15 sm:hidden" />
        <h2 id="deal-review-title" className="text-center text-lg font-bold text-ink">{dealReviewTitle(name)}</h2>
        <div className="mt-4 flex items-center justify-center gap-1.5" dir="rtl">
          {[1, 2, 3, 4, 5].map((n) => (
            <motion.button
              key={n}
              ref={n === 1 ? first : undefined}
              type="button"
              aria-label={`${n} من ٥`}
              aria-pressed={stars === n}
              onClick={() => setStars(n)}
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
          onChange={(e) => setWords(cutReviewWords(e.target.value))}
          rows={4}
          placeholder={DEAL_REVIEW_HINT}
          aria-label={DEAL_REVIEW_HINT}
          className="mt-3 w-full resize-none rounded-xl border border-line bg-white p-3 text-[13px] leading-relaxed outline-none transition-[box-shadow,border-color] duration-fast focus:border-accent focus:ring-2 focus:ring-accent/25"
        />
        <div className="flex items-start justify-between gap-3 text-[11px] leading-relaxed text-ink-muted">
          <span>{DEAL_REVIEW_NOTE}</span>
          <span className="shrink-0 tabular-nums">{Array.from(words).length} / {DEAL_REVIEW_MAX}</span>
        </div>
        {failure !== null && (
          <p role="alert" className="mt-2 text-center text-xs font-semibold leading-relaxed" style={{ color: FAILURE_RED }}>{failure}</p>
        )}
        <button
          type="button"
          onClick={() => void send()}
          disabled={stars < 1 || sending}
          aria-busy={sending}
          className={`mt-3 inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-white transition-[transform,opacity] duration-fast active:scale-[0.98] ${
            sending ? "" : "disabled:opacity-50"
          }`}
        >
          {sending ? BOX_SENDING : DEAL_REVIEW_SEND}
        </button>
      </motion.div>
    </motion.div>
  );
}
