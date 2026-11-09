// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The reviewed contractor's one public answer.
 *
 * A right of reply, not a comment section: one answer, never edited into a
 * thread, and the layout does not pretend otherwise. Whether the visitor is the
 * reviewed contractor, and the answer itself, are the build's engine's
 * (`./reviewReply`, W-6b; import() alone): Firebase's checks the session against
 * the contractor's phone, writes into their own subtree and tells the reviewer;
 * the new backend's checks the signed-in account (B1) against the page's and
 * sends F3, which tells the reviewer itself.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadReplyEngine } from "./reviewReply/replyChoice";
import { MAX_REPLY, type ReplySubject, type ReplyTarget } from "./reviewReply/replyEngine";
import { ContractorReply } from "./ContractorReply";

/** The app's sentence for a reply that did not land: here, an engine that did not load. */
const NOT_SENT = "تعذر نشر الرد، حاول مرة أخرى";

export function ReviewReplyLive({
  subject,
  review,
}: {
  subject: ReplySubject;
  review: ReplyTarget;
}) {
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The answer once it landed, drawn here in place: see `ContractorReply`.
  const [posted, setPosted] = useState<string | null>(null);

  // Only the reviewed party: nothing is drawn until the engine says the visitor is them.
  const key = subject.from === "api" ? subject.account : subject.phone;
  useEffect(() => {
    let live = true;
    loadReplyEngine()
      .then((engine) => engine.mayReply(subject))
      .catch(() => false)
      .then((may) => {
        if (live) setAllowed(may);
      });
    return () => {
      live = false;
    };
    // The subject is a fresh object each render; what it names is the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.from, key]);

  if (!allowed) return null;
  if (posted !== null) return <ContractorReply text={posted} />;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const engine = await loadReplyEngine();
      const sent = await engine.reply(subject, review, text);
      if (!sent.ok) {
        setError(sent.message);
        setBusy(false);
        return;
      }
      // As the engines store it: trimmed, and cut to MAX_REPLY by character.
      setPosted(Array.from(text.trim()).slice(0, MAX_REPLY).join(""));
      setBusy(false);
      router.refresh();
    } catch {
      setError(NOT_SENT);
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
      <label className="sr-only" htmlFor={`reply-${review.id}`}>
        ردك
      </label>
      <textarea
        id={`reply-${review.id}`}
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
