// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE TIMELINE (design D; the owner, 17 and 18 Nov 2026: «the page = a timeline with plain dots», never a count and never a
 * numbered stepper; and, 22 Nov 2026, «9-fix it»: it runs the way the work does, the earliest start first, where it was «sorted
 * latest first»): the milestones in the page's order (`milestonesPage` sorts them), each a plain dot on one line and its card — its
 * title, its chip (what waits on whom, by name, or where it stands), its days and amount, the line under them, its details, what an
 * open request asks, and the reader's own buttons (`milestoneCardView`, `milestoneActions`).
 *
 * MOTION, transform and opacity only, and nothing hidden in the server's HTML: the line draws down and the dots settle in, the
 * cards rise in one after another, by CSS `@starting-style` (Tailwind's `starting:`), which plays on the first paint and on a card
 * that arrives later, needs no script, and on a browser without it draws the page still. What changes on a card while it is shown
 * (its chip, what it asks, its buttons) cross-fades through motion; a card whose step just landed rings once in green. Reduced
 * motion: the stylesheet stills the transitions, and motion's are skipped (`MotionConfig reducedMotion="user"` above).
 */
import { AnimatePresence, motion } from "motion/react";
import { ASK_ENDED_LINE, type MilestoneAction, type MilestoneCardView, type MilestoneState } from "@/lib/models/projectMilestones";
import { EASE, FAST, MEDIUM, SLOW, seconds } from "@/lib/motion";
import { MilestoneButton, PencilMark } from "./MilestoneButton";
import type { MilestonesState } from "./MilestonesPageEngine";

export interface MilestonesTimelineProps {
  items: MilestoneCardView[];
  busy: MilestonesState["busy"];
  landed: MilestonesState["landed"];
  /** A card's button was pressed. */
  onAction: (item: MilestoneCardView, action: MilestoneAction) => void;
}

/** The entrance every timeline piece shares: transitions that run from `starting:` on first paint, staggered by `--i`. Tailwind's
 *  `translate-*` and `scale-*` write the `translate` and `scale` properties, not `transform`, so both are named here: without them
 *  the rise, the dots' pop and the line's draw jumped to their end and only the fade played (D10, 19 Nov). */
const ENTER = [
  "transition-[opacity,transform,translate,scale] duration-[var(--duration-slow)] ease-[var(--ease-emphasized)]",
  "delay-[calc(min(var(--i),var(--stagger-max))*var(--stagger-step))] motion-reduce:delay-0",
].join(" ");

/** A plain dot: done green with its tick, agreed and not done in the brand green, proposed hollow in amber. */
function Dot({ state }: { state: MilestoneState }) {
  const base = `relative z-[1] grid size-4 place-items-center rounded-full ${ENTER} starting:scale-0 starting:opacity-0`;
  if (state === "done") {
    return (
      <span data-dot="done" className={`${base} bg-[#2e7d32] shadow-[0_0_0_4px_rgba(46,125,50,0.14)]`}>
        {/* The tick draws itself in once (V's check-draw, whose rule reaches the PATHS inside the element that wears it: on the
            path itself it drew nothing; drawn whole under reduced motion). */}
        <svg viewBox="0 0 16 16" className="check-draw size-2.5 text-white" aria-hidden="true">
          <path d="M3.5 8.3l2.7 2.7L12.5 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (state === "active") return <span data-dot="active" className={`${base} bg-accent shadow-[0_0_0_4px_rgba(48,101,67,0.14)]`} />;
  return <span data-dot="proposed" className={`${base} border-2 border-[#9a5b00] bg-surface shadow-[0_0_0_4px_rgba(154,91,0,0.10)]`} />;
}

/** What waits on the reader is amber; anything else the soft brand tint. */
function Chip({ id, label, needsMe }: { id: string; label: string; needsMe: boolean }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={label}
        data-chip={id}
        className={[
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.75rem] font-bold leading-none",
          needsMe ? "bg-[#fff3d6] text-[#9a5b00] ring-1 ring-[#9a5b00]/20" : "bg-tint/45 text-ink",
        ].join(" ")}
        initial={{ opacity: 0, y: 6, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -6, scale: 0.96 }}
        transition={{ duration: seconds(FAST), ease: EASE.emphasized }}
      >
        {needsMe && <span aria-hidden="true" className="size-1.5 rounded-full bg-[#9a5b00]" />}
        {label}
      </motion.span>
    </AnimatePresence>
  );
}

/** A block that comes and goes with what the card says (an ask's lines, the buttons): height and opacity, briefly. */
function Presence({ show, id, children }: { show: boolean; id: string; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key={id}
          className="overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The green ring a card shows once when its step landed. */
function Landed({ n }: { n: number }) {
  return (
    <motion.span
      key={n}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-[#2e7d32]"
      initial={{ opacity: 0.9, scale: 1 }}
      animate={{ opacity: 0, scale: 1.025 }}
      transition={{ duration: seconds(SLOW) * 3, ease: EASE.enter }}
    />
  );
}

export function MilestonesTimeline({ items, busy, landed, onAction }: MilestonesTimelineProps) {
  return (
    <ul role="list" aria-busy={busy !== null || undefined} className="relative">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        // The line on from a done milestone to another done one is green: the finished stretch of the timeline reads as finished.
        const doneRun = item.state === "done" && items[i + 1]?.state === "done";
        const actions = item.actions;
        return (
          <li
            key={item.id}
            data-milestone={item.id}
            style={{ "--i": i } as React.CSSProperties}
            className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[2.25rem_minmax(0,1fr)] sm:gap-x-4"
          >
            {/* The rail: this one's dot, and the line on to the next. */}
            <div className="relative flex justify-center pt-6">
              {!last && (
                <span
                  aria-hidden="true"
                  data-rail={doneRun ? "done" : "on"}
                  className={`absolute bottom-0 top-10 w-0.5 origin-top rounded-full bg-linear-to-b ${doneRun ? "from-[#2e7d32]/60 to-[#2e7d32]/30" : "from-accent/35 to-line"} ${ENTER} starting:scale-y-0`}
                />
              )}
              <Dot state={item.state} />
            </div>

            {/* The card rises in once (its own wrapper, so the stagger never delays the card's hover). */}
            <div className={`${ENTER} starting:translate-y-3 starting:opacity-0`}>
            <article
              aria-labelledby={`milestone-${item.id}-title`}
              className={[
                "relative mb-4 rounded-[20px] border bg-card p-4 sm:p-5",
                "transition-[box-shadow,border-color] duration-[var(--duration-medium)] ease-[var(--ease-emphasized)]",
                "hover:shadow-[var(--shadow-lift)]",
                item.needsMe
                  ? "border-[#9a5b00]/40 shadow-[0_0_0_4px_rgba(154,91,0,0.07),var(--shadow-soft)]"
                  : "border-card-edge shadow-[var(--shadow-soft)]",
              ].join(" ")}
            >
              {landed?.target === item.id && <Landed n={landed.n} />}
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <h3 id={`milestone-${item.id}-title`} className="min-w-0 text-[1.02rem] font-extrabold leading-snug text-ink">{item.title}</h3>
                <Chip id={item.id} label={item.chip} needsMe={item.needsMe} />
              </div>
              <div className="mt-2 text-[0.88rem] font-bold tabular-nums text-ink">{item.when}</div>
              {/* Its dates moved with the hire (an offer accepted after its start, 0503): why, under them, in the amber that waits. */}
              {item.moved && <div data-moved={item.id} className="mt-1 text-[0.8rem] font-medium text-[#9a5b00]">{item.moved}</div>}
              {item.sub && <div className="mt-1 text-[0.8rem] text-ink-muted">{item.sub}</div>}
              {item.details && <p className="mt-2.5 whitespace-pre-line text-[0.9rem] leading-relaxed text-ink/85">{item.details}</p>}

              <Presence show={item.askLines.length > 0} id="ask">
                <div data-ask={item.id} className="mt-3 rounded-2xl bg-[#fff3d6]/70 px-3.5 py-3 text-[0.86rem] leading-relaxed text-ink ring-1 ring-[#9a5b00]/10">
                  {item.askLines.map((line) => <div key={line}>{line}</div>)}
                </div>
              </Presence>
              {item.askEnded && <div className="mt-2.5 text-[0.8rem] text-ink-muted">{ASK_ENDED_LINE}</div>}

              <Presence show={actions.length > 0} id="actions">
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {actions.map((a) => (
                    <MilestoneButton
                      key={a.kind}
                      label={a.label}
                      tone={a.tone}
                      icon={a.kind === "edit" ? <PencilMark /> : undefined}
                      phase={busy?.target === item.id && busy.kind === a.kind ? "busy" : "idle"}
                      disabled={busy !== null}
                      onClick={() => onAction(item, a)}
                    />
                  ))}
                </div>
              </Presence>
            </article>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** How long a card rings after its step landed, for the page to let the mark go. */
export const LANDED_RING_MS = (SLOW * 3) + FAST;
