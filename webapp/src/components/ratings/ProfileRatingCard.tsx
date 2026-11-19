// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Stars } from "@/components/Stars";
import { ratingCountInBrackets } from "@/lib/arabicCount";
import {
  CARD_WORDS, KIND_WORDS, RATING_KINDS, isRated, oneDecimal, summaryOf, type RatingKind, type RatingSummary, type RatingTally,
} from "@/lib/models/ratings";
import { RatingNumber } from "./RatingNumber";
import { RatingsMotion } from "./RatingsMotion";

/** Where the card goes: the account's own ratings, where it answers them (profile_page.dart's `_openRatings` → RatingsPage). A
 *  literal here and not OwnRatingsLink's constant: that module is a client one, and a value imported from it into a server
 *  component arrives as a client reference, not as the string. */
export const PROFILE_RATINGS_HREF = "/me/ratings";

/** What the hub hands the card: the account's summary as `/me` serves it (MeView.ratings), or null where it is not served. */
export type ProfileRatings = RatingSummary | null;

/**
 * «التقييمات», the account's own ratings card under the «حسابي» header (profile_rating_card.dart's ProfileRatingCard; S-R, the
 * owner, 12 and 14 Nov 2026): the overall big, the average of the kinds that have ratings, its stars and «التقييم العام (3
 * تقييمات)», and under it one row per kind, its stars, its average and its count, or «لا توجد بعد». With none at all it says
 * «لا توجد تقييمات بعد» once and still opens the page. Pressing it opens «تقييماتي». The numbers come with the hub's own read of
 * the account (core's readMe), so drawing it costs no read; with no summary served (`null`) it shows its name and the way in,
 * and no number it did not count.
 *
 * The overall counts up and its stars fill in as the card arrives, and the rows follow it one by one; the reduced-motion rule of
 * globals.css stops the CSS, and RatingNumber draws the figure as it is.
 */
export function ProfileRatingCard({ summary }: { summary: ProfileRatings }) {
  const s = summary ? summaryOf(summary) : null;
  const all = s?.overall ?? null;
  return (
    <Link
      href={PROFILE_RATINGS_HREF}
      spinner={false}
      data-profile-rating-card
      className="panel lift group relative block overflow-hidden p-5"
    >
      <RatingsMotion />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -end-20 -top-20 size-48 rounded-full bg-amber-300/20 blur-2xl transition-transform duration-slow ease-emphasized group-hover:scale-110"
      />
      <span className="relative flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-500 transition-transform duration-medium ease-pop group-hover:rotate-12 group-hover:scale-110">
          <StarIcon />
        </span>
        <span className="min-w-0 flex-1 font-bold text-ink">{CARD_WORDS.title}</span>
        <ChevronIcon />
      </span>
      {all && !isRated(all) && (
        <span data-rating-none className="relative mt-2 block text-sm text-ink-muted">
          {CARD_WORDS.none}
        </span>
      )}
      {s && all && isRated(all) && (
        <span className="relative mt-4 grid gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center">
          <span data-rating-overall className="flex items-center gap-4">
            <RatingNumber value={all.avg} className="text-5xl font-extrabold leading-none tracking-tight text-ink tabular-nums" />
            <span className="min-w-0">
              <Stars value={all.avg} size={18} animated />
              <span className="mt-1.5 block truncate text-xs text-ink-muted">
                {`${CARD_WORDS.overall} ${ratingCountInBrackets(all.count)}`}
              </span>
            </span>
          </span>
          <span className="block border-t border-line/60 pt-3 sm:border-s sm:border-t-0 sm:ps-5 sm:pt-0">
            {RATING_KINDS.map((kind, i) => (
              <KindRow key={kind} kind={kind} rating={s[kind]} index={i} />
            ))}
          </span>
        </span>
      )}
    </Link>
  );
}

/** One kind under the overall: its name, then its stars, average and count, or that it has none yet. */
function KindRow({ kind, rating, index }: { kind: RatingKind; rating: RatingTally; index: number }) {
  return (
    <span
      data-rating-kind={kind}
      className="mk-row-in flex items-center gap-2 py-1"
      style={{ animationDelay: `${200 + index * 70}ms` }}
    >
      <span className="min-w-[4.5rem] truncate text-xs font-semibold text-ink">{KIND_WORDS[kind].plural}</span>
      {isRated(rating) ? (
        <>
          <Stars value={rating.avg} size={12} animated />
          <span dir="ltr" className="text-xs font-bold text-ink tabular-nums">
            {oneDecimal(rating.avg)}
          </span>
          <span className="text-[0.6875rem] text-ink-muted tabular-nums">({rating.count})</span>
        </>
      ) : (
        <span className="text-[0.6875rem] text-ink-faint">{CARD_WORDS.kindNone}</span>
      )}
    </span>
  );
}

function StarIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

/** The app's chevron_left: in a right-to-left page it points onwards, and nudges that way on hover. */
function ChevronIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 text-ink-faint transition-transform duration-medium ease-emphasized group-hover:-translate-x-1"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}
