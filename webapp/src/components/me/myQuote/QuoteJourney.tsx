// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «عرضي على هذا المشروع», design C (the owner, 16 Nov 2026: «C», of seven rendered; the app's quote_journey.dart at
 * 74970d0a): the offer's path first («مسار عرضك»: what happened, and what waits now, with its buttons in its step, and a
 * line that fills down to where the offer stands), then the offer as sent («العرض كما أرسلته»: the price, its terms and
 * its breakdown), the payment stages, and the contractor's message.
 *
 * A server component: every word is drawn on the server; the pieces that act — the answers to a price, the visit's
 * card — come in as `answers` and `visit`, and only the path's line and those pieces run in the browser.
 */
import type { CSSProperties, ReactNode } from "react";
import { CountUp } from "@/components/motion/CountUp";
import {
  JOURNEY_TITLES,
  WAITS_ON_YOU,
  BREAKDOWN_TITLE,
  breakdownOf,
  currentStep,
  quoteJourneySteps,
  sentRows,
  stageLines,
  waitsOnYou,
  type JourneyPieces,
  type MyQuote,
  type QuoteStep,
  type StepTone,
} from "@/lib/models/quoteJourney";
import { quoteStanding, type QuoteTone } from "@/components/quote/myQuoteStanding";
import { riyadhToday } from "@/lib/models/quoteTerms";
import { JourneySegment } from "./JourneyRail";
import { SectionGlyph, StepGlyph, type SectionIcon } from "./icons";

/** The app's colours for a step: the brand, the customer's amber, an agreement's green, a visit's blue, a refusal. */
export const TONE: Record<StepTone, { ink: string; dot: string; soft: string; ring: string }> = {
  accent: { ink: "text-accent", dot: "bg-accent", soft: "bg-accent-soft text-accent", ring: "bg-accent/35" },
  amber: { ink: "text-[#B26A00]", dot: "bg-[#B26A00]", soft: "bg-[#FBF0E0] text-[#B26A00]", ring: "bg-[#B26A00]/35" },
  green: { ink: "text-[#2E7D32]", dot: "bg-[#2E7D32]", soft: "bg-[#E6F2E7] text-[#2E7D32]", ring: "bg-[#2E7D32]/35" },
  blue: { ink: "text-[#1565C0]", dot: "bg-[#1565C0]", soft: "bg-[#E3EDF9] text-[#1565C0]", ring: "bg-[#1565C0]/35" },
  blueGrey: { ink: "text-[#546E7A]", dot: "bg-[#546E7A]", soft: "bg-[#EBEFF1] text-[#546E7A]", ring: "bg-[#546E7A]/30" },
  grey: { ink: "text-[#757575]", dot: "bg-[#757575]", soft: "bg-[#EFEFEF] text-[#757575]", ring: "bg-[#757575]/30" },
  greyDark: { ink: "text-[#616161]", dot: "bg-[#616161]", soft: "bg-[#ECECEC] text-[#616161]", ring: "bg-[#616161]/30" },
  red: { ink: "text-[#C62828]", dot: "bg-[#C62828]", soft: "bg-[#FBE9E9] text-[#C62828]", ring: "bg-[#C62828]/30" },
};

/** The status at the path's head (the app's myQuoteStatus, the bar's quoteStanding), in its own colour. */
const STATUS_TONE: Record<QuoteTone, string> = {
  accepted: "bg-[#2E7D32]/10 text-[#2E7D32]",
  withdrawn: "bg-[#546E7A]/10 text-[#546E7A]",
  notPicked: "bg-[#616161]/10 text-[#616161]",
  refused: "bg-[#D32F2F]/10 text-[#D32F2F]",
  waiting: "bg-[#EF6C00]/10 text-[#EF6C00]",
};

export function QuoteJourney({
  quote,
  project,
  pieces,
  answers,
  visit,
  outcome,
  now,
}: {
  quote: MyQuote;
  project: { applicationsCount: number; isOpen: boolean };
  pieces: JourneyPieces;
  answers?: ReactNode;
  visit?: ReactNode;
  outcome?: ReactNode;
  now: Date;
}) {
  const steps = quoteJourneySteps(quote, project, pieces, now);
  const current = currentStep(steps);
  const status = quoteStanding(quote);
  const rows = sentRows(quote, now);
  const split = breakdownOf(quote);
  const stages = stageLines(quote, riyadhToday(now));
  const message = quote.message.trim();
  const slots = { answers, visit, outcome };

  return (
    <div className="flex flex-col gap-5">
      <Section
        id="quote-path"
        title={JOURNEY_TITLES.path}
        icon="route"
        index={0}
        trailing={
          <span
            data-status={status.tone}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${STATUS_TONE[status.tone]}`}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {status.label}
          </span>
        }
      >
        <ol className="mt-1">
          {steps.map((s, i) => (
            <Step
              key={`${i}-${s.title}`}
              step={s}
              index={i}
              last={i === steps.length - 1}
              current={i === current}
              filled={i < current}
              slot={s.slot ? slots[s.slot] : null}
            />
          ))}
        </ol>
      </Section>

      <Section id="quote-sent" title={JOURNEY_TITLES.sent} icon="description" index={1}>
        <dl className="divide-y divide-line/60">
          {rows.map((r) =>
            r.block ? (
              // A text that may run long (the warranty, up to 120 characters): its name, and the text under it across the row.
              <div key={r.key} data-row={r.key} className="py-2.5">
                <dt className="text-sm text-ink-muted">{r.label}</dt>
                <dd className="mt-0.5 text-sm font-bold leading-relaxed text-ink">{r.value}</dd>
              </div>
            ) : (
            <div key={r.key} data-row={r.key} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-sm text-ink-muted">{r.label}</dt>
              <dd
                className={
                  r.key === "price"
                    ? "text-lg font-extrabold tabular-nums text-accent"
                    : "text-sm font-bold text-ink"
                }
              >
                {r.amount !== undefined ? (
                  <>
                    <CountUp value={r.amount} /> ريال
                  </>
                ) : (
                  r.value
                )}
              </dd>
            </div>
            ),
          )}
        </dl>
        {split && (
          <div data-breakdown="" className="mt-4 border-t border-line/60 pt-4">
            <p className="mb-2 text-sm font-extrabold text-ink">{BREAKDOWN_TITLE}</p>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-black/5">
              {split.lines.map((l, i) => (
                <span
                  key={l.key}
                  className="h-full rise-in"
                  style={{ flexGrow: l.weight, backgroundColor: l.colour, "--i": i } as CSSProperties}
                />
              ))}
            </div>
            <ul className="mt-3 space-y-2">
              {split.lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 text-sm">
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: l.colour }} />
                  <span className="min-w-0 flex-1 text-ink-muted">{l.label}</span>
                  <span className="text-xs tabular-nums text-ink-faint">{l.share}</span>
                  <span className="font-bold tabular-nums text-ink">{l.amount}</span>
                </li>
              ))}
            </ul>
            {split.mismatch && <p className="mt-2 text-sm text-[#B26A00]">{split.mismatch}</p>}
          </div>
        )}
      </Section>

      {stages.length > 0 && (
        <Section id="quote-stages" title={JOURNEY_TITLES.stages} icon="timeline" index={2}>
          <ol>
            {stages.map((st, i) => (
              <li key={st.id} className="relative pb-5 ps-11 last:pb-0">
                {i < stages.length - 1 && (
                  <span aria-hidden="true" className="absolute bottom-1 start-[13px] top-8 w-[2px] rounded-full bg-accent/25" />
                )}
                <span className="absolute start-0 top-0 grid size-7 place-items-center rounded-full bg-accent text-xs font-extrabold text-white shadow-soft">
                  {i + 1}
                </span>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-extrabold text-ink">{st.title}</p>
                  <p className="shrink-0 font-extrabold tabular-nums text-accent">{st.amount}</p>
                </div>
                {st.detail && <p className="mt-0.5 text-sm text-ink-muted">{st.detail}</p>}
                {st.note && <p className="mt-1 text-sm leading-relaxed text-ink-faint">{st.note}</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {message && (
        <Section id="quote-message" title={JOURNEY_TITLES.message} icon="chat" index={3}>
          <blockquote className="whitespace-pre-line border-s-[3px] border-accent/35 ps-4 text-[15px] leading-relaxed text-ink-muted">
            {quote.message}
          </blockquote>
        </Section>
      )}
    </div>
  );
}

function Section({
  id,
  title,
  icon,
  index,
  trailing,
  children,
}: {
  id: string;
  title: string;
  icon: SectionIcon;
  index: number;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-section={id}
      className="rise-in rounded-panel border border-card-edge bg-card p-5 shadow-soft sm:p-6"
      style={{ "--i": index + 2 } as CSSProperties}
    >
      <header className="mb-4 flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <SectionGlyph icon={icon} className="size-[18px]" />
        </span>
        <h2 id={`${id}-title`} className="min-w-0 flex-1 text-lg font-extrabold text-ink">
          {title}
        </h2>
        {trailing}
      </header>
      {children}
    </section>
  );
}

function Step({
  step,
  index,
  last,
  current,
  filled,
  slot,
}: {
  step: QuoteStep;
  index: number;
  last: boolean;
  current: boolean;
  filled: boolean;
  slot: ReactNode;
}) {
  const tone = TONE[step.tone];
  return (
    <li
      data-step={index}
      data-now={step.now ? "" : undefined}
      data-current={current ? "" : undefined}
      className={`relative ps-12 ${last ? "" : "pb-6"}`}
    >
      {!last && (
        <span aria-hidden="true" className="absolute bottom-1 start-0 top-10 w-9">
          <JourneySegment index={index} filled={filled} />
        </span>
      )}
      <span className="absolute start-0 top-0 grid size-9 place-items-center">
        {current && step.now && <span aria-hidden="true" className={`absolute inset-0 animate-ping rounded-full ${tone.ring}`} />}
        <span
          className={`relative grid size-9 place-items-center rounded-full transition-transform duration-[var(--duration-medium)] ${
            step.now ? `${tone.dot} text-white shadow-lift` : tone.soft
          } ${current ? "scale-110" : ""}`}
        >
          <StepGlyph icon={step.icon} className="size-4" />
        </span>
      </span>
      <div className="min-h-9 pt-1">
        <p className={`text-[15px] font-extrabold leading-snug ${step.now ? tone.ink : "text-ink"}`}>{step.title}</p>
        {step.sub && <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">{step.sub}</p>}
        {waitsOnYou(step) && (
          <p data-waits-on-you="" className="mt-1 text-sm font-extrabold text-[#B26A00]">
            {WAITS_ON_YOU}
          </p>
        )}
        {slot ? <div className="mt-3">{slot}</div> : null}
      </div>
    </li>
  );
}
