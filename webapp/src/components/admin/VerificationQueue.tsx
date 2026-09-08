// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";
import { getBlob, ref } from "firebase/storage";
import { db, storage } from "@/lib/firebase/client";
import type { VerificationRow } from "@/lib/data/moderation";
import { riyadhStamp } from "@/lib/models/askedService";

const DOC_LABEL: Record<string, string> = {
  commercialRegistration: "السجل التجاري",
  freelanceCertificate: "وثيقة العمل الحر",
};

/**
 * One row's scanned document, fetched once for the life of the row.
 *
 * Per row rather than one effect over the whole list: keyed on the list, a
 * single decision replaced the array, revoked every object URL still on
 * screen, and re-downloaded every remaining certificate — 99 full-size scans
 * again for the 100th approval. Keyed on this row's path, a decision unmounts
 * exactly the row it decided and touches nothing else.
 *
 * An object URL over bytes fetched with the session — no download token is
 * minted, so nothing here outlives the tab. Revoked on unmount: an object URL
 * pins its blob in memory until it is released.
 */
function DocumentLink({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(!path);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    let made = "";
    getBlob(ref(storage, path))
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);

  if (url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-block text-sm text-accent"
      >
        عرض صورة الوثيقة
      </a>
    );
  }
  return (
    <p className="mt-3 text-sm text-ink-faint">
      {failed ? "لا يمكن تحميل صورة الوثيقة" : "جاري تحميل صورة الوثيقة…"}
    </p>
  );
}

/**
 * Verification decisions.
 *
 * The document image is fetched **as bytes, through the Storage SDK with the
 * live session**, and shown from an object URL that dies with the tab.
 *
 * Not `getDownloadURL`, which this used to call: that is not a read, it *mints*
 * a `downloadTokens` entry on the object and returns a URL that then serves the
 * file to anyone holding it, forever, bypassing `storage.rules` completely. So
 * the old code defeated the very rule this queue exists behind — and did it
 * once per document, at review time, for every commercial-registration paper
 * that reached a moderator. `getBlob` authorises against the session and mints
 * nothing, which is what the comment here always claimed was happening.
 *
 * The write goes through the client so the rules can check
 * `decidedBy == request.auth.uid`: the verdict is signed by the moderator
 * making it, and `onVerificationRequestDecided` re-checks that signature before
 * it touches the contractor's badge. The badge itself is never written here.
 */
export function VerificationQueue({
  initial,
  me,
}: {
  initial: VerificationRow[];
  me: string;
}) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(phone: string, status: "verified" | "rejected") {
    setBusy(phone);
    setError(null);
    try {
      await updateDoc(doc(db, "verificationRequests", phone), {
        status,
        decidedBy: me,
        decidedAt: riyadhStamp(),
        note: (notes[phone] ?? "").slice(0, 500),
      });
      setRows((r) => r.filter((x) => x.contractorPhone !== phone));
    } catch {
      setError("تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف");
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return <p className="mt-10 text-center text-ink-faint">لا توجد طلبات توثيق معلّقة</p>;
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
          <li key={r.contractorPhone} className="card p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{r.contractorName}</p>
                <Link
                  href={`/contractor/${encodeURIComponent(r.contractorPhone)}`}
                  className="text-sm text-accent"
                  dir="ltr"
                >
                  {r.contractorPhone}
                </Link>
              </div>
              <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                {DOC_LABEL[r.document] ?? r.document}
              </span>
            </div>

            <p className="mt-2 text-sm tabular-nums text-ink-muted" dir="ltr">
              {r.documentNumber}
            </p>

            <DocumentLink path={r.documentPath} />

            <label className="mt-3 block">
              <span className="sr-only">ملاحظة القرار</span>
              <input
                value={notes[r.contractorPhone] ?? ""}
                onChange={(e) =>
                  setNotes((n) => ({ ...n, [r.contractorPhone]: e.target.value }))
                }
                maxLength={500}
                placeholder="سبب الرفض أو ملاحظة (اختياري)"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy === r.contractorPhone}
                onClick={() => decide(r.contractorPhone, "verified")}
                className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
              >
                توثيق
              </button>
              <button
                type="button"
                disabled={busy === r.contractorPhone}
                onClick={() => decide(r.contractorPhone, "rejected")}
                className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
              >
                رفض
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
