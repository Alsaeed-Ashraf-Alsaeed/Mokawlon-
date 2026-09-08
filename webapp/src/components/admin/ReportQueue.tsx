// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import type { ReportRow } from "@/lib/data/moderation";
import { riyadhStamp } from "@/lib/models/askedService";

/**
 * Triage.
 *
 * The write goes through the **client** SDK deliberately. The rules require
 * `resolvedBy == request.auth.uid` and restrict the change to exactly four
 * keys, so the database itself confirms the decision was signed by the
 * moderator making it. Doing this with the Admin SDK would sign it with
 * whatever we passed and check nothing.
 *
 * A report can be reopened but never deleted: a moderation log that can vanish
 * cannot be audited, and the rules say `allow delete: if false`.
 */
export function ReportQueue({ initial }: { initial: ReportRow[] }) {
  // The browser's own identity, not the cookie's — see the long note on the
  // same hook in `ComplaintQueue`. `firestore.rules` checks the decision
  // against `request.auth.uid`, which is this one.
  const { phone: signedInAs, loading: sessionLoading } = useSession();

  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(id: string, status: "resolved" | "dismissed") {
    if (!signedInAs) {
      setError(
        "هذا المتصفح غير مسجل الدخول. سجّل الخروج ثم الدخول مرة أخرى بحساب المشرف.",
      );
      return;
    }
    setBusy(id);
    setError(null);
    try {
      await updateDoc(doc(db, "reports", id), {
        status,
        resolvedBy: signedInAs,
        resolvedAt: riyadhStamp(),
        resolutionNote: (notes[id] ?? "").slice(0, 300),
      });
      setRows((r) => r.filter((x) => x.id !== id));
    } catch {
      setError("تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف");
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return <p className="mt-10 text-center text-ink-faint">لا توجد بلاغات معلّقة</p>;
  }

  return (
    <>
      {!sessionLoading && !signedInAs && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-amber-800"
        >
          يمكنك عرض البلاغات لكن لا يمكنك حفظ أي قرار: هذا المتصفح غير مسجل
          الدخول بحساب المشرف. سجّل الخروج ثم الدخول مرة أخرى.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.id} className="card p-6">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium text-accent">{r.kind}</span>
              <span className="text-ink-muted">{r.reason}</span>
            </div>

            {r.contentSummary && (
              <p className="mt-2 whitespace-pre-line rounded-2xl bg-ground p-4 text-sm leading-relaxed">
                {r.contentSummary}
              </p>
            )}
            {r.details && <p className="mt-2 text-sm text-ink-muted">{r.details}</p>}

            <p className="mt-2 text-xs text-ink-faint">
              ضد{" "}
              <Link
                href={`/contractor/${encodeURIComponent(r.reportedPhone)}`}
                className="text-accent"
              >
                {r.reportedPhone}
              </Link>
            </p>

            <label className="mt-3 block">
              <span className="sr-only">ملاحظة القرار</span>
              <input
                value={notes[r.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                maxLength={300}
                placeholder="ملاحظة (اختياري)"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy === r.id}
                onClick={() => decide(r.id, "resolved")}
                className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
              >
                تم اتخاذ إجراء
              </button>
              <button
                type="button"
                disabled={busy === r.id}
                onClick={() => decide(r.id, "dismissed")}
                className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
              >
                رفض البلاغ
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
