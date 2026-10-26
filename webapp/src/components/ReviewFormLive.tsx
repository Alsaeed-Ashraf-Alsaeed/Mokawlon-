// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Filing a review — the write behind "كن أول من يقيّم بعد قبول عرضه على مشروعك" (from the hire,
 * finished or not: the owner's decision AI; until H6-2's fix the line said «بعد إتمام مشروع»).
 *
 * The site rendered reviews and printed that invitation under an empty list,
 * while offering no way to accept it. This is the missing half.
 *
 * ## Why the eligibility check is here and not on the server
 *
 * `/contractor/[address]` reads no cookies, so what it renders is the same for
 * every visitor and can be cached for all of them. Reading the session on the
 * server to decide whether to draw this form would make every render
 * per-visitor for good — the exact regression `lib/data/cached.ts` documents,
 * where `/contractors` measured 1.46s and 15 Firestore reads per request
 * against 4.6ms cached. So the gate runs in the browser, for a signed-in viewer
 * only: on Firebase one document read plus one per project, on the new backend
 * one request (B7). (As built the page is not cached yet: Next 16 builds a
 * dynamic segment with no `generateStaticParams` as ƒ whatever its
 * `revalidate`, so every view renders — measured in the W-6a review.)
 *
 * ## The build's engine
 *
 * Which jobs may be reviewed, and filing one, are the build's engine's
 * (`./reviewForm`, W-6a; import() alone): Firebase's makes the form's old reads
 * and write, by phone, where the review's id is the dedupe; the new backend's
 * asks B7 and files through F1, by the contractor's account, where the database
 * holds the entitlement. The form keeps its fields, its caps and its sentences.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadReviewFormEngine } from "./reviewForm/reviewFormChoice";
import { MAX_BODY, type ReviewProject, type ReviewSubject } from "./reviewForm/reviewFormEngine";

/** The app's catch-all for a review that did not land (each_worker_page.dart): here, an engine that did not load. */
const NOT_FILED = "تعذر إضافة التقييم، حاول مرة أخرى";

export function ReviewFormLive({
  subject,
  subjectName,
}: {
  subject: ReviewSubject;
  subjectName: string;
}) {
  const router = useRouter();

  const [projects, setProjects] = useState<ReviewProject[] | null>(null);
  const [projectDate, setProjectDate] = useState("");
  const [rate, setRate] = useState(5);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Which of the visitor's jobs with this contractor may be reviewed, by the build's engine. Nothing is drawn until it
  // answers, and nothing when it names none — nobody signed in, one's own profile, no hire, a read that failed.
  const key = subject.from === "api" ? subject.account : subject.phone;
  useEffect(() => {
    let live = true;
    loadReviewFormEngine()
      .then((engine) => engine.open(subject))
      .catch(() => [])
      .then((open) => {
        if (!live) return;
        setProjects(open);
        setProjectDate(open[0]?.id ?? "");
      });
    return () => {
      live = false;
    };
    // The subject is a fresh object each render; what it names is the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.from, key]);

  if (projects === null || projects.length === 0) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!projectDate || busy) return;
    setBusy(true);
    setError(null);
    try {
      const engine = await loadReviewFormEngine();
      const filed = await engine.file(subject, projectDate, rate, body);
      if (!filed.ok) {
        setError(filed.message);
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setError(NOT_FILED);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p
        role="status"
        className="rounded-2xl bg-accent-soft px-5 py-4 text-sm text-accent"
      >
        شكراً لك — نُشر تقييمك. لا يمكن حذفه أو تعديله بعد النشر.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="card mb-6 p-6">
      <h3 className="font-bold">قيّم {subjectName}</h3>
      <p className="mt-1 text-sm text-ink-faint">
        عملتما معاً، فيمكنك التقييم. مرة واحدة لكل مشروع، ولا يمكن حذفه بعد
        نشره.
      </p>

      {projects.length > 1 && (
        <div className="mt-4">
          <label
            className="block text-sm font-medium text-ink-muted"
            htmlFor="review-project"
          >
            المشروع
          </label>
          <select
            id="review-project"
            value={projectDate}
            onChange={(e) => setProjectDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink-muted">التقييم</legend>
        <div className="mt-2 flex flex-row-reverse justify-end gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} من ٥`}
              aria-pressed={rate === n}
              onClick={() => setRate(n)}
              className={`size-10 rounded-full text-lg transition-colors duration-fast ${
                n <= rate ? "bg-accent text-white" : "bg-black/5 text-ink-faint"
              }`}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-4">
        <label
          className="block text-sm font-medium text-ink-muted"
          htmlFor="review-body"
        >
          ما الذي يجب أن يعرفه غيرك؟ (اختياري)
        </label>
        <textarea
          id="review-body"
          rows={4}
          maxLength={MAX_BODY}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="جودة التنفيذ، الالتزام بالموعد، التعامل…"
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
        />
        <p className="mt-1 text-xs text-ink-faint">
          {body.length} / {MAX_BODY}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !projectDate}
        className="btn btn-primary mt-5 px-6 disabled:opacity-50"
      >
        {busy ? "…" : "انشر التقييم"}
      </button>
    </form>
  );
}
