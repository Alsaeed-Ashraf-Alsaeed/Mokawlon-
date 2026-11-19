// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «مراحل المشروع» as drawn (the app's _ProjectMilestonesPageState.build, project_milestones_page.dart), from what
 * `milestonesPageView` reads off the page: a page that is history says so above everything and draws no button; the close, while
 * asked and the hire under way, is pinned above the milestones (sticky and glassy from `md` up) with «تأكيد الإغلاق» and «رفض»
 * for the other side, «سحب الطلب» for whoever asked; «مرحلة» while something can be asked; the timeline, or the empty page and
 * its way in; and the foot — money, never a count: the agreed milestones' sum and the price the customer accepted, in a glassy bar
 * that stays at the bottom, or in a side panel beside the timeline on a wide screen. Presentational: the page's view owns the
 * steps.
 */
import { AnimatePresence, motion } from "motion/react";
import {
  MILESTONE_ADD_LABEL, lineParts, type ClosingView, type EmptyView, type MilestoneAction, type MilestoneCardView, type MilestonesPageView,
  type MoneyView,
} from "@/lib/models/projectMilestones";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { MilestoneButton } from "./MilestoneButton";
import { CLOSING, type MilestonesState } from "./MilestonesPageEngine";
import { MilestonesTimeline } from "./MilestonesTimeline";

export interface MilestonesBoardProps {
  view: MilestonesPageView;
  busy: MilestonesState["busy"];
  landed: MilestonesState["landed"];
  onAdd: () => void;
  onAction: (item: MilestoneCardView, action: MilestoneAction) => void;
  onClosing: (action: MilestoneAction) => void;
}

const RISE = "transition-[opacity,transform] duration-[var(--duration-slow)] ease-[var(--ease-emphasized)] starting:translate-y-2 starting:opacity-0";

function PlusMark() {
  return <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;
}

/** The add, as the app's app-bar action: «مرحلة» with its plus. */
function AddButton({ onAdd, busy, block = false }: { onAdd: () => void; busy: boolean; block?: boolean }) {
  return <MilestoneButton tone="filled" label={MILESTONE_ADD_LABEL} icon={<PlusMark />} disabled={busy} onClick={onAdd} block={block} data-add="" />;
}

/** The money line, its two figures in bold: the words are the app's sentence, unchanged. */
function MoneyLine({ money }: { money: MoneyView }) {
  const parts = lineParts(money.line, money.priceText === null ? [money.sumText] : [money.sumText, money.priceText]);
  return <>{parts.map((p, i) => (p.figure ? <strong key={i} className="font-extrabold text-ink tabular-nums">{p.text}</strong> : <span key={i}>{p.text}</span>))}</>;
}

/** The sum against the price, as a bar (the sentence beside it says the figures; the bar only shows them). */
function MoneyBar({ money }: { money: MoneyView }) {
  if (money.price === null || money.price <= 0) return null;
  const share = Math.max(0, Math.min(1, money.sum / money.price));
  return (
    <div aria-hidden="true" className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-tint/45">
      <div
        className="h-full origin-right rounded-full bg-linear-to-l from-accent to-[#4c8a63] transition-transform duration-[var(--duration-deliberate)] ease-[var(--ease-emphasized)] starting:scale-x-0"
        style={{ transform: `scaleX(${share})` }}
      />
    </div>
  );
}

function ReadOnly({ text }: { text: string }) {
  return (
    <div role="note" className={`mb-5 flex items-center gap-3 rounded-2xl border border-card-edge bg-ground px-4 py-3 text-[0.88rem] text-ink-muted ${RISE}`}>
      <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
        <rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
      <span>{text}</span>
    </div>
  );
}

function Closing({ closing, busy, onClosing }: { closing: ClosingView | null; busy: MilestonesState["busy"]; onClosing: (a: MilestoneAction) => void }) {
  return (
    <div className={`md:sticky md:top-[calc(var(--header-h)+0.75rem)] md:z-10 ${RISE}`}>
      <AnimatePresence initial={false}>
        {closing && (
          <motion.section
            key={closing.askId}
            aria-labelledby="milestones-closing-title"
            data-closing=""
            className="mb-6 overflow-hidden rounded-[22px] border border-[#c62828]/25 bg-[#fff5f5]/90 shadow-[0_8px_28px_rgba(198,40,40,0.10)] backdrop-blur-md"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
          >
            <div className="flex gap-3.5 p-4 sm:p-5">
              <div aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#c62828]/10 text-[#c62828]">
                <svg viewBox="0 0 24 24" className="size-5"><path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="milestones-closing-title" className="text-[1rem] font-extrabold text-[#c62828]">{closing.title}</h2>
                <p className="mt-1 text-[0.88rem] leading-relaxed text-ink">{closing.body}</p>
                {closing.actions.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    {closing.actions.map((a) => (
                      <MilestoneButton
                        key={a.kind}
                        label={a.label}
                        tone={a.tone}
                        phase={busy?.target === CLOSING && busy.kind === a.kind ? "busy" : "idle"}
                        disabled={busy !== null}
                        onClick={() => onClosing(a)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function Empty({ empty, onAdd, busy }: { empty: EmptyView; onAdd: () => void; busy: boolean }) {
  return (
    <div data-empty="" className={`rounded-[var(--radius-panel)] border border-dashed border-line bg-ground/60 px-6 py-14 text-center ${RISE}`}>
      <div aria-hidden="true" className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent shadow-[var(--shadow-ring)]">
        <svg viewBox="0 0 24 24" className="size-7"><path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <h2 className="mt-5 text-h3 font-extrabold text-ink">{empty.title}</h2>
      {empty.hint && <p className="mx-auto mt-2 max-w-md leading-relaxed text-ink-muted">{empty.hint}</p>}
      {empty.add && <MilestoneButton tone="filled" label={empty.add} size="lg" disabled={busy} onClick={onAdd} className="mt-6" />}
    </div>
  );
}

export function MilestonesBoard({ view, busy, landed, onAdd, onAction, onClosing }: MilestonesBoardProps) {
  const waiting = busy !== null;
  const aside = view.money !== null || view.canAdd;
  return (
    <div className={aside ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start" : "grid gap-6"}>
      <div className="min-w-0">
        {view.readOnly && <ReadOnly text={view.readOnly} />}
        <Closing closing={view.closing} busy={busy} onClosing={onClosing} />
        {view.canAdd && (
          <div className={`mb-5 flex justify-end xl:hidden ${RISE}`}>
            <AddButton onAdd={onAdd} busy={waiting} />
          </div>
        )}
        {view.empty
          ? <Empty empty={view.empty} onAdd={onAdd} busy={waiting} />
          : <MilestonesTimeline items={view.items} busy={busy} landed={landed} onAction={onAction} />}
        {view.money && (
          <div className="sticky bottom-4 z-20 mt-2 xl:hidden">
            <div data-money="" className={`rounded-2xl border border-card-edge bg-surface/80 px-4 py-3 text-[0.85rem] leading-relaxed text-ink-muted shadow-[var(--shadow-lift)] backdrop-blur-md ${RISE}`}>
              <MoneyLine money={view.money} />
              <MoneyBar money={view.money} />
            </div>
          </div>
        )}
      </div>
      {aside && (
        <aside className="hidden xl:sticky xl:top-[calc(var(--header-h)+1.5rem)] xl:block">
          <div className={`rounded-[var(--radius-panel)] border border-card-edge bg-surface/85 p-5 shadow-[var(--shadow-soft)] backdrop-blur-md ${RISE}`}>
            {view.money && (
              <div className="text-[0.9rem] leading-relaxed text-ink-muted">
                <MoneyLine money={view.money} />
                <MoneyBar money={view.money} />
              </div>
            )}
            {view.canAdd && <div className={view.money ? "mt-5" : ""}><AddButton onAdd={onAdd} busy={waiting} block /></div>}
          </div>
        </aside>
      )}
    </div>
  );
}
