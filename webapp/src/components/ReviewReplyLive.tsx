// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The reviewed contractor's one public answer.
 *
 * A right of reply, not a comment section — `firestore.rules` allows exactly one
 * update, touching only `reply` and `replyDate`, and refuses it once `reply` is
 * already on the document. So this is not editable into a thread, and the layout
 * does not pretend otherwise.
 *
 * It writes into the contractor's OWN subtree (`users/{me}/reviews/{id}`), which
 * is why replying survives an owner-only ruleset while filing a review does not.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";

/** `firestore.rules`: `reply.size() > 0 && reply.size() <= 300`. */
const MAX_REPLY = 300;

export function ReviewReplyLive({
  subjectPhone,
  reviewId,
}: {
  subjectPhone: string;
  reviewId: string;
}) {
  const router = useRouter();
  const { phone, loading } = useSession();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the reviewed party, and only their own subtree.
  if (loading || !phone || phone !== subjectPhone) return null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const reply = text.trim();
    if (!reply || busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, "users", subjectPhone, "reviews", reviewId), {
        reply: reply.slice(0, MAX_REPLY),
        replyDate: new Date().toISOString().replace("T", " ").replace("Z", ""),
      });
      router.refresh();
    } catch {
      setError("تعذر نشر الرد. الرد مسموح مرة واحدة فقط.");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-sm font-semibold text-accent underline underline-offset-4"
      >
        الرد على هذا التقييم
      </button>
    );
  }

  return (
    <form onSubmit={send} className="mt-3">
      <label className="sr-only" htmlFor={`reply-${reviewId}`}>
        ردك
      </label>
      <textarea
        id={`reply-${reviewId}`}
        rows={3}
        autoFocus
        maxLength={MAX_REPLY}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="ردك يظهر للجميع تحت التقييم، ومرة واحدة فقط."
        className="w-full resize-y rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || text.trim().length === 0}
          className="btn btn-primary px-5 py-2 text-sm disabled:opacity-50"
        >
          {busy ? "…" : "نشر الرد"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-ink-faint"
        >
          إلغاء
        </button>
        <span className="text-xs text-ink-faint">
          {text.length} / {MAX_REPLY}
        </span>
      </div>
    </form>
  );
}
