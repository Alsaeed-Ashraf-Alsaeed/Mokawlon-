// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reviewing projects on the new backend (W-12f): ProjectQueue's rows, presets and note, the decision sent to the API's
 * D21 by the moderator's own sign-in, which tells the customer — and, the first time, the contractors it fits — in the
 * same transaction. What each answer means is decided in `lib/models/projectQueueApi.ts`; this file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { apiPost } from "@/lib/api/client";
import {
  PROJECT_NOTE_MAX, PROJECT_QUEUE_COPY as COPY, PROJECT_REJECT_REASONS, budgetLine, projectDecisionAnswered,
  projectDecisionBody, type ProjectRowApi,
} from "@/lib/models/projectQueueApi";
import { safeImageUrl } from "@/lib/safe";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function ProjectQueueApi({ initial }: { initial: ProjectRowApi[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  // The page's list, taken again whenever the page is read again: state seeded once from it drew the first read after
  // every re-read, a request sent again among it (rev11's QB-b).
  const [read, setRead] = useState(initial);
  if (read !== initial) {
    setRead(initial);
    setRows(initial);
  }
  // After a decision the page is read again, so the copy Next's router keeps holds it: Back restores that copy whichever
  // link left the list, the shell's included (rev11's QB-a). Nothing is decided on this list until the new read is drawn,
  // or a read taken before the second decision would draw its row again, live.
  const [reading, startReading] = useTransition();
  const readAgain = () => startReading(() => router.refresh());
  const held = busy !== null || reading;
  // The page shown again (the tab back in view, Back to it) reads «قيد المراجعة» again: an item sent back appears without a pull.
  useQueueReadsAgain(held, readAgain);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // Per row: a message above a tall list is off-screen.
  const [error, setError] = useState<{ id: string; message: string; at?: number } | null>(null);

  async function decide(id: string, status: "open" | "rejected") {
    if (held) return;
    const asked = projectDecisionBody(status, notes[id] ?? "");
    if (!asked.ok) {
      setError({ id, message: asked.message });
      return;
    }
    setBusy(id);
    setError(null);
    try {
      const out = projectDecisionAnswered(await apiPost(`/admin/requests/${encodeURIComponent(id)}/decision`, asked.body));
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "decided" || out.kind === "gone") {
        setRows((r) => r.filter((x) => x.id !== id));
        readAgain();
      }
      if (out.kind !== "decided") {
        setError(out.kind === "gone" ? { id: "", message: out.message, at: rows.findIndex((x) => x.id === id) } : { id, message: out.message });
      }
    } finally {
      setBusy(null);
    }
  }

  // A row that left with its sentence has no card to carry it: the sentence takes the row's place in the list, in view
  // (LeftRow, rev11's CDB-a), and above the empty state when it was the last.
  const left = error && error.id === "" ? { at: error.at ?? 0, message: error.message } : null;
  const above = left ? <p role="alert" className="mb-4 text-sm text-red-700">{left.message}</p> : null;

  if (rows.length === 0) {
    return (
      <>
        {above}
        <p className="mt-10 text-center text-ink-faint">{COPY.empty}</p>
      </>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((r) => (
          <li key={r.id} className="card p-6">
            <p className="text-xs text-ink-faint">
              {r.place ?? COPY.noPlace} · {r.day}
              {r.isUrgent && <> · {COPY.urgent}</>}
            </p>

            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{r.details}</p>

            {r.services.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {r.services.map((s) => (
                  <li key={s} className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                    {s}
                  </li>
                ))}
              </ul>
            )}

            {r.photos.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto">
                {r.photos.map((src) => (
                  <li key={src}>
                    <Image src={safeImageUrl(src)} alt="" width={120} height={120} className="size-24 shrink-0 rounded-lg bg-tint object-cover" />
                  </li>
                ))}
              </ul>
            )}

            {/* Who is asking, and what they said they would pay: surfaced rather than remembered. */}
            <div className="mt-3 rounded-card bg-tint/40 p-3 text-xs leading-relaxed text-ink-muted">
              <p>العميل: {r.customerName || COPY.noName}</p>
              {r.budget && <p>{budgetLine(r.budget)}</p>}
              {r.previousNote && <p>سبب الرفض السابق: {r.previousNote}</p>}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {PROJECT_REJECT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={held}
                  className="rounded-full border border-line bg-card px-3 py-1 text-[11px] text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent"
                  onClick={() => setNotes((n) => ({ ...n, [r.id]: reason }))}
                >
                  {reason}
                </button>
              ))}
            </div>

            <label className="mt-2 block">
              <span className="sr-only">{COPY.noteLabel}</span>
              <input
                value={notes[r.id] ?? ""}
                disabled={busy !== null}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                maxLength={PROJECT_NOTE_MAX}
                placeholder={COPY.notePlaceholder}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none transition-colors duration-fast focus:border-accent"
              />
            </label>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={held} onClick={() => decide(r.id, "open")} className="btn btn-primary px-5 py-2 text-sm disabled:opacity-60">
                {COPY.approve}
              </button>
              <button
                type="button"
                disabled={held || !(notes[r.id] ?? "").trim()}
                onClick={() => decide(r.id, "rejected")}
                className="btn btn-outline px-5 py-2 text-sm text-red-700 disabled:opacity-40"
                // Said, rather than left to be discovered by a disabled button that gives no reason.
                title={COPY.needsReason}
              >
                {COPY.reject}
              </button>
            </div>

            {error?.id === r.id && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
          </li>
        )), left)}
      </ul>
    </>
  );
}
