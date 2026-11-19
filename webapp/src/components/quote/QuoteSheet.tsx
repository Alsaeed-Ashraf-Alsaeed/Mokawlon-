// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The contractor's quote sheet, «تقديم عرض سعر» / «تعديل عرضك»: the app's QuoteFormSheet (quote_form.dart, redrawn in
 * ca634f6d) and the send of applications_section.dart's _openApplySheet at 74970d0a, on the site.
 *
 * The same five sections in the same order — «السعر والمدة», «شروط السعر», «تفصيل التكلفة (اختياري)», «طريقة العرض»,
 * «رسالتك للعميل» — with the same fields, words, fills and checks (quoteSheetModel.ts holds every rule and word). No tax
 * and no validity window are asked (36c9ebfd, 6ebdb435). The header (the title and its ✕) and the footer (what is wrong,
 * then «إرسال العرض») stay put while the sections scroll between them, glassy over what passes beneath, so the send and
 * the error are never off screen. «إرسال العرض» morphs to a spinner, then a ✓ with «تم إرسال عرضك» held 1.3 s, then the
 * sheet closes (969f2cee); a refused write opens it back up with the API's sentence (messages.ts: already_agreed,
 * stages_mismatch and every other).
 *
 * Lines that do not add up to the price are asked about once before the offer goes, as the app's confirm dialog asks
 * («مجموع البنود لا يساوي المبلغ المعلن», «إرسال كما هو» / «تعديل»): in the sheet's footer, in place of the send, with
 * the sections behind it out of reach until it is answered.
 */
import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { QuoteDraft } from "@/lib/api/quotes";
import { MAX_PROPOSED_STAGES, codePoints, type Application, type QuoteMaterials } from "@/lib/models/application";
import { BREAKDOWN_EDIT, BREAKDOWN_MISMATCH_TITLE, BREAKDOWN_SEND_ANYWAY, breakdownMismatchText } from "@/lib/models/offerBreakdown";
import { formatRiyals } from "@/lib/models/priceTalk";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { QuoteIcon, type QuoteIconName } from "./quoteIcons";
import { RollingNumber } from "./RollingNumber";
import { bidHistoryNone, bidHistoryNow, hearBidHistory, historyLines, isUseful } from "./bidHistory";
import { SendButton, type SendPhase } from "./SendButton";
import { SHEET_SPRING, SheetFrame } from "./SheetFrame";
import {
  COST_LINES,
  MATERIALS_CHOICES,
  MATERIALS_CHOICE_LABEL,
  MAX_QUOTE_MESSAGE,
  MAX_STAGE_NOTE,
  MAX_STAGE_TITLE,
  QUOTE_SENT_HOLD_MS,
  SHEET,
  SHEET_PROBLEM,
  addStage,
  breakdownLine,
  checkQuote,
  digitsField,
  editStage,
  pickStaged,
  removeStage,
  stageHeading,
  stagesDays,
  stagesLine,
  stagesTotal,
  typeLine,
  type CostLine,
  type QuoteFields,
} from "./quoteSheetModel";

/** What the send answers: filed, or refused in the sentence the person reads. */
export type QuoteSent = { ok: true } | { ok: false; message: string };

/** The read that failed before an edit could open (the app's section error, with its retry). */
export const SHEET_LOAD_FAILED = "تعذر تحميل الطلبات، حاول مرة أخرى";
export const SHEET_RETRY = "إعادة المحاولة";

const TITLE_ID = "quote-sheet-title";
const FADE = { duration: seconds(MEDIUM), ease: EASE.enter } as const;

const COST_HINT: Record<CostLine, string> = {
  labour: SHEET.labour,
  materialsCost: SHEET.materialsCost,
  equipment: SHEET.equipment,
  other: SHEET.other,
};
const COST_ICON: Record<CostLine, QuoteIconName> = { labour: "labour", materialsCost: "box", equipment: "gear", other: "more" };

export function QuoteSheet({
  open,
  opening,
  editing,
  mine,
  initial,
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
  /** The offer being edited, or null for a new one: an edit files back the tax answer it held. */
  mine: Application | null;
  /** The fields to open on; null while an edit is still reading the offer (the sections drawn as their skeleton). */
  initial: QuoteFields | null;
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
        <QuoteSheetBody key={opening} editing={editing} mine={mine} initial={initial} send={send} onSent={onSent} onClose={onClose} />
      ) : (
        <QuoteSheetWaiting editing={editing} failed={loadFailed} onRetry={onRetry} onClose={onClose} />
      )}
    </SheetFrame>
  );
}

/**
 * «عروضك السابقة» under «السعر الإجمالي» (the app's `_historyHint`): the contractor's own range, and the accepted ones',
 * from what «عروضي» has drawn in this tab — nothing read for it, and only with two priced offers or more.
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

/** The sheet's head: the ✕, the title, and the one line that says why a price and a duration help. Glassy, pinned. */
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

/** A number field on the card: its icon, the digits (left to right inside the sheet), and what the number is in. */
function NumberBox({
  id, value, onChange, hint, suffix, icon, maxLength, prominent = false, compact = false, disabled,
}: {
  id?: string; value: string; onChange: (raw: string) => void; hint: string; suffix: string; icon: QuoteIconName;
  maxLength: number; prominent?: boolean; compact?: boolean; disabled: boolean;
}) {
  return (
    <div className={`flex items-center gap-2 rounded-xl bg-[#f1f4f2] ring-1 ring-transparent transition-[box-shadow,background-color] duration-fast focus-within:bg-white focus-within:ring-2 focus-within:ring-accent/45 ${compact ? "px-2.5 py-2" : "px-3"} ${prominent ? "py-2.5" : "py-2"}`}>
      <span className="shrink-0 text-accent"><QuoteIcon name={icon} className={compact ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]"} /></span>
      <input
        id={id}
        inputMode="numeric"
        dir="ltr"
        autoComplete="off"
        value={value}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={hint}
        aria-label={hint}
        onChange={(e) => onChange(e.target.value)}
        className={`min-w-0 flex-1 bg-transparent text-right tabular-nums text-black/85 outline-none placeholder:text-[12px] placeholder:font-normal placeholder:text-black/35 disabled:opacity-60 ${prominent ? "text-[19px] font-bold" : "text-[15px]"}`}
      />
      <span className="shrink-0 text-[11.5px] text-black/55">{suffix}</span>
    </div>
  );
}

/** One look for the choices (materials, lump sum or stages): a grey track and the picked answer as a green pill that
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

/** A number the sheet works out rather than asks for: in the green wash, with a lock, and where it comes from. */
function LockedSum({ name, icon, value, format, empty, caption, large }: {
  name: string; icon: QuoteIconName; value: number; format: (n: number) => string; empty: string; caption: string; large: boolean;
}) {
  return (
    <div data-sum={name}>
      <div className={`flex items-center gap-2 rounded-xl bg-[#e6f0e9] px-3 ${large ? "py-3" : "py-2.5"}`}>
        <span className="text-accent"><QuoteIcon name={icon} className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0 flex-1">
          {value > 0 ? (
            <RollingNumber value={value} format={format} className={`font-bold text-accent ${large ? "text-[19px]" : "text-[15px]"}`} />
          ) : (
            <span className="text-[13px] text-black/45">{empty}</span>
          )}
        </span>
        <span className="text-black/35"><QuoteIcon name="lock" className="h-3.5 w-3.5" /></span>
      </div>
      <Caption>{caption}</Caption>
    </div>
  );
}

const field = "w-full rounded-lg bg-white px-3 py-2 text-[14px] text-black/85 outline-none ring-1 ring-black/[0.06] transition-shadow duration-fast placeholder:text-[12.5px] placeholder:text-black/35 focus:ring-2 focus:ring-accent/45 disabled:opacity-60";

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

/**
 * The sheet's fields, its checks and its send. Presentational over quoteSheetModel.ts, owning only what the app's sheet
 * host owns (the fields, the error, the send's phase, the question): every rule is the model's.
 */
export function QuoteSheetBody({
  editing, mine, initial, send, onSent, onClose,
}: {
  editing: boolean; mine: Application | null; initial: QuoteFields; send: (draft: QuoteDraft) => Promise<QuoteSent>;
  onSent: () => void; onClose: () => void;
}) {
  const [fields, setFields] = useState<QuoteFields>(initial);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<SendPhase>("idle");
  // The lines and the price «إرسال العرض» asked about, or none: the question stands while the sheet holds those two.
  const [asking, setAsking] = useState<{ parts: number; price: number } | null>(null);

  /** Sending, or sent: nothing on the sheet takes a press or a keystroke until it closes. */
  const busy = phase !== "idle";
  const staged = fields.stages.length > 0;
  const change = (next: QuoteFields) => { if (!busy) setFields(next); };
  const check = checkQuote(fields, mine);
  const question = asking !== null && check.ok && check.asks && check.parts === asking.parts && check.price === asking.price ? asking : null;
  const breakdown = breakdownLine(fields);

  async function go(draft: QuoteDraft) {
    setAsking(null);
    setError(null);
    setPhase("sending");
    let out: QuoteSent;
    try {
      out = await send(draft);
    } catch {
      out = { ok: false, message: SHEET_PROBLEM.failed };
    }
    if (!out.ok) {
      // The refusal by name, and the button opened back up.
      setPhase("idle");
      setError(out.message);
      return;
    }
    setPhase("sent");
    onSent();
    // The ✓ and «تم إرسال عرضك», held long enough to be read; then the sheet closes.
    await new Promise((r) => setTimeout(r, QUOTE_SENT_HOLD_MS));
    onClose();
  }

  async function submit() {
    if (busy) return;
    const now = checkQuote(fields, mine);
    if (!now.ok) {
      setError(now.problem);
      return;
    }
    // Lines that do not add up to the price are asked about once, not refused (breakdownDisagrees).
    if (now.asks) {
      setError(null);
      setAsking({ parts: now.parts, price: now.price });
      return;
    }
    await go(now.draft);
  }

  /** «إرسال كما هو»: the offer as written. */
  async function sendAnyway() {
    const now = checkQuote(fields, mine);
    if (now.ok) await go(now.draft);
  }

  /** «تعديل»: back to the sheet, nothing sent, the price in hand to change. */
  function edit() {
    setAsking(null);
    document.getElementById("offer-price")?.focus();
  }

  const total = stagesTotal(fields.stages);
  const days = stagesDays(fields.stages);
  const messageLength = codePoints(fields.message);

  return (
    <>
      <SheetHeader editing={editing} onClose={onClose} />

      <div inert={question !== null} className={`space-y-3 px-3.5 py-3.5 transition-opacity duration-medium sm:px-5 ${question ? "opacity-40" : ""}`}>
        <Section icon="payments" title={SHEET.priceSection} index={0}>
          <Label htmlFor={staged ? undefined : "offer-price"}>{SHEET.totalLabel}</Label>
          <HistoryHint />
          {staged ? (
            <LockedSum name="total" icon="sum" value={total} format={formatRiyals} empty={SHEET.stagedTotalEmpty} caption={SHEET.stagedTotalCaption} large />
          ) : (
            <>
              <NumberBox id="offer-price" value={fields.price} onChange={(v) => change({ ...fields, price: digitsField(v, 9) })} hint={SHEET.priceHint} suffix={SHEET.riyal} icon="payments" maxLength={9} prominent disabled={busy} />
              <Caption>{SHEET.priceCaption}</Caption>
            </>
          )}
          <div className="mt-3.5">
            <Label htmlFor={staged ? undefined : "offer-duration"}>{SHEET.daysLabel}</Label>
            {staged ? (
              <LockedSum name="days" icon="schedule" value={days} format={(n) => `${n} ${SHEET.day}`} empty={SHEET.stagedDaysEmpty} caption={SHEET.stagedDaysCaption} large={false} />
            ) : (
              <NumberBox id="offer-duration" value={fields.duration} onChange={(v) => change({ ...fields, duration: digitsField(v, 4) })} hint={SHEET.daysHint} suffix={SHEET.day} icon="schedule" maxLength={4} disabled={busy} />
            )}
          </div>
        </Section>

        <Section icon="factCheck" title={SHEET.termsSection} index={1}>
          <Label>{SHEET.materialsLabel}</Label>
          <ChoiceRow<QuoteMaterials>
            name="materials"
            options={MATERIALS_CHOICES}
            selected={fields.materials}
            label={(o) => MATERIALS_CHOICE_LABEL[o]}
            onPick={(o) => change({ ...fields, materials: o })}
            disabled={busy}
          />
        </Section>

        <Section icon="receipt" title={SHEET.costSection} note={SHEET.costNote} index={2}>
          {/* Two by two: four full rows were the tallest part of the sheet. */}
          <div className="grid grid-cols-2 gap-2">
            {COST_LINES.map((k) => (
              <NumberBox key={k} value={fields[k]} onChange={(v) => change(typeLine(fields, k, v))} hint={COST_HINT[k]} suffix={SHEET.riyal} icon={COST_ICON[k]} maxLength={9} compact disabled={busy} />
            ))}
          </div>
          {breakdown && (
            <p data-breakdown={breakdown.disagrees ? "disagrees" : "agrees"} className={`mt-2.5 flex items-center gap-1.5 text-[12px] ${breakdown.disagrees ? "text-[#b3261e]" : "text-black/55"}`}>
              <QuoteIcon name={breakdown.disagrees ? "error" : "sum"} className="h-[15px] w-[15px] shrink-0" />
              <span>{breakdown.text}</span>
            </p>
          )}
        </Section>

        <Section icon="timeline" title={SHEET.shapeSection} index={3}>
          <ChoiceRow<boolean>
            name="shape"
            options={[false, true]}
            selected={staged}
            label={(o) => (o ? SHEET.staged : SHEET.lumpSum)}
            onPick={(o) => change(pickStaged(fields, o))}
            disabled={busy}
          />
          {staged ? (
            <div className="mt-1">
              <AnimatePresence initial={false}>
                {fields.stages.map((st, i) => (
                  <motion.div
                    key={st.id}
                    layout
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96, transition: FADE }}
                    transition={SHEET_SPRING}
                    className="mt-2.5 rounded-xl border border-[#e3e9e5] bg-[#f4f7f5] p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-bold text-black/55">{stageHeading(i)}</span>
                      {fields.stages.length > 1 && (
                        <button type="button" aria-label="حذف" disabled={busy} onClick={() => change(removeStage(fields, i))} className="grid h-7 w-7 place-items-center rounded-full text-black/40 transition-colors hover:bg-black/5 hover:text-black/70">
                          <QuoteIcon name="close" className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <input className={`${field} mt-1.5`} value={st.title} maxLength={MAX_STAGE_TITLE} placeholder={SHEET.stageTitleHint} aria-label={SHEET.stageTitleHint} disabled={busy} onChange={(e) => change(editStage(fields, i, { title: e.target.value }))} />
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {([["amount", SHEET.stageAmountHint, SHEET.riyal, st.amount > 0 ? String(Math.round(st.amount)) : "", 9], ["durationDays", SHEET.stageDaysHint, SHEET.day, st.durationDays > 0 ? String(st.durationDays) : "", 4]] as const).map(([key, hint, suffix, value, max]) => (
                        <div key={key} className="flex items-center rounded-lg bg-white ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-accent/45">
                          <input data-stage={`${key}-${i}`} inputMode="numeric" dir="ltr" className="min-w-0 flex-1 bg-transparent px-3 py-2 text-right text-[14px] tabular-nums outline-none placeholder:text-[12.5px] placeholder:text-black/35" value={value} maxLength={max} placeholder={hint} aria-label={hint} disabled={busy} onChange={(e) => change(editStage(fields, i, { [key]: e.target.value }))} />
                          <span className="pe-2.5 text-[11px] text-black/45">{suffix}</span>
                        </div>
                      ))}
                    </div>
                    <textarea className={`${field} mt-1.5 resize-none`} rows={2} value={st.note} maxLength={MAX_STAGE_NOTE} placeholder={SHEET.stageNoteHint} aria-label={SHEET.stageNoteHint} disabled={busy} onChange={(e) => change(editStage(fields, i, { note: e.target.value }))} />
                  </motion.div>
                ))}
              </AnimatePresence>
              <div className="mt-2 flex items-center gap-2">
                {fields.stages.length < MAX_PROPOSED_STAGES && (
                  <button type="button" disabled={busy} onClick={() => change(addStage(fields))} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-accent transition-[background-color,transform,scale] duration-fast hover:bg-accent/[0.08] active:scale-95">
                    <QuoteIcon name="plus" className="h-4 w-4" />
                    {SHEET.addStage}
                  </button>
                )}
                <span data-stages-line="" className="min-w-0 flex-1 text-left text-[12px] text-black/55">{stagesLine(fields.stages)}</span>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              {/* «سعر المشروع كاملًا»: the same number as the total at the top — one field's value, two places. */}
              <Label htmlFor="offer-price-whole">{SHEET.wholeLabel}</Label>
              <NumberBox id="offer-price-whole" value={fields.price} onChange={(v) => change({ ...fields, price: digitsField(v, 9) })} hint={SHEET.wholeHint} suffix={SHEET.riyal} icon="home" maxLength={9} disabled={busy} />
              <Caption>{SHEET.wholeCaption}</Caption>
            </div>
          )}
        </Section>

        <Section icon="chat" title={SHEET.messageSection} index={4}>
          <textarea
            id="offer-message"
            rows={4}
            maxLength={MAX_QUOTE_MESSAGE}
            value={fields.message}
            disabled={busy}
            placeholder={SHEET.messageHint}
            aria-label={SHEET.messageSection}
            onChange={(e) => change({ ...fields, message: e.target.value })}
            className="w-full resize-y rounded-xl bg-[#f1f4f2] p-3 text-[14px] leading-relaxed text-black/85 outline-none ring-1 ring-transparent transition-[box-shadow,background-color] duration-fast placeholder:text-[12.5px] placeholder:text-black/35 focus:bg-white focus:ring-2 focus:ring-accent/45 disabled:opacity-60"
          />
          <p dir="ltr" className="mt-1 text-left text-[11px] tabular-nums text-black/40">{messageLength}/{MAX_QUOTE_MESSAGE}</p>
        </Section>
      </div>

      {/* What is wrong with the sheet, then «إرسال العرض»: pinned under the sections. */}
      <footer className="sticky bottom-0 z-10 mt-auto border-t border-[#e3e9e5] bg-white/85 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2.5 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] backdrop-blur-xl backdrop-saturate-150">
        <AnimatePresence mode="wait" initial={false}>
          {question ? (
            <motion.div
              key="question"
              role="alertdialog"
              aria-labelledby="offer-breakdown-title"
              aria-describedby="offer-breakdown-body"
              onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); edit(); } }}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={SHEET_SPRING}
              className="py-1"
            >
              <p id="offer-breakdown-title" className="flex items-center gap-2 font-bold text-black/85">
                <span className="text-[#b3261e]"><QuoteIcon name="error" className="h-[18px] w-[18px]" /></span>
                {BREAKDOWN_MISMATCH_TITLE}
              </p>
              <p id="offer-breakdown-body" className="mt-1.5 text-[13px] leading-6 text-black/60">{breakdownMismatchText(question.parts, question.price)}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={sendAnyway} className="btn btn-primary px-4 text-sm">{BREAKDOWN_SEND_ANYWAY}</button>
                {/* Focused on arrival: the answer that sends nothing. */}
                <button type="button" autoFocus onClick={edit} className="btn btn-outline px-4 text-sm">{BREAKDOWN_EDIT}</button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="send" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FADE}>
              <AnimatePresence initial={false}>
                {error && (
                  <motion.div
                    key="error"
                    role="alert"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={FADE}
                    className="mb-2 flex items-start gap-1.5 rounded-[10px] bg-[#fdecea] px-2.5 py-2 text-[12.5px] text-red-700"
                  >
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
