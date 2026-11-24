// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

"use client";

/**
 * The contractor's offer sheet, «تقديم عرض سعر» / «تعديل عرضك»: the app's QuoteFormSheet (quote_form.dart at 945127ae0,
 * 4c4af9409, 1e18f6ba2) and the send of applications_section.dart's _openApplySheet, on the site.
 *
 * The same five sections in the same order — «السعر» (one choice at the top: «سعر إجمالي» | «سعر بالبنود», and the
 * contractor's own lines), «مدة التنفيذ» (two day pickers), «المراحل (اختياري)» (a name, a price and an end day each),
 * «الضمان (اختياري)», «رسالتك للعميل» — with the same fields, words and checks (quoteSheetModel.ts holds every rule and
 * word). Beside the total, the customer's budget and the verdict the customer will read; over the period, the
 * customer's «موعد البدء». The header and the footer (a summary line, what is wrong, then «إرسال العرض») stay put while
 * the sections scroll between them. «إرسال العرض» morphs to a spinner, then a ✓ with «تم إرسال عرضك» held 1.3 s, then the
 * sheet closes; a refused write opens it back up with the API's sentence (messages.ts). Lines that do not add up to a
 * typed total are asked about once in the footer («مجموع البنود لا يساوي المبلغ المعلن»), not refused. While a price
 * round waits, the price and every amount are locked with the reason. A draft is kept in this browser while the sheet
 * is open (quote_draft.dart): the sheet opens on it with «استعدنا مسودة عرضك غير المرسل» and «تجاهل».
 *
 * A day picked hands the focus back to its own trigger, never to the amount typed last (the offer walk's F2, 1e18f6ba2):
 * a phone's browser raises no keyboard over the day just picked.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { QuoteDraft } from "@/lib/api/quotes";
import { MAX_LINE_LABEL, MAX_PRICE_LINES, MAX_PROPOSED_STAGES, MAX_WARRANTY_LENGTH, codePoints, type Application } from "@/lib/models/application";
import { BREAKDOWN_EDIT, BREAKDOWN_MISMATCH_TITLE, BREAKDOWN_SEND_ANYWAY, breakdownDisagrees, breakdownMismatchText } from "@/lib/models/offerBreakdown";
import { budgetVerdict } from "@/lib/models/projectOffers";
import { priceSentence } from "@/lib/models/projectPage";
import { formatRiyals } from "@/lib/models/priceTalk";
import { quoteDayLabel, quotePeriodDays } from "@/lib/models/quoteTerms";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { CalendarPopover } from "@/components/ui/CalendarPopover";
import { letGoOfTyping } from "@/lib/letGoOfTyping";
import { groupedEdit } from "@/components/boards/DrawerParts";
import { QuoteIcon, type QuoteIconName } from "./quoteIcons";
import { RollingNumber } from "./RollingNumber";
import { bidHistoryNone, bidHistoryNow, hearBidHistory, historyLines, isUseful } from "./bidHistory";
import { SendButton, type SendPhase } from "./SendButton";
import { SHEET_SPRING, SheetFrame } from "./SheetFrame";
import {
  AMOUNT_DIGITS,
  MAX_QUOTE_MESSAGE,
  MAX_STAGE_TITLE,
  QUOTE_DRAFT_SAVE_AFTER_MS,
  QUOTE_SENT_HOLD_MS,
  SHEET,
  addLine,
  addStage,
  canStage,
  clearPeriod,
  endWindow,
  hasPeriod,
  holdCaret,
  linesTotal,
  pickEnd,
  pickMode,
  pickStageEnd,
  pickStart,
  priceOf,
  quickNamesLeft,
  quoteCaretKept,
  quoteDraftOf,
  quoteMessageTooLong,
  quoteMessageTyped,
  quoteSheetProblem,
  sameValues,
  sheetLine,
  sheetOf,
  stageFrom,
  stageOutside,
  stageWindow,
  stagesTotal,
  startWindow,
  summaryLine,
  valuesOf,
  type QuoteSheetValues,
  type SheetState,
} from "./quoteSheetModel";

/** What the send answers: filed, or refused in the sentence the person reads. */
export type QuoteSent = { ok: true } | { ok: false; message: string };

/** The read that failed before an edit could open (the app's section error, with its retry). */
export const SHEET_LOAD_FAILED = "تعذر تحميل الطلبات، حاول مرة أخرى";
export const SHEET_RETRY = "إعادة المحاولة";

const TITLE_ID = "quote-sheet-title";
const FADE = { duration: seconds(MEDIUM), ease: EASE.enter } as const;

/** What the sheet is told of the offer and the project it is over, besides its fields. */
export interface SheetContext {
  /** Today in Riyadh (YYYY-MM-DD). */
  today: string;
  /** While a price round waits: why the price and every amount are locked; null otherwise. */
  lockLine: string | null;
  /** An older offer's days, said under the empty period. */
  wasDays: number;
  /** The customer's budget (0 for a bound not stated) and «موعد البدء» (null for none), as the project page shows them. */
  budget?: { budgetMin: number; budgetMax: number } | null;
  startWindow?: string | null;
  /** The draft kept in this browser, which the sheet opens on; and where it hands what it holds to be kept (null: none). */
  draft?: QuoteSheetValues | null;
  onDraft?: (values: QuoteSheetValues | null) => void;
}

export function QuoteSheet({
  open,
  opening,
  editing,
  mine,
  initial,
  context,
  loadFailed = false,
  onRetry,
  send,
  onSent,
  onClose,
}: {
  open: boolean;
  /** Bumped by every opening, so each opens on fresh fields as the app's sheet does. */
  opening: number;
  /** «تعديل عرضك» over an offer already sent; «تقديم عرض سعر» otherwise. */
  editing: boolean;
  /** The offer being edited, or null for a new one. */
  mine: Application | null;
  /** What the offer is now; null while an edit is still reading the offer (the sections drawn as their skeleton). */
  initial: QuoteSheetValues | null;
  context: SheetContext;
  /** The read behind an edit failed: said, with «إعادة المحاولة», and no empty form that could overwrite the offer. */
  loadFailed?: boolean;
  onRetry?: () => void;
  send: (draft: QuoteDraft) => Promise<QuoteSent>;
  /** The write went (the ✓ is up): the page reads again behind the sheet. */
  onSent: () => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame open={open} onClose={onClose} labelledBy={TITLE_ID}>
      {initial ? (
        <QuoteSheetBody key={opening} editing={editing} mine={mine} initial={initial} context={context} send={send} onSent={onSent} onClose={onClose} />
      ) : (
        <QuoteSheetWaiting editing={editing} failed={loadFailed} onRetry={onRetry} onClose={onClose} />
      )}
    </SheetFrame>
  );
}

/**
 * «عروضك السابقة» under «السعر» (the app's `_historyHint`): the contractor's own range, and the accepted ones', from what
 * «عروضي» has drawn in this tab — nothing read for it, and only with two priced offers or more.
 */
function HistoryHint() {
  const h = useSyncExternalStore(hearBidHistory, bidHistoryNow, bidHistoryNone);
  if (!isUseful(h)) return null;
  const lines = historyLines(h);
  return (
    <motion.div
      data-bid-history
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={FADE}
      className="mb-2 flex items-start gap-2 rounded-xl bg-tint/70 px-3 py-2 text-xs leading-relaxed"
    >
      <QuoteIcon name="history" className="mt-0.5 size-3.5 shrink-0 text-accent" />
      <div className="min-w-0">
        <p className="text-ink">{lines.range}</p>
        {lines.won && <p className="mt-0.5 text-ink-muted">{lines.won}</p>}
      </div>
    </motion.div>
  );
}

function SheetHeader({ editing, onClose }: { editing: boolean; onClose: () => void }) {
  return (
    <header className="sticky top-0 z-10 border-b border-[#e3e9e5] bg-white/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="flex items-center gap-1 px-2 pb-1 pt-5 md:pt-3">
        <button
          type="button"
          onClick={onClose}
          aria-label={SHEET.close}
          title={SHEET.close}
          className="grid h-11 w-11 place-items-center rounded-full text-black/55 transition-[background-color,transform,scale] duration-fast hover:bg-black/5 active:scale-95"
        >
          <QuoteIcon name="close" className="h-[22px] w-[22px]" />
        </button>
        <h2 id={TITLE_ID} className="flex-1 text-center text-[17px] font-bold text-accent">
          {editing ? SHEET.titleEdit : SHEET.titleNew}
        </h2>
        {/* The ✕'s width on the other side, so the title sits in the middle. */}
        <span className="w-11" aria-hidden="true" />
      </div>
      <p className="px-6 pb-3 text-center text-xs leading-relaxed text-black/55">{SHEET.intro}</p>
    </header>
  );
}

/** A white card on the sheet's ground: an icon in a green disc, the title, an optional note, then the fields. */
function Section({ icon, title, note, index, children }: { icon: QuoteIconName; title: string; note?: string; index: number; children: React.ReactNode }) {
  return (
    <section className="rise-in rounded-2xl border border-[#e3e9e5] bg-white p-3.5 shadow-[0_1px_2px_rgba(16,40,27,0.03)] sm:p-4" style={{ "--i": index } as React.CSSProperties}>
      <div className="flex items-center gap-2.5">
        <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[#e6f0e9] text-accent">
          <QuoteIcon name={icon} className="h-4 w-4" />
        </span>
        <h3 className="text-[14px] font-bold text-black/85">{title}</h3>
      </div>
      {note && <p className="mt-1.5 text-[12px] leading-relaxed text-black/55">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Label = ({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) => (
  <label htmlFor={htmlFor} className="mb-1.5 block text-[12.5px] font-semibold text-black/55">{children}</label>
);
const Caption = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-1.5 pe-1 text-[11.5px] leading-snug text-black/45">{children}</p>
);

/** One look for the choices («سعر إجمالي» or «سعر بالبنود»): a grey track and the picked answer as a green pill that
 *  slides to the answer picked. The answer already picked does nothing. */
function ChoiceRow<T extends string | boolean>({
  name, options, selected, label, onPick, disabled,
}: { name: string; options: readonly T[]; selected: T; label: (o: T) => string; onPick: (o: T) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" className="flex gap-1 rounded-xl bg-[#f1f4f2] p-1">
      {options.map((o) => {
        const on = o === selected;
        return (
          <button
            key={String(o)}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => { if (!on) onPick(o); }}
            className={`relative flex-1 rounded-[9px] px-1 py-2.5 text-center text-[12.5px] transition-colors duration-fast disabled:cursor-default ${on ? "font-bold text-white" : "font-semibold text-black/55 hover:text-black/75"}`}
          >
            {on && (
              <motion.span
                layoutId={`quote-pill-${name}`}
                transition={SHEET_SPRING}
                className="absolute inset-0 rounded-[9px] bg-accent shadow-[0_2px_6px_rgba(0,0,0,0.13)]"
              />
            )}
            <span className="relative">{label(o)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The sheet over an offer it is still reading, or could not read: the sections' shapes, or the failure and its retry. */
function QuoteSheetWaiting({ editing, failed, onRetry, onClose }: { editing: boolean; failed: boolean; onRetry?: () => void; onClose: () => void }) {
  return (
    <>
      <SheetHeader editing={editing} onClose={onClose} />
      {failed ? (
        <div role="alert" className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[#fdecea] text-red-700"><QuoteIcon name="error" /></span>
          <p className="text-sm text-black/70">{SHEET_LOAD_FAILED}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-outline px-6 text-sm">{SHEET_RETRY}</button>
          )}
        </div>
      ) : (
        <div aria-busy="true" className="space-y-3 px-3.5 py-3.5 sm:px-5">
          {[148, 92, 132, 108, 150].map((h, i) => (
            <div key={i} className="rounded-2xl border border-[#e3e9e5] bg-white p-4" style={{ height: h }}>
              <div className="flex items-center gap-2.5">
                <span className="shimmer h-[30px] w-[30px] rounded-full" />
                <span className="shimmer h-3.5 w-28 rounded-full" />
              </div>
              <span className="shimmer mt-4 block h-10 rounded-xl" />
            </div>
          ))}
        </div>
      )}
    </>
  );
}


/** An amount field: left to right inside the sheet, grouped as typed («150,000»), Arabic digits taken, «ريال» at its end
 *  (`_amountField`, GroupedDigitsFormatter(9)). */
function AmountBox({ id, value, onChange, hint, disabled, prominent = false, white = false, field }: {
  id?: string; value: string; onChange: (text: string) => void; hint: string; disabled: boolean; prominent?: boolean; white?: boolean; field: string;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-2 rounded-xl px-3 ring-1 ring-transparent transition-[box-shadow,background-color] duration-fast focus-within:bg-white focus-within:ring-2 focus-within:ring-accent/45 ${white ? "bg-white" : "bg-[#f1f4f2]"} ${prominent ? "py-2.5" : "py-2"}`}>
      <input
        id={id}
        data-field={field}
        inputMode="numeric"
        dir="ltr"
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={hint}
        aria-label={hint}
        onChange={(e) => {
          const next = groupedEdit(e.target.value, e.target.selectionStart ?? e.target.value.length, AMOUNT_DIGITS);
          if (next) onChange(next.text);
        }}
        className={`min-w-0 flex-1 bg-transparent text-right tabular-nums text-black/85 outline-none placeholder:text-[12px] placeholder:font-normal placeholder:text-black/35 disabled:opacity-60 ${prominent ? "text-[19px] font-bold" : "text-[15px]"}`}
      />
      <span className="shrink-0 text-[11.5px] text-black/55">{SHEET.riyal}</span>
    </div>
  );
}

const plain = "w-full min-w-0 rounded-xl px-3 py-2 text-[14px] text-black/85 outline-none ring-1 ring-black/[0.06] transition-shadow duration-fast placeholder:text-[12.5px] placeholder:text-black/35 focus:ring-2 focus:ring-accent/45 disabled:opacity-60";

/** A row's ✕ (`IconButton` with its tooltip). */
function RemoveButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onPress}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-black/45 transition-[background-color,transform,scale] duration-fast hover:bg-black/5 active:scale-95 disabled:opacity-40">
      <QuoteIcon name="close" className="h-[18px] w-[18px]" />
    </button>
  );
}

/** «أضف بندًا» / «أضف مرحلة»: off while it may not add (`_addButton` with onTap null). */
function AddButton({ label, onPress, disabled, name }: { label: string; onPress: () => void; disabled: boolean; name: string }) {
  return (
    <motion.button type="button" data-add={name} disabled={disabled} onClick={onPress} whileTap={disabled ? undefined : { scale: 0.97 }}
      className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold text-accent transition-colors duration-fast hover:bg-accent/5 disabled:text-black/30 disabled:hover:bg-transparent">
      <QuoteIcon name="plus" className="h-4 w-4" />
      {label}
    </motion.button>
  );
}

/**
 * The sheet's fields, its checks and its send. Presentational over quoteSheetModel.ts, owning only what the app's sheet
 * owns (the fields, the error, the send's phase, the question, the draft's timer): every rule is the model's.
 */
export function QuoteSheetBody({
  editing, mine, initial, context, send, onSent, onClose,
}: {
  editing: boolean; mine: Application | null; initial: QuoteSheetValues; context: SheetContext;
  send: (draft: QuoteDraft) => Promise<QuoteSent>; onSent: () => void; onClose: () => void;
}) {
  const { today, lockLine, wasDays, budget, startWindow: asked, draft, onDraft } = context;
  const [sheet, setSheet] = useState<SheetState>(() => sheetOf(draft ?? initial));
  const [fromDraft, setFromDraft] = useState(!!draft);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<SendPhase>("idle");
  // The lines and the total «إرسال العرض» asked about, or none: the question stands while the sheet holds those two.
  const [asking, setAsking] = useState<{ parts: number; total: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(sheet);
  latest.current = sheet;
  const sentRef = useRef(false);

  /** Sending, or sent: nothing on the sheet takes a press or a keystroke until it closes. */
  const busy = phase !== "idle";
  const locked = lockLine !== null || busy;
  const v = valuesOf(sheet);
  const price = priceOf(v);
  const parts = sheet.mode === "parts";
  const question = asking && sheet.mode === "total" && asking.parts === linesTotal(v) && asking.total === v.total ? asking : null;

  /** What the sheet holds, handed over to be kept now; nothing once the offer went (`_keepDraftNow`). */
  function keepNow() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!onDraft || sentRef.current) return;
    const now = valuesOf(latest.current);
    onDraft(sameValues(now, initial) ? null : now);
  }
  // Kept at once when the page goes away (a tab closed, a reload: the browser's «the app leaves the screen», where a
  // waiting timer would be lost; a hidden tab keeps its timer) and when the sheet closes unsent. A sheet that keeps no
  // draft listens to nothing.
  useEffect(() => {
    if (!onDraft) return;
    const leaving = () => { if (timer.current) keepNow(); };
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("pagehide", leaving);
      keepNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A change to the sheet: drawn again, the last sentence cleared, and the draft kept a moment later (`_edit`). */
  function edit(next: SheetState) {
    if (busy) return;
    setSheet(next);
    setError(null);
    if (!onDraft) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(keepNow, QUOTE_DRAFT_SAVE_AFTER_MS);
  }

  /** «تجاهل»: back to the offer as it is, and the draft not kept (`_discardDraft`). */
  function discardDraft() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSheet(sheetOf(initial));
    setFromDraft(false);
    setError(null);
    onDraft?.(null);
  }

  async function go() {
    setAsking(null);
    keepNow();
    setError(null);
    setPhase("sending");
    let out: QuoteSent;
    try {
      out = await send(quoteDraftOf(valuesOf(latest.current), mine));
    } catch {
      out = { ok: false, message: SHEET.failed };
    }
    if (!out.ok) {
      setPhase("idle");
      setError(out.message);
      return;
    }
    sentRef.current = true;
    setPhase("sent");
    onSent();
    await new Promise((r) => setTimeout(r, QUOTE_SENT_HOLD_MS));
    onClose();
  }

  async function submit() {
    if (busy) return;
    const now = valuesOf(sheet);
    const datesChanged = now.startsOn !== initial.startsOn || now.endsOn !== initial.endsOn;
    const problem = quoteSheetProblem(now, today, datesChanged);
    if (problem) {
      setError(problem);
      return;
    }
    // Lines that do not add up to a typed total are asked about once, not refused (breakdownDisagrees).
    if (now.mode === "total" && breakdownDisagrees(linesTotal(now), now.total)) {
      setError(null);
      setAsking({ parts: linesTotal(now), total: now.total });
      return;
    }
    await go();
  }

  /** «تعديل»: back to the sheet, nothing sent, the total in hand to change. */
  function backToSheet() {
    setAsking(null);
    document.getElementById("quote-total")?.focus();
  }

  const budgetWords = budget ? priceSentence(budget.budgetMin, budget.budgetMax) : null;
  const verdict = budget ? budgetVerdict(budget, { price }) : null;
  const sum = stagesTotal(v.stages);
  const periodOk = hasPeriod(v) && v.endsOn >= v.startsOn;
  const left = quickNamesLeft(sheet);

  return (
    <>
      <SheetHeader editing={editing} onClose={onClose} />

      <div inert={question !== null} className={`space-y-3 px-3.5 py-3.5 transition-opacity duration-medium sm:px-5 ${question ? "opacity-40" : ""}`}>
        <AnimatePresence initial={false}>
          {fromDraft && (
            <motion.div key="draft" data-draft="" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={FADE}
              className="flex items-center gap-2 rounded-2xl bg-[#e8f3e9] px-3 py-1.5 text-[12.5px] text-[#2e6b33]">
              <QuoteIcon name="history" className="h-[18px] w-[18px] shrink-0" />
              <span className="min-w-0 flex-1">{SHEET.draftRestored}</span>
              <button type="button" onClick={discardDraft} className="min-h-11 shrink-0 rounded-full px-3 font-bold transition-colors duration-fast hover:bg-black/5">{SHEET.draftDiscard}</button>
            </motion.div>
          )}
        </AnimatePresence>

        <Section icon="payments" title={SHEET.priceSection} index={0}>
          <ChoiceRow name="mode" options={["total", "parts"] as const} selected={sheet.mode}
            label={(m) => (m === "total" ? SHEET.totalMode : SHEET.partsMode)} onPick={(m) => edit(pickMode(sheet, m))} disabled={locked} />
          {lockLine && (
            <p data-lock="" className="mt-2 flex items-start gap-1.5 rounded-xl bg-[#fff4e0] px-2.5 py-2 text-[12px] text-[#9a5b00]">
              <QuoteIcon name="lock" className="mt-px h-[15px] w-[15px] shrink-0" />{lockLine}
            </p>
          )}
          <div className="mt-3"><HistoryHint /></div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <Label htmlFor="quote-total">{SHEET.totalLabel}</Label>
            {budgetWords && <span data-budget="" className="mb-1.5 text-[12px] text-black/55">{sheetLine.budget(budgetWords)}</span>}
          </div>
          {parts ? (
            <div data-sum="parts">
              <div className="flex items-center gap-2 rounded-xl bg-[#e6f0e9] px-3 py-3">
                <span className="text-accent"><QuoteIcon name="sum" className="h-[18px] w-[18px]" /></span>
                <span className="min-w-0 flex-1">
                  {linesTotal(v) > 0 ? <RollingNumber value={linesTotal(v)} format={formatRiyals} className="text-[19px] font-bold text-accent" /> : <span className="text-[15px] text-black/45">—</span>}
                </span>
              </div>
              <Caption>{SHEET.partsCaption}</Caption>
            </div>
          ) : (
            <AmountBox id="quote-total" field="total" value={sheet.total} onChange={(t) => edit({ ...sheet, total: t })} hint={SHEET.priceHint} prominent disabled={locked} />
          )}
          <AnimatePresence initial={false}>
            {verdict && (
              <motion.p key={verdict.tone} data-verdict={verdict.tone} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={FADE}
                className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[12px] font-semibold ${verdict.tone === "within" ? "bg-[#e6f0e9] text-accent" : "bg-[#fff4e0] text-[#b07a05]"}`}>
                {verdict.label}
              </motion.p>
            )}
          </AnimatePresence>

          <div className="mt-3"><Label>{parts ? SHEET.partsLines : SHEET.totalLines}</Label></div>
          <AnimatePresence initial={false}>
            {sheet.lines.map((row, i) => (
              <motion.div key={row.key} data-line={i} layout="position" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 12 }} transition={FADE}
                className="mb-2 flex items-center gap-1.5">
                <input value={row.label} maxLength={MAX_LINE_LABEL} disabled={busy} placeholder={SHEET.lineLabelHint} aria-label={SHEET.lineLabelHint}
                  onChange={(e) => edit({ ...sheet, lines: sheet.lines.map((l) => (l.key === row.key ? { ...l, label: e.target.value } : l)) })}
                  className={`${plain} flex-[5] bg-[#f1f4f2]`} />
                <div className="min-w-0 flex-[4]">
                  <AmountBox field={`line-${i}`} value={row.amount} hint={SHEET.lineAmountHint} disabled={locked}
                    onChange={(t) => edit({ ...sheet, lines: sheet.lines.map((l) => (l.key === row.key ? { ...l, amount: t } : l)) })} />
                </div>
                <RemoveButton label={SHEET.removeLine} disabled={locked} onPress={() => edit({ ...sheet, lines: sheet.lines.filter((l) => l.key !== row.key) })} />
              </motion.div>
            ))}
          </AnimatePresence>
          {sheet.lines.length < MAX_PRICE_LINES && (
            <>
              <AddButton name="line" label={SHEET.addLine} disabled={busy} onPress={() => edit(addLine(sheet))} />
              {left.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {left.map((name) => (
                    <motion.button key={name} type="button" data-quick={name} disabled={busy} onClick={() => edit(addLine(sheet, name))} whileTap={{ scale: 0.95 }}
                      className="min-h-9 rounded-full bg-[#e6f0e9] px-3 text-[12px] text-accent transition-colors duration-fast hover:bg-[#d7e8dc]">{name}</motion.button>
                  ))}
                </div>
              )}
            </>
          )}
          {!parts && linesTotal(v) > 0 && <Caption>{sheetLine.linesSum(linesTotal(v))}</Caption>}
        </Section>

        <Section icon="schedule" title={SHEET.periodSection} index={1}>
          {asked && (
            <p data-asked-start="" className="mb-2 flex items-start gap-1.5 text-[12px] text-black/60">
              <QuoteIcon name="schedule" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />{sheetLine.askedStart(asked)}
            </p>
          )}
          {/* A press on either day lets the field typed in last go first (letGoOfTyping), as the app's `_pickDay` does. */}
          <div className="grid grid-cols-2 gap-2" onClickCapture={() => letGoOfTyping(document.activeElement)}>
            <CalendarPopover value={sheet.startsOn} today={today} {...pickerOf(startWindow(sheet, today))} heading={SHEET.startsOn} label={SHEET.startsOn}
              format={(d) => quoteDayLabel(d, today)} disabled={busy} onChange={(d) => edit(pickStart(sheet, d))} id="quote-starts-on" />
            <CalendarPopover value={sheet.endsOn} today={today} {...pickerOf(endWindow(sheet, today))} heading={SHEET.endsOn} label={SHEET.endsOn}
              format={(d) => quoteDayLabel(d, today)} disabled={busy} onChange={(d) => edit(pickEnd(sheet, d))} id="quote-ends-on" />
          </div>
          {periodOk && (
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span data-period-days="" className="text-[12.5px] font-semibold text-accent">{sheetLine.periodDays(quotePeriodDays(v.startsOn, v.endsOn))}</span>
              <button type="button" disabled={busy} onClick={() => edit(clearPeriod(sheet))} className="min-h-11 rounded-full px-3 text-[12px] text-black/55 hover:bg-black/5">{SHEET.clearPeriod}</button>
            </div>
          )}
          <Caption>{SHEET.periodHint}</Caption>
          {!hasPeriod(v) && wasDays > 0 && <Caption>{sheetLine.wasDays(wasDays)}</Caption>}
          {hasPeriod(v) && initial.startsOn === v.startsOn && v.startsOn < today && <Caption>{sheetLine.startedOn(v.startsOn, today)}</Caption>}
        </Section>

        <Section icon="timeline" title={SHEET.stagesSection} index={2}>
          <Caption>{SHEET.stagesEqual}</Caption>
          <Caption>{SHEET.stagesLater}</Caption>
          <div className="mt-2" />
          <AnimatePresence initial={false}>
            {sheet.stages.map((row, i) => {
              const from = stageFrom(sheet, i);
              const outside = stageOutside(sheet, i);
              const end = row.stage.endsOn ?? "";
              const win = stageWindow(sheet, row.key);
              return (
                <motion.div key={row.key} data-stage={row.stage.id} layout="position" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 12 }} transition={FADE}
                  className={`mb-2 rounded-xl border p-2.5 ${outside ? "border-red-300 bg-[#fdecea]/60" : "border-[#e3e9e5] bg-[#f4f7f5]"}`}>
                  <div className="flex items-center gap-1.5">
                    <input value={row.title} maxLength={MAX_STAGE_TITLE} disabled={busy} placeholder={SHEET.stageTitleHint} aria-label={SHEET.stageTitleHint}
                      onChange={(e) => edit({ ...sheet, stages: sheet.stages.map((r) => (r.key === row.key ? { ...r, title: e.target.value } : r)) })}
                      className={`${plain} bg-white`} />
                    <RemoveButton label={SHEET.removeStage} disabled={locked} onPress={() => edit({ ...sheet, stages: sheet.stages.filter((r) => r.key !== row.key) })} />
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <AmountBox field={`stage-${i}`} white value={row.amount} hint={SHEET.stageAmountHint} disabled={locked}
                      onChange={(t) => edit({ ...sheet, stages: sheet.stages.map((r) => (r.key === row.key ? { ...r, amount: t } : r)) })} />
                    {/* Around the day alone: a press on the amount beside it is typing, and keeps its focus. */}
                    <div onClickCapture={() => letGoOfTyping(document.activeElement)}>
                      <CalendarPopover value={end} today={today} {...(win ? pickerOf(win) : {})} heading={SHEET.stageEndHelp} label={SHEET.endsOn}
                        format={(d) => quoteDayLabel(d, today)} disabled={busy || !win} invalid={outside} onChange={(d) => edit(pickStageEnd(sheet, row.key, d))} />
                    </div>
                  </div>
                  {from !== null && !outside && <Caption>{sheetLine.stageFromTo(from, end, today)}</Caption>}
                  {end === "" && row.stage.durationDays > 0 && <Caption>{sheetLine.stageWas(row.stage.durationDays)}</Caption>}
                  {outside && <p className="mt-1.5 text-[11.5px] text-red-700">{SHEET.stageOutside}</p>}
                </motion.div>
              );
            })}
          </AnimatePresence>
          {sheet.stages.length > 0 && price > 0 && (
            <p data-stages-sum="" className="mb-1 text-[12px] font-semibold text-black/60">{sheetLine.stagesSum(sum, price)}</p>
          )}
          {sheet.stages.length >= MAX_PROPOSED_STAGES ? (
            <Caption>{SHEET.stagesMore}</Caption>
          ) : !canStage(sheet) ? (
            <>
              <AddButton name="stage" label={SHEET.addStage} disabled onPress={() => undefined} />
              <Caption>{SHEET.stagesWait}</Caption>
            </>
          ) : (
            <AddButton name="stage" label={SHEET.addStage} disabled={busy} onPress={() => edit(addStage(sheet))} />
          )}
        </Section>

        <Section icon="checkCircle" title={SHEET.warrantySection} index={3}>
          <input value={sheet.warranty} maxLength={MAX_WARRANTY_LENGTH} disabled={busy} placeholder={SHEET.warrantyHint} aria-label={SHEET.warrantySection}
            onChange={(e) => edit({ ...sheet, warranty: e.target.value })} className={`${plain} bg-[#f1f4f2]`} />
        </Section>

        <Section icon="chat" title={SHEET.messageSection} index={4}>
          {/* No `maxLength`: the browser counts UTF-16 units, the door counts code points (quoteMessageTyped holds the text to 500 of those). */}
          <textarea value={sheet.message} rows={4} disabled={busy} placeholder={SHEET.messageHint} aria-label={SHEET.messageSection}
            onChange={(e) => {
              const box = e.target, typed = box.value;
              const kept = quoteMessageTyped(sheet.message, typed);
              edit({ ...sheet, message: kept });
              // A change the box did not take as typed is drawn back, which throws the caret to the end: it goes back where it was.
              const caret = quoteCaretKept(sheet.message, typed, kept, box.selectionEnd);
              if (caret !== null && typeof box.setSelectionRange === "function") holdCaret(box, kept, caret);
            }} className={`${plain} resize-none bg-[#f1f4f2] leading-6`} />
          {/* Grey as the app's counter (`counterStyle`, black38), the error red over the limit (Flutter swaps it while the text is over `maxLength`). */}
          <p className={`mt-1 text-left text-[11px] tabular-nums ${quoteMessageTooLong(sheet.message) ? "text-[#B3261E]" : "text-black/40"}`}>{codePoints(sheet.message)}/{MAX_QUOTE_MESSAGE}</p>
        </Section>
      </div>

      {/* A line of what is being sent, what is wrong with the sheet, then «إرسال العرض»: pinned under the sections. */}
      <footer className="sticky bottom-0 z-10 mt-auto border-t border-[#e3e9e5] bg-white/85 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2.5 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl backdrop-saturate-150">
        <AnimatePresence mode="wait" initial={false}>
          {question ? (
            <motion.div key="question" role="alertdialog" aria-labelledby="offer-breakdown-title" aria-describedby="offer-breakdown-body"
              onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); backToSheet(); } }}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={SHEET_SPRING} className="py-1">
              <p id="offer-breakdown-title" className="flex items-center gap-2 font-bold text-black/85">
                <span className="text-[#b3261e]"><QuoteIcon name="error" className="h-[18px] w-[18px]" /></span>
                {BREAKDOWN_MISMATCH_TITLE}
              </p>
              <p id="offer-breakdown-body" className="mt-1.5 text-[13px] leading-6 text-black/60">{breakdownMismatchText(question.parts, question.total)}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void go()} className="btn btn-primary px-4 text-sm">{BREAKDOWN_SEND_ANYWAY}</button>
                {/* Focused on arrival: the answer that sends nothing. */}
                <button type="button" autoFocus onClick={backToSheet} className="btn btn-outline px-4 text-sm">{BREAKDOWN_EDIT}</button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="send" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FADE}>
              <p data-summary="" className="mb-2 text-center text-[12.5px] font-semibold text-black/65">{summaryLine(v, today)}</p>
              <AnimatePresence initial={false}>
                {error && (
                  <motion.div key="error" role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={FADE}
                    className="mb-2 flex items-start gap-1.5 rounded-[10px] bg-[#fdecea] px-2.5 py-2 text-[12.5px] text-red-700">
                    <QuoteIcon name="error" className="mt-px h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>
              <SendButton phase={phase} onPress={submit} />
            </motion.div>
          )}
        </AnimatePresence>
      </footer>
    </>
  );
}

/** A day window as the picker takes it: where an empty one opens, its first and last day. */
const pickerOf = (w: { initial: string; first: string; last: string }) => ({ opensOn: w.initial, min: w.first, max: w.last });
