// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Stars } from "@/components/Stars";
import { trapFocus } from "@/components/ui/logic";
import { EASE, FAST, SLOW, seconds } from "@/lib/motion";
import { oneDecimal, RATINGS_WORDS, TILE_WORDS } from "@/lib/models/ratings";
import { codePoints, cutTo } from "./replyBox";

/** How long «تم نشر ردك» stays on the button before the box closes over the answer, with reduced motion too: it takes the
 *  motion away, not the words (A16, 20 Nov 2026: with no hold the box faded out still saying «جارٍ الإرسال…»). */
export const DONE_HOLD_MS = 650;

/** What `send` answers when the page takes it from there (a refusal it says under the rating): the box closes at once, its words
 *  with it, and never says «تم نشر ردك». */
export const CLOSED_BY_PAGE = false;

/** ✕ «إغلاق» answers a 44px finger (A16, 20 Nov 2026: measured 36px at 390 and 1440): its 36px circle keeps its look, and its hit
 *  area runs 4px round it (36 + 4 + 4 = 44). */
export const CLOSE_HIT = "before:absolute before:-inset-1 before:rounded-full before:content-['']";

/** Tab and Shift+Tab kept inside the open box, which is `aria-modal`: from its last control to its first and back, and from the box
 *  itself (a press on its words gives it the focus) to its first or its last, never to the page under it. */
export function keepTabInside(e: Pick<React.KeyboardEvent<HTMLElement>, "key" | "shiftKey" | "currentTarget" | "preventDefault">) {
  if (e.key !== "Tab") return;
  const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("textarea:not([readonly]), button:not([disabled])"));
  const to = trapFocus(all.indexOf(document.activeElement as HTMLElement), all.length, e.shiftKey);
  if (to === null) return;
  e.preventDefault();
  all[to].focus();
}

/**
 * The box that answers one rating (review_widgets.dart's ReviewReplySheet): «ردك على تقييم {name}», the stars it gave, that the
 * answer shows to everybody and cannot be changed, the rating's words, the field (its hint, counted in code points up to the
 * kind's most), and «نشر الرد». It slides up on a spring over a dimmed page (a card in the middle on a wide screen) and keeps the
 * words until the send is done: while it is out the field is read only and the button says «جارٍ الإرسال…»; a failure worth another
 * try is said inside the box under the words; taken, the button turns into ✓ «تم نشر ردك» and the box closes over the answer.
 * `send` answers null when the answer was taken, the sentence to say in the box, or CLOSED_BY_PAGE for a refusal the page says
 * itself. Closing (✕, the dim, Escape) is refused while a send is out, so a send always ends where the reader can see it. Focus
 * stays in the box the whole time: the button that sends stays focusable while it is out (`aria-disabled`), and a press on the
 * box's words gives the box itself the focus, so Escape and Tab still reach it.
 */
export function ReplySheet({
  open, raterName, rate, body, max, send, onClose,
}: {
  open: boolean;
  raterName: string;
  rate: number;
  body: string;
  max: number;
  send: (text: string) => Promise<string | null | typeof CLOSED_BY_PAGE>;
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
    let said: string | null | typeof CLOSED_BY_PAGE;
    try {
      said = await send(clean);
    } catch {
      said = RATINGS_WORDS.replyFailed;
    }
    setSending(false);
    if (said === CLOSED_BY_PAGE) {
      setText("");
      setFailure(null);
      onClose();
      return;
    }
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
    }, DONE_HOLD_MS);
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
          // A press on the dim never takes the focus out of the box: while a send is out it does not close it.
          onMouseDown={(e) => e.preventDefault()}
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
            tabIndex={-1}
            onKeyDown={(e) => { if (e.key === "Escape") close(); else keepTabInside(e); }}
            className="pointer-events-auto max-h-[90dvh] outline-none w-full overflow-y-auto rounded-t-[1.75rem] border border-card-edge bg-card/95 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-float backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:max-w-lg sm:rounded-[1.75rem]"
          >
            <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line sm:hidden" />
            <div className="relative">
              <h2 id={titleId} className="px-8 text-center text-base font-extrabold text-ink">{TILE_WORDS.sheetTitle(raterName)}</h2>
              <button
                type="button"
                onClick={close}
                disabled={sending || done}
                aria-label="إغلاق"
                className={`absolute -top-1 end-0 grid size-9 place-items-center rounded-full text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent disabled:opacity-40 ${CLOSE_HIT}`}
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
              aria-disabled={sending || done || undefined}
              aria-busy={sending || undefined}
              data-state={done ? "done" : sending ? "sending" : "idle"}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-sm font-bold text-white shadow-soft transition-[transform,scale,box-shadow,background-color] duration-fast hover:shadow-lift active:scale-[0.98] aria-disabled:cursor-default aria-disabled:active:scale-100 data-[state=done]:bg-emerald-600"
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
