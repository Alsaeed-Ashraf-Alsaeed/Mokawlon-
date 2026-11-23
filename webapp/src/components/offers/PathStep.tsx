// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { CSSProperties, ReactNode } from "react";
import { StepGlyph } from "@/components/me/myQuote/icons";
import { TONE } from "@/components/me/myQuote/QuoteJourney";
import type { StepIcon, StepTone } from "@/lib/models/quoteJourney";

/** The bubble's leading edge keeps its step's colour at half strength (the app: the step's colour at alpha 0.5). */
const EDGE: Record<StepTone, string> = {
  accent: "border-accent/50",
  amber: "border-[#B26A00]/50",
  green: "border-[#2E7D32]/50",
  blue: "border-[#1565C0]/50",
  blueGrey: "border-[#546E7A]/50",
  grey: "border-[#757575]/50",
  greyDark: "border-[#616161]/50",
  red: "border-[#C62828]/50",
};

/**
 * One step of an offer's path, as the customer's card of the offer draws it (the app's path_step.dart: the step «مسار عرضك»
 * on the contractor's own page shares, and «مسار العرض» on the customer's card — the owner, 23 Nov 2026, first-hand: «The
 * stepper looks bad in the user side make it like the contractor side»): its dot on the start side, filled in the step's
 * colour where the step is `now` (what happened last, or what waits), tinted otherwise; the line down to the next step as
 * the content's start edge; the title, the line under it, a quoted message in a bubble edged in the step's colour, a tag of
 * whose move it is, and the step's own buttons or card (`children`).
 *
 * No hooks and no state: a server page draws it with no script, a client card the same. Every element is drawn in its
 * final state in the HTML; the entrance is the stylesheet's (`.rise-in`, transform and opacity, collapsed under reduced
 * motion).
 */
export function PathStep({
  id,
  index,
  title,
  sub,
  note,
  tag,
  icon,
  tone,
  now,
  last,
  children,
}: {
  /** The app's key for the step (talkMove0, offerPathVisit, offerPathOutcome): a hook for tests and for the page's own CSS. */
  id: string;
  /** Its place in the path, for the entrance's stagger. */
  index: number;
  title: string;
  sub?: string;
  note?: string;
  tag?: string;
  icon: StepIcon;
  tone: StepTone;
  now: boolean;
  /** The last step draws no line down from its dot. */
  last: boolean;
  children?: ReactNode;
}) {
  const colour = TONE[tone];
  return (
    <li
      data-step={id}
      data-now={now ? "" : undefined}
      className="rise-in relative ps-11"
      style={{ "--i": index } as CSSProperties}
    >
      {!last && <span aria-hidden="true" className="absolute bottom-0 start-[15px] top-8 w-[2px] rounded-full bg-black/[0.09]" />}
      <span
        aria-hidden="true"
        className={`absolute start-0 top-0 grid size-8 place-items-center rounded-full ${now ? `${colour.dot} text-white shadow-soft` : colour.soft}`}
      >
        <StepGlyph icon={icon} className="size-4" />
      </span>
      <div className={`min-h-8 pt-1 ${last ? "" : "pb-4"}`}>
        <p data-step-title="" className={`text-[13.5px] font-extrabold leading-snug ${now ? colour.ink : "text-ink"}`}>{title}</p>
        {sub ? (
          // A relative time is the server's when the page was drawn, and the browser's own a moment later: both were true.
          <p data-step-sub="" className="mt-0.5 text-[12px] leading-relaxed text-ink-muted" suppressHydrationWarning>{sub}</p>
        ) : null}
        {note ? (
          <p
            data-step-note=""
            className={`mt-1.5 rounded-xl border-s-[2.5px] bg-tint/60 px-3 py-2 text-[12.5px] leading-6 text-ink-muted ${EDGE[tone]}`}
          >
            {`«${note}»`}
          </p>
        ) : null}
        {tag ? <p data-step-tag="" className={`mt-1 text-[12px] font-extrabold ${colour.ink}`}>{tag}</p> : null}
        {children ? <div className="mt-2">{children}</div> : null}
      </div>
    </li>
  );
}
