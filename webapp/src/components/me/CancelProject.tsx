// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «إلغاء المشروع» — the customer's other exit from `inProgress` (0390; owner, 9 Nov, items 14 and 16).
 *
 * A hired project that stalled could neither finish (a plan with a milestone unpaid never completes) nor be rated (a
 * hire is rated once it has ended, 0389). The owner's answer: a cancel, on the customer's side only. The server ends
 * every live hire on it — so both sides may rate — closes the project for good, and tells each hired contractor. It
 * is also the way to a delete: a hired project's delete is refused until it is cancelled (`request_hired`).
 *
 * The new backend's alone: the Firebase build has no such door, and the page draws this only there. The words are the
 * app's, word for word; a refusal is read by its reason (`not_cancellable` in kApiConflictMessages' words), else this
 * card's own line.
 *
 * Asked in TWO steps, as closing is (the owner, 18 Nov 2026; the app's 55877fb5, applications_section.dart's
 * confirmCancelProject): first a warning in red that names the contractor whose offer was accepted — the work with them stops
 * for good, they are told, the project cannot be opened again — with «يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.» under it, and
 * «متابعة الإلغاء» / «تراجع»; then the last word, «إلغاء المشروع نهائيًا؟» / «لا يمكن التراجع عن هذا.» / «نعم، ألغِ المشروع» /
 * «تراجع». «تراجع» at either step sends nothing. Both steps in one modal surface, the second sliding in over the first; the
 * button says what the cancel is doing (a spinner, then ✓ «تم إلغاء المشروع») and the page reads itself again.
 */

import { createContext, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cancelProject } from "@/lib/api/offers";
import { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES } from "@/lib/api/messages";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { MilestoneButton, type StepPhase } from "@/components/milestones/MilestoneButton";
import { MilestoneDialog, useDialogId } from "@/components/milestones/MilestoneDialog";

/** The app's words (applications_section.dart's kCancelProject…), word for word. */
export const CANCEL_PROJECT_BUTTON = "إلغاء المشروع";
export const CANCEL_PROJECT_TITLE = "إلغاء المشروع؟";
export const CANCEL_PROJECT_RATE_NOTE = "يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.";
export const CANCEL_PROJECT_CONTINUE = "متابعة الإلغاء";
export const CANCEL_PROJECT_FINAL_TITLE = "إلغاء المشروع نهائيًا؟";
export const CANCEL_PROJECT_FINAL_BODY = "لا يمكن التراجع عن هذا.";
export const CANCEL_PROJECT_CONFIRM = "نعم، ألغِ المشروع";
export const CANCEL_PROJECT_BACK = "تراجع";
export const CANCEL_PROJECT_DONE = "تم إلغاء المشروع";

/** The first step's warning, naming the hired contractor («المقاول» for a quote that names nobody): cancelProjectWarning. */
export function cancelProjectWarning(contractorName: string): string {
  const who = contractorName.trim() === "" ? "المقاول" : contractorName.trim();
  return `انتبه: قبلت عرض ${who}. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.`;
}

/** One step's words: the first's in red with its note, the second's the last word. */
export interface CancelStep { step: 1 | 2; title: string; body: string; note: string; yes: string }
export function cancelSteps(contractorName: string): [CancelStep, CancelStep] {
  return [
    { step: 1, title: CANCEL_PROJECT_TITLE, body: cancelProjectWarning(contractorName), note: CANCEL_PROJECT_RATE_NOTE, yes: CANCEL_PROJECT_CONTINUE },
    { step: 2, title: CANCEL_PROJECT_FINAL_TITLE, body: CANCEL_PROJECT_FINAL_BODY, note: "", yes: CANCEL_PROJECT_CONFIRM },
  ];
}

/** The card's line for a refusal the table does not name. */
export const CANCEL_FAILED = "تعذر إلغاء المشروع، حاول مرة أخرى";

/** The cancel sent, and its answer in words: by the refusal's reason, else its code, in kApiMessages' words, else a
 *  conflict's reason in kApiConflictMessages' (`not_cancellable`); else the card's own line. A failed network is the
 *  client's `network`, in the table's words; the catch is for a client that threw. */
export async function sendCancel(projectId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const sent = await cancelProject(projectId);
    if (sent.ok) return { ok: true };
    const key = typeof sent.error.reason === "string" ? sent.error.reason : sent.error.code;
    if (Object.hasOwn(SIGN_IN_MESSAGES, key)) return { ok: false, message: SIGN_IN_MESSAGES[key] };
    const conflict = sent.error.code === "conflict" && Object.hasOwn(SIGN_IN_CONFLICTS, key);
    return { ok: false, message: conflict ? SIGN_IN_CONFLICTS[key] : CANCEL_FAILED };
  } catch {
    return { ok: false, message: CANCEL_FAILED };
  }
}

/** What an answer at a step does (confirmCancelProject): the first's yes goes on to the second and sends nothing; only the
 *  second's yes sends the cancel; «تراجع» at either closes and sends nothing. */
export function cancelAnswer(step: 1 | 2, yes: boolean): { next: 0 | 1 | 2; send: boolean } {
  if (!yes) return { next: 0, send: false };
  return step === 1 ? { next: 2, send: false } : { next: 2, send: true };
}

/**
 * Who waits while a cancel is out: the close card around the button (E1's HireCloseCard, CompleteProject.tsx) hands its
 * setter here, as the app's card holds both of its exits under `_cancelling` («إلغاء المشروع» under way: both of the card's
 * exits wait for it). Told `true` when the cancel is sent and `false` when it is refused. A cancel that landed is never let
 * go: the page reads itself again and the card goes with the hire, as the app's card offers neither exit once the hire has
 * ended. With no card around it (no accepted quote: the cancel stands alone) nobody is told.
 */
export const CancelSending = createContext<((sending: boolean) => void) | null>(null);

export function CancelProject({ projectId, contractorName = "" }: {
  projectId: string;
  /** The contractor whose offer was accepted, named by the first step's warning; «المقاول» when the page names nobody. */
  contractorName?: string;
}) {
  const router = useRouter();
  const reduced = useReducedMotion() ?? false;
  const heading = useDialogId();
  const tell = useContext(CancelSending);
  // Which step is asked (0: none), and what the cancel is doing.
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [phase, setPhase] = useState<StepPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const steps = cancelSteps(contractorName);
  const shown = steps[(step === 0 ? 1 : step) - 1];

  // «تراجع» at either step, Escape or the ground: nothing is sent.
  const back = () => {
    if (phase === "busy" || step === 0) return;
    setStep(cancelAnswer(step, false).next);
  };

  async function yes() {
    if (step === 0) return;
    const answer = cancelAnswer(step, true);
    setStep(answer.next);
    if (!answer.send || phase !== "idle") return;
    setPhase("busy");
    setError(null);
    tell?.(true);
    const done = await sendCancel(projectId);
    if (!done.ok) {
      setPhase("idle");
      setStep(0);
      setError(done.message);
      tell?.(false);
      // Cancelled or finished in another tab meanwhile: read again.
      router.refresh();
      return;
    }
    // The ✓ «تم إلغاء المشروع» held long enough to be read, then the page as it now stands.
    setPhase("done");
    window.setTimeout(() => {
      setStep(0);
      router.refresh();
    }, reduced ? 300 : 900);
  }

  return (
    <div className="mt-3">
      {/* Held once its cancel is out, and after one landed until the page reads again (the app's `busy ? null`; an ended
          hire offers no exit). */}
      <button
        type="button"
        disabled={phase !== "idle"}
        onClick={() => { setError(null); setStep(1); }}
        className="rounded-xl border border-red-700/30 px-4 py-2.5 text-sm font-semibold text-red-700 transition-[background-color,scale] duration-fast hover:bg-red-700/[0.06] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60"
      >
        {CANCEL_PROJECT_BUTTON}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <MilestoneDialog open={step !== 0} onClose={back} labelledBy={heading} role="alertdialog" size="sm">
        <div className="overflow-hidden px-5 pb-5 pt-3 sm:px-7 sm:pb-7 sm:pt-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={shown.step}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: 24 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
            >
              <div aria-hidden="true" className="mb-4 grid size-11 place-items-center rounded-2xl bg-[#c62828]/10 text-[#c62828]">
                <svg viewBox="0 0 24 24" className="size-6"><path d="M12 8v5m0 3.5v.01M10.3 3.9L2.6 17.3A2 2 0 004.3 20h15.4a2 2 0 001.7-2.7L13.7 3.9a2 2 0 00-3.4 0z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
              <h2 id={heading} data-cancel-step={shown.step} className={`text-h3 font-extrabold ${shown.step === 1 ? "text-[#c62828]" : "text-ink"}`}>
                {shown.title}
              </h2>
              <p className={`mt-2 leading-relaxed ${shown.step === 1 ? "font-semibold text-[#c62828]" : "text-ink"}`}>{shown.body}</p>
              {shown.note && <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{shown.note}</p>}
              <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <MilestoneButton tone="outlined" label={CANCEL_PROJECT_BACK} onClick={back} disabled={phase !== "idle"} className="sm:min-w-28" />
                <MilestoneButton
                  tone="danger"
                  label={shown.yes}
                  phase={shown.step === 2 ? phase : "idle"}
                  onClick={() => void yes()}
                  className="sm:min-w-36"
                />
              </div>
              {/* «تم إلغاء المشروع» (kCancelProjectDone, the app's SnackBar), under the ✓ the button turned into. */}
              <AnimatePresence>
                {phase === "done" && (
                  <motion.p
                    role="status"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
                    className="mt-4 text-center text-sm font-bold text-[#2e7d32]"
                  >
                    {CANCEL_PROJECT_DONE}
                  </motion.p>
                )}
              </AnimatePresence>
            </motion.div>
          </AnimatePresence>
        </div>
      </MilestoneDialog>
    </div>
  );
}
