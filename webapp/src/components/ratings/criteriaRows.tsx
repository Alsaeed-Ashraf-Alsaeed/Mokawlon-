// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactNode } from "react";
import type { ReviewCriteria, ReviewCriterion } from "@/lib/models/reviewCompose";

/**
 * The detailed scores of one rating box: a row of five small stars per criterion of `list` (the contractor's four, or the
 * customer's four), each optional (review_widgets.dart's ReviewCriteriaInput, which both of the app's boxes share since 00a3833af).
 * A function returning elements, not a component: a box's own tree holds the rows, as it did when each box wrote them. `onPick`
 * hears the criterion and the star tapped; tapping the star already chosen clears the criterion (pickCriterion).
 */
export function criteriaRows(
  list: readonly { key: ReviewCriterion; label: string }[],
  scores: ReviewCriteria,
  onPick: (key: ReviewCriterion, score: number) => void,
): ReactNode {
  return (
    <div className="mt-2 flex flex-col gap-2">
      {list.map((c) => (
        <div key={c.key} className="flex items-center justify-between gap-3">
          <span className="text-sm">{c.label}</span>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${c.label}: ${n} من ٥`}
                aria-pressed={scores[c.key] === n}
                onClick={() => onPick(c.key, n)}
                className={`size-7 rounded-full text-sm transition-colors duration-fast ${
                  n <= (scores[c.key] ?? 0) ? "bg-accent text-white" : "bg-black/5 text-ink-faint"
                }`}
              >
                ★
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
