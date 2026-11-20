// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { replyToRating } from "@/lib/api/reviewReplies";
import { MEDIUM } from "@/lib/motion";
import { canReply, REPLY_MAX, riyadhDayOf, TILE_WORDS, type RatingView } from "@/lib/models/ratings";
import { RatingTile } from "./RatingTile";
import { CLOSED_BY_PAGE, ReplySheet } from "./ReplySheet";
import { replyOutcome, replyToSend } from "./replyBox";

/** «رد على التقييم» answers a 44px finger (A15, 20 Nov 2026): its 24px pill keeps its look, and its hit area runs 10px above and
 *  below it, as «عرض كل العروض على هذا المشروع» does on «العرض المقبول». */
export const REPLY_HIT = "relative before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-['']";

/**
 * One of the account's own ratings on «تقييماتي», answerable (ratings_page.dart's _RatingTile with answerRating): the tile, and under
 * a rating not yet answered «رد على التقييم», which opens the box. Taken, the answer is drawn in place under «ردّك» at once (the thread
 * grows down to it), and the page reads its ratings again; a refusal closes the box and is said under the rating, and when the rating
 * moved under it (answered elsewhere, taken down) the page reads again so the tile shows what is true now. `openAtStart`: the rating
 * a notice named (0458), whose box opens once it is in view, while it may still be answered. Focus comes back from the box to
 * «رد على التقييم», or, once the answer is taken and that button is gone, to the answer drawn in its place.
 */
export function AnswerableRatingTile({
  r, replyLabel, replierImageUrl, focused = false, index = 0, openAtStart = false,
}: {
  r: RatingView;
  replyLabel: string;
  replierImageUrl: string;
  focused?: boolean;
  index?: number;
  openAtStart?: boolean;
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [posted, setPosted] = useState<{ text: string; day: string } | null>(null);
  const [open, setOpen] = useState(false);
  // The box is mounted the first time it opens, and kept so it can slide away.
  const [armed, setArmed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // The answer just given, which takes the focus once it is drawn: the button that had it is gone (A16, 20 Nov 2026: it fell to
  // the page).
  const answer = useRef<HTMLDivElement>(null);
  // A taken answer waits for the box to close, so its thread grows down where the reader can see it.
  const taken = useRef<{ text: string; day: string } | null>(null);
  const show = () => {
    setArmed(true);
    setOpen(true);
  };
  const shown: RatingView = posted && r.reply === "" ? { ...r, reply: posted.text, replyDay: posted.day } : r;
  const answerable = canReply(shown);
  useEffect(() => {
    if (posted) answer.current?.focus({ preventScroll: true });
  }, [posted]);

  // A notice's rating: the box opens once the page has brought it into view (FocusRating), as the app's seek opens it.
  const atStart = useRef(openAtStart);
  useEffect(() => {
    if (!atStart.current || !canReply(r)) return;
    atStart.current = false;
    const t = window.setTimeout(show, reduced ? 0 : MEDIUM * 2);
    return () => window.clearTimeout(t);
  }, [r, reduced]);

  async function send(text: string): Promise<string | null | typeof CLOSED_BY_PAGE> {
    const clean = replyToSend(r.kind, text);
    if (clean === null) return null;
    const out = replyOutcome(clean, await replyToRating(r.kind, r.id, clean));
    if (out.kind === "retry") return out.say;
    if (out.kind === "done") {
      taken.current = { text: out.text, day: riyadhDayOf(out.at) };
      setSaid(null);
      return null;
    }
    // Refused: the box closes at once through onClose (focus back on the button), and the page says why under the rating.
    setSaid(out.say);
    if (out.moved) router.refresh();
    return CLOSED_BY_PAGE;
  }

  const action = (
    <>
      {answerable && (
        <button
          ref={opener}
          type="button"
          onClick={show}
          data-reply-button
          className={`group mt-1.5 flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-accent transition-[background-color,transform,scale] duration-fast hover:bg-accent-soft active:scale-95 ${REPLY_HIT}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-fast group-hover:-translate-x-0.5">
            <path d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z" transform="matrix(-1 0 0 1 24 0)" />
          </svg>
          {TILE_WORDS.reply}
        </button>
      )}
      {said && <p role="alert" className="rise-in mt-1.5 text-xs font-semibold text-[#C62828]">{said}</p>}
    </>
  );

  return (
    <>
      <RatingTile
        r={shown}
        replyLabel={replyLabel}
        replierImageUrl={replierImageUrl}
        focused={focused}
        index={index}
        action={action}
        answerRef={posted ? answer : undefined}
      />
      {armed && (
        <ReplySheet
          open={open}
          raterName={r.raterName}
          rate={r.rate}
          body={r.body}
          max={REPLY_MAX[r.kind]}
          send={send}
          onClose={() => {
            setOpen(false);
            const answer = taken.current;
            taken.current = null;
            if (!answer) {
              opener.current?.focus();
              return;
            }
            // Drawn at once, and the page read again behind it (the card, and the tile as the server now has it).
            setPosted(answer);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
