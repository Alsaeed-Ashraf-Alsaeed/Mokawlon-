// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { hasNegotiation, hasPrice, isAgreed, type Application, type RoundKind } from "@/lib/models/application";
import { formatRiyals, offeredTerms, talkAgo, talkOfferSentence, talkRoundSentence, talkStateLine } from "@/lib/models/priceTalk";

/**
 * The price talk on an offer's card, in words, for either side (the owner, 18 Nov 2026, first-hand: «in the offers page
 * of the one who published the project these details has to be displayed to the card related to it … fill it with all the
 * details with proper understandable details»): the price that stands now («السعر الحالي»), the offer's first price
 * struck beside it once it moved, where the talk stands, the viewer's answers when a price waits on them, then every move
 * OLDEST FIRST, each a full sentence with its time and the message under it in a bubble. No round counter.
 *
 * The mirror of `mobile-app/lib/ui/widgets/quotes/negotiation_thread.dart` at 74970d0a, sentence for sentence through
 * `@/lib/models/priceTalk`. It exists because the haggling was happening in the chat, where it is a scroll of sentences
 * neither side can point at afterwards; the number that ends up agreed is the number both sides have to have seen agreed.
 *
 * Read-only: the answers are the caller's, which owns the write (`PriceTalkActions`). No hooks and no state, so a server
 * page draws it with no script, and a client card draws it the same. The motion is the stylesheet's: the moves rise in one
 * after another (`.rise-in`), the first price's strike draws across it, and the state line's dot breathes while the talk
 * waits on the viewer — transform and opacity only, and still under `prefers-reduced-motion`. Every element is drawn in its
 * final state in the HTML: an animation that does not run hides nothing.
 */
export function NegotiationThread({
  offer,
  viewerIsCustomer,
  answers,
  now,
}: {
  offer: Application;
  /** Which side reads as «أنت» — presentation, not authorisation. */
  viewerIsCustomer: boolean;
  /** The viewer's answers to a price that waits on them, drawn under where the talk stands. The caller owns the write. */
  answers?: React.ReactNode;
  /** The clock the times are read on; tests pass one. */
  now?: Date;
}) {
  if (!hasNegotiation(offer)) return null;

  const first = offeredTerms(offer);
  const moved = first !== null && first.price > 0 && hasPrice(offer) && first.price !== offer.price;
  const state = talkStateLine(offer, viewerIsCustomer);
  const tone: Tone = isAgreed(offer) ? "agreed" : state === "بانتظار ردك" ? "yours" : "other";

  const moves: Move[] = [
    { sentence: talkOfferSentence(offer, viewerIsCustomer), note: "", at: offer.date, kind: "offer" },
    ...offer.rounds.map((r, i) => ({
      sentence: talkRoundSentence(offer.rounds, i, viewerIsCustomer),
      note: r.note.trim(),
      at: r.at,
      kind: r.kind,
    })),
  ];

  return (
    <section
      aria-label="التفاوض على السعر"
      className="relative mt-3 overflow-hidden rounded-2xl border border-black/[0.06] bg-gradient-to-b from-[#f3f7f4] to-white p-4 text-ink shadow-[var(--shadow-soft)]"
    >
      {/* The keyframes, once per page however many cards draw a talk (React hoists a style by its href and keeps one). */}
      <style href="mk-negotiation-thread" precedence="default">{THREAD_CSS}</style>

      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        {hasPrice(offer) && (
          <p className="text-[15px] font-extrabold tabular-nums text-ink">{`السعر الحالي: ${formatRiyals(offer.price)}`}</p>
        )}
        {moved && (
          <del className="mk-talk-strike relative text-[13px] tabular-nums text-ink-faint no-underline">
            {formatRiyals(first.price)}
          </del>
        )}
      </div>

      {state !== null && (
        <p role="status" className={`mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-extrabold ${STATE_CLASS[tone]}`}>
          <StateMark tone={tone} />
          {state}
        </p>
      )}

      {answers != null && <div className="mt-3 empty:hidden">{answers}</div>}

      <ol className="relative mt-3 space-y-3 before:absolute before:inset-y-2 before:start-[13px] before:w-px before:bg-black/[0.08]">
        {moves.map((m, i) => (
          <li key={i} className="rise-in relative flex items-start gap-3" style={{ "--i": i } as React.CSSProperties}>
            <span className={`relative z-[1] mt-px grid size-[27px] shrink-0 place-items-center rounded-full ring-4 ring-white ${ICON_CLASS[m.kind]}`}>
              <MoveIcon kind={m.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold leading-6 text-ink">{m.sentence}</p>
              <MoveTime at={m.at} now={now} />
              {m.note !== "" && (
                <p className={`mt-1.5 rounded-xl border-s-[2.5px] bg-white px-3 py-2 text-[12.5px] leading-6 text-ink-muted shadow-[0_1px_2px_rgba(16,40,27,0.05)] ${NOTE_EDGE[m.kind]}`}>
                  {`«${m.note}»`}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** «منذ 3 ساعات», or nothing for a moment that does not parse. A relative time is the server's when the page was drawn,
 *  and the browser's own a moment later: the browser's is kept without a warning, since both were true. */
function MoveTime({ at, now }: { at: string; now?: Date }) {
  const ago = talkAgo(at, now);
  if (ago === "") return null;
  return (
    <p className="text-[11.5px] text-ink-faint" suppressHydrationWarning>
      {ago}
    </p>
  );
}

type Tone = "agreed" | "yours" | "other";
type Move = { sentence: string; note: string; at: string; kind: RoundKind | "offer" };

/** The app's tones: amber when the talk waits on the viewer, green once agreed, the secondary ink otherwise. */
const STATE_CLASS: Record<Tone, string> = {
  agreed: "bg-[#2E7D32]/10 text-[#2E7D32]",
  yours: "bg-[#B26A00]/10 text-[#B26A00]",
  other: "bg-black/[0.04] text-ink-muted",
};

/** Each move's icon and its colour: the offer sent and a new price in the secondary ink, an agreement green, a refusal red. */
const ICON_CLASS: Record<Move["kind"], string> = {
  offer: "bg-white text-ink-muted shadow-[var(--shadow-ring)]",
  counter: "bg-white text-ink-muted shadow-[var(--shadow-ring)]",
  accepted: "bg-[#2E7D32]/12 text-[#2E7D32]",
  declined: "bg-[#B3261E]/10 text-[#B3261E]",
};

/** The message's bubble keeps its move's colour on its leading edge, at half strength. */
const NOTE_EDGE: Record<Move["kind"], string> = {
  offer: "border-black/25",
  counter: "border-black/25",
  accepted: "border-[#2E7D32]/50",
  declined: "border-[#B3261E]/50",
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

/** The app's icons, drawn: send_outlined, swap_horiz, check_circle_outline, cancel_outlined. */
function MoveIcon({ kind }: { kind: Move["kind"] }) {
  const common = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
  switch (kind) {
    case "offer":
      // Mirrored for a right-to-left page: the plane flies toward the reading end.
      return (
        <svg {...common} className="-scale-x-100">
          <path d="M4 12L20 4l-4 16-4-7-8-1z" />
          <path d="M12 13l8-9" />
        </svg>
      );
    case "counter":
      return (
        <svg {...common}>
          <path d="M7 7h12l-3-3" />
          <path d="M17 17H5l3 3" />
        </svg>
      );
    case "accepted":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.8 2.8L16.5 9.5" />
        </svg>
      );
    case "declined":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </svg>
      );
  }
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
