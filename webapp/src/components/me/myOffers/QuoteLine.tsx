// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The offer itself, as the app's QuoteLine draws it (quote_widgets.dart, ff3b3cf67): the price — never «0 ريال», «السعر بعد
 * المعاينة» where none was named — then when the work runs (the period with its days, or an older offer's days; no
 * materials chip), then «تفصيل السعر» over the contractor's own lines (an older offer's four cost lines in their old
 * words) with «سعر بالبنود» where the price is their sum and the price as sent once a talk moved it, then the milestones,
 * each name · amount · when it ends, then «الضمان: …» last. Each box says so when its figures do not add up. «عروضي»'s
 * card draws the whole line; the customer's offer card (OffersList) draws its own price strip and chips, then
 * `QuoteDetails`. No marks (nothing to compare against), no tax, no validity. Pure markup.
 */
import {
  breakdownMatchesPrice, breakdownTotal, hasBreakdown, hasPrice, isStaged, shownPriceLines, stagedMatchesPrice, stagedTotal,
  type Application,
} from "@/lib/models/application";
import { formatRiyals } from "@/lib/models/priceTalk";
import { riyadhToday, stageEndLabel } from "@/lib/models/quoteTerms";
import {
  PARTS_TAG, QUOTE_NO_PRICE, breakdownMismatch, offerTermChip, priceLinesTitle, stagesHeading, stagesMismatch, warrantyLine,
} from "@/lib/models/myOffers";
import { OfferIcon } from "./icons";

export function QuoteLine({ quote, today = riyadhToday() }: { quote: Application; today?: string }) {
  const term = offerTermChip(quote, today);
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

      {term !== null && (
        <ul className="flex flex-wrap gap-1.5">
          <li data-offer-period className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
            <OfferIcon name="schedule" className="size-3.5 shrink-0" />
            <span className="min-w-0">{term}</span>
          </li>
        </ul>
      )}

      <QuoteDetails quote={quote} today={today} />
    </div>
  );
}

/** «تفصيل السعر», the milestones and «الضمان», in the app's order: the part of QuoteLine both cards draw alike. */
export function QuoteDetails({ quote, today, className = "flex flex-col gap-2.5" }: { quote: Application; today: string; className?: string }) {
  const lines = shownPriceLines(quote);
  const staged = isStaged(quote);
  if (!hasBreakdown(quote) && !staged && quote.warranty === "") return null;
  return (
    <div className={className}>
      {hasBreakdown(quote) && (
        // Two totals that differ by 30% stop being a mystery once one says «مواد 80,000» and the other «مواد 55,000». A zero
        // line means "not broken out", not "free".
        <div data-offer-price-lines className="rounded-xl bg-ground px-3.5 py-2.5 text-[13px]">
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="min-w-0 font-bold text-ink">{priceLinesTitle(quote)}</p>
            {quote.priceMode === "parts" && (
              <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent">{PARTS_TAG}</span>
            )}
          </div>
          <dl>
            {lines.map((line, i) => (
              <div key={`${line.label}-${i}`} className="flex items-center justify-between gap-3 py-0.5">
                <dt className="min-w-0 text-ink-faint">{line.label}</dt>
                <dd className="shrink-0 font-semibold text-ink tabular-nums">{formatRiyals(line.amount)}</dd>
              </div>
            ))}
          </dl>
          {!breakdownMatchesPrice(quote) && (
            <p className="mt-1.5 text-xs text-red-700">{breakdownMismatch(breakdownTotal(quote))}</p>
          )}
        </div>
      )}

      {staged && (
        // The schedule the milestones open on if this offer wins: the thing the customer will actually pay against.
        <div data-offer-stages className="rounded-xl bg-tint/35 px-3.5 py-2.5">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-accent">
            <OfferIcon name="stages" className="size-3.5" />
            {stagesHeading(quote.proposedStages.length)}
          </p>
          <ol className="mt-1.5 flex flex-col gap-1.5">
            {quote.proposedStages.map((stage, i) => {
              const end = stageEndLabel(stage, today);
              return (
                <li key={`${stage.id}-${i}`}>
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 flex-1 font-semibold text-ink">{stage.title}</span>
                    {stage.amount > 0 && <span className="shrink-0 font-bold text-accent tabular-nums">{formatRiyals(stage.amount)}</span>}
                  </div>
                  {end !== "" && <p className="text-xs text-ink-faint">{end}</p>}
                  {stage.note !== "" && <p className="text-xs leading-relaxed text-ink-muted">{stage.note}</p>}
                </li>
              );
            })}
          </ol>
          {!stagedMatchesPrice(quote) && <p className="mt-1.5 text-xs text-red-700">{stagesMismatch(stagedTotal(quote))}</p>}
        </div>
      )}

      {quote.warranty !== "" && (
        <p data-offer-warranty className="flex items-start gap-1.5 text-[13px] leading-relaxed text-ink">
          <OfferIcon name="check" className="mt-0.5 size-3.5 shrink-0 text-accent" />
          <span className="min-w-0">{warrantyLine(quote.warranty)}</span>
        </p>
      )}
    </div>
  );
}
