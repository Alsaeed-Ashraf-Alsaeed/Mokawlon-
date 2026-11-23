// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * المعاينة — arranging the site visit, on the site.
 *
 * `visitAt`, `visitStatus` and `visitProposedBy` have been in the shared model
 * and in `firestore.rules` all along, and the app has had
 * `site_visit_card.dart` to drive them. The site only ever wrote the three
 * fields back untouched, to satisfy the create rule, under a comment saying a
 * visit is arranged from the app — so a confirmed appointment existed in the
 * database and was invisible in the browser to both parties.
 *
 * Ported from that card: the same four states, the same Arabic, the same rule
 * that whoever proposed a time cannot also answer it. A time is picked as the
 * app's `pickSiteVisit` picks it, a day and then an hour («اختر يوم المعاينة»
 * then «اختر وقت المعاينة»), sent on «تأكيد»; each answer said as the app's
 * SnackBar says it, in V's toast.
 *
 * The write is the build's engine's (`offersChoice.ts`, W-2o): on Firebase the
 * three fields on the offer's document, on the new backend the API's D17 —
 * which says whose proposal it is relative to the reader (`visitIsMine`).
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { visitIsMine, type Application } from "@/lib/models/application";
import { formatVisitMoment, visitWallClock } from "@/lib/models/myOffers";
import { loadOffersEngine } from "./offersChoice";
import { fromRiyadhInput, riyadhInputValue, visitWindow } from "@/lib/models/visitClock";
import { Spinner } from "@/components/Busy";
import { MorphButton } from "@/components/ui/MorphButton";
import { toast } from "@/components/ui/toastStore";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/** The card's words, the app's word for word (site_visit_card.dart; the answers' SnackBars are applications_section.dart's
 *  `_proposeVisit`, `_respondToVisit` and `_writeVisit`). Held to their Dart lines by siteVisitCard.test.ts. */
export const SITE_VISIT = {
  title: "معاينة الموقع",
  confirmedAhead: "الموعد مؤكد من الطرفين.",
  confirmedPast: "انتهى موعد المعاينة المتفق عليه.",
  owesAnswer: "الطرف الآخر يقترح هذا الموعد — هل يناسبك؟",
  waiting: "بانتظار رد الطرف الآخر على الموعد المقترح.",
  declined: "لم يناسب الموعد السابق. اقترح موعدًا جديدًا.",
  intro: "معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا يبقى مكتوبًا عند الطرفين.",
  yes: "يناسبني",
  no: "لا يناسبني",
  first: "اقترح موعد معاينة",
  change: "تغيير الموعد",
  another: "اقترح موعدًا آخر",
  pickDay: "اختر يوم المعاينة",
  pickTime: "اختر وقت المعاينة",
  next: "التالي",
  confirm: "تأكيد",
  cancel: "إلغاء",
  sent: "تم إرسال موعد المعاينة",
  agreed: "تم تأكيد الموعد",
  told: "تم إبلاغ الطرف الآخر",
  failed: "تعذر حفظ موعد المعاينة، حاول مرة أخرى",
} as const;

/** The site's own check before a byte: a moment already past (the API's `not_in_future` has no sentence of its own). */
const NOT_AHEAD = "اختر موعدًا في المستقبل";

/** «معاينة الموقع: الأحد 25 مايو، 4:30 م» once agreed; the moment alone while proposed; else «معاينة الموقع». */
export function visitHeadline(confirmed: boolean, proposed: boolean, moment: string): string {
  if (confirmed) return `${SITE_VISIT.title}: ${moment}`;
  if (proposed) return moment;
  return SITE_VISIT.title;
}

/** The line under it (the app's `_detail`). */
export function visitDetail(
  { confirmed, proposed, owesAnswer, upcoming, declined }:
  { confirmed: boolean; proposed: boolean; owesAnswer: boolean; upcoming: boolean; declined: boolean },
): string {
  if (confirmed) return upcoming ? SITE_VISIT.confirmedAhead : SITE_VISIT.confirmedPast;
  if (owesAnswer) return SITE_VISIT.owesAnswer;
  if (proposed) return SITE_VISIT.waiting;
  if (declined) return SITE_VISIT.declined;
  return SITE_VISIT.intro;
}

/** The one button when no answer is owed: by whether a moment is on the offer at all, then whether it is agreed. */
export const proposeLabel = (hasMoment: boolean, confirmed: boolean): string =>
  !hasMoment ? SITE_VISIT.first : confirmed ? SITE_VISIT.change : SITE_VISIT.another;

type Status = "proposed" | "confirmed" | "declined";
const DONE: Record<Status, string> = { proposed: SITE_VISIT.sent, confirmed: SITE_VISIT.agreed, declined: SITE_VISIT.told };

const PILL = "min-h-11 rounded-full px-5 text-sm font-bold transition-[background-color,transform,scale] duration-fast active:scale-[0.97] disabled:opacity-60";
const FILLED = `${PILL} bg-accent text-white hover:brightness-110`;
const OUTLINED = `${PILL} border border-line bg-surface text-ink hover:bg-tint/60`;
const FIELD = "min-h-11 w-full rounded-2xl border border-line bg-surface px-4 text-sm font-semibold text-ink shadow-soft outline-none transition-[border-color,box-shadow] duration-fast focus:border-accent focus:shadow-glow sm:w-auto sm:min-w-60 sm:self-start";

export function SiteVisitCard({
  offer,
  myPhone,
  customerPhone,
  serviceDate,
  onWritten,
  startOpen = false,
  onPickerClose,
}: {
  offer: Application;
  myPhone: string;
  customerPhone: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  /** Told once a write has been answered, taken or refused, by a card whose offer is the browser's own state rather
   *  than the server page's: router.refresh() redraws the page and leaves that state as it was, so the holder reads the
   *  offer again (the contractor's two cards; the customer's list comes from the page and needs nothing). */
  onWritten?: () => void;
  /** Open on the day's pick at once: «معاينة» at an offer's end opens the app's pickers straight away (`_pickVisit`). */
  startOpen?: boolean;
  /** Told when the pick closes, cancelled or sent: the drawer that opened it closes with it, as the app's pickers are
   *  dialogs that close. A refusal keeps it open, its sentence under it. */
  onPickerClose?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The app's two pickers in a row: the day, then the hour; null at rest.
  const [step, setStep] = useState<"day" | "time" | null>(startOpen ? "day" : null);

  const at = offer.visitAt ? new Date(offer.visitAt) : null;
  const valid = at !== null && !Number.isNaN(at.getTime());
  const confirmed = offer.visitStatus === "confirmed" && valid;
  const proposed = offer.visitStatus === "proposed" && valid;
  // Whoever proposed the time does not get to answer it.
  const iProposed = visitIsMine(offer, myPhone);
  const owesAnswer = proposed && !iProposed;
  // Said on Riyadh's wall clock, in the app's own shape (`formatVisitMoment`), whatever zone the browser is in.
  const wallAt = valid ? visitWallClock(offer.visitAt ?? "") : null;
  const moment = wallAt ? formatVisitMoment(wallAt) : "";

  // Never a past day, and no further out than four months — an appointment
  // proposed for last Tuesday is a slip the other side has to untangle. The
  // inputs are Riyadh's wall clock, as the card's words are (visitClock.ts): the
  // browser's own zone never moves the hour picked from the hour said.
  const now = new Date();
  const { tomorrow, maxDay } = visitWindow(now);
  // The app's `base`: the visit already set while it is ahead, else tomorrow at 10:00.
  const base = riyadhInputValue(valid && at > now ? at : tomorrow);
  const [day, setDay] = useState(base.slice(0, 10));
  // The hour's picker opens on the base's hour, on the hour (`TimeOfDay(hour: base.hour, minute: 0)`).
  const [time, setTime] = useState(`${base.slice(11, 13)}:00`);

  function closePick() {
    setStep(null);
    setError(null);
    onPickerClose?.();
  }

  async function write(status: Status, visitAt: string | null = null) {
    // A visit proposed or confirmed: Nafath first (requireNafath; 0498). Declining one is never asked.
    if (status !== "declined" && !(await requireNafath())) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadOffersEngine()).setVisit(
        { customerPhone, id: serviceDate, customerName: "" }, offer, status, visitAt, myPhone,
      );
      if (!done.ok) {
        setError(done.message);
        // A quote no longer live, a proposal already answered: read again, as the app does after a refused visit (the
        // W-2o review's N2).
        router.refresh();
        onWritten?.();
        return;
      }
      toast(DONE[status]);
      if (step !== null) closePick();
      router.refresh();
      onWritten?.();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError(SITE_VISIT.failed);
    } finally {
      setBusy(false);
    }
  }

  async function propose() {
    const picked = fromRiyadhInput(`${day}T${time}`);
    if (Number.isNaN(picked.getTime()) || picked <= now) {
      setError(NOT_AHEAD);
      return;
    }
    await write("proposed", picked.toISOString());
  }

  const headline = visitHeadline(confirmed, proposed, moment);
  const detail = visitDetail({
    confirmed, proposed, owesAnswer, upcoming: valid && at > now, declined: offer.visitStatus === "declined",
  });

  // Its own surface and its own ink: the customer's list draws it on a light card, the contractor's two on the project
  // page's deep panel, whose white text a card that inherited it drew on its own light background (the confirmed state's
  // «تغيير الموعد», white on pale green) and whose deep green the muted line could not be read against.
  return (
    <div
      className={`mt-3 rounded-2xl border p-4 text-ink ${
        confirmed
          ? "border-accent/40 bg-accent-soft"
          : owesAnswer
            ? "border-accent/45 bg-card"
            : "border-black/10 bg-card"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span aria-hidden="true" className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${confirmed ? "bg-accent text-white" : "bg-tint text-accent"}`}>
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
            <path d="M8 3v4M16 3v4M3.5 10h17" />
            {confirmed && <path d="m9 15 2 2 4-4" />}
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-bold ${confirmed ? "text-accent" : ""}`}>{headline}</p>
          <p className="mt-1 text-xs leading-6 text-ink-muted">{detail}</p>
        </div>
      </div>

      <MotionConfig reducedMotion="user">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step ?? "rest"}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            className="mt-3"
          >
            {step === "day" && (
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
                  {SITE_VISIT.pickDay}
                  <input
                    type="date"
                    value={day}
                    min={riyadhInputValue(now).slice(0, 10)}
                    max={riyadhInputValue(maxDay).slice(0, 10)}
                    onChange={(e) => setDay(e.target.value)}
                    className={FIELD}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={day === ""} onClick={() => setStep("time")} className={FILLED}>
                    {SITE_VISIT.next}
                  </button>
                  <button type="button" onClick={closePick} className={OUTLINED}>
                    {SITE_VISIT.cancel}
                  </button>
                </div>
              </div>
            )}

            {step === "time" && (
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
                  {SITE_VISIT.pickTime}
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={busy} className={FIELD} />
                </label>
                <div className="flex flex-wrap gap-2">
                  {/* Label, then spinner; never a ✓ face: a sent time closes the pick and the toast says «تم إرسال موعد
                      المعاينة». MorphButton is as wide as its widest face, so that sentence there kept «تأكيد» twice
                      the width of «التالي» on the step before, and pushed «إلغاء» under it on a phone. */}
                  <MorphButton
                    state={busy ? "busy" : "idle"}
                    doneLabel=""
                    disabled={time === ""}
                    onClick={() => void propose()}
                    className="min-h-10 rounded-full px-5 text-sm"
                  >
                    {SITE_VISIT.confirm}
                  </MorphButton>
                  <button type="button" disabled={busy} onClick={closePick} className={OUTLINED}>
                    {SITE_VISIT.cancel}
                  </button>
                </div>
              </div>
            )}

            {step === null && busy && (
              // The app's spinner in the buttons' place while an answer is on its way.
              <div className="grid min-h-10 place-items-center text-accent" role="status">
                <Spinner className="size-5" />
              </div>
            )}

            {step === null && !busy && owesAnswer && (
              // Side by side while both fit on one line each, else one under the other: never «لا يناسبني» on two lines.
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => write("confirmed")} className={`${FILLED} flex-1 whitespace-nowrap`}>
                  {SITE_VISIT.yes}
                </button>
                <button type="button" onClick={() => write("declined")} className={`${OUTLINED} flex-1 whitespace-nowrap`}>
                  {SITE_VISIT.no}
                </button>
              </div>
            )}

            {step === null && !busy && !owesAnswer && (
              <button type="button" onClick={() => setStep("day")} className={`${OUTLINED} w-full`}>
                {proposeLabel(valid, confirmed)}
              </button>
            )}
          </motion.div>
        </AnimatePresence>
      </MotionConfig>

      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
