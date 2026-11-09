// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * "إبلاغ" and "حظر" — the two App Store Guideline 1.2 controls, on the site.
 *
 * The app has had both since it shipped. The site had neither: it served the
 * same user-generated content to the open web, and `/me/blocked` could only
 * *un*block, which made it half a feature pointing at an app-only other half.
 *
 * ## Where a report goes, and why
 *
 * Into the top-level `reports` collection, never under either party. Filing
 * under the reporter would let the reported user delete the evidence along with
 * their account; filing under the reported user would mean needing write access
 * to a stranger's subtree in order to report them — which is exactly the
 * permission an abuser wants. `reporterPhone` must equal the session uid or the
 * create rule refuses it, so a report cannot be filed in somebody else's name
 * into a queue the framed party can neither read nor delete.
 *
 * ## A block is a mirror, not the truth
 *
 * `users/{me}/blocked/{them}` is the copy that survives a reinstall or a device
 * change. On the phone the authoritative list for filtering is the local one,
 * because a feed has to be filterable synchronously while scrolling and a block
 * has to keep working offline. The site has no such local list yet, so blocking
 * here records the intent and the app enforces it — said plainly in the
 * confirmation rather than left to be discovered.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import {
  MAX_REPORT_CONTENT_ID,
  MAX_REPORT_DETAILS,
  MAX_REPORT_SUMMARY,
  REPORT_REASONS,
  type ReportReason,
  type ReportedContentKind,
} from "@/lib/models/report";

export function ModerationMenuLive({
  reportedPhone,
  kind,
  contentId = "",
  contentSummary = "",
  /** Blocking is offered on a person, not on a single listing. */
  canBlock = true,
}: {
  reportedPhone: string;
  kind: ReportedContentKind;
  contentId?: string;
  contentSummary?: string;
  canBlock?: boolean;
}) {
  const router = useRouter();
  const { phone, loading } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("offensive");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [blocked, setBlocked] = useState(false);

  // Reporting or blocking yourself is not a thing.
  if (loading || !phone || phone === reportedPhone) return null;

  async function fileReport(e: React.FormEvent) {
    e.preventDefault();
    if (!phone || busy) return;
    setBusy(true);
    setError(null);
    try {
      await addDoc(collection(db, "reports"), {
        reporterPhone: phone,
        reportedPhone,
        kind,
        reason,
        details: details.trim().slice(0, MAX_REPORT_DETAILS),
        contentId: contentId.slice(0, MAX_REPORT_CONTENT_ID),
        contentSummary: contentSummary.slice(0, MAX_REPORT_SUMMARY),
        createdAt: new Date().toISOString(),
        status: "pending",
      });
      setSent(true);
      setOpen(false);
    } catch {
      // Thrown, never swallowed: a report that silently vanishes is worse than
      // no report button, because the user believes it was sent.
      setError("تعذر إرسال البلاغ. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock() {
    if (!phone || busy) return;
    if (
      !blocked &&
      !window.confirm(
        `سيتم حظر هذا الحساب. لن تصلك رسائله، ولن يظهر لك محتواه في التطبيق. متابعة؟`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ref = doc(db, "users", phone, "blocked", reportedPhone);
      if (blocked) {
        await deleteDoc(ref);
        setBlocked(false);
      } else {
        await setDoc(ref, {
          phone: reportedPhone,
          createdAt: new Date().toISOString(),
        });
        setBlocked(true);
      }
      router.refresh();
    } catch {
      setError("تعذر تحديث قائمة الحظر");
    } finally {
      setBusy(false);
    }
  }

  const link =
    "text-xs text-ink-faint underline underline-offset-4 hover:text-ink-muted disabled:opacity-50";

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4">
        {sent ? (
          <span role="status" className="text-xs text-ink-muted">
            تم إرسال البلاغ للمراجعة. شكراً لك.
          </span>
        ) : (
          <button type="button" className={link} onClick={() => setOpen(!open)}>
            إبلاغ عن هذا المحتوى
          </button>
        )}

        {canBlock && (
          <button
            type="button"
            disabled={busy}
            className={link}
            onClick={toggleBlock}
          >
            {blocked ? "إلغاء الحظر" : "حظر هذا الحساب"}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {blocked && (
        <p className="text-xs text-ink-faint">
          حُظر. الحظر يسري في تطبيق مقاولون على جوالك؛ هذه الصفحة تسجّله فقط.
        </p>
      )}

      {open && !sent && (
        <form onSubmit={fileReport} className="card mt-1 p-5">
          <fieldset>
            <legend className="text-sm font-semibold">سبب البلاغ</legend>
            <div className="mt-3 flex flex-col gap-2">
              {REPORT_REASONS.map((r) => (
                <label key={r.value} className="flex items-center gap-2.5 text-sm">
                  <input
                    type="radio"
                    name="report-reason"
                    value={r.value}
                    checked={reason === r.value}
                    onChange={() => setReason(r.value)}
                    className="size-4 accent-[var(--accent)]"
                  />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="mt-4 block text-sm font-medium text-ink-muted">
            تفاصيل (اختياري)
            <textarea
              rows={3}
              maxLength={MAX_REPORT_DETAILS}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="mt-1.5 w-full resize-y rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
            />
          </label>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-primary px-5 py-2 text-sm disabled:opacity-50"
            >
              {busy ? "…" : "إرسال البلاغ"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-sm text-ink-faint"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
