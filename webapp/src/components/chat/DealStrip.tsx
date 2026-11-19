// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE DEAL IN THE ROOM'S TOP CARD (the app's DealStrip, mobile-app/lib/ui/widgets/chat/deal_strip.dart; the owner, 10, 12 and 13
 * Nov 2026): under what the conversation is about, in the SAME card, the publisher's «تم الاتفاق», the wait with «سحب الطلب», the
 * other person's question with «نعم، أخذت …» and «لا», or what came of it — the confirmed deal with its rating, or the publisher's
 * «… لم يؤكد». Each band is a row of `ChatAboutBand`'s card (its `deal`), a hairline between rows. The modals are `DealDialogs`:
 * «تأكيد أخذ …» with its pick of ads, E6's question asked once in a dialog with «لاحقًا», and N's rating box.
 *
 * Drawn from the room's `RoomDeal` (`@/lib/models/chatDeal`): no read of its own. The rows cross-fade in place when the band
 * changes (opacity and a small lift, popped out of the layout so nothing reflows on the way); the wait's hourglass turns; the
 * buttons are V's MorphButton, a spinner beside their words while their call is out. None of it moves under reduced motion.
 */
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, MEDIUM, SLOW, seconds, staggerDelay } from "@/lib/motion";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import { Stars } from "@/components/Stars";
import { DealReviewBox, STAR_GOLD } from "@/components/deals/DealTasksBanner";
import { DEAL_NO, DEAL_RATE_BUTTON, DEAL_RATE_NOTE, dealYes } from "@/lib/models/dealTasks";
import {
  DEAL_DIALOG_BACK, DEAL_DIALOG_CONFIRM, DEAL_DIALOG_PICK, DEAL_LATER, DEAL_PROPOSE_BUTTON, DEAL_UNTITLED_AD, DEAL_WITHDRAW,
  dealAnswerTitle, dealConfirmedOwner, dealConfirmedTaker, dealDeclinedOwner, dealDialogBody, dealDialogTitle, dealNoteOf,
  dealProposeSubtitle, dealProposeTitle, dealRateTitle, dealRatedByMe, dealRatedMe, dealScoreText, dealSeveralAds, dealThingOfAll,
  dealTitleIn, dealWaitingText, type Deal, type DealBand, type DealCandidate, type DealStep, type DealView, type Held,
} from "@/lib/models/chatDeal";

/** The deal's green and red are the notification tiles' (a yes, a no), so the strip and the inbox say it in one colour. */
export const DEAL_CONFIRMED_INK = "#2F8F5B";
export const DEAL_DECLINED_INK = "#B3402B";

type Mark = "handshake" | "hourglass" | "taskAlt" | "highlightOff" | "star";

const PATHS: Record<Exclude<Mark, "star">, string> = {
  handshake: "M3 12.5 7 9l3.5 1.5L14 8l7 4.5M7 9l-2 5 4.5 4 2-1.5 2 1.5 3.5-3M10.5 10.5 13 13",
  hourglass: "M7 3.5h10M7 20.5h10M8 3.5c0 4.5 4 5.5 4 8.5s-4 4-4 8.5M16 3.5c0 4.5-4 5.5-4 8.5s4 4 4 8.5",
  taskAlt: "M20.5 12a8.5 8.5 0 1 1-4.2-7.3M8 11.5l3 3 8.5-8.5",
  highlightOff: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM9 9l6 6M15 9l-6 6",
};

/** A band's mark: its icon in a soft tile, in the band's ink. The wait's hourglass turns, now and then. */
function BandMark({ name, ink }: { name: Mark; ink?: string }) {
  const reduced = useReducedMotion() ?? false;
  const turns = name === "hourglass" && !reduced;
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft/70 text-accent"
      style={ink ? { color: ink, background: `${ink}14` } : undefined}
    >
      <motion.svg
        viewBox="0 0 24 24"
        className="size-[18px]"
        fill={name === "star" ? "currentColor" : "none"}
        stroke={name === "star" ? "none" : "currentColor"}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={turns ? { rotate: [0, 180, 180] } : undefined}
        transition={turns ? { duration: 2.8, times: [0, 0.18, 1], ease: EASE.emphasized, repeat: Infinity } : undefined}
      >
        {name === "star" ? (
          <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
        ) : (
          <path d={PATHS[name]} />
        )}
      </motion.svg>
    </span>
  );
}

const TITLE = "text-[13.5px] font-bold leading-snug text-ink";
const AD = "text-xs font-semibold leading-snug text-accent";
const NOTE = "text-[11.5px] leading-relaxed text-ink-muted";
const BUTTON = "shrink-0 px-3.5 py-1.5 text-[13px]";

/** A strip button: V's MorphButton, a spinner beside its words while its own call is out, waiting while another is. */
function StepButton({ step, busy, label, variant = "primary", className = "", onPress, testid }: {
  step: DealStep;
  busy: DealStep | null;
  label: string;
  variant?: "primary" | "outline";
  className?: string;
  onPress: () => void;
  testid: string;
}) {
  return (
    <MorphButton
      data-deal-button={testid}
      state={busy === step ? "busy" : "idle"}
      disabled={busy !== null && busy !== step}
      busyLabel={label}
      showBusyLabel
      doneLabel={label}
      variant={variant}
      className={`${BUTTON} disabled:opacity-50 ${className}`}
      onClick={onPress}
    >
      {label}
    </MorphButton>
  );
}

/** What the strip says of the deal, and where each button goes: the room's `RoomDeal`. */
export interface DealHandlers {
  onPick: () => void;
  onWithdraw: () => void;
  onAnswer: (accept: boolean) => void;
  onRate: (deal: Deal) => void;
}

/** One band: a row of the card (`_Section`). */
function Band({ band, busy, name, title, on }: {
  band: DealBand;
  busy: DealStep | null;
  name: string;
  /** The title a band names for an ad (`_titleOf`). */
  title: (advertId: string, advertTitle: string) => string;
  on: DealHandlers;
}): ReactNode {
  switch (band.kind) {
    case "propose": {
      const ads = band.candidates;
      const one = ads.length === 1 ? title(ads[0].advertId, ads[0].title) : "";
      return (
        <div className="flex items-start gap-3">
          <BandMark name="handshake" />
          <div className="min-w-0 flex-1">
            <p className={`${TITLE} line-clamp-2`}>{dealProposeTitle(name)}</p>
            {one !== "" && <p className={`${AD} truncate`}>«{one}»</p>}
            {ads.length > 1 && <p className={AD}>{dealSeveralAds(ads.length)}</p>}
            <p className={`${NOTE} mt-1`}>{dealProposeSubtitle(dealThingOfAll(ads))}</p>
          </div>
          <StepButton step="propose" busy={busy} label={DEAL_PROPOSE_BUTTON} onPress={on.onPick} testid="propose" />
        </div>
      );
    }
    case "waiting":
      return (
        <div className="flex items-center gap-3">
          <BandMark name="hourglass" />
          <p className={`${TITLE} line-clamp-3 min-w-0 flex-1`}>{dealWaitingText(name, title(band.deal.advertId, band.deal.advertTitle), band.deal.thing)}</p>
          <StepButton step="withdraw" busy={busy} label={DEAL_WITHDRAW} variant="outline" onPress={on.onWithdraw} testid="withdraw" />
        </div>
      );
    case "answer": {
      const t = title(band.deal.advertId, band.deal.advertTitle);
      return (
        <div>
          <div className="flex items-start gap-3">
            <BandMark name="handshake" />
            <div className="min-w-0 flex-1">
              <p className={TITLE}>{dealAnswerTitle(name, band.deal.thing)}</p>
              {t !== "" && <p className={`${AD} truncate`}>«{t}»</p>}
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-[3fr_1fr] gap-2 ps-11">
            <StepButton step="yes" busy={busy} label={dealYes(band.deal.thing)} onPress={() => on.onAnswer(true)} testid="yes" className="w-full" />
            <StepButton step="no" busy={busy} label={DEAL_NO} variant="outline" onPress={() => on.onAnswer(false)} testid="no" className="w-full" />
          </div>
        </div>
      );
    }
    case "confirmed":
      return <Confirmed deal={band.deal} title={title(band.deal.advertId, band.deal.advertTitle)} name={name} busy={busy} onRate={on.onRate} />;
    case "declined":
      return (
        <div className="flex items-center gap-3">
          <BandMark name="highlightOff" ink={DEAL_DECLINED_INK} />
          <p className="line-clamp-2 min-w-0 flex-1 text-[13px] font-semibold leading-snug" style={{ color: DEAL_DECLINED_INK }}>
            {dealDeclinedOwner(name, title(band.deal.advertId, band.deal.advertTitle), band.deal.thing)}
          </p>
        </div>
      );
  }
}

/** «تم الاتفاق»: what the deal came to, and under it the question to the person who took it, or the rating once there is one. */
function Confirmed({ deal, title, name, busy, onRate }: { deal: Deal; title: string; name: string; busy: DealStep | null; onRate: (d: Deal) => void }) {
  const reduced = useReducedMotion() ?? false;
  const owner = deal.mine === "owner";
  const note = dealNoteOf(deal);
  const review = deal.review;
  return (
    <div>
      <div className="flex items-center gap-3">
        <BandMark name="taskAlt" ink={DEAL_CONFIRMED_INK} />
        <p className="line-clamp-2 min-w-0 flex-1 text-[13px] font-semibold leading-snug" style={{ color: DEAL_CONFIRMED_INK }}>
          {owner ? dealConfirmedOwner(name, title) : dealConfirmedTaker(title, deal.thing)}
        </p>
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {note === "rate" && (
          <motion.div
            key="rate"
            data-deal-note="rate"
            className="mt-2.5 flex items-center gap-3 rounded-xl bg-[#E8A33D]/10 p-2.5"
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          >
            <BandMark name="star" ink={STAR_GOLD} />
            <div className="min-w-0 flex-1">
              <p className={`${TITLE} truncate`}>{dealRateTitle(name)}</p>
              <p className={NOTE}>{DEAL_RATE_NOTE}</p>
            </div>
            <StepButton step="rate" busy={busy} label={DEAL_RATE_BUTTON} onPress={() => onRate(deal)} testid="rate" />
          </motion.div>
        )}
        {note === "rated" && review !== null && (
          <motion.div
            key="rated"
            data-deal-note="rated"
            className="mt-1.5 ps-11"
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <p className={`${TITLE} min-w-0 truncate`}>{owner ? dealRatedMe(name) : dealRatedByMe(name)}</p>
              <Stars value={review.rate} size={15} />
              <span className={AD}>{dealScoreText(review.rate)}</span>
            </div>
            {review.body !== "" && <p className={`${NOTE} mt-0.5 line-clamp-3`}>{review.body}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The key a band keeps while it is the same band about the same deal: a new one cross-fades in its place. */
const bandKey = (b: DealBand): string => (b.kind === "propose" ? "propose" : `${b.kind}-${b.deal.id}`);

/**
 * The strip's rows (`DealStrip.build`'s Column): each band, a hairline between them. `bands` is the room's (`dealBandsOf`, none
 * while the other account is gone or the chat is read-only); `headed` and `aboutAdvertId` let a band about the advert the card's
 * first row names leave its title out.
 */
export function DealBands({ bands, busy, name, headed, aboutAdvertId, on }: {
  bands: readonly DealBand[];
  busy: DealStep | null;
  name: string;
  headed: boolean;
  aboutAdvertId: string | null;
  on: DealHandlers;
}) {
  const reduced = useReducedMotion() ?? false;
  const title = (advertId: string, advertTitle: string) => dealTitleIn(advertId, advertTitle, { headed, aboutAdvertId });
  return (
    <div data-deal-strip="" className="relative">
      <AnimatePresence initial={false} mode="popLayout">
        {bands.map((band, i) => (
          <motion.div
            key={bandKey(band)}
            data-deal-band={band.kind}
            className="relative"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8 }}
            transition={{ duration: seconds(SLOW), ease: EASE.glide, delay: reduced ? 0 : seconds(staggerDelay(i)) }}
          >
            {i > 0 && <div aria-hidden="true" className="mx-4 h-px bg-accent/15" />}
            <div className="px-4 py-3">
              <Band band={band} busy={busy} name={name} title={title} on={on} />
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** «تأكيد أخذ …» (`showDealProposeDialog`): with several ads this person contacted, the publisher says which one first; the newest
 *  contact first, as the server sends them, so the likeliest ad is already chosen. */
function ProposeDialog({ held, name, onPick, onBack }: {
  held: Held<readonly DealCandidate[]>;
  name: string;
  onPick: (pick: DealCandidate) => void;
  onBack: () => void;
}) {
  const { of: ads, open } = held;
  const [picked, setPicked] = useState(0);
  // Each opening starts on the newest contact; a closing keeps its pick until it has left.
  const [shown, setShown] = useState(held);
  if (held !== shown && held.open) {
    setShown(held);
    setPicked(0);
  }
  const at = Math.min(picked, Math.max(0, ads.length - 1));
  const chosen = ads[at];
  if (chosen === undefined) return null;
  return (
    <Dialog
      open={open}
      onClose={onBack}
      title={dealDialogTitle(chosen.thing)}
      actions={
        <>
          <button type="button" data-deal-dialog="confirm" className="btn btn-primary" onClick={() => onPick(chosen)}>
            {DEAL_DIALOG_CONFIRM}
          </button>
          <button type="button" data-deal-dialog="back" className="btn btn-outline" onClick={onBack}>
            {DEAL_DIALOG_BACK}
          </button>
        </>
      }
    >
      {ads.length === 1 && chosen.title !== "" && <p className="mb-2 text-sm font-semibold text-accent">«{chosen.title}»</p>}
      {ads.length > 1 && (
        <fieldset className="mb-3">
          <legend className="mb-1.5 text-[13px] font-bold text-ink">{DEAL_DIALOG_PICK}</legend>
          <div role="radiogroup" className="grid gap-1.5">
            {ads.map((a, i) => (
              <label
                key={`${a.thing}-${a.advertId}`}
                data-deal-pick={i}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-[13px] transition-[background-color,border-color,box-shadow] duration-[var(--duration-fast)] ${
                  i === at ? "border-accent bg-accent-soft/60 font-bold text-ink shadow-[0_0_0_3px_rgba(16,120,80,0.08)]" : "border-black/10 text-ink hover:bg-accent-soft/30"
                }`}
              >
                <input type="radio" name="deal-pick" className="size-4 accent-[var(--color-accent)]" checked={i === at} onChange={() => setPicked(i)} />
                <span className="line-clamp-2 min-w-0 flex-1">{a.title === "" ? DEAL_UNTITLED_AD : a.title}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="text-[13px] leading-relaxed text-ink-muted">{dealDialogBody(name)}</p>
    </Dialog>
  );
}

/** E6 (`showDealAnswerDialog`): the person named is ASKED the band's question in a dialog, with the same two answers for the
 *  proposal it was opened for, and «لاحقًا», which leaves the question to the band. It closes itself once that proposal stops
 *  waiting on them (`RoomDeal`). */
function AnswerDialog({ open, deal, name, busy, onAnswer, onLater }: {
  open: boolean;
  deal: Deal;
  name: string;
  busy: DealStep | null;
  onAnswer: (accept: boolean, dealId: string) => void;
  onLater: () => void;
}) {
  const yes = dealYes(deal.thing);
  return (
    <Dialog
      open={open}
      onClose={onLater}
      title={dealAnswerTitle(name, deal.thing)}
      actions={
        <>
          <StepButton step="yes" busy={busy} label={yes} onPress={() => onAnswer(true, deal.id)} testid="dialog-yes" />
          <StepButton step="no" busy={busy} label={DEAL_NO} variant="outline" onPress={() => onAnswer(false, deal.id)} testid="dialog-no" />
          <button type="button" data-deal-dialog="later" className="btn btn-quiet px-3.5 py-1.5 text-[13px]" onClick={onLater}>
            {DEAL_LATER}
          </button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <BandMark name="handshake" />
        {deal.advertTitle !== "" && <p className="line-clamp-2 text-sm font-semibold text-accent">«{deal.advertTitle}»</p>}
      </div>
    </Dialog>
  );
}

/** The strip's modals, mounted with the room so a band changing under one never takes it away. */
export function DealDialogs({ view, name, onPick, onBack, onAnswer, onLater, onCloseRating, onSendRating }: {
  view: DealView;
  name: string;
  onPick: (pick: DealCandidate) => void;
  onBack: () => void;
  onAnswer: (accept: boolean, dealId: string) => void;
  onLater: () => void;
  onCloseRating: () => void;
  onSendRating: (rate: number, body: string) => Promise<string | null>;
}) {
  return (
    <>
      {view.picking !== null && (
        <ProposeDialog held={view.picking} name={name} onPick={onPick} onBack={onBack} />
      )}
      {view.asking !== null && (
        <AnswerDialog open={view.asking.open} deal={view.asking.of} name={name} busy={view.busy} onAnswer={onAnswer} onLater={onLater} />
      )}
      {view.rating !== null && (
        <DealReviewBox open={view.rating.open} dealId={view.rating.of.id} name={name} onClose={onCloseRating} onSend={onSendRating} />
      )}
    </>
  );
}
