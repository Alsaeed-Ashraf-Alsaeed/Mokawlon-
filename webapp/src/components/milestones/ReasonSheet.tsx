// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE SHEET A «NO» IS SENT FROM (the app's showMilestoneReasonSheet and MilestoneReasonSheet, milestone_sheets.dart): `heading`
 * names what is refused («رفض المرحلة», «رفض التعديل», «رفض الحذف», «لم تكتمل بعد», «رفض إغلاق المشروع»); the reason, 1 to 280
 * code points once trimmed (`checkReason`), goes with it to the other side («يصل السبب إلى … مع الرفض.»). A refusal from the
 * server — `stale` when the request moved since it was shown, `ask_settled`, the meter — is said under the reason
 * (`milestoneFailureText`) and the sheet stays open with what was typed. The red send morphs: words, spinner, ✓, away.
 *
 * FOR THE CHAT ROOM (D-M2) as for the page: on a refusal, read the conversation (or the page) again behind the sheet before
 * returning the refusal, as the app's `_refuseAsk` does — closing the sheet then shows the request as it stands.
 *
 *   <ReasonSheet open={refusing !== null} heading={…} otherName={name}
 *     onSubmit={async (reason) => { const r = await answerProjectAsk(ask.id, { accept: false, reason, revision: ask.revision });
 *       if (!r.ok) { readAgain(); return r.error; } drew(r.data); return null; }}
 *     onClose={() => setRefusing(null)} />
 */
import { useEffect, useRef, useState } from "react";
import type { ApiError } from "@/lib/api/client";
import { milestoneFailureText } from "@/lib/api/milestoneMessages";
import { BACK_LABEL, MILESTONE_REASON_MAX, checkReason, cutToCodePoints, reasonWords } from "@/lib/models/projectMilestones";
import { MilestoneButton, type StepPhase } from "./MilestoneButton";
import { MilestoneDialog, useDialogId } from "./MilestoneDialog";
import { LANDED_MS } from "./MilestoneSheet";

export interface ReasonSheetProps {
  /** Shown while true; each opening starts empty. */
  open: boolean;
  /** What is refused, as the sheet's heading. */
  heading: string;
  /** The other one of the two, whom the reason reaches. */
  otherName: string;
  /** The «no», with its reason trimmed and checked. Resolve `null` once it landed (✓, then the sheet closes through
   *  `onClose`), or the refusal, said under the reason. */
  onSubmit: (reason: string) => Promise<ApiError | null>;
  onClose: () => void;
}

export function ReasonSheet({ open, onClose, ...form }: ReasonSheetProps) {
  const heading = useDialogId();
  return (
    <MilestoneDialog open={open} onClose={onClose} labelledBy={heading} size="sm">
      <ReasonSheetForm {...form} headingId={heading} onClose={onClose} />
    </MilestoneDialog>
  );
}

/** The sheet's form, inside its surface (and alone, for a test's render). */
export function ReasonSheetForm({ heading, otherName, onSubmit, onClose, headingId }: Omit<ReasonSheetProps, "open"> & { headingId: string }) {
  const words = reasonWords(otherName);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<StepPhase>("idle");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "idle") return;
    const check = checkReason(reason);
    if (!check.ok) { setError(check.error); return; }
    setError(null);
    setPhase("busy");
    const refused = await onSubmit(check.reason);
    if (!alive.current) return;
    if (refused === null) {
      setPhase("done");
      window.setTimeout(() => { if (alive.current) onClose(); }, LANDED_MS);
      return;
    }
    setPhase("idle");
    setError(milestoneFailureText(refused));
  }

  return (
    <form onSubmit={send} noValidate className="px-5 pb-5 pt-3 sm:px-7 sm:pb-7 sm:pt-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="text-h3 font-extrabold text-ink">{heading}</h2>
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
      <textarea
        data-autofocus
        value={reason}
        disabled={phase !== "idle"}
        onChange={(e) => setReason(cutToCodePoints(e.target.value, MILESTONE_REASON_MAX))}
        placeholder={words.hint}
        rows={4}
        aria-label={heading}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${headingId}-reason` : undefined}
        className={[
          "mt-5 min-h-28 w-full resize-y rounded-xl border bg-surface px-3.5 py-3 text-[0.95rem] leading-relaxed text-ink outline-none",
          "transition-[border-color,box-shadow] duration-[var(--duration-fast)] placeholder:text-ink-faint",
          error ? "border-[#c62828] shadow-[0_0_0_3px_rgba(198,40,40,0.12)]" : "border-line hover:border-accent/45 focus:border-accent focus:shadow-[0_0_0_3px_rgba(48,101,67,0.14)]",
        ].join(" ")}
      />
      {error && <p id={`${headingId}-reason`} role="alert" className="mt-1.5 text-[0.8rem] leading-relaxed text-[#c62828]">{error}</p>}
      <MilestoneButton type="submit" tone="danger" label={words.send} phase={phase} block size="lg" className="mt-5" />
    </form>
  );
}
