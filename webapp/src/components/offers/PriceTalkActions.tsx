// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A side's moves on an offer's price talk, exactly what the app offers that side in the offer's state (the app's 7ae3a4f6,
 * applications_section.dart and price_talk_sheets.dart; the owner, 18 Nov 2026, first-hand: «the contractor can 1-accept
 * 2-reject 3-or send another price to the user with a message that the user can accept reject or modify with a message too
 * … and so on till one agrees»; `priceTalkMove`):
 *
 *  - a price waits on them: «قبول السعر X ريال» first and full width, then «رفض السعر» and «سعر آخر» side by side. Accepting
 *    is no hire (the owner's pick): approval stays the customer's «قبول» on the card. The contractor's acceptance on a
 *    staged offer whose milestones do not add up to the price opens «عدّل مبالغ المراحل» first;
 *  - nobody's price waits: the customer's «سعر مقابل» (before any price, or after a refusal), the contractor's «سعر جديد»
 *    (after a refusal, by either side);
 *  - otherwise nothing (null): the other side's answer awaited, the price agreed, twenty rounds, the offer decided.
 *
 * Each round is filed through the build's engine — the customer's (`offersChoice`) or the contractor's own (`quoteChoice`)
 * — as the app's cubit files it: D15 on the new backend, its refusal said in the app's sentence (`apiMessage`, in the
 * engine). After a round the door took, the page reads again (`router.refresh()`) and `onDone` is told; until the page
 * has read it, the answers stay down with a check on the one that was used, so nothing the door would now refuse is
 * offered. A sheet that met a refusal reads the page again when it closes, as the app's list does after its sheet.
 *
 * Mounted by the publisher's offers page on each offer's card (as NegotiationThread's `answers` while a price waits on the
 * customer, and in the card's own row otherwise: «سعر مقابل» has no talk to sit in before the first price), and by the
 * contractor's page under its talk. `CounterOfferForm` and `ContractorRoundActions` are this, for their old callers.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { offerKey, standingPrice, type Application, type RoundBy } from "@/lib/models/application";
import { acceptOpensStages, priceTalkMove } from "@/lib/models/priceTalk";
import { DELIBERATE } from "@/lib/motion";
import { loadOffersEngine } from "./offersChoice";
import { loadQuoteEngine } from "./quoteChoice";
import type { QuoteRound } from "./quoteEngine";
import {
  ANSWER_FAILED, COUNTER_LABEL, CUSTOMER_COUNTER_LABEL, DECLINE_PRICE_LABEL, NEW_PRICE_TITLE, PRICE_SEND_FAILED,
  acceptPriceLabel,
} from "./priceTalkRules";
import { ActionIcon, DeclineSheet, Morph, NewPriceSheet, StagesSheet, type Phase, type Step } from "./PriceTalkSheets";
import { requireNafath } from "@/components/me/nafath/requireNafath";

export function PriceTalkActions({ side, requestId, offer, onDone }: {
  side: "customer" | "contractor";
  /** The project's id, which the round's door is addressed by. */
  requestId: string;
  offer: Application;
  /** Told once a round was filed (after the page was asked to read again), and once a sheet that met a refusal closes. */
  onDone?: () => void;
}) {
  return <PriceTalk side={side} requestId={requestId} offer={offer} onDone={onDone} />;
}

type SheetKind = "newPrice" | "decline" | "stages";
/** Which control a filed round came from, so its check is drawn on it until the page reads again. */
type Used = "accept" | SheetKind;

/**
 * PriceTalkActions itself, with the two things its older wrappers carry: the customer's number, which a Firebase build
 * addresses the offer by (the new backend needs none), and whether to read the page again itself — a wrapper whose holder
 * reads it in `onDone` asks for no second read.
 */
export function PriceTalk({ side, requestId, offer, onDone, customerPhone = "", refresh = true }: {
  side: RoundBy;
  requestId: string;
  offer: Application;
  onDone?: () => void;
  customerPhone?: string;
  refresh?: boolean;
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<{ kind: SheetKind; id: number; open: boolean } | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The round the door took, by the length of the talk it was filed on: once the page has read the talk again, it is longer.
  const [filed, setFiled] = useState<{ rounds: number; used: Used } | null>(null);

  const move = priceTalkMove(offer, side);
  const standing = standingPrice(offer);
  // Filed, and the page not read again yet: the control the round came from.
  const used = filed !== null && filed.rounds === offer.rounds.length ? filed.used : null;
  const locked = accepting || used !== null || sheet?.open === true;

  async function file(round: QuoteRound): Promise<Step> {
    const failed = round.kind === "counter" ? PRICE_SEND_FAILED : ANSWER_FAILED;
    try {
      if (side === "contractor") {
        return await (await loadQuoteEngine()).respond(
          { customerPhone, id: requestId, customerName: "", projectSummary: "", projectLocation: "" }, offer, round);
      }
      // The customer's sheets build no milestones (they are the contractor's to re-split), and their engine sends none.
      const engine = await loadOffersEngine();
      const project = { customerPhone, id: requestId, customerName: offer.customerName };
      if (engine.respond) return await engine.respond(project, offer, round);
      return round.kind === "counter" ? await engine.counter(project, offer, round) : { ok: false, message: failed };
    } catch {
      // The engine itself did not arrive: nothing was sent.
      return { ok: false, message: failed };
    }
  }

  function landed(used: Used) {
    setFiled({ rounds: offer.rounds.length, used });
    if (refresh) router.refresh();
    onDone?.();
  }

  async function openSheet(kind: SheetKind) {
    // «رفض السعر», «سعر آخر» / «سعر مقابل» / «سعر جديد»: a round to the other side, Nafath first (requireNafath; 0498), before
    // its sheet. «stages» opens from «قبول السعر», which asked already.
    if (kind !== "stages" && !(await requireNafath())) return;
    setError(null);
    setSheet((now) => ({ kind, id: (now?.id ?? 0) + 1, open: true }));
  }

  function closeSheet(refused: boolean) {
    setSheet((now) => (now ? { ...now, open: false } : now));
    if (!refused) return;
    if (refresh) router.refresh();
    onDone?.();
  }

  function sheetFiled(kind: SheetKind) {
    landed(kind);
    // A beat for the sheet's check to be seen, then it goes.
    setTimeout(() => setSheet((now) => (now ? { ...now, open: false } : now)), DELIBERATE);
  }

  /** «قبول السعر»: the other side's latest price accepted; the contractor's on milestones that do not meet it opens them
   *  first. The app says a refusal and reads nothing again (_settleRound). */
  async function accept() {
    if (locked) return;
    // A price answered is a round to the other side: Nafath first (requireNafath; 0498), whichever of the three answers.
    if (!(await requireNafath())) return;
    if (acceptOpensStages(offer, side)) {
      openSheet("stages");
      return;
    }
    setAccepting(true);
    setError(null);
    const step = await file({ kind: "accepted", price: standing, durationDays: 0, note: "" });
    setAccepting(false);
    if (!step.ok) {
      setError(step.message);
      return;
    }
    landed("accept");
  }

  const sheets = sheet && (
    sheet.kind === "newPrice" ? (
      <NewPriceSheet
        key={sheet.id}
        open={sheet.open}
        offer={offer}
        asContractor={side === "contractor"}
        onSend={file}
        onFiled={() => sheetFiled("newPrice")}
        onClose={closeSheet}
      />
    ) : sheet.kind === "decline" ? (
      <DeclineSheet key={sheet.id} open={sheet.open} offer={offer} onSend={file} onFiled={() => sheetFiled("decline")} onClose={closeSheet} />
    ) : (
      <StagesSheet key={sheet.id} open={sheet.open} offer={offer} onSend={file} onFiled={() => sheetFiled("stages")} onClose={closeSheet} />
    )
  );

  // Nothing offered: only a sheet, while it goes.
  if (move === null) return sheets || null;

  const phaseOf = (control: Used): Phase => (used === control ? "done" : "idle");

  return (
    <div data-price-talk={offerKey(offer)} className="text-ink">
      {move === "answer" ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={accept}
            disabled={locked}
            aria-busy={accepting}
            className="group relative flex min-h-11 w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-l from-accent to-accent-strong px-4 py-2.5 text-[14px] font-extrabold text-white shadow-[0_1px_2px_rgba(16,40,27,0.18),0_8px_20px_rgba(48,101,67,0.24)] transition-[transform,translate,scale,box-shadow,opacity] [transition-duration:var(--duration-fast)] ease-emphasized hover:-translate-y-px hover:shadow-[0_2px_4px_rgba(16,40,27,0.2),0_14px_30px_rgba(48,101,67,0.3)] active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:opacity-80"
          >
            {/* A sheen across the button while it waits to be pressed: a transform, and gone under reduced motion. */}
            {!locked && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-sheen bg-gradient-to-l from-transparent via-white/25 to-transparent motion-reduce:hidden" />
            )}
            <Morph phase={accepting ? "sending" : phaseOf(acceptOpensStages(offer, side) ? "stages" : "accept")}>
              <ActionIcon name="check" />
              <span className="tabular-nums">{acceptPriceLabel(standing)}</span>
            </Morph>
          </button>
          <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
            <button
              type="button"
              onClick={() => !locked && openSheet("decline")}
              disabled={locked}
              className="flex min-h-11 items-center justify-center rounded-2xl border-[1.5px] border-[#B3261E]/45 bg-white whitespace-nowrap px-3 py-2 text-[13.5px] font-bold text-[#B3261E] transition-[transform,scale,background-color,border-color] [transition-duration:var(--duration-fast)] ease-emphasized hover:border-[#B3261E] hover:bg-[#B3261E]/[0.05] active:scale-[0.98] disabled:opacity-60"
            >
              <Morph phase={phaseOf("decline")}>
                <ActionIcon name="close" />
                {DECLINE_PRICE_LABEL}
              </Morph>
            </button>
            <button
              type="button"
              onClick={() => !locked && openSheet("newPrice")}
              disabled={locked}
              className="flex min-h-11 items-center justify-center rounded-2xl border-[1.5px] border-accent/45 bg-white whitespace-nowrap px-3 py-2 text-[13.5px] font-bold text-accent transition-[transform,scale,background-color,border-color] [transition-duration:var(--duration-fast)] ease-emphasized hover:border-accent hover:bg-accent-soft active:scale-[0.98] disabled:opacity-60"
            >
              <Morph phase={phaseOf("newPrice")}>
                <ActionIcon name="swap" />
                {COUNTER_LABEL}
              </Morph>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => !locked && openSheet("newPrice")}
          disabled={locked}
          className="inline-flex min-h-11 items-center justify-center rounded-2xl border-[1.5px] border-accent/45 bg-white px-5 py-2 text-[13.5px] font-bold text-accent shadow-[var(--shadow-soft)] transition-[transform,translate,scale,background-color,border-color] [transition-duration:var(--duration-fast)] ease-emphasized hover:-translate-y-px hover:border-accent hover:bg-accent-soft active:translate-y-0 active:scale-[0.98] disabled:opacity-60"
        >
          <Morph phase={phaseOf("newPrice")}>
            <ActionIcon name="swap" />
            {side === "customer" ? CUSTOMER_COUNTER_LABEL : NEW_PRICE_TITLE}
          </Morph>
        </button>
      )}
      {error !== null && (
        <p role="alert" className="rise-in mt-2 rounded-xl bg-[#B3261E]/[0.07] px-3.5 py-2 text-[12.5px] font-semibold leading-6 text-[#B3261E]">
          {error}
        </p>
      )}
      {sheets}
    </div>
  );
}
