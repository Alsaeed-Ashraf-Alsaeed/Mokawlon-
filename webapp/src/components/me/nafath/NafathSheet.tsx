// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The Nafath sheet (nafath_verify_sheet.dart): the introduction (`intro`, the home's alone), the national id, the two-digit
 * number to pick in تطبيق نفاذ with its countdown, and the word it ends on — in the site's own modal: a bottom sheet on a
 * phone, as the app's `showModalBottomSheet`, and a dialog on a wide screen, as DealTasksBanner's DealReviewBox. Either is a
 * modal (`useModal`): focus moves in (to the phase's first answer: the national id, «توثيق الآن», «فتح تطبيق نفاذ»), and the
 * ×, the scrim, Escape and a drag down close it — none of them while the id is on its way. The title is the phase's and rises
 * in with it; the number pops in large, ringed by the time it has left; each phase cross-fades into the next, and the one it
 * moves to takes the focus. Transform and opacity only, and none of it for a visitor who asked for reduced motion. The
 * server is asked every 3 s while the tab is shown, and at once when it is shown again. The id typed is sent once and never
 * kept.
 *
 * Each opening starts afresh, as the app builds a new sheet each time it shows one (`openingPhase`): on a live number handed
 * in (`resume`), else on the introduction when it is asked for, else on the id. Opened by a door that publishes or contacts
 * (requireNafath), the id's step first says why (`why`, c4013f8db).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import { Sheet } from "@/components/ui/Sheet";
import { useMediaQuery, WIDE } from "@/components/ui/useMedia";
import { keepDigits } from "@/lib/digits";
import { GATE_OFF, markNafathCookie, nafathCopy, type NafathGate } from "@/lib/nafath";
import {
  attemptOpen, landing, NAFATH_POLL_MS, NAFATH_SHEET_WORDS as W, nafathIdLooksValid, nafathMfaMessage, openingPhase,
  pollAttempt, retryOffered, startAttempt, timeLeft, type NafathAttempt,
} from "@/lib/nafathMfa";
import { EASE, MEDIUM, seconds } from "@/lib/motion";

type Phase = "intro" | "id" | "number" | "done" | "failed";

export interface NafathSheetProps {
  open: boolean;
  /** Says whether the account came out verified. */
  onClose: (verified: boolean) => void;
  /** Once, on verified: the page reads the account again so the badge shows everywhere. */
  onVerified?: () => void;
  /** Opens on the introduction, «توثيق الآن» or «لاحقًا»: the home's prompt alone (NafathPrompt). */
  intro?: boolean;
  /** A live attempt to show again: the browser was closed while its number was up. */
  resume?: NafathAttempt | null;
  /** What the introduction says (nafathCopy). */
  gate?: NafathGate;
  /**
   * Why the sheet opened, said on the national id's step above its own line: a door that publishes or contacts asked
   * first (requireNafath, NAFATH_FIRST_LINE; the app's `why`). None from the home, «حسابي» and the property form, which
   * say it themselves.
   */
  why?: string;
}

/** The sheet over the page. A new round on every opening, so each starts afresh; a closing one keeps what it showed while it leaves. */
export function NafathSheet(props: NafathSheetProps) {
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState(props.open);
  if (props.open !== shown) {
    setShown(props.open);
    if (props.open) setRound((n) => n + 1);
  }
  return <NafathRound key={round} {...props} />;
}

function NafathRound({ open, onClose, onVerified, intro = false, resume = null, gate = GATE_OFF, why }: NafathSheetProps) {
  const reduce = useReducedMotion() ?? false;
  const wide = useMediaQuery(WIDE, true);
  const live = resume && attemptOpen(resume) ? resume : null;
  const [phase, setPhase] = useState<Phase>(() => openingPhase(intro, resume));
  // Moved on from the phase it opened on: the phase it moves to takes the focus (the modal gave the first one its own).
  const [moved, setMoved] = useState(false);
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState("error");
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState<NafathAttempt | null>(live);
  const [now, setNow] = useState(() => Date.now());
  const [span, setSpan] = useState(() => (live ? Math.max(1, live.expiresAt - Date.now()) : 1));
  const [hint, setHint] = useState(false);
  const phaseNow = useRef<Phase>(phase);
  const shownNow = useRef(open);
  const asking = useRef(false);
  const field = useId();

  useEffect(() => {
    shownNow.current = open;
  }, [open]);

  const move = (to: Phase) => {
    phaseNow.current = to;
    setPhase(to);
    setMoved(true);
  };
  // Every way out — the ×, the scrim, Escape, a drag down, «إلغاء», «لاحقًا», «إغلاق» — and none while the id is on its way.
  const close = () => {
    if (!sending) onClose(phaseNow.current === "done");
  };
  const verified = () => {
    move("done");
    markNafathCookie(true);
    onVerified?.();
  };
  const show = (a: NafathAttempt) => {
    const t = Date.now();
    setAttempt(a);
    setNow(t);
    setSpan(Math.max(1, a.expiresAt - t));
    setHint(false);
    move("number");
  };

  // The number's phase: the server asked every 3 s while the tab is shown, and at once when it is shown again; the
  // countdown ticks each second. Nothing once the sheet is closed.
  const attemptId = attempt?.id ?? null;
  useEffect(() => {
    if (!open || phase !== "number" || !attemptId) return;
    const ask = async () => {
      if (asking.current || document.visibilityState !== "visible") return;
      asking.current = true;
      try {
        const r = await pollAttempt(attemptId);
        // A poll that did not land is asked again on the next tick; the server closes the attempt in its time. One that
        // lands after the sheet closed is heard by nobody, as the app's closed sheet hears none.
        if (!r.ok || !shownNow.current || phaseNow.current !== "number") return;
        const next = landing(r.value, Date.now());
        if (next.phase === "done") verified();
        else if (next.phase === "number") setAttempt(next.attempt);
        else {
          setFailure(next.failure);
          move("failed");
        }
      } finally {
        asking.current = false;
      }
    };
    const poll = window.setInterval(ask, NAFATH_POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const back = () => {
      if (document.visibilityState === "visible") void ask();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", back);
    };
    // `verified` and `move` read only refs, setters and props that live as long as the round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase, attemptId]);

  async function send() {
    const typed = id.trim();
    if (!nafathIdLooksValid(typed)) {
      setError(nafathMfaMessage("invalid_national_id"));
      return;
    }
    setSending(true);
    setError(null);
    const r = await startAttempt(typed);
    setSending(false);
    if (!r.ok) {
      if (r.code === "already_verified") verified();
      else setError(nafathMfaMessage(r.code));
      return;
    }
    setId("");
    if (r.value.status === "verified") verified();
    else if (attemptOpen(r.value)) show(r.value);
    else {
      setFailure(r.value.status);
      move("failed");
    }
  }

  function openNafath() {
    setHint(false);
    window.location.href = "nafath://";
    // Still here a moment later: no app answered the link (a computer, or no تطبيق نفاذ) — say where to look.
    window.setTimeout(() => {
      if (document.visibilityState === "visible") setHint(true);
    }, 1500);
  }

  const fade = reduce
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : {
      initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 },
      transition: { duration: seconds(MEDIUM), ease: EASE.enter },
    };
  const primary = "btn btn-primary w-full transition-transform duration-fast active:scale-[0.98]";
  const secondary = "btn w-full border border-line bg-surface text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent disabled:opacity-60";

  const copy = nafathCopy(gate);
  const heading = phase === "intro" ? copy.title : phase === "number" ? W.numberTitle : phase === "done" ? W.doneTitle : W.idTitle;
  // The phase's own title, rising in with it. The app's failure has none on screen; it is read out, as the dialog's name.
  const title = <span key={phase} className={phase === "failed" ? "sr-only" : "rise-in block"}>{heading}</span>;

  const R = 62;
  const C = 2 * Math.PI * R;
  const left = attempt ? Math.min(1, Math.max(0, (attempt.expiresAt - now) / span)) : 0;
  const binding = attempt?.status === "binding";

  const body = (
    <AnimatePresence mode="wait" initial={false}>
      {phase === "intro" && (
        <Step key="intro" focus={moved} motionProps={fade}>
          <p className="text-sm leading-relaxed text-ink-muted">{copy.body}</p>
          <button type="button" data-autofocus="" onClick={() => move("id")} className={`${primary} mt-5`}>{W.introCta}</button>
          <button type="button" onClick={close} className={`${secondary} mt-2`}>{W.later}</button>
        </Step>
      )}

      {phase === "id" && (
        <Step key="id" focus={moved} motionProps={fade}>
          {why && <p data-nafath="why" className="mb-2 text-[15px] leading-relaxed text-ink">{why}</p>}
          <p className="text-sm leading-relaxed text-ink-muted">{W.idBody}</p>
          <form
            noValidate
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!sending) void send();
            }}
          >
            <label htmlFor={`${field}-id`} className="mb-2 block text-sm font-bold text-ink-muted">{W.idLabel}</label>
            <input
              id={`${field}-id`}
              data-autofocus=""
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              value={id}
              // Read-only rather than disabled while it is on its way, so the focus stays where it was.
              readOnly={sending}
              aria-invalid={error !== null}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-center text-lg tracking-[0.3em] outline-none transition-colors duration-fast focus:border-accent"
              // Arabic-Indic digits typed on an Arabic keyboard are digits too (the server takes Latin ones).
              onChange={(e) => setId(keepDigits(e.target.value).slice(0, 10))}
            />
            {error && <p role="alert" className="rise-in mt-2 text-sm leading-relaxed text-red-700">{error}</p>}
            {/* The app's button says «جارٍ الإرسال…» while the id is out, and no ✓ after: the sheet moves on to the number. */}
            <MorphButton
              type="submit"
              state={sending ? "busy" : "idle"}
              busyLabel={W.sending}
              showBusyLabel
              doneLabel={W.send}
              className="mt-4 w-full"
            >
              {W.send}
            </MorphButton>
            <button type="button" disabled={sending} onClick={close} className={`${secondary} mt-2`}>{W.cancel}</button>
          </form>
        </Step>
      )}

      {phase === "number" && attempt && (
        <Step key="number" focus={moved} motionProps={fade} className="text-center">
          <div className="relative mx-auto mt-1 grid size-36 place-items-center">
            {!reduce && !binding && (
              <motion.span
                aria-hidden="true"
                className="absolute inset-3 rounded-full bg-accent/15"
                animate={{ scale: [1, 1.18, 1], opacity: [0.6, 0, 0.6] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            <svg aria-hidden="true" viewBox="0 0 144 144" className="absolute inset-0 -rotate-90">
              <circle cx="72" cy="72" r={R} fill="none" strokeWidth="6" className="stroke-line" />
              <circle
                cx="72" cy="72" r={R} fill="none" strokeWidth="6" strokeLinecap="round"
                className={binding ? "stroke-green-600" : "stroke-accent"}
                strokeDasharray={C}
                strokeDashoffset={binding ? 0 : C * (1 - left)}
              />
            </svg>
            <motion.span
              key={attempt.random}
              dir="ltr"
              className="relative text-6xl font-black tabular-nums text-accent"
              initial={reduce ? false : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 18 }}
            >
              {attempt.random}
            </motion.span>
          </div>
          <p className="mt-4 text-sm text-ink-muted" aria-live="polite">
            {binding ? W.binding : W.endsIn(timeLeft(attempt.expiresAt, now))}
          </p>
          <button type="button" data-autofocus="" onClick={openNafath} className={`${primary} mt-5`}>{W.openApp}</button>
          {hint && <p role="status" className="rise-in mt-2 text-xs leading-relaxed text-ink-faint">{W.openAppHint}</p>}
          <button type="button" onClick={close} className={`${secondary} mt-2`}>{W.close}</button>
        </Step>
      )}

      {phase === "done" && (
        <Step key="done" focus={moved} motionProps={fade} className="text-center">
          <motion.span
            aria-hidden="true"
            className="mx-auto grid size-16 place-items-center rounded-full bg-green-100 text-3xl text-green-700"
            initial={reduce ? false : { scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 16 }}
          >
            ✓
          </motion.span>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">{W.doneBody}</p>
          <button type="button" data-autofocus="" onClick={() => onClose(true)} className={`${primary} mt-5`}>{W.finish}</button>
        </Step>
      )}

      {phase === "failed" && (
        <Step key="failed" focus={moved} motionProps={fade} className="text-center">
          <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-orange-100 text-2xl text-orange-700">!</span>
          <p role="alert" className="mt-3 text-sm leading-relaxed">{nafathMfaMessage(failure)}</p>
          {retryOffered(failure) && (
            <button
              type="button"
              data-autofocus=""
              className={`${primary} mt-5`}
              onClick={() => {
                setAttempt(null);
                setError(null);
                move("id");
              }}
            >
              {W.retry}
            </button>
          )}
          <button type="button" data-autofocus={retryOffered(failure) ? undefined : ""} onClick={close} className={`${secondary} mt-2`}>{W.close}</button>
        </Step>
      )}
    </AnimatePresence>
  );

  return wide ? (
    <Dialog open={open} onClose={close} title={title}>
      {body}
    </Dialog>
  ) : (
    <Sheet open={open} onClose={close} title={title} placement="bottom" size="sm">
      {body}
    </Sheet>
  );
}

/**
 * One phase, cross-fading in and out. Arriving after the sheet moved on (`focus`), it gives the focus to its first answer
 * (`[data-autofocus]`), as the modal gives it to the first phase's once it has noted what opened it, so the focus can go back.
 */
function Step({ focus, motionProps, className, children }: {
  focus: boolean;
  motionProps: Record<string, unknown>;
  className?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) root.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    // On arrival only: a phase is drawn anew each time the sheet moves on to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <motion.div ref={root} {...motionProps} className={className}>
      {children}
    </motion.div>
  );
}
