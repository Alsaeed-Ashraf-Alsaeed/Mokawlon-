// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * How many have opened an advert, «N مشاهدة», for its owner (VIEW-COUNTS, the counter on the new backend): the app's
 * words in «إعلاناتي» (my_sponsored_ads_page.dart's `_statusLine`, `'${ad.views} مشاهدة'`) and on its owner's advert
 * page (sponsored_ad_page.dart's `_facts`). Drawn only once somebody has — none yet is no chip, as the app's
 * `views > 0` — under each row of «إعلاناتي» and «بضائعي». The figure as the app writes it: plain digits, no grouping.
 */

/** The word after the figure, as the Dart writes it. */
export const VIEWS_WORD = "مشاهدة";

/** «N مشاهدة», the app's `'${views} مشاهدة'`. */
export function viewsLabel(views: number): string {
  return `${views} ${VIEWS_WORD}`;
}

export function ViewsChip({ views }: { views: number }) {
  if (!(views > 0)) return null;
  return (
    <span
      data-views=""
      className="inline-flex items-center gap-1.5 self-start rounded-full border border-card-edge bg-ground px-2.5 py-1 text-xs text-ink-faint tabular-nums"
    >
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      {viewsLabel(views)}
    </span>
  );
}
