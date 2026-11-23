// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A price talk's three sheets, for either side, as mobile-app/lib/ui/widgets/quotes/price_talk_sheets.dart draws them
 * (7ae3a4f6): «سعر جديد», «رفض السعر» and «عدّل مبالغ المراحل». Each asks the server's rules first, in its units and in the
 * app's order (`./priceTalkRules`), files its round through `onSend` (the build's engine, `PriceTalkActions`), says a
 * refusal inside itself and stays open, and tells `onFiled` once the door took the round. Each holds its own fields and is
 * drawn afresh each time it opens, as the app's sheet is.
 *
 * Only `useState` here, and no effect: the frame (`PriceSheet`) owns the focus, the portal and the motion.
 */
import { useState, type ChangeEvent } from "react";
import { groupedEdit } from "@/components/boards/DrawerParts";
import { riyadhToday, stageEndLabel } from "@/lib/models/quoteTerms";
import { offerKey, standingPrice, stagesPriced, type Application } from "@/lib/models/application";
import type { QuoteRound } from "./quoteEngine";
import { PriceSheet } from "./PriceSheet";
import {
  AMOUNT_DIGITS, AMOUNT_FIELD, DECLINE_PRICE_LABEL, DECLINE_REASON_FIELD, NEW_PRICE_FIELD, NEW_PRICE_MESSAGE_FIELD,
  NEW_PRICE_SEND, NEW_PRICE_TITLE, RIYAL, STAGES_MUST_MATCH_LINE, STAGES_SHEET_SAVE, STAGES_SHEET_TITLE, declineLine,
  declineProblem, messageCount, messageTooLong, newPriceProblem, stageAmountText, stagesLine, stagesSum, stagesSumLine,
  standingLine, typedPrice, typedStages,
} from "./priceTalkRules";

/** A round's write, as the engine answers it. */
export type Step = { ok: true } | { ok: false; message: string };

/** Where a sheet's button stands: ready, its round in flight, or taken. */
export type Phase = "idle" | "sending" | "done";

type SheetProps = {
  open: boolean;
  offer: Application;
  /** Files the round; the answer is the engine's, a refusal already in the app's words. */
  onSend: (round: QuoteRound) => Promise<Step>;
  /** The door took the round. */
  onFiled: () => void;
  /** Closes the sheet; `refused`: a refusal came back while it was open, so the page reads again, as the app's list does
   *  after its sheet. */
  onClose: (refused: boolean) => void;
};

const RED = "#B3261E";

/** «سعر جديد» for either side. `asContractor`: the contractor's own sheet, which carries the milestones of a staged offer
 *  whose milestones carry amounts, re-split to the new price and sent WITH the round (0489). */
export function NewPriceSheet({ open, offer, onSend, onFiled, onClose, asContractor }: SheetProps & { asContractor: boolean }) {
  const standing = standingPrice(offer);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [amounts, setAmounts] = useState<string[] | null>(
    asContractor && stagesPriced(offer) ? offer.proposedStages.map(stageAmountText) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [refused, setRefused] = useState(false);
  const id = `price-talk-new-${offerKey(offer)}`;

  async function send() {
    if (phase !== "idle") return;
    const problem = newPriceProblem({ price, note, amounts }, standing);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setPhase("sending");
    setError(null);
    const step = await onSend({
      kind: "counter",
      price: typedPrice(price),
      // No days: a round is about the price, and the offer's period never moves in one (a86f48bd7).
      durationDays: 0,
      note,
      ...(amounts !== null ? { proposedStages: typedStages(offer.proposedStages, amounts) } : {}),
    });
    if (!step.ok) {
      setPhase("idle");
      setRefused(true);
      setError(step.message);
      return;
    }
    setPhase("done");
    onFiled();
  }

  const typed = typedPrice(price);
  return (
    <PriceSheet open={open} labelledBy={id} onClose={phase === "sending" ? undefined : () => onClose(refused)}>
      <SheetHead id={id} title={NEW_PRICE_TITLE} line={standing > 0 ? standingLine(standing) : null} onClose={phase === "sending" ? undefined : () => onClose(refused)} />
      <div className="space-y-4 px-5 pb-6 pt-4 md:px-7">
        <NumberField id={`${id}-price`} label={NEW_PRICE_FIELD} suffix={RIYAL} value={price} onChange={setPrice} disabled={phase !== "idle"} large />
        <MessageField id={`${id}-note`} label={NEW_PRICE_MESSAGE_FIELD} value={note} onChange={setNote} disabled={phase !== "idle"} />
        {amounts !== null && (
          <div className="space-y-2.5">
            <p className="text-[13px] font-extrabold text-ink">{STAGES_MUST_MATCH_LINE}</p>
            <StageAmounts
              idPrefix={id}
              offer={offer}
              amounts={amounts}
              onChange={setAmounts}
              price={typed}
              disabled={phase !== "idle"}
            />
          </div>
        )}
        <SheetError message={error} />
        <SendButton label={NEW_PRICE_SEND} icon="send" phase={phase} onClick={send} />
      </div>
    </PriceSheet>
  );
}

/** «رفض السعر»: the other side's latest price refused, with an optional reason. */
export function DeclineSheet({ open, offer, onSend, onFiled, onClose }: SheetProps) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [refused, setRefused] = useState(false);
  const id = `price-talk-decline-${offerKey(offer)}`;

  async function send() {
    if (phase !== "idle") return;
    const problem = declineProblem(note);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setPhase("sending");
    setError(null);
    const step = await onSend({ kind: "declined", price: 0, durationDays: 0, note });
    if (!step.ok) {
      setPhase("idle");
      setRefused(true);
      setError(step.message);
      return;
    }
    setPhase("done");
    onFiled();
  }

  return (
    <PriceSheet open={open} labelledBy={id} onClose={phase === "sending" ? undefined : () => onClose(refused)}>
      <SheetHead id={id} title={DECLINE_PRICE_LABEL} line={declineLine(standingPrice(offer))} onClose={phase === "sending" ? undefined : () => onClose(refused)} />
      <div className="space-y-4 px-5 pb-6 pt-4 md:px-7">
        <MessageField id={`${id}-note`} label={DECLINE_REASON_FIELD} value={note} onChange={setNote} disabled={phase !== "idle"} />
        <SheetError message={error} />
        <SendButton label={DECLINE_PRICE_LABEL} icon="close" tone="red" phase={phase} onClick={send} />
      </div>
    </PriceSheet>
  );
}

/** «عدّل مبالغ المراحل»: the contractor accepting the customer's price on a staged offer whose milestones do not add up to
 *  it (the owner, 18 Nov 2026: «modify the milestones prices so they edit then accept») — re-split, then accepted with
 *  them in one write; «حفظ وقبول السعر» only once they match. */
export function StagesSheet({ open, offer, onSend, onFiled, onClose }: SheetProps) {
  const price = standingPrice(offer);
  const [amounts, setAmounts] = useState<string[]>(offer.proposedStages.map(stageAmountText));
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [refused, setRefused] = useState(false);
  const id = `price-talk-stages-${offerKey(offer)}`;
  const matches = stagesSum(amounts) === price;

  async function save() {
    if (phase !== "idle" || stagesSum(amounts) !== price) return;
    setPhase("sending");
    setError(null);
    const step = await onSend({
      kind: "accepted", price, durationDays: 0, note: "", proposedStages: typedStages(offer.proposedStages, amounts),
    });
    if (!step.ok) {
      setPhase("idle");
      setRefused(true);
      setError(step.message);
      return;
    }
    setPhase("done");
    onFiled();
  }

  return (
    <PriceSheet open={open} labelledBy={id} onClose={phase === "sending" ? undefined : () => onClose(refused)}>
      <SheetHead id={id} title={STAGES_SHEET_TITLE} line={stagesLine(price)} onClose={phase === "sending" ? undefined : () => onClose(refused)} />
      <div className="space-y-4 px-5 pb-6 pt-4 md:px-7">
        <StageAmounts idPrefix={id} offer={offer} amounts={amounts} onChange={setAmounts} price={price} disabled={phase !== "idle"} />
        <SheetError message={error} />
        <SendButton label={STAGES_SHEET_SAVE} icon="check" phase={phase} disabled={!matches} onClick={save} />
      </div>
    </PriceSheet>
  );
}

function SheetHead({ id, title, line, onClose }: { id: string; title: string; line: string | null; onClose?: () => void }) {
  return (
    <div className="flex items-start gap-3 px-5 pt-7 md:px-7">
      <div className="min-w-0 flex-1">
        <h2 id={id} className="text-[18px] font-extrabold leading-8 text-ink">{title}</h2>
        {line !== null && <p className="mt-0.5 text-[13px] leading-6 text-ink-muted tabular-nums">{line}</p>}
      </div>
      <button
        type="button"
        aria-label="إغلاق"
        disabled={!onClose}
        onClick={() => onClose?.()}
        className="-me-1 grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-[background-color,transform,scale] [transition-duration:var(--duration-fast)] hover:bg-black/[0.06] active:scale-95 disabled:opacity-40"
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}

const FIELD =
  "w-full rounded-2xl border border-black/10 bg-white text-ink shadow-[0_1px_2px_rgba(16,40,27,0.04)] outline-none " +
  "transition-[scale,border-color,box-shadow] [transition-duration:var(--duration-fast)] focus:border-accent " +
  "focus:shadow-[0_0_0_4px_rgba(48,101,67,0.12)] disabled:opacity-60";

/**
 * An amount typed as the offer's own sheet types it (a86f48bd7, §14.10): any digits the keyboard sends (١٢٣ too), grouped
 * as typed («38,000»), at most nine, refused past them rather than clamped, the caret kept after the digit it followed
 * (B's groupedEdit, the app's GroupedDigitsFormatter). Digits stay left to right inside the right-to-left sheet.
 */
function groupedInput(e: ChangeEvent<HTMLInputElement>, onChange: (v: string) => void) {
  const input = e.target;
  const next = groupedEdit(input.value, input.selectionStart ?? input.value.length, AMOUNT_DIGITS);
  if (next === null) return;
  onChange(next.text);
  // After React has written the grouped text, the caret goes back after the digit it followed (a browser only).
  if (typeof requestAnimationFrame === "function" && typeof input.setSelectionRange === "function") {
    requestAnimationFrame(() => {
      if (document.activeElement === input) input.setSelectionRange(next.caret, next.caret);
    });
  }
}

/** A number field: an amount grouped as typed, with its unit at its end. */
function NumberField({ id, label, suffix, value, onChange, disabled, large }: {
  id: string; label: string; suffix: string; value: string; onChange: (v: string) => void; disabled: boolean; large?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-bold text-ink-muted">{label}</label>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          dir="ltr"
          autoComplete="off"
          value={value}
          disabled={disabled}
          onChange={(e) => groupedInput(e, onChange)}
          className={`${FIELD} pe-4 ps-14 text-right tabular-nums ${large ? "py-3.5 text-[18px] font-extrabold" : "py-3 text-[15px] font-bold"}`}
        />
        <span className="pointer-events-none absolute inset-y-0 end-4 grid place-items-center text-[12.5px] font-semibold text-ink-faint">{suffix}</span>
      </div>
    </div>
  );
}

/** A message's field with its count in CODE POINTS — what the door counts (0489's round_note_long): «280 / 280» is the
 *  most it takes, and past it the count turns red. */
function MessageField({ id, label, value, onChange, disabled }: {
  id: string; label: string; value: string; onChange: (v: string) => void; disabled: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-bold text-ink-muted">{label}</label>
      <textarea
        id={id}
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} block resize-none px-4 py-3 text-[14px] leading-7`}
      />
      <div className="mt-1 flex justify-end">
        <span dir="ltr" className={`text-[11.5px] font-semibold tabular-nums ${messageTooLong(value) ? "text-[#B3261E]" : "text-ink-faint"}`}>
          {messageCount(value)}
        </span>
      </div>
    </div>
  );
}

/** The milestones' amounts, each editable, and their running sum against `price`: green once they meet it, red before.
 *  Each milestone is its name, then when it ends as the offer's cards say it («حتى 15 ديسمبر»; an older offer's, its
 *  days), then its amount box ACROSS the sheet, «المبلغ» inside an empty box (a86f48bd7, da0e9c898): beside the name the box
 *  cut «1,250,000» short on a narrow phone. Only the amounts move; each milestone goes back with its own end date. */
export function StageAmounts({ idPrefix, offer, amounts, onChange, price, disabled }: {
  idPrefix: string; offer: Application; amounts: string[]; onChange: (next: string[]) => void; price: number; disabled: boolean;
}) {
  const sum = stagesSum(amounts);
  const matches = sum === price;
  const filled = price > 0 ? Math.min(sum / price, 1) : 0;
  const today = riyadhToday();
  return (
    <div className="space-y-2">
      {offer.proposedStages.map((stage, i) => {
        const end = stageEndLabel(stage, today);
        return (
          <div key={`${stage.id}-${i}`} data-stage-row className="rounded-2xl bg-white/80 p-3 shadow-[var(--shadow-ring)]">
            <p className="line-clamp-2 text-[13px] font-bold leading-6 text-ink">{stage.title}</p>
            {end !== "" && <p data-stage-end className="text-[12px] text-ink-faint">{end}</p>}
            <div className="relative mt-2">
              <input
                id={`${idPrefix}-stage-${i}`}
                aria-label={`${AMOUNT_FIELD}: ${stage.title}`}
                placeholder={AMOUNT_FIELD}
                inputMode="numeric"
                dir="ltr"
                autoComplete="off"
                value={amounts[i] ?? ""}
                disabled={disabled}
                onChange={(e) => groupedInput(e, (v) => onChange(amounts.map((a, j) => (j === i ? v : a))))}
                className={`${FIELD} py-2.5 pe-3 ps-12 text-right text-[14px] font-bold tabular-nums placeholder:text-ink-faint`}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-[11.5px] font-semibold text-ink-faint">{RIYAL}</span>
            </div>
          </div>
        );
      })}
      <div className="pt-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
          <div
            className="h-full origin-right rounded-full transition-transform [transition-duration:var(--duration-medium)] ease-emphasized"
            style={{ transform: `scaleX(${filled})`, background: matches ? "var(--color-accent)" : RED }}
          />
        </div>
        <p aria-live="polite" className={`mt-1.5 text-[12.5px] font-extrabold tabular-nums ${matches ? "text-accent" : "text-[#B3261E]"}`}>
          {stagesSumLine(sum, price)}
        </p>
      </div>
    </div>
  );
}

function SheetError({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <p role="alert" className="rise-in rounded-xl bg-[#B3261E]/[0.07] px-3.5 py-2.5 text-[12.5px] font-semibold leading-6 text-[#B3261E]">
      {message}
    </p>
  );
}

/** A sheet's button: its label, then a spinner while the round is in flight, then a check once the door took it — the
 *  label kept in place underneath, so the button never changes size. */
export function SendButton({ label, icon, phase, onClick, disabled = false, tone = "accent" }: {
  label: string; icon: "send" | "close" | "check"; phase: Phase; onClick: () => void; disabled?: boolean; tone?: "accent" | "red";
}) {
  const colours = tone === "red"
    ? "bg-[#B3261E] shadow-[0_1px_2px_rgba(16,40,27,0.18),0_8px_20px_rgba(179,38,30,0.22)] hover:bg-[#9c2019]"
    : "bg-gradient-to-l from-accent to-accent-strong shadow-[0_1px_2px_rgba(16,40,27,0.18),0_8px_20px_rgba(48,101,67,0.24)]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || phase !== "idle"}
      aria-busy={phase === "sending"}
      className={`relative flex h-12 w-full items-center justify-center rounded-2xl px-5 text-[15px] font-extrabold text-white transition-[transform,translate,scale,opacity,box-shadow] [transition-duration:var(--duration-fast)] ease-emphasized hover:-translate-y-px active:translate-y-0 active:scale-[0.99] disabled:hover:translate-y-0 ${phase === "idle" && disabled ? "opacity-45" : ""} ${colours}`}
    >
      <Morph phase={phase}>
        <ActionIcon name={icon} />
        {label}
      </Morph>
    </button>
  );
}

/** The three faces of a button that does something, stacked in one cell: what it says, a spinner, a check. */
export function Morph({ phase, children }: { phase: Phase; children: React.ReactNode }) {
  const face = "col-start-1 row-start-1 transition-[opacity,transform,scale] [transition-duration:var(--duration-medium)] ease-emphasized";
  return (
    <span className="inline-grid place-items-center">
      <span className={`${face} inline-flex items-center gap-2 ${phase === "idle" ? "" : "scale-95 opacity-0"}`}>{children}</span>
      <span aria-hidden="true" className={`${face} ${phase === "sending" ? "" : "scale-75 opacity-0"}`}>
        <span className="block size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      </span>
      <span aria-hidden="true" className={`${face} ${phase === "done" ? "" : "scale-50 opacity-0"}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.2 4.2L19 7" />
        </svg>
      </span>
    </span>
  );
}

/** The app's icons on the answers and the sheets' buttons: send, close, check, swap_horiz. */
export function ActionIcon({ name }: { name: "send" | "close" | "check" | "swap" }) {
  const common = { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
  switch (name) {
    case "send":
      return (
        <svg {...common} className="-scale-x-100">
          <path d="M4 12L20 4l-4 16-4-7-8-1z" />
          <path d="M12 13l8-9" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="M5 12.5l4.2 4.2L19 7" />
        </svg>
      );
    case "swap":
      return (
        <svg {...common}>
          <path d="M7 7h12l-3-3" />
          <path d="M17 17H5l3 3" />
        </svg>
      );
  }
}
