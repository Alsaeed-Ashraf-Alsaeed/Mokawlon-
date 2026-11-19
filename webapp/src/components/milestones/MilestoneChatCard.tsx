// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A PROJECT'S MILESTONES IN ITS CHAT (design D; the app's MilestoneAskCard and MilestoneEndLine, milestone_chat_cards.dart). A
 * request is a CARD on its sender's side: its heading («طلب مرحلة جديدة من …»), the milestone, its days and amount, its details, a
 * change's old and new lines, what it waits on or what came of it. Only the newest card of a request still open carries buttons
 * (`actions`, the room's `roomCards`): «قبول» and «رفض مع السبب» for the other side, «سحب الطلب» for the one who asked; while any
 * step is out every button waits, and the one whose step is out shows its spinner; once it landed, its ✓ for a moment (`landed`),
 * then the buttons give way. An answer or a withdrawal is a LINE across the chat, with a refusal's reason. Words: chatAbout.ts. Each
 * card slides in from its sender's side; the buttons give way softly once the request is answered (transform and opacity only; none
 * under reduced motion).
 *
 * The card's and the line's entrances are CSS `@starting-style` transitions (Tailwind's `starting:`), not motion's `initial`: those
 * were written into the server's HTML as `opacity:0`, so every card and line in a room stood blank until the page's JavaScript
 * hydrated (D10, 19 Nov). Now the server draws them, the entrance plays on first paint without a script and again for a card that
 * arrives later, and reduced motion stills it with every other transition.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import {
  DONE_QUESTION, WITHDRAW_LABEL, answerLabels, askStateLine, changeStaysLine, closeNote, milestoneCardHeading, milestoneEndLine,
} from "@/lib/models/chatAbout";
import {
  formatRiyals, milestoneChangeLines, milestoneRange, type AskState, type MessageAsk,
} from "@/lib/models/projectMilestones";
import { MILESTONE_AMBER_GROUND, MILESTONE_AMBER_INK, MILESTONE_RED, MilestoneButton, type StepPhase } from "./MilestoneButton";

/** A card's entrance, from its sender's side: the visitor's own from the right of the Arabic page, the other's from its left. */
export const cardEnter = (mine: boolean): string =>
  "transition-[opacity,translate,scale] duration-[var(--duration-medium)] ease-[var(--ease-emphasized)] starting:opacity-0 " +
  `starting:scale-[0.98] ${mine ? "starting:translate-x-[18px]" : "starting:-translate-x-[18px]"}`;
/** A line's entrance across the chat: a small pop. */
export const LINE_ENTER = "transition-[opacity,scale] duration-[var(--duration-medium)] ease-[var(--ease-pop)] starting:opacity-0 starting:scale-[0.94]";

/** The step out on this card, if any: which of its buttons. */
export type CardBusy = "accept" | "reject" | "withdraw" | null;

export interface MilestoneAskCardProps {
  messageId: string;
  ask: MessageAsk;
  /** Where the request stands as the room knows it (roomCards' stateOf). */
  state: AskState;
  otherName: string;
  thisYear: number;
  /** The message's time, as the room says it; '' for none. */
  time: string;
  /** The buttons are drawn (roomCards' carriesButtons). */
  actions: boolean;
  /** Some step is out in the room: every button waits. */
  waiting: boolean;
  /** This card's own step out. */
  busy: CardBusy;
  /** This card's own step LANDED a moment ago (the room's `landedStep`): its button shows its ✓ while the room holds the card's
   *  buttons for STEP_DONE_MS, then they give way. Static under reduced motion (the ✓ is drawn, not traced). */
  landed?: CardBusy;
  onAccept: () => void;
  onReject: () => void;
  onWithdraw: () => void;
}

export function MilestoneAskCard(p: MilestoneAskCardProps) {
  const { ask, state, otherName } = p;
  const reduced = useReducedMotion() ?? false;
  const close = ask.kind === "close";
  const waitsOnMe = state === "open" && !ask.mine;
  const ink = close ? MILESTONE_RED : waitsOnMe ? MILESTONE_AMBER_INK : undefined;
  const ground = close ? "#fdecea" : waitsOnMe ? MILESTONE_AMBER_GROUND : undefined;
  const shown = ask.was ?? ask.values;
  const to = ask.values;
  const stateLine = askStateLine(ask, state, otherName);
  const [yes, no] = answerLabels(ask.kind);
  // Each button's face: its ✓ once its step landed, its spinner while its step is out, else its words.
  const phase = (kind: Exclude<CardBusy, null>): StepPhase => (p.landed === kind ? "done" : p.busy === kind ? "busy" : "idle");
  return (
    <article
      data-milestone-card={p.messageId}
      // From its sender's side: the visitor's own from the right of the Arabic page, the other's from its left (`sideOf`).
      className={`${cardEnter(ask.mine)} w-full max-w-[19rem] overflow-hidden rounded-2xl border bg-surface shadow-[0_1px_2px_rgba(16,40,27,0.06),0_10px_28px_rgba(16,40,27,0.08)] ${
        close ? "border-[#c62828]/35" : "border-black/[0.08]"
      }`}
    >
      <header className={`flex items-center gap-2 px-3 py-2 ${ground ? "" : "bg-tint/45 text-accent"}`} style={ground ? { background: ground, color: ink } : undefined}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d={close ? "M12 8v5m0 3.5v.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0z" : "M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"} />
        </svg>
        <h3 className="text-[12.5px] font-extrabold leading-snug">{milestoneCardHeading(ask, otherName)}</h3>
      </header>
      <div className="flex flex-col gap-1 px-3.5 pb-3 pt-2.5 text-[13px] leading-relaxed text-ink">
        {shown && (
          <>
            <p className="text-[14px] font-bold">{shown.title}</p>
            <p className="text-xs text-ink-muted">{`${milestoneRange(shown.startsOn, shown.endsOn, p.thisYear)} · ${formatRiyals(shown.amount)}`}</p>
          </>
        )}
        {ask.kind === "add" && to && to.details !== "" && <p className="whitespace-pre-line">{to.details}</p>}
        {ask.kind === "change" && to && shown && (
          <div data-milestone-change="" className="mt-1 rounded-xl px-2.5 py-2" style={{ background: `${MILESTONE_AMBER_GROUND}99` }}>
            {milestoneChangeLines(to, shown, p.thisYear).map((line) => <p key={line}>{line}</p>)}
            {state === "open" && <p className="text-[11.5px] text-ink-muted">{changeStaysLine(ask, otherName)}</p>}
          </div>
        )}
        {/* What a «yes» would do: only while it can still be said. */}
        {close && state === "open" && <p data-milestone-note="">{closeNote(ask, otherName)}</p>}
        {ask.kind === "done" && waitsOnMe && <p className="font-semibold">{DONE_QUESTION}</p>}
        {stateLine !== "" && (
          <p data-milestone-state={state} className="text-[11.5px] font-bold" style={{ color: state === "open" ? MILESTONE_AMBER_INK : undefined }}>
            <span className={state === "open" ? "" : "text-ink-muted"}>{stateLine}</span>
          </p>
        )}
        <AnimatePresence initial={false}>
          {p.actions && (
            <motion.div
              key="actions"
              data-milestone-actions=""
              className="mt-1.5 flex flex-wrap items-center gap-2"
              initial={{ opacity: 0, y: reduced ? 0 : 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduced ? 0 : -4 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            >
              {ask.mine ? (
                <MilestoneButton tone="dangerText" label={WITHDRAW_LABEL} phase={phase("withdraw")}
                  disabled={p.waiting} onClick={p.onWithdraw} />
              ) : (
                <>
                  <MilestoneButton tone={close ? "danger" : "filled"} label={yes} phase={phase("accept")}
                    disabled={p.waiting} onClick={p.onAccept} />
                  <MilestoneButton tone="outlined" label={no} phase={phase("reject")}
                    disabled={p.waiting} onClick={p.onReject} />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {p.time !== "" && <time className="self-end text-[10px] text-ink-faint">{p.time}</time>}
      </div>
    </article>
  );
}

/** An answer or a withdrawal, across the chat: what came of the request, and a refusal's reason under it. */
export function MilestoneEndLine({ messageId, ask }: { messageId: string; ask: MessageAsk }) {
  return (
    <div
      data-milestone-line={messageId}
      className={`${LINE_ENTER} mx-auto max-w-[22rem] rounded-2xl bg-[#eef1ef] px-3.5 py-1.5 text-center`}
    >
      <p className="text-[12px] font-semibold text-ink">{milestoneEndLine(ask)}</p>
      {/* Only a refusal carries one (0481: a reason exactly when the ask was rejected). */}
      {ask.reason !== "" && <p className="text-[11.5px] text-ink-muted">{`السبب: ${ask.reason}`}</p>}
    </div>
  );
}
