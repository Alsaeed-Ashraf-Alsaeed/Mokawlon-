// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Working the complaints register on the new backend (W-12h): ComplaintQueue's cases, action, note and four moves, the
 * decision sent to the API's Q9 by the moderator's own sign-in — the door writes the stage, the clock and the message
 * to the complainant, and answers with the case as it now stands. A case's text, timeline and files are its file,
 * Q8's, read when opened. What each answer means is decided in `lib/models/complaintQueueApi.ts`; this file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/api/client";
import { COMPLAINT_ACTIONS, COMPLAINT_ACTION_LABEL, asComplaintAction, type ComplaintAction } from "@/lib/models/complaint";
import {
  COMPLAINT_NOTE_MAX, COMPLAINT_QUEUE_COPY as COPY, caseFile, complaintDecisionAnswered, complaintDecisionBody, complaintRecord,
  complaintRow, evidenceReadAnswered, type CaseFileApi, type ComplaintRowApi, type ComplaintView, type MoveStatus,
} from "@/lib/models/complaintQueueApi";
import { decisionAnswered } from "@/lib/models/adminDecision";
import type { ModeratorCase } from "../../../../backend/core/src/complaints-admin.ts";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function ComplaintQueueApi({
  initial, view, next, paged,
}: { initial: ComplaintRowApi[]; view: ComplaintView; next: string | null; paged: boolean }) {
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
  // Per case: the buttons sit at the foot of a tall card, and a message above the list is off-screen.
  const [error, setError] = useState<{ caseNumber: string; message: string; at?: number } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actions, setActions] = useState<Record<string, ComplaintAction>>({});
  const [files, setFiles] = useState<Record<string, CaseFileApi>>({});

  /** Q8, the case's file. Its note becomes the box's text, as the Firebase half's box holds the note on the record. */
  async function openFile(caseNumber: string) {
    if (busy) return;
    setBusy(caseNumber);
    setError(null);
    try {
      const r = await apiGet<ModeratorCase>(`/admin/complaints/${encodeURIComponent(caseNumber)}`);
      if (r.ok) {
        setFiles((f) => ({ ...f, [caseNumber]: caseFile(r.data) }));
        setNotes((n) => (caseNumber in n ? n : { ...n, [caseNumber]: r.data.resolutionNote }));
        return;
      }
      const out = decisionAnswered(r, { gone: COPY.gone, failed: COPY.fileFailed });
      if (out.kind === "stepUp") router.refresh();
      else if (out.kind !== "decided") setError({ caseNumber, message: out.message });
    } finally {
      setBusy(null);
    }
  }

  /**
   * One of the case's files, in a tab of its own: opened inside the click, so no blocker refuses it, and cut from this
   * page before anything loads in it; then the case is read through the door (`evidenceReadAnswered`), and only then is
   * the tab sent to Q8's file door — never with a token that lapsed while the file sat open.
   */
  async function openEvidence(e: React.MouseEvent<HTMLAnchorElement>, caseNumber: string, ordinal: number, href: string) {
    e.preventDefault();
    if (busy) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setBusy(caseNumber);
    setError(null);
    try {
      const out = evidenceReadAnswered(await apiGet<ModeratorCase>(`/admin/complaints/${encodeURIComponent(caseNumber)}`), ordinal);
      if (out.kind === "open") {
        if (tab) tab.location.href = href;
        else window.location.assign(href);
        return;
      }
      tab?.close();
      if (out.kind === "stepUp") router.refresh();
      else setError({ caseNumber, message: out.message });
    } finally {
      setBusy(null);
    }
  }

  async function decide(c: ComplaintRowApi, status: MoveStatus) {
    if (held) return;
    const caseNumber = c.caseNumber;
    const asked = complaintDecisionBody(status, actions[caseNumber] ?? c.lastAction, notes[caseNumber] ?? "");
    if (!asked.ok) {
      setError({ caseNumber, message: asked.message });
      return;
    }
    setBusy(caseNumber);
    setError(null);
    try {
      const r = await apiPost<{ complaint: ModeratorCase }>(`/admin/complaints/${encodeURIComponent(caseNumber)}/decision`, asked.body);
      const out = complaintDecisionAnswered(r);
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "closed") {
        // Closed since the page was read: the case as it now stands, its buttons gone, and why nothing was saved. On
        // the open half it leaves the list, as a case closed here does, and the sentence takes its place (LeftRow). Then the
        // page is read again, as after a decision, or Back by a client link draws the copy from before, open and live.
        if (view === "open") {
          setRows((list) => list.filter((x) => x.caseNumber !== caseNumber));
          setError({ caseNumber: "", message: out.message, at: rows.findIndex((x) => x.caseNumber === caseNumber) });
        } else {
          const now = await apiGet<ModeratorCase>(`/admin/complaints/${encodeURIComponent(caseNumber)}`);
          if (now.ok) {
            setFiles((f) => ({ ...f, [caseNumber]: caseFile(now.data) }));
            setRows((list) => list.map((x) => (x.caseNumber === caseNumber ? complaintRow(now.data) : x)));
          }
          setError({ caseNumber, message: out.message });
        }
        readAgain();
        return;
      }
      if (out.kind !== "decided") {
        setError({ caseNumber, message: out.message });
        return;
      }
      if (!r.ok) return;
      // The case as the door now holds it. Closing takes it out of the open half; elsewhere it stays, as it stands.
      const now = complaintRow(r.data.complaint);
      setFiles((f) => ({ ...f, [caseNumber]: caseFile(r.data.complaint) }));
      setRows((list) => (view === "open" && !now.isOpen
        ? list.filter((x) => x.caseNumber !== caseNumber)
        : list.map((x) => (x.caseNumber === caseNumber ? now : x))));
      readAgain();
    } finally {
      setBusy(null);
    }
  }

  const pages = (
    <div className="mt-6 flex gap-4 text-sm">
      {/* Document loads, as the page's views are, and as the party's page below, so Back to the list from them is a
          fresh read. The shell's links are client navigations: Back from those draws the copy readAgain left. */}
      {paged && <a href={view === "open" ? "/admin/complaints" : `/admin/complaints?view=${view}`} className="text-accent">{COPY.first}</a>}
      {next && <a href={`/admin/complaints?${view === "open" ? "" : `view=${view}&`}cursor=${encodeURIComponent(next)}`} className="text-accent">{COPY.next}</a>}
    </div>
  );

  // A case that left with its sentence has no card to carry it: the sentence takes the case's place in the list, in
  // view (LeftRow, rev11's CDB-a: above the list it sat 1,811 px off-screen), and above the empty state when it was the last.
  const left = error && error.caseNumber === "" ? { at: error.at ?? 0, message: error.message } : null;
  const above = left ? <p role="alert" className="mb-4 text-sm text-red-700">{left.message}</p> : null;

  if (rows.length === 0) {
    return (
      <>
        {above}
        <p className="mt-10 text-center text-ink-faint">
          {view === "closed" ? COPY.emptyClosed : view === "all" ? COPY.emptyAll : COPY.emptyOpen}
        </p>
        {pages}
      </>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((c) => {
          const file = files[c.caseNumber];
          return (
            <li key={c.caseNumber} className="card p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span dir="ltr" className="rounded-full bg-accent-soft px-3 py-1 text-sm font-bold tabular-nums text-accent">
                  {c.caseNumber}
                </span>
                <span className="text-sm text-ink-muted">{c.category}</span>
                <span className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-muted">{c.statusLabel}</span>
                {c.appealCount > 0 && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">تظلم ×{c.appealCount}</span>
                )}
                {c.paused && c.isOpen ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">{COPY.paused}</span>
                ) : (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${c.overdue && c.isOpen ? "bg-red-50 text-red-700" : "text-ink-faint"}`}>
                    مدة المعالجة {c.clock || "—"}
                    {c.overdue && c.isOpen ? COPY.overdue : ""}
                  </span>
                )}
                <span className="text-xs tabular-nums text-ink-faint">
                  قُيدت {c.registered} · الموعد {c.due}
                </span>
              </div>

              {c.stuck && <p className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800">{COPY.stuck}</p>}

              <p className="mt-3 font-bold">{c.subject}</p>

              <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                <div className="flex gap-2">
                  <dt className="text-ink-faint">مقدم الشكوى</dt>
                  <dd className="font-medium">{c.complainantName}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-faint">جواله</dt>
                  <dd dir="ltr" className="font-medium tabular-nums">
                    <a href={`tel:${c.complainantPhone}`} className="text-accent">{c.complainantPhone}</a>
                  </dd>
                </div>
                {c.againstPhone && (
                  <div className="flex gap-2">
                    <dt className="text-ink-faint">ضد</dt>
                    <dd dir="ltr" className="font-medium tabular-nums">
                      {c.againstHref ? <a href={c.againstHref} className="text-accent">{c.againstPhone}</a> : c.againstPhone}
                    </dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt className="text-ink-faint">السجل</dt>
                  <dd className="font-medium">{complaintRecord(c.stageCount, c.evidenceCount)}</dd>
                </div>
              </dl>

              {file ? <CaseFile file={file} open={(e, ordinal, href) => openEvidence(e, c.caseNumber, ordinal, href)} /> : (
                <button type="button" disabled={held} onClick={() => openFile(c.caseNumber)} className="mt-3 text-sm font-semibold text-accent disabled:opacity-60">
                  {COPY.openFile}
                </button>
              )}

              {!c.isOpen ? (
                <div className="mt-4 rounded-2xl border border-line bg-ground p-4">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                    <span>
                      <span className="text-ink-faint">أُغلقت </span>
                      <span className="font-semibold tabular-nums">{c.closed || "—"}</span>
                    </span>
                    <span>
                      <span className="text-ink-faint">مدة المعالجة </span>
                      <span className="font-semibold">{c.clock || "—"}</span>
                    </span>
                    <span>
                      <span className="text-ink-faint">الإجراء </span>
                      <span className="font-semibold">{c.actionLabel}</span>
                    </span>
                  </div>
                  {file?.resolutionNote && (
                    <p className="mt-3 whitespace-pre-line border-t border-line/70 pt-3 text-sm leading-relaxed">{file.resolutionNote}</p>
                  )}
                </div>
              ) : (
                <>
                  <label className="mt-4 block">
                    <span className="mb-1.5 block text-sm font-medium">
                      {COPY.actionLabel} <span className="text-red-600">*</span>
                    </span>
                    <select
                      value={actions[c.caseNumber] ?? c.lastAction}
                      disabled={busy !== null}
                      onChange={(e) => setActions((a) => ({ ...a, [c.caseNumber]: asComplaintAction(e.target.value) }))}
                      className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                    >
                      {COMPLAINT_ACTIONS.map((a) => (
                        <option key={a} value={a}>
                          {COMPLAINT_ACTION_LABEL[a]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="mt-3 block">
                    <span className="mb-1.5 block text-sm font-medium">{COPY.noteLabel}</span>
                    <textarea
                      value={notes[c.caseNumber] ?? ""}
                      disabled={busy !== null}
                      onChange={(e) => setNotes((n) => ({ ...n, [c.caseNumber]: e.target.value }))}
                      maxLength={COMPLAINT_NOTE_MAX}
                      rows={2}
                      placeholder={COPY.notePlaceholder}
                      className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                    />
                  </label>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.status !== "inReview" && (
                      <button type="button" disabled={held} onClick={() => decide(c, "inReview")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                        {COPY.start}
                      </button>
                    )}
                    {c.status !== "awaitingComplainant" && (
                      <button type="button" disabled={held} onClick={() => decide(c, "awaitingComplainant")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                        {COPY.askComplainant}
                      </button>
                    )}
                    <button type="button" disabled={held} onClick={() => decide(c, "resolved")} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
                      {COPY.resolve}
                    </button>
                    <button type="button" disabled={held} onClick={() => decide(c, "rejected")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                      {COPY.reject}
                    </button>
                  </div>
                </>
              )}

              {error?.caseNumber === c.caseNumber && (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm font-medium leading-relaxed text-red-700">
                  {error.message}
                </p>
              )}
            </li>
          );
        }), left)}
      </ul>
      {pages}
    </>
  );
}

/** Q8's file: the text as the complainant wrote it, how to reach them, the timeline with its internal stages marked, the files. */
function CaseFile({ file, open }: {
  file: CaseFileApi;
  open: (e: React.MouseEvent<HTMLAnchorElement>, ordinal: number, href: string) => void;
}) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      {file.details && <p className="whitespace-pre-line rounded-2xl bg-ground p-4 leading-relaxed">{file.details}</p>}
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {file.email && (
          <div className="flex gap-2">
            <dt className="text-ink-faint">بريده</dt>
            <dd dir="ltr" className="font-medium">{file.email}</dd>
          </div>
        )}
        {file.reference && (
          <div className="flex gap-2">
            <dt className="text-ink-faint">مرجع الإعلان</dt>
            <dd dir="ltr" className="font-medium">{file.reference}</dd>
          </div>
        )}
        <div className="flex gap-2">
          <dt className="text-ink-faint">المصدر</dt>
          <dd className="font-medium">{file.source}</dd>
        </div>
      </dl>
      {file.timeline.length > 0 && (
        <ol className="space-y-1.5 border-s border-line ps-4">
          {file.timeline.map((t) => (
            <li key={t.ordinal}>
              <span className="tabular-nums text-ink-faint">{t.at}</span> · {t.statusLabel} · {t.actionLabel}
              {!t.public && <span className="ms-2 rounded-full bg-tint px-2 py-0.5 text-xs text-ink-muted">{COPY.internal}</span>}
              {t.note && <p className="text-ink-muted">{t.note}</p>}
            </li>
          ))}
        </ol>
      )}
      {file.evidence.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {file.evidence.map((e) => (
            <li key={e.ordinal}>
              {e.href ? (
                <a
                  href={e.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(ev) => open(ev, e.ordinal, e.href as string)}
                  className="text-accent"
                >
                  {e.name || `#${e.ordinal}`}
                </a>
              ) : (
                <span className="text-ink-faint">{e.name || `#${e.ordinal}`} ({COPY.unfinished})</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
