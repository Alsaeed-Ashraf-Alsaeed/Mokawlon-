// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cancelProject } from "@/lib/api/offers";
import { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES } from "@/lib/api/messages";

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

export function CancelProject({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await sendCancel(projectId);
    if (!done.ok) {
      setError(done.message);
      setBusy(false);
    }
    // Cancelled — or cancelled or finished in another tab: read again.
    router.refresh();
  }

  if (!asking) {
    return (
      <div className="mt-3">
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="rounded-xl border border-red-700/30 px-4 py-2.5 text-sm font-semibold text-red-700"
        >
          إلغاء المشروع
        </button>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-black/10 p-4" role="alertdialog" aria-labelledby="cancel-project-title">
      <p id="cancel-project-title" className="text-sm font-bold">إلغاء المشروع؟</p>
      <p className="mt-1 text-sm">
        سيتوقف العمل مع المقاول، ولا يمكن إعادة فتح المشروع بعد إلغائه. يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={cancel}
          className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          نعم، ألغِ المشروع
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setAsking(false)}
          className="rounded-xl border border-black/10 px-4 py-2.5 text-sm"
        >
          تراجع
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
