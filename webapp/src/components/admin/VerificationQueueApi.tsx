// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Verification on the new backend (W-12g): VerificationQueue's rows and buttons, the document opened through the API's
 * P6 — which records the look and redirects to a GET signed for sixty seconds, so no address outlives the click — and
 * the verdict sent to P5 by the moderator's own sign-in, naming the submission the row shows. What each answer means is
 * decided in `lib/models/verificationQueueApi.ts`; this file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/api/client";
import {
  VERIFICATION_NOTE_MAX, VERIFICATION_QUEUE_COPY as COPY, confirmVerify, documentReadAnswered,
  verificationDecisionAnswered, verificationDecisionBody, type VerificationRowApi,
} from "@/lib/models/verificationQueueApi";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function VerificationQueueApi({ initial, next, paged }: { initial: VerificationRowApi[]; next: string | null; paged: boolean }) {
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
  const [error, setError] = useState<{ id: string; message: string; at?: number; done?: boolean } | null>(null);

  async function decide(row: VerificationRowApi, status: "verified" | "rejected") {
    if (held) return;
    // The app asks before a verdict that shows «موثق» to every customer (`showConfirmDialog`); declined, nothing is sent.
    if (status === "verified" && !window.confirm(confirmVerify(row.name))) return;
    const id = row.accountId;
    setBusy(id);
    setError(null);
    try {
      const body = verificationDecisionBody(status, row.submissions, notes[id] ?? "");
      const out = verificationDecisionAnswered(await apiPost(`/admin/verification/${encodeURIComponent(id)}/decision`, body));
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "decided" || out.kind === "gone") setRows((r) => r.filter((x) => x.accountId !== id));
      // The page read again: after a decision, so Back finds it; after a newer submission, whose sentence stays on the
      // row, so the row shows what was sent now.
      if (out.kind === "decided" || out.kind === "gone" || out.kind === "replaced") readAgain();
      if (out.kind !== "decided") {
        setError(out.kind === "gone" ? { id: "", message: out.message, at: rows.findIndex((x) => x.accountId === id) } : { id, message: out.message });
      } else {
        // The app's toast, where the decided card stood.
        setError({ id: "", message: status === "verified" ? COPY.verified : COPY.rejected, done: true, at: rows.findIndex((x) => x.accountId === id) });
      }
    } finally {
      setBusy(null);
    }
  }

  /**
   * The document, in a tab of its own. The tab is opened inside the click, so no blocker refuses it, and cut from this
   * page before anything loads in it; then the row is read through the door (`documentReadAnswered`), and only then is
   * the tab sent to P6 — never with a token that lapsed while the page sat open.
   */
  async function openDocument(e: React.MouseEvent<HTMLAnchorElement>, row: VerificationRowApi) {
    if (!row.documentHref) return;
    // Before the busy check, as the register's openEvidence does: a click while anything is in flight — a double-click
    // included — must not fall to the anchor and open P6 with no read first (W-12 n1).
    e.preventDefault();
    if (busy) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const id = row.accountId;
    setBusy(id);
    setError(null);
    try {
      const out = documentReadAnswered(await apiGet<{ submissions: number }>(`/admin/verification/${encodeURIComponent(id)}`), row.submissions);
      if (out.kind === "open") {
        if (tab) tab.location.href = row.documentHref;
        else window.location.assign(row.documentHref);
        return;
      }
      tab?.close();
      if (out.kind === "stepUp" || out.kind === "replaced" || out.kind === "gone") readAgain();
      if (out.kind === "stepUp") return;
      if (out.kind === "gone") setRows((r) => r.filter((x) => x.accountId !== id));
      setError(out.kind === "gone" ? { id: "", message: out.message, at: rows.findIndex((x) => x.accountId === id) } : { id, message: out.message });
    } finally {
      setBusy(null);
    }
  }

  const pages = (
    <div className="mt-6 flex gap-4 text-sm">
      {/* Document loads, as the contractor's page below, so Back to the list from them is a fresh read. The shell's
          links are client navigations: Back from those draws the copy readAgain left. */}
      {paged && <a href="/admin/verification" className="text-accent">{COPY.first}</a>}
      {next && <a href={`/admin/verification?cursor=${encodeURIComponent(next)}`} className="text-accent">{COPY.next}</a>}
    </div>
  );

  // A row that left with its sentence has no card to carry it: the sentence takes the row's place in the list, in view
  // (LeftRow, rev11's CDB-a), and above the empty state when it was the last.
  const left = error && error.id === "" ? { at: error.at ?? 0, message: error.message, done: error.done } : null;
  const above = left ? <p role={left.done ? "status" : "alert"} className={`mb-4 text-sm ${left.done ? "text-emerald-700" : "text-red-700"}`}>{left.message}</p> : null;

  if (rows.length === 0) {
    return (
      <>
        {above}
        <p className="mt-10 text-center text-ink-faint">{COPY.empty}</p>
        {pages}
      </>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((r) => (
          <li key={r.accountId} className="card p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <a href={r.profileHref} className="font-semibold hover:text-accent">
                  {r.name}
                </a>
                <p className="text-sm text-ink-muted" dir="ltr">
                  {r.phone}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">{r.documentLabel}</span>
            </div>

            <p className="mt-2 text-sm tabular-nums text-ink-muted" dir="ltr">
              {r.documentNumber}
            </p>
            {r.numberMalformed && <p className="mt-1 text-xs text-red-700">{COPY.malformed}</p>}

            {/* P6, in its own tab: the look recorded, and a redirect to a GET signed for sixty seconds. */}
            {r.documentHref ? (
              <a
                href={r.documentHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openDocument(e, r)}
                className="mt-3 inline-block text-sm text-accent"
              >
                {COPY.openDocument}
              </a>
            ) : (
              <p className="mt-3 text-sm text-ink-faint">{COPY.noDocument}</p>
            )}
            <p className={`mt-1 text-xs ${r.scanMismatch ? "text-red-700" : "text-ink-faint"}`}>{r.scanNote}</p>

            {/* The app's refusal dialog: the reason, three lines, up to 300, sent with a refusal only. */}
            <label className="mt-3 block">
              <span className="sr-only">{COPY.noteLabel}</span>
              <textarea
                value={notes[r.accountId] ?? ""}
                disabled={busy !== null}
                onChange={(e) => setNotes((n) => ({ ...n, [r.accountId]: e.target.value }))}
                maxLength={VERIFICATION_NOTE_MAX}
                rows={3}
                placeholder={COPY.notePlaceholder}
                className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button type="button" disabled={held} onClick={() => decide(r, "verified")} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
                {COPY.verify}
              </button>
              <button type="button" disabled={held} onClick={() => decide(r, "rejected")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                {COPY.reject}
              </button>
            </div>

            {error?.id === r.accountId && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
          </li>
        )), left)}
      </ul>
      {pages}
    </>
  );
}
