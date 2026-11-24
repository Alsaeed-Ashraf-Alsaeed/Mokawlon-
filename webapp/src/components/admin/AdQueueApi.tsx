// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reviewing sponsored ads on the new backend (W-12c): AdQueue's list and buttons, the decision sent to the API's I11
 * by the moderator's own sign-in, which tells the publisher in the same transaction. As on Firebase, it shows the text
 * and offers a verdict, never an edit. What each answer means is decided in `lib/models/adQueueApi.ts`.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { apiPost } from "@/lib/api/client";
import { NOTE_MAX } from "@/lib/models/adminDecision";
import { AD_QUEUE_COPY as COPY, adDecisionAnswered, adDecisionBody, type AdRowApi } from "@/lib/models/adQueueApi";
import { safeImageUrl } from "@/lib/safe";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function AdQueueApi({ initial }: { initial: AdRowApi[] }) {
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
  // Per row, as the other queues' halves: a message above a tall list is off-screen.
  const [error, setError] = useState<{ id: string; message: string; at?: number; done?: boolean } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(id: string, status: "approved" | "rejected") {
    if (held) return;
    setBusy(id);
    setError(null);
    try {
      const out = adDecisionAnswered(await apiPost(`/admin/ads/${encodeURIComponent(id)}/decision`, adDecisionBody(status, notes[id] ?? "")), status);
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
      } else {
        // MODERATOR-IN-ADVERT: the app's confirmation, where the decided card stood.
        setError({ id: "", message: status === "approved" ? COPY.approved : COPY.rejected, done: true, at: rows.findIndex((x) => x.id === id) });
      }
    } finally {
      setBusy(null);
    }
  }

  // A row that left with its sentence has no card to carry it: the sentence takes the row's place in the list, in view
  // (LeftRow, rev11's CDB-a), and above the empty state when it was the last.
  const left = error && error.id === "" ? { at: error.at ?? 0, message: error.message, done: error.done } : null;

  if (rows.length === 0) {
    return (
      <>
        {left && <p role={left.done ? "status" : "alert"} className={`mt-4 text-sm ${left.done ? "text-emerald-700" : "text-red-600"}`}>{left.message}</p>}
        <p className="mt-10 text-center text-ink-faint">{COPY.empty}</p>
      </>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((a) => (
          <li key={a.id} className="card p-6">
            <p className="font-semibold">{a.title}</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
              {a.details}
            </p>

            {a.photos.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto">
                {a.photos.map((src) => (
                  <li key={src}>
                    <Image
                      src={safeImageUrl(src)}
                      alt=""
                      width={120}
                      height={120}
                      className="size-24 shrink-0 rounded-lg bg-tint object-cover"
                    />
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-2 text-xs text-ink-faint">
              {[a.place, a.publisherName].filter(Boolean).join(" · ")}
              {a.contactPhone && <> · <span dir="ltr">{a.contactPhone}</span></>}
            </p>

            {/* The app's refusal dialog: the reason, three lines, up to 300, sent with a refusal only. */}
            <label className="mt-3 block">
              <span className="sr-only">{COPY.noteLabel}</span>
              <textarea
                value={notes[a.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                maxLength={NOTE_MAX}
                rows={3}
                placeholder={COPY.notePlaceholder}
                className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={held}
                onClick={() => decide(a.id, "approved")}
                className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
              >
                {COPY.approve}
              </button>
              <button
                type="button"
                disabled={held}
                onClick={() => decide(a.id, "rejected")}
                className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
              >
                {COPY.reject}
              </button>
            </div>

            {error?.id === a.id && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
          </li>
        )), left)}
      </ul>
    </>
  );
}
