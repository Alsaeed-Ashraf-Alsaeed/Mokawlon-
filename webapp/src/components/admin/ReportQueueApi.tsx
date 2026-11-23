// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Triage on the new backend (W-12b): one tab of the queue, the app's card and its two verdicts, the decision sent to the
 * API's O3 by the moderator's own sign-in. What each answer means is decided in `lib/models/reportQueueApi.ts`; this
 * file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { safeImageUrl } from "@/lib/safe";
import { apiGet, apiPost } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import {
  NOTE_MAX, REPORT_QUEUE_COPY as COPY, REPORT_TABS, accountPageAnswered, decisionAnswered, decisionBody, reportedParty,
  reportsHref, withoutDecided, type ReportRowApi, type ReportTab,
} from "@/lib/models/reportQueueApi";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function ReportQueueApi({ initial, tab, next, paged }: { initial: ReportRowApi[]; tab: ReportTab; next: string | null; paged: boolean }) {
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
  // Per row: a message above a tall list is off-screen. A row that left has no card to carry its sentence, so that one
  // sits above the list (`id` empty).
  const [said, setSaid] = useState<{ id: string; message: string; done: boolean; at?: number } | null>(null);
  // The row whose «ما الذي تم عمله؟» is open, and what it says.
  const [asking, setAsking] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(row: ReportRowApi, status: "resolved" | "dismissed") {
    if (held) return;
    setBusy(row.id);
    setSaid(null);
    try {
      const out = decisionAnswered(await apiPost(`/admin/reports/${encodeURIComponent(row.id)}/resolve`, decisionBody(status, notes[row.id] ?? "")));
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      // Decided or gone, the row leaves, and the others against the same account count one fewer open (R-3).
      if (out.kind === "decided" || out.kind === "gone") {
        setRows((r) => withoutDecided(r, row));
        setAsking((a) => (a === row.id ? null : a));
        readAgain();
      }
      // A row that left takes its sentence to its place in the list (LeftRow, rev11's CDB-a).
      const at = rows.findIndex((x) => x.id === row.id);
      if (out.kind === "decided") setSaid({ id: "", message: status === "resolved" ? COPY.resolved : COPY.dismissed, done: true, at });
      else setSaid(out.kind === "gone" ? { id: "", message: out.message, done: false, at } : { id: row.id, message: out.message, done: false });
    } finally {
      setBusy(null);
    }
  }

  /**
   * «عرض الحساب»: the reported account's public page, in a tab of its own — opened inside the click, so no blocker refuses
   * it, and cut from this page — once C2 says there is one. Not this tab, so the list stays where the moderator left it.
   */
  async function openAccount(row: ReportRowApi) {
    if (busy || row.reportedId === "") return;
    const page = window.open("", "_blank");
    if (page) page.opener = null;
    setBusy(row.id);
    setSaid(null);
    try {
      const out = accountPageAnswered(await apiGet<{ id: string; slug: string | null }>(`/contractors/${encodeURIComponent(row.reportedId)}`), apiMessage);
      if (out.kind === "open") {
        if (page) page.location.href = out.href;
        else window.location.assign(out.href);
        return;
      }
      page?.close();
      setSaid({ id: row.id, message: out.message, done: false });
    } finally {
      setBusy(null);
    }
  }

  function closeNote(id: string) {
    setAsking(null);
    setNotes((n) => ({ ...n, [id]: "" }));
  }

  const left = said && said.id === "" ? { at: said.at ?? 0, message: said.message, done: said.done } : null;
  const above = said && said.id === "" ? (
    <p role={said.done ? "status" : "alert"} className={`mb-4 text-sm ${said.done ? "text-emerald-700" : "text-red-700"}`}>{said.message}</p>
  ) : null;

  const pages = (paged || next) && (
    <div className="mt-6 flex gap-4 text-sm">
      {/* Document loads, as the page's tabs are, so Back from them is a fresh read; from the shell's, the copy readAgain left. */}
      {paged && <a href={reportsHref(tab)} className="text-accent">{COPY.first}</a>}
      {next && <a href={reportsHref(tab, next)} className="text-accent">{COPY.next}</a>}
    </div>
  );

  // Empty only when O2 named no next page: a page the moderator's own verdicts emptied still has its next (the app's R-1).
  if (rows.length === 0) {
    return (
      <>
        {above}
        {!next && <p className="mt-10 text-center text-ink-faint">{tab === "pending" ? COPY.emptyPending : COPY.emptyClosed}</p>}
        {pages}
      </>
    );
  }

  const statusLabel = REPORT_TABS.find((t) => t.key === tab)?.label ?? "";

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((r) => {
          const party = reportedParty(r);
          return (
            <li key={r.id} className="card p-6">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium text-accent">{r.kindLabel}</span>
                {r.status !== "pending" && (
                  <span className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-muted">{statusLabel}</span>
                )}
                {r.filedLabel && <span className="ms-auto text-xs text-ink-faint">{r.filedLabel}</span>}
              </div>

              <p className="mt-3 text-sm font-semibold">{r.reasonLabel}</p>
              {r.details && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{r.details}</p>}
              {r.contentSummary && (
                // The reported words themselves, kept apart from the reporter's: captured when it was filed.
                <p className="mt-2 line-clamp-4 whitespace-pre-line rounded-2xl bg-ground p-4 text-sm leading-relaxed">{r.contentSummary}</p>
              )}
              {r.heldPhotos.length > 0 && (
                // REPORT-HOLD: what the contractor took off the reported project after the report, kept until it closes,
                // drawn as the project queue draws a project's pictures (safeImageUrl: our store's addresses only).
                <div className="mt-3">
                  <p className="text-xs font-semibold text-ink-muted">{COPY.heldPhotos}</p>
                  <ul className="mt-2 flex gap-2 overflow-x-auto">
                    {r.heldPhotos.map((src) => (
                      <li key={src}>
                        <Image src={safeImageUrl(src)} alt="" width={120} height={120} className="size-24 shrink-0 rounded-lg bg-tint object-cover" />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Who was reported, then who reported, as the app's card joins them; each number left to right. */}
              {(party || r.reporterPhone) && (
                <p className="mt-2 text-xs text-ink-faint">
                  {party && (
                    <>
                      {COPY.reported} {party.name}
                      {party.name && party.phone && " "}
                      {party.phone && <span dir="ltr">{party.phone}</span>}
                    </>
                  )}
                  {party && r.reporterPhone && "  ·  "}
                  {r.reporterPhone && (
                    <>
                      {COPY.reporter} <span dir="ltr">{r.reporterPhone}</span>
                    </>
                  )}
                </p>
              )}
              {r.othersOpenAgainst > 0 && (
                <p className="mt-1 text-xs font-semibold text-accent">{COPY.openOthers} {r.othersOpenAgainst}</p>
              )}
              {r.status !== "pending" && r.resolutionNote.trim() !== "" && (
                <p className="mt-1 text-xs text-ink-faint">{COPY.decision} {r.resolutionNote}</p>
              )}

              {said && said.id === r.id && <p role="alert" className="mt-3 text-sm text-red-700">{said.message}</p>}

              {(r.reportedId !== "" || (r.status === "pending" && asking !== r.id)) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {r.reportedId !== "" && (
                    <button
                      type="button"
                      disabled={held}
                      onClick={() => openAccount(r)}
                      className="btn btn-outline px-3 py-2 text-sm disabled:opacity-60"
                    >
                      {COPY.viewAccount}
                    </button>
                  )}
                  {r.status === "pending" && asking !== r.id && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={held}
                        onClick={() => decide(r, "dismissed")}
                        className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                      >
                        {COPY.dismiss}
                      </button>
                      <button
                        type="button"
                        disabled={held}
                        onClick={() => setAsking(r.id)}
                        className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
                      >
                        {COPY.resolve}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {r.status === "pending" && asking === r.id && (
                // A resolution is worth one line, so the next moderator knows what was actually done; a dismissal needs none.
                <div className="mt-3 rounded-2xl border border-line p-4">
                  <label className="block">
                    <span className="text-sm font-bold text-accent">{COPY.noteTitle}</span>
                    <textarea
                      autoFocus
                      rows={3}
                      value={notes[r.id] ?? ""}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      maxLength={NOTE_MAX}
                      placeholder={COPY.noteHint}
                      className="mt-2 w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                    />
                  </label>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      disabled={held}
                      onClick={() => decide(r, "resolved")}
                      className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
                    >
                      {COPY.noteConfirm}
                    </button>
                    <button
                      type="button"
                      disabled={held}
                      onClick={() => closeNote(r.id)}
                      className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                    >
                      {COPY.noteCancel}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        }), left)}
      </ul>
      {pages}
    </>
  );
}
