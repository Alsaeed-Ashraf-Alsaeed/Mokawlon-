// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Stars } from "@/components/Stars";
import { isRated, overallCountLine, RATINGS_WORDS, type RatingTally } from "@/lib/models/ratings";
import { RatingNumber } from "./RatingNumber";
import { RatingsMotion } from "./RatingsMotion";

/**
 * The combined rating, as the account's own page and every public profile draw it (ratings_page.dart's RatingsOverallCard;
 * S-C1: the same card for everybody): the average big, «التقييم العام», its stars and «من 7 تقييمات»; «لا توجد تقييمات بعد»
 * for a person never rated. The number counts up and the stars fill in as it arrives. `footer` is what a profile puts under
 * it: the way to every rating.
 */
export function RatingsOverallCard({ rating, footer }: { rating: RatingTally; footer?: React.ReactNode }) {
  return (
    <div
      data-overall-card
      className="relative overflow-hidden rounded-3xl border border-card-edge bg-card/90 p-5 shadow-soft backdrop-blur supports-[backdrop-filter]:bg-card/75"
    >
      <RatingsMotion />
      <div aria-hidden="true" className="pointer-events-none absolute -end-16 -top-16 size-44 rounded-full bg-amber-300/20 blur-2xl" />
      {isRated(rating) ? (
        <div className="relative flex items-center gap-4">
          <RatingNumber value={rating.avg} className="text-5xl font-extrabold leading-none tracking-tight text-ink tabular-nums" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">{RATINGS_WORDS.overall}</p>
            <div className="mt-1.5">
              <Stars value={rating.avg} size={18} animated />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">{overallCountLine(rating.count)}</p>
          </div>
        </div>
      ) : (
        <p className="relative py-2 text-center text-sm font-semibold text-ink-muted">{RATINGS_WORDS.none}</p>
      )}
      {footer && <div className="relative mt-4 border-t border-line/60 pt-3">{footer}</div>}
    </div>
  );
}
