// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { hasNegotiation, hasPrice, isAgreed } from "@/lib/models/application";
import { formatRiyals, offeredTerms, talkStateLine } from "@/lib/models/priceTalk";
import { OFFER_PATH_TITLE, answersInStep, offerPathSteps, type PathOffer } from "@/lib/models/offerPath";
import { SectionGlyph } from "@/components/me/myQuote/icons";
import { PathStep } from "./PathStep";

/**
 * «مسار العرض» on an offer's card, for either side (the owner, 18 Nov 2026, first-hand: «in the offers page of the one who
 * published the project these details has to be displayed to the card related to it … fill it with all the details with
 * proper understandable details», and 23 Nov 2026: «The stepper looks bad in the user side make it like the contractor
 * side»): the contractor's path («مسار عرضك», the steps of `PathStep`) on EVERY offer, talked over or not — the offer sent,
 * each move of the price talk OLDEST FIRST, each a full sentence with its time and its message in a bubble, the site visit
 * while one is in play with its card in its step, and the last step: the customer's decision while it waits, or what
 * became of the offer — accepted, refused (closed for good: its contractor edits none and sends no other), another chosen,
 * or withdrawn by its contractor (closed for good). Above the steps, once the price was talked over, the price that stands
 * now («السعر الحالي»), the offer's first price struck beside it once it moved, and where the talk stands. No round counter.
 *
 * The mirror of `mobile-app/lib/ui/widgets/quotes/negotiation_thread.dart` at df402eb95, sentence for sentence through
 * `@/lib/models/priceTalk` and `@/lib/models/offerPath` (the steps and their outcome). The price talk exists because the
 * haggling was happening in the chat, where it is a scroll of sentences neither side can point at afterwards; the number
 * that ends up agreed is the number both sides have to have seen agreed.
 *
 * Read-only: the answers and the visit's card are the caller's, which owns the writes (`PriceTalkActions`, `SiteVisitCard`).
 * No hooks and no state, so a server page draws it with no script, and a client card draws it the same. The motion is the
 * stylesheet's: the steps rise in one after another (`.rise-in`), the first price's strike draws across it, and the state
 * line's dot breathes while the talk waits on the viewer — transform and opacity only, and still under
 * `prefers-reduced-motion`. Every element is drawn in its final state in the HTML: an animation that does not run hides
 * nothing.
 */
export function NegotiationThread({
  offer,
  viewerIsCustomer,
  answers,
  visit,
  myPhone = "",
  now,
}: {
  offer: PathOffer;
  /** Which side reads as «أنت» — presentation, not authorisation. */
  viewerIsCustomer: boolean;
  /** The viewer's answers to a price that waits on them, drawn in the step that waits. The caller owns the write. */
  answers?: React.ReactNode;
  /** The site visit's own card (`SiteVisitCard`), drawn in the visit's step. None: no visit step. */
  visit?: React.ReactNode;
  /** The reader's phone: whose proposal a visit is, where the server did not say (`visitIsMine`). */
  myPhone?: string;
  /** The clock the times are read on; tests pass one. */
  now?: Date;
}) {
  const talked = hasNegotiation(offer);
  const first = talked ? offeredTerms(offer) : null;
  const moved = first !== null && first.price > 0 && hasPrice(offer) && first.price !== offer.price;
  const state = talked ? talkStateLine(offer, viewerIsCustomer) : null;
  const tone: Tone = isAgreed(offer) ? "agreed" : state === "بانتظار ردك" ? "yours" : "other";
  const hasAnswers = answers != null;
  const hasVisit = visit != null;
  const inStep = answersInStep(offer, viewerIsCustomer, hasAnswers);
  const steps = offerPathSteps(offer, viewerIsCustomer, { answers: hasAnswers, visit: hasVisit, myPhone }, now ?? new Date());
  const title = viewerIsCustomer ? OFFER_PATH_TITLE.customer : OFFER_PATH_TITLE.contractor;

  return (
    <div
      data-offer-path=""
      className="relative mt-3 overflow-hidden rounded-2xl border border-black/[0.06] bg-gradient-to-b from-[#f3f7f4] to-white p-4 text-ink shadow-[var(--shadow-soft)]"
    >
      {/* The keyframes, once per page however many cards draw a talk (React hoists a style by its href and keeps one). */}
      <style href="mk-negotiation-thread" precedence="default">{THREAD_CSS}</style>

      <div className="flex items-center gap-2">
        <SectionGlyph icon="route" className="size-[17px] text-accent" />
        <p data-offer-path-title="" className="min-w-0 flex-1 text-[13.5px] font-extrabold text-ink">{title}</p>
      </div>

      {talked && (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          {hasPrice(offer) && (
            <p className="text-[15px] font-extrabold tabular-nums text-ink">{`السعر الحالي: ${formatRiyals(offer.price)}`}</p>
          )}
          {moved && (
            <del className="mk-talk-strike relative text-[13px] tabular-nums text-ink-faint no-underline">
              {formatRiyals(first.price)}
            </del>
          )}
        </div>
      )}

      {state !== null && (
        <p role="status" className={`mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-extrabold ${STATE_CLASS[tone]}`}>
          <StateMark tone={tone} />
          {state}
        </p>
      )}

      {/* Answers with no step to sit in (a caller's answers with no move of the other side's waiting): under the state. */}
      {hasAnswers && !inStep && <div className="mt-3 empty:hidden">{answers}</div>}

      <ol aria-label={title} className="mt-3">
        {steps.map((st, i) => (
          <PathStep
            key={st.key}
            id={st.key}
            index={i}
            title={st.title}
            sub={st.sub}
            note={st.note}
            icon={st.icon}
            tone={st.tone}
            now={st.now}
            last={st.last}
          >
            {st.slot === "answers" ? answers : st.slot === "visit" ? visit : null}
          </PathStep>
        ))}
      </ol>
    </div>
  );
}

type Tone = "agreed" | "yours" | "other";

/** The app's tones: amber when the talk waits on the viewer, green once agreed, the secondary ink otherwise. */
const STATE_CLASS: Record<Tone, string> = {
  agreed: "bg-[#2E7D32]/10 text-[#2E7D32]",
  yours: "bg-[#B26A00]/10 text-[#B26A00]",
  other: "bg-black/[0.04] text-ink-muted",
};

function StateMark({ tone }: { tone: Tone }) {
  if (tone === "agreed") {
    return (
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.2 4.2L19 7" />
      </svg>
    );
  }
  return (
    <span aria-hidden="true" className="relative inline-flex size-2">
      {tone === "yours" && <span className="mk-talk-pulse absolute inset-0 rounded-full bg-current" />}
      <span className="relative inline-flex size-2 rounded-full bg-current" />
    </span>
  );
}

/** The strike that draws across the offer's first price once the talk moved it (from the reading edge, a beat after the
 *  card arrives), and the breathing ring of «بانتظار ردك». Both transforms; both still under reduced motion, where the
 *  strike is simply drawn and the ring is gone. */
const THREAD_CSS = `
@keyframes mk-talk-strike { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.mk-talk-strike::after {
  content: ""; position: absolute; inset-inline: -2px; top: 54%; height: 1.5px; border-radius: 1px;
  background: currentColor; transform-origin: right;
  animation: mk-talk-strike var(--duration-deliberate) var(--ease-emphasized) var(--duration-medium) both;
}
@keyframes mk-talk-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }
.mk-talk-pulse { animation: mk-talk-pulse 1.8s var(--ease-enter) infinite; }
@media (prefers-reduced-motion: reduce) {
  .mk-talk-strike::after { animation: none; transform: none; }
  .mk-talk-pulse { animation: none; opacity: 0; }
}
`;
