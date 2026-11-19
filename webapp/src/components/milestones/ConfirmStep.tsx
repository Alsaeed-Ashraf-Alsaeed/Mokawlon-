// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE QUESTION BEFORE A STEP (the app's confirmMilestoneStep and confirmCloseAnswer, milestone_sheets.dart): «تم الإنجاز» and
 * «حذف المرحلة» are asked first (`confirmDoneWords`, `confirmRemoveWords`), and the close's acceptance a second time, final and in
 * red (`confirmCloseWords(page)`, naming the milestone not done on the page read just now: C-a). «تراجع» sends nothing; the yes answers true and the caller takes the step.
 *
 * Two ways in. Declarative: `<ConfirmStep words={…} open={…} onAnswer={(yes) => …} />`. Or as the app awaits it, from a handler:
 *
 *   const [confirm, question] = useConfirmStep();
 *   …  if (!(await confirm(confirmCloseWords(page)))) return;  takeTheStep();
 *   …  return <>{…}{question}</>;
 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { BACK_LABEL, type ConfirmWords } from "@/lib/models/projectMilestones";
import { MilestoneButton } from "./MilestoneButton";
import { MilestoneDialog, useDialogId } from "./MilestoneDialog";

export interface ConfirmStepProps {
  open: boolean;
  /** The question's words; `danger` draws the yes in red. */
  words: ConfirmWords;
  /** true for the yes; false for «تراجع», Escape or the ground. Called once per opening. */
  onAnswer: (yes: boolean) => void;
}

export function ConfirmStep({ open, words, onAnswer }: ConfirmStepProps) {
  const heading = useDialogId();
  return (
    <MilestoneDialog open={open} onClose={() => onAnswer(false)} labelledBy={heading} role="alertdialog" size="sm">
      <ConfirmStepBody words={words} onAnswer={onAnswer} headingId={heading} />
    </MilestoneDialog>
  );
}

/** The question inside its surface (and alone, for a test's render). */
export function ConfirmStepBody({ words, onAnswer, headingId }: Omit<ConfirmStepProps, "open"> & { headingId: string }) {
  return (
    <div className="px-5 pb-5 pt-3 sm:px-7 sm:pb-7 sm:pt-6">
      {words.danger && (
        <div aria-hidden="true" className="mb-4 grid size-11 place-items-center rounded-2xl bg-[#c62828]/10 text-[#c62828]">
          <svg viewBox="0 0 24 24" className="size-6"><path d="M12 8v5m0 3.5v.01M10.3 3.9L2.6 17.3A2 2 0 004.3 20h15.4a2 2 0 001.7-2.7L13.7 3.9a2 2 0 00-3.4 0z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
      )}
      <h2 id={headingId} className="text-h3 font-extrabold text-ink">{words.title}</h2>
      <p className="mt-2 leading-relaxed text-ink-muted">{words.body}</p>
      <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <MilestoneButton tone="outlined" label={BACK_LABEL} onClick={() => onAnswer(false)} className="sm:min-w-28" />
        <MilestoneButton tone={words.danger ? "danger" : "filled"} label={words.yes} onClick={() => onAnswer(true)} className="sm:min-w-32" />
      </div>
    </div>
  );
}

const NO_WORDS: ConfirmWords = { title: "", body: "", yes: "", danger: false };

/**
 * The question as a promise, the app's way: `confirm(words)` opens it and resolves true for the yes, false for anything else; the
 * second value is the dialog to render once in the caller's tree. A second `confirm` while one is open answers the first false.
 */
export function useConfirmStep(): [(words: ConfirmWords) => Promise<boolean>, ReactNode] {
  const [asked, setAsked] = useState<{ words: ConfirmWords; open: boolean }>({ words: NO_WORDS, open: false });
  const pending = useRef<((yes: boolean) => void) | null>(null);
  const confirm = useCallback((words: ConfirmWords) => new Promise<boolean>((resolve) => {
    pending.current?.(false);
    pending.current = resolve;
    setAsked({ words, open: true });
  }), []);
  const answer = useCallback((yes: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    // The words stay while the dialog slides away.
    setAsked((a) => ({ ...a, open: false }));
    resolve?.(yes);
  }, []);
  return [confirm, <ConfirmStep key="milestone-confirm" open={asked.open} words={asked.words} onAnswer={answer} />];
}
