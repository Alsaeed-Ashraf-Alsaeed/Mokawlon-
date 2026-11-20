// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { askFirst } from "@/components/askFirst";
import { watchShown } from "@/components/nav/ReadsAgainWhenShown";
import { sayAlert, sayDone } from "@/components/properties/sayToast";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { myRequestsOnBoard } from "@/lib/api/requests";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import {
  BOARD_DELETE_ASK, BOARD_OWN, EDIT_DETAILS, EDIT_DETAILS_MAX, boardDoors, detailsCount, detailsProblem, detailsValid,
  ownProjectsFrom, type OwnProject,
} from "@/lib/models/boardOwn";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";

/**
 * A board card of the visitor's own project with the app's doors under it (`AskedServicesPage._row`, boardOwn.ts): «حذف»,
 * then «تعديل» while ownerMayEdit lets it. A board card names no customer, so which cards are the visitor's is ONE read for
 * the whole board — the visitor's own projects (D9), read when the first card asks and again only when the page is shown
 * again — never a read per card. A guest asks nothing and owns nothing, and a Firebase build draws the card alone.
 *
 * The card is drawn exactly as every other card; the doors rise in under it once the read says it is the visitor's. A
 * withdrawn project fades from the board at once (the app drops it from its list) and the board reads itself again.
 */
type Own = ReadonlyMap<string, OwnProject> | null;

/** The projects the visitor withdrew here, kept for the page so a card read back before the board catches up stays gone. */
const gone = new Set<string>();

/** The page's one copy of which projects are the visitor's: `null` until read, and for an account that did not answer. */
export const ownProjects = (() => {
  let own: Own = null;
  let inflight: Promise<void> | null = null;
  let unwatch: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = (): Promise<void> => {
    inflight ??= myRequestsOnBoard()
      .then((r) => {
        own = ownProjectsFrom(r);
      })
      .catch(() => {})
      .finally(() => {
        inflight = null;
        emit();
      });
    return inflight;
  };
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Read again whenever the page is shown again, by the page's own watch: one read per return, however many cards.
      if (!unwatch && typeof document !== "undefined" && typeof window !== "undefined") {
        unwatch = watchShown(() => void load(), document, window);
      }
      if (own === null) void load();
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: (): Own => own,
    /** Read again now: a refusal said the project moved on (`edit_hired`). */
    reload: (): Promise<void> => load(),
    /** The visitor's own withdrawal, kept at once so the card leaves before the board is read again. */
    forget(id: string) {
      const next = new Map(own ?? []);
      next.delete(id);
      own = next;
      gone.add(id);
      emit();
    },
    /** Whether the visitor withdrew this project here. */
    isGone: (id: string): boolean => gone.has(id),
    /** Tests only: forget the copy. */
    reset() {
      own = null;
      inflight = null;
      gone.clear();
      unwatch?.();
      unwatch = null;
    },
  };
})();

/** One board card, and under it the visitor's doors when it is theirs. The same elements for every visitor, so the cards
 *  a signed-in visitor's browser hydrates are not drawn again (nor their entrance replayed) when the mark is read.
 *
 *  The item is two rows of the board's grid, shared with the card beside it (a subgrid): the card's, then the doors'. So
 *  on a wide screen a card beside one of the visitor's keeps the height of the card, its strip level with theirs, and
 *  the doors' row under it stands empty, where it used to stretch by the doors' height. The doors' row is drawn under
 *  every card, empty but for the visitor's own, and carries the 24px between rows of cards (the board's list has no row
 *  gap of its own). A card with no project's id (Firebase's) is never the visitor's: it asks nothing. */
export function BoardCardItem({
  projectId,
  details,
  index,
  children,
}: {
  projectId: string;
  /** The description the card shows: what «تعديل»'s box opens on, as the app's opens on the row's. */
  details: string;
  index: number;
  children: React.ReactNode;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const asks = builtSignIn === "api" && marked && projectId !== "";
  // A guest's card, and a card no project's id names, subscribes to nothing: no read, no watch.
  const own = useSyncExternalStore(asks ? ownProjects.subscribe : unheard, asks ? ownProjects.snapshot : nobody, nobody);
  const reduced = !!useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  // Withdrawn here before: drawn no more, whatever an older page still says.
  const [left, setLeft] = useState(() => ownProjects.isGone(projectId));
  const mine = own?.get(projectId);
  if (left) return null;
  return (
    <li className="rise-in row-span-2 grid grid-rows-subgrid" style={{ "--i": index } as React.CSSProperties}>
      <motion.div
        initial={false}
        animate={leaving ? { opacity: 0, scale: 0.97 } : { opacity: 1, scale: 1 }}
        transition={{ duration: seconds(MEDIUM), ease: EASE.exit }}
        onAnimationComplete={() => {
          if (leaving) setLeft(true);
        }}
        data-own-card={mine ? "" : undefined}
        className="row-span-2 grid grid-rows-subgrid"
      >
        {children}
        <div data-doors-row="" className="pb-6">
          <AnimatePresence initial={false}>
            {mine && !leaving && (
              <OwnDoors
                key="doors"
                projectId={projectId}
                details={details}
                own={mine}
                reduced={reduced}
                onWithdrawn={() => (reduced ? setLeft(true) : setLeaving(true))}
              />
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </li>
  );
}

const unheard = () => () => {};
const nobody = (): Own => null;

/** The row under the card (`_cardAction` each): «حذف» in red, then «تعديل» in the brand's green while it may be edited
 *  (exported for its test). */
export function OwnDoors({
  projectId,
  details,
  own,
  reduced,
  onWithdrawn,
}: {
  projectId: string;
  details: string;
  own: OwnProject;
  reduced: boolean;
  onWithdrawn: () => void;
}) {
  const router = useRouter();
  const { canDelete, mayEdit } = boardDoors(own);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(details);
  const [sending, setSending] = useState<MorphState>("idle");

  const withdraw = async () => {
    setDeleting(true);
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const done = await apiRequestEngine.withdraw({ phone: "", id: projectId });
    setDeleting(false);
    if (!done.ok) {
      sayAlert(done.message);
      return;
    }
    // The app drops the project from its list and says nothing; the board is read again behind it.
    ownProjects.forget(projectId);
    onWithdrawn();
    router.refresh();
  };

  const publish = async () => {
    if (!detailsValid(text) || sending !== "idle") return;
    setSending("busy");
    const { editDetails } = await import("@/components/me/apiRequestEngine");
    const done = await editDetails(projectId, text);
    setSending("idle");
    setEditing(false);
    if (done.ok) {
      sayDone(EDIT_DETAILS.done);
      router.refresh();
      return;
    }
    sayAlert(done.message);
    // E-a: an offer was accepted after the card was drawn: the board is read again, and the card stops offering «تعديل».
    if (done.hired) {
      void ownProjects.reload();
      router.refresh();
    }
  };

  const problem = detailsProblem(text);
  // A phone's finger gets 44px (below sm); the 36px pill of the app's `_cardAction` from sm up, where a pointer taps it.
  const pill =
    "inline-flex min-h-9 max-sm:min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-[transform,scale,background-color,border-color] duration-fast active:scale-[0.97] disabled:opacity-60";
  return (
    <motion.div
      data-own-doors=""
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: seconds(reduced ? FAST : MEDIUM), ease: EASE.enter }}
      className="flex flex-wrap items-center gap-2 pt-2"
    >
      {canDelete && (
        <button
          type="button"
          data-own-door="delete"
          onClick={() => setAsking(true)}
          disabled={deleting}
          aria-busy={deleting || undefined}
          className={`${pill} border-danger/40 text-danger hover:border-danger/70 hover:bg-danger/[0.06]`}
        >
          {deleting ? <Spinner /> : <Glyph d="M5 7h14M10 11v6M14 11v6M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7M9.5 7V4.8h5V7" />}
          {BOARD_OWN.delete}
        </button>
      )}
      {mayEdit && (
        <button
          type="button"
          data-own-door="edit"
          onClick={() => {
            setText(details);
            setEditing(true);
          }}
          className={`${pill} border-accent/40 text-accent hover:border-accent/70 hover:bg-accent-soft`}
        >
          <Glyph d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3" />
          {BOARD_OWN.edit}
        </button>
      )}
      {askFirst({
        open: asking,
        words: { title: BOARD_DELETE_ASK.question, body: "", confirm: BOARD_DELETE_ASK.yes, cancel: BOARD_DELETE_ASK.no },
        tone: "danger",
        onConfirm: () => void withdraw(),
        onClose: () => setAsking(false),
      })}
      <Dialog
        open={editing}
        onClose={() => {
          if (sending === "idle") setEditing(false);
        }}
        title={EDIT_DETAILS.title}
        actions={
          <>
            <MorphButton
              state={sending}
              disabled={!detailsValid(text)}
              busyLabel={EDIT_DETAILS.publish}
              doneLabel={EDIT_DETAILS.done}
              onClick={() => void publish()}
              // Faded while it cannot send (the site's .btn draws a disabled button as an enabled one), as the app's
              // disabled «نشر» is greyed.
              className="min-h-11 flex-1 rounded-full px-6 text-sm font-extrabold disabled:opacity-60"
            >
              {EDIT_DETAILS.publish}
            </MorphButton>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={sending !== "idle"}
              className="btn btn-outline min-h-11 flex-1 rounded-full px-6 text-sm font-bold"
            >
              {EDIT_DETAILS.cancel}
            </button>
          </>
        }
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={EDIT_DETAILS_MAX}
          dir="rtl"
          aria-label={EDIT_DETAILS.title}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`own-details-${projectId}`}
          className="max-h-[15.5rem] min-h-[8.5rem] w-full resize-none overflow-y-auto rounded-xl border border-line bg-surface px-3.5 py-3 text-sm leading-relaxed outline-none transition-colors duration-fast [field-sizing:content] hover:border-accent/50 focus:border-accent aria-invalid:border-danger/60"
        />
        <p id={`own-details-${projectId}`} className="mt-1.5 flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-danger">{problem}</span>
          <span dir="ltr" className="tabular-nums text-ink-faint">{detailsCount(text)}</span>
        </p>
      </Dialog>
    </motion.div>
  );
}

function Glyph({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={d} />
    </svg>
  );
}

function Spinner() {
  return <span aria-hidden="true" className="size-[15px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}
