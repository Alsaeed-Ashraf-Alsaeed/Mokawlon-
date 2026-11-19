// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Stars } from "@/components/Stars";
import { EASE, FAST, SLOW, seconds } from "@/lib/motion";
import { oneDecimal, RATINGS_WORDS, TILE_WORDS } from "@/lib/models/ratings";
import { codePoints, cutTo } from "./replyBox";

/** How long «تم نشر ردك» stays on the button before the box closes over the answer. */
export const DONE_HOLD_MS = 650;

/** Tab and Shift+Tab kept inside the open box, which is `aria-modal`. */
function keepTabInside(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "Tab") return;
  const all = e.currentTarget.querySelectorAll<HTMLElement>("textarea:not([readonly]), button:not([disabled])");
  if (all.length === 0) return;
  const first = all[0];
  const last = all[all.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * The box that answers one rating (review_widgets.dart's ReviewReplySheet): «ردك على تقييم {name}», the stars it gave, that the
 * answer shows to everybody and cannot be changed, the rating's words, the field (its hint, counted in code points up to the
 * kind's most), and «نشر الرد». It slides up on a spring over a dimmed page (a card in the middle on a wide screen) and keeps the
 * words until the send is done: while it is out the field is read only and the button says «جارٍ الإرسال…»; a failure worth another
 * try is said inside the box under the words; taken, the button turns into ✓ «تم نشر ردك» and the box closes over the answer.
 * `send` answers null when the answer was taken, or the sentence to say in the box. Closing (✕, the dim, Escape) is refused while
 * a send is out, so a send always ends where the reader can see it.
 */
export function ReplySheet({
  open, raterName, rate, body, max, send, onClose,
}: {
  open: boolean;
  raterName: string;
  rate: number;
  body: string;
  max: number;
  send: (text: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const titleId = useId();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setMounted(true), []);

  // The page under the box does not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, [open]);

  // Closed without sending, the words go with the box, as the app's sheet's do.
  const close = () => {
    if (sending || done) return;
    setText("");
    setFailure(null);
    onClose();
  };

  async function submit() {
    const clean = text.trim();
    if (clean === "" || sending || done) return;
    setSending(true);
    setFailure(null);
    let said: string | null;
    try {
      said = await send(clean);
    } catch {
      said = RATINGS_WORDS.replyFailed;
    }
    setSending(false);
    if (said !== null) {
      setFailure(said);
      field.current?.focus();
      return;
    }
    setDone(true);
    window.setTimeout(() => {
      setDone(false);
      setText("");
      setFailure(null);
      onClose();
    }, reduced ? 0 : DONE_HOLD_MS);
  }

  const panel = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: seconds(FAST) } }
    : {
        initial: { y: "100%", opacity: 0.4 },
        animate: { y: 0, opacity: 1 },
        exit: { y: "100%", opacity: 0, transition: { duration: seconds(FAST), ease: EASE.exit } },
        transition: { type: "spring" as const, visualDuration: seconds(SLOW), bounce: 0.22 },
      };

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="scrim"
          aria-hidden="true"
          onClick={close}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: seconds(FAST) }}
          className="fixed inset-0 z-[80] bg-deep/45 backdrop-blur-[2px]"
        />
      )}
      {open && (
        <div key="frame" className="pointer-events-none fixed inset-0 z-[81] flex items-end justify-center sm:items-center sm:p-6">
          <motion.div
            {...panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-reply-sheet
            onKeyDown={(e) => { if (e.key === "Escape") close(); else keepTabInside(e); }}
            className="pointer-events-auto max-h-[90dvh] w-full overflow-y-auto rounded-t-[1.75rem] border border-card-edge bg-card/95 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-float backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:max-w-lg sm:rounded-[1.75rem]"
          >
            <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line sm:hidden" />
            <div className="relative">
              <h2 id={titleId} className="px-8 text-center text-base font-extrabold text-ink">{TILE_WORDS.sheetTitle(raterName)}</h2>
              <button
                type="button"
                onClick={close}
                disabled={sending || done}
                aria-label="إغلاق"
                className="absolute -top-1 end-0 grid size-9 place-items-center rounded-full text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent disabled:opacity-40"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </svg>
              </button>
            </div>
            <p data-sheet-stars className="mt-1.5 flex items-center justify-center gap-1.5">
              <Stars value={rate} size={16} animated />
              <span dir="ltr" className="text-xs font-bold text-ink-muted tabular-nums">{oneDecimal(rate)}</span>
            </p>
            <p className="mt-2 text-center text-xs leading-relaxed text-ink-muted">{TILE_WORDS.sheetNote}</p>
            {body && (
              <p data-sheet-body className="mt-4 line-clamp-4 whitespace-pre-line rounded-2xl bg-[#F0F2F5] px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
                {body}
              </p>
            )}
            <label className="mt-4 block">
              <span className="sr-only">{TILE_WORDS.reply}</span>
              <textarea
                ref={field}
                autoFocus
                rows={4}
                value={text}
                readOnly={sending || done}
                onChange={(e) => setText(cutTo(e.target.value, max))}
                placeholder={TILE_WORDS.sheetHint}
                className="block w-full resize-none rounded-2xl border border-line bg-white px-3.5 py-3 text-sm leading-relaxed text-ink outline-none transition-shadow duration-fast placeholder:text-ink-faint focus:border-accent focus:shadow-[0_0_0_4px_var(--color-accent-soft)] read-only:opacity-70"
              />
            </label>
            <p dir="ltr" className="mt-1 text-end text-[11px] text-ink-faint tabular-nums">{codePoints(text)}/{max}</p>
            <AnimatePresence initial={false}>
              {failure && (
                <motion.p
                  key={failure}
                  role="alert"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: seconds(FAST) }}
                  className="mt-2 text-center text-xs font-semibold leading-relaxed text-[#C62828]"
                >
                  {failure}
                </motion.p>
              )}
            </AnimatePresence>
            <button
              type="button"
              onClick={submit}
              disabled={sending || done}
              aria-busy={sending || undefined}
              data-state={done ? "done" : sending ? "sending" : "idle"}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-sm font-bold text-white shadow-soft transition-[transform,box-shadow,background-color] duration-fast hover:shadow-lift active:scale-[0.98] disabled:cursor-default data-[state=done]:bg-emerald-600"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={done ? "done" : sending ? "sending" : "idle"}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: seconds(FAST) }}
                  className={`inline-flex items-center gap-2 ${sending ? "animate-pulse" : ""}`}
                >
                  {done && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                  {done ? RATINGS_WORDS.replyDone : sending ? TILE_WORDS.sending : TILE_WORDS.send}
                </motion.span>
              </AnimatePresence>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
