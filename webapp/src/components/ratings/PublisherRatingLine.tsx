// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Stars } from "@/components/Stars";
import { ratingCountInBrackets } from "@/lib/arabicCount";
import { CARD_WORDS, isRated, oneDecimal, summaryOf, type RatingSummary } from "@/lib/models/ratings";
import { RatingsMotion } from "./RatingsMotion";

/**
 * The publisher's stars on an ad's own page, the property's and the good's (profile_rating_card.dart's PublisherRatingLine; the
 * owner, 14 Nov 2026: «Show the publisher's stars on the property page and the goods page … that is where the buyer decides
 * whether to trust them»): the overall of their profile's card, its stars filling in, the number and how many ratings in all,
 * «4.8 (12 تقييمًا)»; «لا توجد تقييمات بعد» beside an empty star for a person never rated. It sits under the publisher's name
 * and opens nothing of its own. The numbers come with the ad's own read (core's advertiserRatings / sellerRatings).
 */
export function PublisherRatingLine({ summary }: { summary: RatingSummary }) {
  const all = summaryOf(summary).overall;
  if (!isRated(all)) {
    return (
      <span data-publisher-stars="none" className="mt-1.5 flex items-center gap-1 text-xs text-ink-faint">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path strokeLinejoin="round" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
        </svg>
        {CARD_WORDS.none}
      </span>
    );
  }
  return (
    <span data-publisher-stars="rated" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <RatingsMotion />
      <Stars value={all.avg} size={14} animated />
      <span dir="ltr" className="text-sm font-bold text-ink tabular-nums">
        {oneDecimal(all.avg)}
      </span>
      <span className="text-xs text-ink-muted">{ratingCountInBrackets(all.count)}</span>
    </span>
  );
}
