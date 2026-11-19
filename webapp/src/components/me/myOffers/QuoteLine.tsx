// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The offer itself on «عروضي»'s card, as the app's QuoteLine draws a contractor's own quote (quote_widgets.dart, the line
 * with no summary and no strip): the price — never «0 ريال», «السعر بعد المعاينة» where none was named — then the duration
 * and the materials, then the cost lines and the milestones where the contractor gave them, each with its own note when
 * it does not add up to the price. No marks (nothing to compare against), no tax, no validity. Pure markup.
 */
import {
  breakdownMatchesPrice, breakdownTotal, hasBreakdown, hasPrice, isStaged, MATERIALS_LABEL, stagedMatchesPrice, stagedTotal,
  type Application,
} from "@/lib/models/application";
import { formatRiyals } from "@/lib/models/priceTalk";
import {
  BREAKDOWN_LINES, QUOTE_NO_PRICE, breakdownMismatch, quoteDuration, stageDays, stagesHeading, stagesMismatch,
} from "@/lib/models/myOffers";
import { OfferIcon, type OfferIconName } from "./icons";

export function QuoteLine({ quote }: { quote: Application }) {
  const terms: { icon: OfferIconName; label: string }[] = [];
  if (quote.durationDays > 0) terms.push({ icon: "schedule", label: quoteDuration(quote.durationDays) });
  if (quote.materials !== "unspecified") terms.push({ icon: "materials", label: MATERIALS_LABEL[quote.materials] });
  const lines = BREAKDOWN_LINES.filter(([, field]) => quote[field] > 0);

  return (
    <div className="flex flex-col gap-2.5">
      {hasPrice(quote) ? (
        <p dir="rtl" className="text-[1.35rem] font-extrabold leading-none tracking-tight text-accent tabular-nums">
          {formatRiyals(quote.price)}
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted">
          <OfferIcon name="visitFirst" className="size-[15px]" />
          {QUOTE_NO_PRICE}
        </p>
      )}

      {terms.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {terms.map((t) => (
            <li key={t.icon} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
              <OfferIcon name={t.icon} className="size-3.5" />
              {t.label}
            </li>
          ))}
        </ul>
      )}

      {hasBreakdown(quote) && (
        <div className="rounded-xl bg-ground px-3.5 py-2.5 text-[13px]">
          <dl>
            {lines.map(([label, field]) => (
              <div key={field} className="flex items-center justify-between py-0.5">
                <dt className="text-ink-faint">{label}</dt>
                <dd className="font-semibold text-ink tabular-nums">{formatRiyals(quote[field])}</dd>
              </div>
            ))}
          </dl>
          {!breakdownMatchesPrice(quote) && (
            <p className="mt-1.5 text-xs text-red-700">{breakdownMismatch(breakdownTotal(quote))}</p>
          )}
        </div>
      )}

      {isStaged(quote) && (
        <div className="rounded-xl bg-tint/35 px-3.5 py-2.5">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-accent">
            <OfferIcon name="stages" className="size-3.5" />
            {stagesHeading(quote.proposedStages.length)}
          </p>
          <ol className="mt-1.5 flex flex-col gap-1.5">
            {quote.proposedStages.map((stage, i) => (
              <li key={`${stage.id}-${i}`}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 flex-1 font-semibold text-ink">{stage.title}</span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    {stage.durationDays > 0 && <span className="text-xs text-ink-faint">{stageDays(stage.durationDays)}</span>}
                    {stage.amount > 0 && <span className="font-bold text-accent tabular-nums">{formatRiyals(stage.amount)}</span>}
                  </span>
                </div>
                {stage.note !== "" && <p className="text-xs leading-relaxed text-ink-muted">{stage.note}</p>}
              </li>
            ))}
          </ol>
          {!stagedMatchesPrice(quote) && <p className="mt-1.5 text-xs text-red-700">{stagesMismatch(stagedTotal(quote))}</p>}
        </div>
      )}
    </div>
  );
}
