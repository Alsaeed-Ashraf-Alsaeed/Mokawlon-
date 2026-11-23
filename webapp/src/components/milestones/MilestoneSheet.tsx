// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE ADD AND EDIT SHEET (design D's F1; the app's showMilestoneSheet and MilestoneSheet, milestone_sheets.dart): a title, details,
 * two days and an amount — «مرحلة جديدة», «تعديل المرحلة المقترحة» for the reader's own proposal (revised in place), «تعديل
 * المرحلة» for an agreed one (asked). It checks what the door checks, in the door's units (`checkMilestoneDraft`: code points, a
 * title of 1–120 once trimmed and folded, details ≤ 500, both days within ten years of Riyadh's today and the end not before the
 * start, an amount 0–100,000,000 in Western or Arabic digits), says an edit that changes nothing and never sends it, sends
 * through the step it is given, says a refused field under its input and any other refusal at its foot, and stays open with what
 * was typed. The send morphs: its words, a spinner, a ✓, then the sheet slides away.
 *
 * FOR THE CHAT ROOM (D-M2) as for the page: mount it once and drive `open`.
 *
 *   <MilestoneSheet open={adding} mode="add" otherName={name} today={riyadhDay()}
 *     onSubmit={async (v) => { const r = await proposeMilestone(chatId, v); if (!r.ok) return r.error; drew(r.data); return null; }}
 *     onClose={() => setAdding(false)} />
 */
import { useEffect, useRef, useState } from "react";
import type { ApiError } from "@/lib/api/client";
import {
  BACK_LABEL, MILESTONE_DAYS_OFFERED, MILESTONE_DETAILS_MAX, MILESTONE_TITLE_MAX, SHEET_LABELS, addDays, amountTyped,
  cutToCodePoints, dayButtonWords, milestoneDraft, sheetRefusal, sheetVerdict, sheetWords,
  type Day, type MilestoneDraft, type MilestoneInput, type MilestoneSheetMode, type MilestoneValues,
} from "@/lib/models/projectMilestones";
import { CalendarPopover } from "@/components/ui/CalendarPopover";
import { MilestoneButton, type StepPhase } from "./MilestoneButton";
import { MilestoneDialog, useDialogId } from "./MilestoneDialog";

/** How long the ✓ shows before the sheet slides away. */
export const LANDED_MS = 520;

/** What Enter does in a field of the sheet, as the app's fields do: the title's moves on to the details (`next`: its
 *  TextInputAction.next), the amount's lets the field go (`done`: a one-line field's own action). A day is a button (the
 *  calendar's trigger), so Enter there is the button's own press: it opens that day's month, as the app's day button opens its
 *  picker, and a `type="button"` sends no form. The details' is a new line. None sends — only the send button does, as in the
 *  app, where no field's action submits the sheet. */
export type SheetEnter = "next" | "done";

/** Enter in one of the sheet's one-line fields: the browser's own sending of the form held back, and the field's own action
 *  taken. A key that is not Enter, or one still composing a word, is left alone. */
export function sheetEnterKey(
  what: SheetEnter,
  e: { key: string; nativeEvent: { isComposing?: boolean }; preventDefault(): void; currentTarget: { blur(): void } },
  details: { focus(): void } | null,
): void {
  if (e.key !== "Enter" || e.nativeEvent.isComposing === true) return;
  e.preventDefault();
  if (what === "next") details?.focus();
  else e.currentTarget.blur();
}

/** A day is not more typing (the app's 1e18f6ba2, the offer walk's F2: `FocusManager.instance.primaryFocus?.unfocus()` before
 *  `_pick`): the field typed in last — the title, the details or the amount — lets its focus go before a day's month opens, so a
 *  phone's browser does not raise its keyboard over the sheet again when the month closes. Anything else holding the focus (a
 *  day's button, a day in the month) keeps it. */
export function letGoOfTyping(active: Element | null): void {
  const typing = active as (Element & { blur?: () => void }) | null;
  if (typing && typeof typing.blur === "function" && typing.matches("input, textarea")) typing.blur();
}

export interface MilestoneSheetProps {
  /** Shown while true. Each opening starts from `initial` (or empty) again. */
  open: boolean;
  /** What the sheet is for: a new milestone, my own proposal revised in place, or a change asked of an agreed one. */
  mode: MilestoneSheetMode;
  /** The other one of the two, as the chat names them: «لا تُسجّل المرحلة إلا بموافقة <name>.» */
  otherName: string;
  /** An edit's values to start from; none for «مرحلة جديدة». An edit that changes nothing is said, never sent. */
  initial?: MilestoneValues | null;
  /** Riyadh's calendar day (`riyadhDay()`): the days offered and the ten years are counted from it. */
  today: Day;
  /**
   * The step. Resolve `null` once it LANDED — the sheet shows ✓ and closes itself through `onClose` — or the refusal: a field's
   * is said under its input (`milestoneFieldOf`), any other at the foot (`milestoneFailureText`), and the sheet stays open with
   * what was typed. Never throws for a refusal: the API's answers are values.
   */
  onSubmit: (values: MilestoneValues) => Promise<ApiError | null>;
  /** Closed: Escape, the ground, «تراجع», or after a step landed. */
  onClose: () => void;
}

export function MilestoneSheet({ open, onClose, ...form }: MilestoneSheetProps) {
  const heading = useDialogId();
  return (
    <MilestoneDialog open={open} onClose={onClose} labelledBy={heading}>
      <MilestoneSheetForm {...form} headingId={heading} onClose={onClose} />
    </MilestoneDialog>
  );
}

export interface MilestoneSheetFormProps extends Omit<MilestoneSheetProps, "open"> {
  headingId: string;
}

/** The sheet's form, inside its surface (and alone, for a test's render). */
export function MilestoneSheetForm({ mode, otherName, initial, today, onSubmit, onClose, headingId }: MilestoneSheetFormProps) {
  const words = sheetWords(mode, otherName);
  const [draft, setDraft] = useState<MilestoneDraft>(() => milestoneDraft(initial));
  const [errors, setErrors] = useState<Partial<Record<MilestoneInput, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [phase, setPhase] = useState<StepPhase>("idle");
  const alive = useRef(true);
  const detailsField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => { alive.current = false; }, []);
  const enter = (what: SheetEnter) => (e: React.KeyboardEvent<HTMLInputElement>) => sheetEnterKey(what, e, detailsField.current);
  const first = addDays(today, -MILESTONE_DAYS_OFFERED), last = addDays(today, MILESTONE_DAYS_OFFERED);
  const sending = phase !== "idle";

  const set = (patch: Partial<MilestoneDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    const verdict = sheetVerdict(draft, initial, today);
    setErrors("errors" in verdict ? verdict.errors : {});
    setFailure("failure" in verdict ? verdict.failure : null);
    if (!("send" in verdict)) return;
    setPhase("busy");
    const refused = await onSubmit(verdict.send);
    if (!alive.current) return;
    if (refused === null) {
      setPhase("done");
      window.setTimeout(() => { if (alive.current) onClose(); }, LANDED_MS);
      return;
    }
    setPhase("idle");
    const said = sheetRefusal(refused);
    if ("errors" in said) setErrors(said.errors);
    else setFailure(said.failure);
  }

  const fieldClass = (bad: boolean) => [
    "mt-1.5 w-full rounded-xl border bg-surface px-3.5 py-2.5 text-[0.95rem] text-ink outline-none",
    "transition-[border-color,box-shadow] duration-[var(--duration-fast)] placeholder:text-ink-faint",
    bad ? "border-[#c62828] shadow-[0_0_0_3px_rgba(198,40,40,0.12)]" : "border-line hover:border-accent/45 focus:border-accent focus:shadow-[0_0_0_3px_rgba(48,101,67,0.14)]",
  ].join(" ");
  const said = (id: string, text: string | undefined) => text
    ? <p id={id} role="alert" className="mt-1.5 text-[0.8rem] leading-relaxed text-[#c62828]">{text}</p>
    : null;

  return (
    <form onSubmit={send} noValidate className="px-5 pb-5 pt-3 sm:px-7 sm:pb-7 sm:pt-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="text-h3 font-extrabold text-ink">{words.heading}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{words.note}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={BACK_LABEL}
          className="relative grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-[var(--duration-fast)] before:absolute before:-inset-1 before:content-[''] hover:bg-ink/5 hover:text-ink"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      </div>

      <fieldset disabled={sending} className="mt-5 grid gap-4">
        <label className="block">
          <span className="text-[0.82rem] font-bold text-ink">{SHEET_LABELS.title}</span>
          <input
            value={draft.title}
            onChange={(e) => set({ title: cutToCodePoints(e.target.value, MILESTONE_TITLE_MAX) })}
            placeholder={SHEET_LABELS.titleHint}
            enterKeyHint="next"
            onKeyDown={enter("next")}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? `${headingId}-title` : undefined}
            className={fieldClass(!!errors.title)}
          />
          {said(`${headingId}-title`, errors.title)}
        </label>

        <label className="block">
          <span className="text-[0.82rem] font-bold text-ink">{SHEET_LABELS.details}</span>
          <textarea
            ref={detailsField}
            value={draft.details}
            onChange={(e) => set({ details: cutToCodePoints(e.target.value, MILESTONE_DETAILS_MAX) })}
            placeholder={SHEET_LABELS.detailsHint}
            rows={3}
            aria-invalid={errors.details ? true : undefined}
            aria-describedby={errors.details ? `${headingId}-details` : undefined}
            className={`${fieldClass(!!errors.details)} min-h-[5.5rem] resize-y leading-relaxed`}
          />
          {said(`${headingId}-details`, errors.details)}
        </label>

        <div>
          {/* «من» and «إلى»: each a button that opens a month (the app's `_dayButton` and `_pick`). Both offer the same days,
              today ∓ (kMilestoneDaysAway − 10), as the app's two pickers do: «إلى» is not held after «من», and an end before the
              start is refused when the sheet is sent (`_check`'s dates_reversed). «إلى» opens on the start while it has no day. */}
          {/* A press on either day lets the field typed in last go first (letGoOfTyping), as the app's `_pick` does. */}
          <div className="grid grid-cols-2 gap-3" onClickCapture={() => letGoOfTyping(document.activeElement)}>
            {(["from", "to"] as const).map((end) => {
              const start = end === "from";
              const bad = !!errors.dates;
              return (
                <CalendarPopover
                  key={end}
                  value={start ? draft.startsOn : draft.endsOn}
                  opensOn={start ? undefined : draft.startsOn}
                  today={today}
                  min={first}
                  max={last}
                  heading={start ? SHEET_LABELS.fromName : SHEET_LABELS.toName}
                  label={start ? SHEET_LABELS.from : SHEET_LABELS.to}
                  placeholder={SHEET_LABELS.noDay}
                  format={dayButtonWords}
                  invalid={bad}
                  describedBy={bad ? `${headingId}-dates` : undefined}
                  disabled={sending}
                  onChange={(day) => {
                    set(start ? { startsOn: day } : { endsOn: day });
                    setErrors((was) => (was.dates === undefined ? was : { title: was.title, details: was.details, amount: was.amount }));
                  }}
                />
              );
            })}
          </div>
          {said(`${headingId}-dates`, errors.dates)}
        </div>

        <label className="block">
          <span className="text-[0.82rem] font-bold text-ink">{SHEET_LABELS.amount}</span>
          <input
            value={draft.amount}
            onChange={(e) => { const kept = amountTyped(e.target.value); if (kept !== null) set({ amount: kept }); }}
            inputMode="decimal"
            enterKeyHint="done"
            onKeyDown={enter("done")}
            dir="ltr"
            placeholder="0"
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? `${headingId}-amount` : undefined}
            className={`${fieldClass(!!errors.amount)} text-start tabular-nums`}
          />
          {said(`${headingId}-amount`, errors.amount)}
        </label>
      </fieldset>

      {failure && <p role="alert" className="mt-4 rounded-xl bg-[#c62828]/[0.07] px-3.5 py-2.5 text-sm font-bold leading-relaxed text-[#c62828]">{failure}</p>}

      <MilestoneButton type="submit" tone="filled" label={words.send} phase={phase} block size="lg" className="mt-6" />
    </form>
  );
}
