// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reviewing marketplace listings on the new backend (W-12d): ListingQueue's cards, reasons and run, the decision sent
 * to the API's H11 by the moderator's own sign-in, which tells the seller in the same transaction. What each answer
 * means is decided in `lib/models/listingQueueApi.ts`; this file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { apiPost } from "@/lib/api/client";
import { LISTING_DURATION_DAYS, LISTING_REJECT_REASONS } from "@/lib/generated/listingSchema";
import { NOTE_MAX } from "@/lib/models/adminDecision";
import {
  LISTING_QUEUE_COPY as COPY, RUN_OPTIONS, listingDecisionAnswered, listingDecisionBody, type ListingRowApi,
} from "@/lib/models/listingQueueApi";
import { safeImageUrl } from "@/lib/safe";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function ListingQueueApi({ initial }: { initial: ListingRowApi[] }) {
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
  const [runDays, setRunDays] = useState<Record<string, number>>({});
  // Per row, as the Firebase half's: a message above a tall list is off-screen.
  const [error, setError] = useState<{ id: string; message: string; at?: number; done?: boolean } | null>(null);

  async function decide(id: string, status: "approved" | "rejected") {
    if (held) return;
    const asked = listingDecisionBody(status, notes[id] ?? "", runDays[id] ?? LISTING_DURATION_DAYS);
    if (!asked.ok) {
      setError({ id, message: asked.message });
      return;
    }
    setBusy(id);
    setError(null);
    try {
      const out = listingDecisionAnswered(await apiPost(`/admin/listings/${encodeURIComponent(id)}/decision`, asked.body), status);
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
  const above = left ? <p role={left.done ? "status" : "alert"} className={`mb-4 text-sm ${left.done ? "text-emerald-700" : "text-red-700"}`}>{left.message}</p> : null;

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
      <ul className="space-y-6">
        {withLeft(rows.map((l) => (
          <li key={l.id} className="panel p-5">
            <div className="flex flex-wrap gap-5">
              <div className="relative size-28 shrink-0 overflow-hidden rounded-2xl bg-tint">
                {l.cover ? (
                  <Image src={safeImageUrl(l.cover)} alt="" fill sizes="112px" className="object-cover" />
                ) : (
                  <span className="grid h-full place-items-center text-xs text-ink-faint">{COPY.noPhoto}</span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-accent/10 px-2.5 py-1 font-semibold text-accent">{l.offerLabel}</span>
                  <span className="rounded-full border border-line px-2.5 py-1 text-ink-muted">{l.typeLabel}</span>
                  {l.photoCount > 1 && <span className="text-ink-faint">{l.photoCount} صور</span>}
                </div>

                <h3 className="mt-2 font-bold text-ink">{l.title || COPY.untitled}</h3>

                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                  <Fact label="السعر" value={l.price} />
                  {l.quantity && <Fact label="الكمية" value={l.quantity} />}
                  {l.condition && <Fact label="الحالة" value={l.condition} />}
                  {l.city && <Fact label="المدينة" value={l.city} />}
                  <Fact label="المعلن" value={l.sellerName} />
                </dl>

                {l.description && (
                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-ink-muted">{l.description}</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {LISTING_REJECT_REASONS.map((reason) => {
                    const chosen = notes[l.id] === reason;
                    return (
                      <button
                        key={reason}
                        type="button"
                        disabled={held}
                        // As the app's chips: a reason fills the field, which the moderator may then write in.
                        onClick={() => setNotes((n) => ({ ...n, [l.id]: reason }))}
                        className={`rounded-full border px-3 py-1.5 text-xs transition-colors duration-fast ${
                          chosen ? "border-red-400 bg-red-50 text-red-700" : "border-line text-ink-muted hover:border-red-300"
                        }`}
                      >
                        {reason}
                      </button>
                    );
                  })}
                </div>

                {/* The app's refusal dialog: the reasons above fill it; the moderator may write their own, up to 300. */}
                <label className="mt-2 block">
                  <span className="sr-only">{COPY.noteLabel}</span>
                  <textarea
                    value={notes[l.id] ?? ""}
                    disabled={busy !== null}
                    onChange={(e) => setNotes((n) => ({ ...n, [l.id]: e.target.value }))}
                    maxLength={NOTE_MAX}
                    rows={3}
                    placeholder={COPY.notePlaceholder}
                    className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                  />
                </label>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <label className="text-sm text-ink-muted">
                    {COPY.run}
                    <select
                      className="ms-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
                      value={runDays[l.id] ?? LISTING_DURATION_DAYS}
                      disabled={busy !== null}
                      onChange={(e) => setRunDays((r) => ({ ...r, [l.id]: Number(e.target.value) }))}
                    >
                      {RUN_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d} يوماً
                        </option>
                      ))}
                    </select>
                  </label>

                  <button type="button" disabled={held} onClick={() => decide(l.id, "approved")} className="btn btn-primary px-4 py-2 text-sm">
                    {COPY.approve}
                  </button>
                  <button type="button" disabled={held} onClick={() => decide(l.id, "rejected")} className="btn btn-outline px-4 py-2 text-sm text-red-700">
                    {COPY.reject}
                  </button>
                </div>

                {error?.id === l.id && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
              </div>
            </div>
          </li>
        )), left)}
      </ul>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <dt className="inline text-ink-faint">{label}: </dt>
      <dd className="inline font-medium text-ink">{value}</dd>
    </span>
  );
}
