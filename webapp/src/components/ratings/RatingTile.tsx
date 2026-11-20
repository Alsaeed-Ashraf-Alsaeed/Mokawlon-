// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { Stars } from "@/components/Stars";
import { MAX_STAGGER_INDEX, STAGGER } from "@/lib/motion";
import { criterionScore, oneDecimal, type RatingView } from "@/lib/models/ratings";
import { safeImageUrl } from "@/lib/safe";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PROFILE_WORDS, raterProfileHref } from "@/lib/models/publicProfile";

/** The grey of a comment's bubble and of its answer's, and of the thread between them, as Facebook draws them (review_widgets.dart's
 *  kReviewBubbleColor and kReviewThreadColor). */
const BUBBLE = "bg-[#F0F2F5]";
const THREAD = "#D5D9DE";
/** The rater's photo (36) and the column it stands in (44), which the thread's line and elbow hang from (ReviewTile's raterR). */
const RATER = 36;
/** The rater's 36px photo answers a 44px finger (A15, 20 Nov 2026): its hit area runs 4px round it, inside the 8px to the bubble. */
export const RATER_HIT = "relative before:absolute before:-inset-1 before:rounded-full before:content-['']";
const COLUMN = RATER + 8;
const REPLIER = 28;

function Avatar({ url, size }: { url: string; size: number }) {
  if (url === "") {
    return (
      <span
        aria-hidden="true"
        className="flex shrink-0 items-center justify-center rounded-full bg-tint text-accent"
        style={{ width: size, height: size }}
      >
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2.2c-4.1 0-8 2.1-8 5v1.3h16v-1.3c0-2.9-3.9-5-8-5z" />
        </svg>
      </span>
    );
  }
  return (
    <Image
      src={safeImageUrl(url)}
      alt=""
      width={size}
      height={size}
      sizes={`${size}px`}
      className="shrink-0 rounded-full bg-tint object-cover"
      style={{ width: size, height: size }}
    />
  );
}

/**
 * One rating, as a Facebook comment (the owner's design «B», 15 Nov 2026; review_widgets.dart's ReviewTile): on top what was
 * rated, its kind and title beside the stars, and the day; then the rater's photo and, in a grey bubble, the name and the words;
 * the detailed scores of a project rating under it; and, once answered, a line down from the photo whose elbow turns into the
 * answerer's photo, beside the answer in its own bubble under `replyLabel` («ردّك», «رد {name}») and its day. The line grows
 * down and the elbow draws in as the answer arrives (RatingsMotion). `action` is the way to answer, where there is one.
 * `answerRef`: the answer block, given the focus by the reader's own tile once they have answered (tabIndex −1: never in the Tab
 * order, but focusable).
 * The rater's photo opens their public profile (`/people/by-review/<id>`). No report control: the page names no account to report
 * (my_ratings_api.dart's toRateModel).
 */
export function RatingTile({
  r, replyLabel, replierImageUrl, focused = false, action, index = 0, answerRef,
}: {
  r: RatingView;
  replyLabel: string;
  replierImageUrl: string;
  focused?: boolean;
  action?: React.ReactNode;
  index?: number;
  answerRef?: React.Ref<HTMLDivElement>;
}) {
  const thread = r.reply !== "";
  return (
    <li
      id={`rating-${r.id}`}
      data-rating-id={r.id}
      data-focused={focused ? "" : undefined}
      className="rise-in relative scroll-mt-28"
      style={{ animationDelay: `${Math.min(index, MAX_STAGGER_INDEX) * STAGGER}ms` }}
    >
      {focused && (
        <span
          aria-hidden="true"
          className="mk-focus-ring pointer-events-none absolute -inset-1.5 rounded-[1.75rem] border-2 border-accent/60 bg-tint/40"
        />
      )}
      <article className="relative rounded-3xl border border-card-edge bg-card p-4 shadow-soft transition-shadow duration-medium hover:shadow-lift">
        <div className="flex items-center gap-2">
          <span className="shrink-0 rounded-full bg-tint/70 px-2.5 py-0.5 text-[11px] font-bold text-accent">{r.kindLabel}</span>
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{r.title}</p>
          <span className="inline-flex shrink-0 items-center gap-1">
            <Stars value={r.rate} size={13} animated />
            <span dir="ltr" className="text-xs font-bold text-ink tabular-nums">{oneDecimal(r.rate)}</span>
          </span>
        </div>
        {r.day && <p className="mt-0.5 text-[11px] text-ink-faint">{r.day}</p>}

        <div className="relative mt-3 pb-2">
          <div className="flex items-start gap-2">
            {/* The rater's photo opens the rater's public profile, through this rating (ratings_page.dart's onRaterTap, `by-review`). */}
            <Link
              href={raterProfileHref(r.id)}
              aria-label={`${PROFILE_WORDS.title} — ${r.raterName}`}
              data-rater-link
              className={`shrink-0 rounded-full transition-transform duration-fast hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${RATER_HIT}`}
            >
              <Avatar url={r.raterImageUrl} size={RATER} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className={`inline-block max-w-full rounded-[18px] ${BUBBLE} px-3 pb-2 pt-1.5`}>
                <p className="truncate text-[13px] font-bold text-ink">{r.raterName}</p>
                {r.body && <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-ink">{r.body}</p>}
              </div>
              {r.criteria.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {r.criteria.map((c) => (
                    <li
                      key={c.key}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-1 text-[11px] text-ink-muted"
                    >
                      {c.label}
                      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="text-amber-400">
                        <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
                      </svg>
                      <span dir="ltr" className="font-bold text-ink">{criterionScore(c.score)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {!thread && action}
            </div>
          </div>
          {thread && (
            <span
              aria-hidden="true"
              data-thread-line
              className="mk-thread-line absolute bottom-0 w-0.5 rounded-full"
              style={{ insetInlineStart: RATER / 2 - 1, top: RATER + 4, background: THREAD }}
            />
          )}
        </div>

        {thread && (
          <div data-reply ref={answerRef} tabIndex={answerRef ? -1 : undefined} className="flex items-start">
            <svg aria-hidden="true" width={COLUMN} height={REPLIER / 2} viewBox={`0 0 ${COLUMN} ${REPLIER / 2}`} fill="none" className="shrink-0">
              <path
                className="mk-thread-elbow"
                pathLength={1}
                d={`M${COLUMN - RATER / 2} 0 V${REPLIER / 2 - 10} Q${COLUMN - RATER / 2} ${REPLIER / 2} ${COLUMN - RATER / 2 - 10} ${REPLIER / 2} H0`}
                stroke={THREAD}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="mk-reply-in flex min-w-0 flex-1 items-start gap-2">
              <Avatar url={replierImageUrl} size={REPLIER} />
              <div className={`min-w-0 flex-1 rounded-[18px] ${BUBBLE} px-3 pb-2 pt-1.5`}>
                <p className="flex items-baseline gap-2">
                  <span className="truncate text-[13px] font-bold text-ink">{replyLabel}</span>
                  {r.replyDay && <span className="shrink-0 text-[10px] text-ink-faint">{r.replyDay}</span>}
                </p>
                <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-ink">{r.reply}</p>
              </div>
            </div>
          </div>
        )}
      </article>
    </li>
  );
}
