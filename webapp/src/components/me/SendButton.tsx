// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { MouseEventHandler } from "react";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { PHOTOS_UPLOADING } from "@/lib/uploadWait";

/** What the send is doing, in the order it can happen. */
export type SendPhase = "idle" | "uploading" | "busy" | "done";

/** The phase from the form's state: a sent form stays sent, a save in flight outranks a photo (none uploads then). */
export function sendPhase({ sent, busy, uploading }: { sent: boolean; busy: boolean; uploading: boolean }): SendPhase {
  return sent ? "done" : busy ? "busy" : uploading ? "uploading" : "idle";
}

/**
 * The shared button's state for a phase. A photo on its way is still AT REST: the press has to reach the form, whose
 * wait answers it with «انتظر حتى يكتمل رفع الصور …» (the app's 931ad3dd) — a busy button would swallow it, and the
 * visitor would press a button that says nothing.
 */
export function sendMorphState(phase: SendPhase): MorphState {
  return phase === "busy" ? "busy" : phase === "done" ? "done" : "idle";
}

/**
 * A form's send, on the site's one morphing button (V's `ui/MorphButton`): its own label; «جارٍ رفع الصور…» beside a
 * turning ring while a photo is still on its way, as the app's button reads then (still pressable, so a press says why
 * it waits); a spinner and the send's own busy words while the save is out (`showBusyLabel`); a drawn ✓ and its short
 * line once the save is in. The label and the photos' words share one cell inside the button's own, so it is as wide
 * as the widest of its faces from the first paint and nothing beside it moves; each glides by opacity and transform,
 * and under reduced motion the site's rule collapses the glide and stops the ring.
 */
export function SendButton({
  phase,
  label,
  busyLabel,
  doneLabel,
  type = "submit",
  onClick,
  className = "",
}: {
  phase: SendPhase;
  label: string;
  /** Beside the spinner while the save is out: «جارٍ الحفظ…», «جارٍ الإرسال…». */
  busyLabel: string;
  /** Beside the ✓ once the save is in: «تم الإرسال». */
  doneLabel: string;
  type?: "submit" | "button";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  className?: string;
}) {
  const uploading = phase === "uploading";
  // The faces slide by translate-y-*, which Tailwind v4 writes to `translate`, not `transform`: the list names it, or the
  // slide lands in one frame and only the fade plays.
  const face =
    "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,transform,translate] duration-medium ease-[var(--ease-glide)]";
  const off = "pointer-events-none opacity-0";
  return (
    <MorphButton
      type={type}
      state={sendMorphState(phase)}
      busyLabel={busyLabel}
      showBusyLabel
      doneLabel={doneLabel}
      onClick={onClick}
      data-phase={phase}
      className={`min-w-44 px-6 py-3 ${className}`}
    >
      <span aria-hidden="true" className="grid">
        <span className={`${face} ${uploading ? `${off} -translate-y-2` : ""}`}>{label}</span>
        <span className={`${face} ${uploading ? "" : `${off} translate-y-2`}`}>
          <Ring />
          {PHOTOS_UPLOADING}
        </span>
      </span>
      {/* What the button is called, said again when a photo starts or stops its way (the faces above are drawn only). */}
      <span className="sr-only" aria-live="polite">
        {uploading ? PHOTOS_UPLOADING : label}
      </span>
    </MorphButton>
  );
}

/** The photo's ring, small: an arc on a faint track, turned by transform alone (stopped by the reduced-motion rule). */
function Ring() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-4 animate-spin [animation-duration:1.1s]">
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="14 48" />
    </svg>
  );
}
