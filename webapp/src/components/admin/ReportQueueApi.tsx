// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Triage on the new backend (W-12b): ReportQueue's list and buttons, the decision sent to the API's O3 by the
 * moderator's own sign-in. What each answer means is decided in `lib/models/reportQueueApi.ts`; this file draws it.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { apiPost } from "@/lib/api/client";
import {
  NOTE_MAX, REPORT_QUEUE_COPY as COPY, decisionAnswered, decisionBody, type ReportRowApi,
} from "@/lib/models/reportQueueApi";

export function ReportQueueApi({ initial, next, paged }: { initial: ReportRowApi[]; next: string | null; paged: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(id: string, status: "resolved" | "dismissed") {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      const out = decisionAnswered(await apiPost(`/admin/reports/${encodeURIComponent(id)}/resolve`, decisionBody(status, notes[id] ?? "")));
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "decided" || out.kind === "gone") setRows((r) => r.filter((x) => x.id !== id));
      if (out.kind !== "decided") setError(out.message);
    } finally {
      setBusy(null);
    }
  }

  const pages = (
    <div className="mt-6 flex gap-4 text-sm">
      {paged && <Link href="/admin/reports" className="text-accent">{COPY.first}</Link>}
      {next && <Link href={`/admin/reports?cursor=${encodeURIComponent(next)}`} className="text-accent">{COPY.next}</Link>}
    </div>
  );

  if (rows.length === 0) {
    return (
      <>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
        <p className="mt-10 text-center text-ink-faint">{COPY.empty}</p>
        {pages}
      </>
    );
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.id} className="card p-6">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium text-accent">{r.kindLabel}</span>
              <span className="text-ink-muted">{r.reasonLabel}</span>
            </div>

            {r.contentSummary && (
              <p className="mt-2 whitespace-pre-line rounded-2xl bg-ground p-4 text-sm leading-relaxed">
                {r.contentSummary}
              </p>
            )}
            {r.details && <p className="mt-2 text-sm text-ink-muted">{r.details}</p>}

            <p className="mt-2 text-xs text-ink-faint">
              {COPY.against} {r.reportedName} <span dir="ltr">{r.reportedPhone}</span>
              {r.openAgainstReported > 0 && <> · {COPY.openOthers} {r.openAgainstReported}</>}
            </p>

            <label className="mt-3 block">
              <span className="sr-only">ملاحظة القرار</span>
              <input
                value={notes[r.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                maxLength={NOTE_MAX}
                placeholder={COPY.notePlaceholder}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => decide(r.id, "resolved")}
                className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
              >
                {COPY.resolve}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => decide(r.id, "dismissed")}
                className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
              >
                {COPY.dismiss}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {pages}
    </>
  );
}
