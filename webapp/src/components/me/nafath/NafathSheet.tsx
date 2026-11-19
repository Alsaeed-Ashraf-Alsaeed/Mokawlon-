// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The Nafath sheet (nafath_verify_sheet.dart as 21980554 leaves it): the national id, the two-digit number to pick in
 * تطبيق نفاذ with its countdown, and the word it ends on. It springs up from the foot of the screen (a centred card on a
 * wide one); the number pops in large, ringed by the time it has left; each phase cross-fades into the next. Transform
 * and opacity only, and none of it for a visitor who asked for reduced motion. The server is asked every 3 s while the
 * tab is shown, and at once when it is shown again. The id typed is sent once and never kept.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { keepDigits } from "@/lib/digits";
import { markNafathCookie } from "@/lib/nafath";
import {
  attemptOpen, landing, NAFATH_POLL_MS, NAFATH_SHEET_WORDS as W, nafathIdLooksValid, nafathMfaMessage, pollAttempt,
  retryOffered, startAttempt, timeLeft, type NafathAttempt,
} from "@/lib/nafathMfa";
import { EASE, MEDIUM, seconds } from "@/lib/motion";

type Phase = "id" | "number" | "done" | "failed";

const SPRING = { type: "spring", stiffness: 380, damping: 34, mass: 0.9 } as const;
const noSubscription = () => () => {};

/** The sheet over the page. `onClose` says whether the account came out verified. */
export function NafathSheet({ open, onClose, onVerified }: {
  open: boolean;
  onClose: (verified: boolean) => void;
  /** Once, on verified: the page reads the account again so the badge shows everywhere. */
  onVerified?: () => void;
}) {
  // A portal has nowhere to go in the server's HTML: drawn once the page is the browser's.
  const client = useSyncExternalStore(noSubscription, () => true, () => false);
  const reduce = useReducedMotion() ?? false;
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {open && <Sheet key="nafath-sheet" reduce={reduce} onClose={onClose} onVerified={onVerified} />}
    </AnimatePresence>,
    document.body,
  );
}

function Sheet({ reduce, onClose, onVerified }: { reduce: boolean; onClose: (verified: boolean) => void; onVerified?: () => void }) {
  const [phase, setPhase] = useState<Phase>("id");
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState("error");
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState<NafathAttempt | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [span, setSpan] = useState(1);
  const [hint, setHint] = useState(false);
  const phaseNow = useRef<Phase>("id");
  const asking = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const title = useId();

  const move = (to: Phase) => {
    phaseNow.current = to;
    setPhase(to);
  };
  const close = () => onClose(phaseNow.current === "done");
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

  // Escape closes, as every overlay here does, except while the id is on its way.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending) onClose(phaseNow.current === "done");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [sending, onClose]);

  useEffect(() => {
    if (phase === "id") input.current?.focus();
  }, [phase]);

  // The number's phase: the server asked every 3 s while the tab is shown, and at once when it is shown again; the
  // countdown ticks each second.
  const attemptId = attempt?.id ?? null;
  useEffect(() => {
    if (phase !== "number" || !attemptId) return;
    const ask = async () => {
      if (asking.current || document.visibilityState !== "visible") return;
      asking.current = true;
      try {
        const r = await pollAttempt(attemptId);
        // A poll that did not land is asked again on the next tick; the server closes the attempt in its time.
        if (!r.ok || phaseNow.current !== "number") return;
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
    // `verified` reads only refs and props that live as long as the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, attemptId]);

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
  const primary = "btn btn-primary w-full transition-transform duration-fast active:scale-[0.98] disabled:opacity-70";
  const secondary = "btn w-full border border-line bg-surface text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent";

  const R = 62;
  const C = 2 * Math.PI * R;
  const left = attempt ? Math.min(1, Math.max(0, (attempt.expiresAt - now) / span)) : 0;
  const binding = attempt?.status === "binding";

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" dir="rtl">
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0 : seconds(MEDIUM) }}
        onClick={() => !sending && close()}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className="relative w-full max-w-md overflow-hidden rounded-t-3xl border border-line/70 bg-surface p-6 pb-8 shadow-2xl sm:rounded-3xl"
        initial={reduce ? { opacity: 0 } : { y: "100%", opacity: 0.6 }}
        animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: "100%", opacity: 0.6 }}
        transition={reduce ? { duration: 0 } : SPRING}
      >
        <span aria-hidden="true" className="mx-auto mb-5 block h-1.5 w-12 rounded-full bg-line sm:hidden" />
        <AnimatePresence mode="wait" initial={false}>
          {phase === "id" && (
            <motion.div key="id" {...fade}>
              <h2 id={title} className="text-h3 font-bold">{W.idTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{W.idBody}</p>
              <form
                noValidate
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!sending) void send();
                }}
              >
                <label htmlFor={`${title}-id`} className="mb-2 block text-sm font-bold text-ink-muted">{W.idLabel}</label>
                <input
                  id={`${title}-id`}
                  ref={input}
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  value={id}
                  disabled={sending}
                  aria-invalid={error !== null}
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-center text-lg tracking-[0.3em] outline-none transition-colors duration-fast focus:border-accent"
                  // Arabic-Indic digits typed on an Arabic keyboard are digits too (the server takes Latin ones).
                  onChange={(e) => setId(keepDigits(e.target.value).slice(0, 10))}
                />
                {error && <p role="alert" className="rise-in mt-2 text-sm leading-relaxed text-red-700">{error}</p>}
                <button type="submit" disabled={sending} aria-busy={sending} className={`${primary} mt-4`}>
                  <span className="inline-flex items-center gap-2">
                    {sending && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                    {sending ? W.sending : W.send}
                  </span>
                </button>
                <button type="button" disabled={sending} onClick={close} className={`${secondary} mt-2`}>{W.cancel}</button>
              </form>
            </motion.div>
          )}

          {phase === "number" && attempt && (
            <motion.div key="number" {...fade} className="text-center">
              <h2 id={title} className="text-h3 font-bold">{W.numberTitle}</h2>
              <div className="relative mx-auto mt-6 grid size-36 place-items-center">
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
              <button type="button" onClick={openNafath} className={`${primary} mt-5`}>{W.openApp}</button>
              {hint && <p role="status" className="rise-in mt-2 text-xs leading-relaxed text-ink-faint">{W.openAppHint}</p>}
              <button type="button" onClick={close} className={`${secondary} mt-2`}>{W.close}</button>
            </motion.div>
          )}

          {phase === "done" && (
            <motion.div key="done" {...fade} className="text-center">
              <motion.span
                aria-hidden="true"
                className="mx-auto grid size-16 place-items-center rounded-full bg-green-100 text-3xl text-green-700"
                initial={reduce ? false : { scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 16 }}
              >
                ✓
              </motion.span>
              <h2 id={title} className="mt-3 text-h3 font-bold">{W.doneTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{W.doneBody}</p>
              <button type="button" onClick={() => onClose(true)} className={`${primary} mt-5`}>{W.finish}</button>
            </motion.div>
          )}

          {phase === "failed" && (
            <motion.div key="failed" {...fade} className="text-center">
              <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-orange-100 text-2xl text-orange-700">!</span>
              <h2 id={title} className="sr-only">{W.idTitle}</h2>
              <p role="alert" className="mt-3 text-sm leading-relaxed">{nafathMfaMessage(failure)}</p>
              {retryOffered(failure) && (
                <button
                  type="button"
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
              <button type="button" onClick={close} className={`${secondary} mt-2`}>{W.close}</button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
