// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Filing a review of a contractor the visitor hired, once that job has ended — done or cancelled (the owner's item 13
 * of 9 Nov, 0389; it superseded decision AI, which opened the review at the hire). The empty list says the app's
 * «لا توجد تقييمات بعد» and nothing more: its invitation «كن أول من يقيّم بعد قبول عرضه على مشروعك» was the site's own
 * words, and said when the review opened.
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
 *
 * ## In a box that knows its job (a project's chat, R3)
 *
 * The app's chat opens its rating box on THIS project and asks nothing (chat_room_page.dart's `_rate`), and says what the send
 * came to once the box is closed (RatingBoxOutcome). So an opener may hand the form `projectId` — then nothing is read, no picker
 * is drawn and the form is there at once — and `onSent` / `onRefused`: filed, the opener takes it from here (the page is not read
 * again under it); refused by name («سبق أن قيّمت هذا المقاول على هذا المشروع», or the API's sentence), the opener is told, as the
 * room says it. A failure worth another try stays the form's own to say, with everything written kept for the next try. And
 * `onSending`: a send has started, with what settles once it is answered, whatever it came to (the app's RatingBoxOutcome's
 * `settled`): the room's card waits on it, as the app's `_rating` does, when the box is closed while the send is out.
 *
 * ## Filed by the opener's own door (the finished payment plan)
 *
 * The finished plan's card opens this same box (the owner, 23 Nov 2026: «projetc rating anywhere should be the same with the four
 * criteria»), and the app files the plan's rating by the plan's own door, F4 by the project (ApiPlanStore.rate), not through the
 * contractor's account. So an opener may hand `file` as well as `projectId`: the box then asks nothing and names no contractor, and
 * what it composes goes to `file`, which says what it came to. Nothing else in the box changes.
 *
 * ## Read again when shown
 *
 * On a contractor's page the form reads which jobs may be reviewed again each time the page is shown again (the app's profile
 * reads itself again when shown, the profile and the hire: 5fbe383d): a job ended, or reviewed from its chat, while the visitor
 * was away is drawn as it now is. The page is one cached render, so the read is the form's own, quietly: the job picked stays
 * picked while it is still open, a read that fails keeps what is drawn, and nothing is read while a send is out or after the
 * thanks. A form handed its job reads nothing.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { criteriaRows } from "@/components/ratings/criteriaRows";
import { SendFace, SentMark } from "@/components/ratings/SendFace";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { loadReviewFormEngine } from "./reviewForm/reviewFormChoice";
import { MAX_BODY, type ReviewFile, type ReviewProject, type ReviewSubject } from "./reviewForm/reviewFormEngine";
import {
  CONTRACTOR_CRITERIA,
  RATING_FINAL,
  REVIEW_COPY,
  hintAfter,
  pickCriterion,
  reviewRefusal,
  scoreLabel,
  type ReviewCriteria,
} from "@/lib/models/reviewCompose";

/** The app's catch-all for a review that did not land (review_widgets.dart's kRateSendFailed): here, an engine that did not
 *  load, or a send that broke on the way. */
export const NOT_FILED = "تعذر إضافة التقييم، حاول مرة أخرى";

/** A send the store refused by name, as an opener is told it (the app's RatingBoxOutcome): «already reviewed», or another refusal. */
export interface ReviewRefused {
  already: boolean;
  message: string;
}

export function ReviewFormLive({
  subject,
  subjectName,
  projectId,
  file,
  onSent,
  onRefused,
  onSending,
}: {
  /** Whom the review is of, for the build's engine. Not needed when the opener files by its own door (`file`). */
  subject?: ReviewSubject;
  subjectName: string;
  /** The job reviewed, when the opener knows it (a project's chat: its project): nothing is asked and no picker is drawn. */
  projectId?: string;
  /** The opener's own door, in place of the engine's F1 (the finished plan's F4); needs `projectId`. */
  file?: ReviewFile;
  /** Filed: the opener takes it from here (its box, its page read again); the form does not read the page again itself. */
  onSent?: () => void;
  /** Refused by name: the opener is told, to say it as the app's room does once the box is closed. */
  onRefused?: (refused: ReviewRefused) => void;
  /** A send has started: `settled` is done once it is answered, whatever it came to, and never fails (RatingBoxOutcome's). */
  onSending?: (settled: Promise<void>) => void;
}) {
  const router = useRouter();
  const given = projectId?.trim() ?? "";

  const [projects, setProjects] = useState<ReviewProject[] | null>(given ? [{ id: given, label: "" }] : null);
  const [projectDate, setProjectDate] = useState(given);
  // None chosen until the reviewer picks, as the app's sheet opens (`_overall = 0`).
  const [rate, setRate] = useState(0);
  const [criteria, setCriteria] = useState<ReviewCriteria>({});
  const [body, setBody] = useState("");
  const [sworn, setSworn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Why a tap sent nothing, said inside the box above the button, and gone once the star or the pledge is given (47b71445).
  const [hint, setHint] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Which read is the latest: an answer to an older one is dropped, and none lands after the form is gone.
  const [reads] = useState(() => ({ n: 0 }));

  // Which of the visitor's jobs with this contractor may be reviewed, by the build's engine. Nothing is drawn until it
  // answers, and nothing when it names none — nobody signed in, one's own profile, no hire, a read that failed.
  const key = subject === undefined ? "" : subject.from === "api" ? subject.account : subject.phone;
  function readOpen(again: boolean) {
    if (subject === undefined) return;
    const n = ++reads.n;
    loadReviewFormEngine()
      .then((engine) => engine.open(subject))
      .then(
        (open) => {
          if (n !== reads.n) return;
          setProjects(open);
          // The job picked stays picked while it is still open; else the first, as the first read picks.
          setProjectDate((was) => (open.some((p) => p.id === was) ? was : open[0]?.id ?? ""));
        },
        () => {
          // A read again that fails keeps what is drawn; the first one draws nothing.
          if (n === reads.n && !again) setProjects([]);
        },
      );
  }
  useEffect(() => {
    // The opener named the job: there is nothing to ask.
    if (given) return;
    readOpen(false);
    return () => {
      reads.n++;
    };
    // The subject is a fresh object each render; what it names is the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject?.from, key, given]);
  // Shown again: read again, quietly, unless the form was handed its job, a send is out, or the thanks are drawn.
  useReadsAgainWhenShown(() => {
    if (!given && !busy && !done) readOpen(true);
  });

  if (projects === null || projects.length === 0) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!projectDate || busy) return;
    const refused = reviewRefusal(rate, sworn, body, MAX_BODY);
    setHint(hintAfter({ kind: "send", refused }));
    if (refused) {
      setError(null);
      return;
    }
    // Everything written stays as it is until the send is done (the ratings audit, 16 Nov 2026: c681900d): a failure is said
    // here, above the button, with the stars and the words still in place for another try.
    setBusy(true);
    setError(null);
    let answered = () => {};
    const settled = new Promise<void>((resolve) => {
      answered = resolve;
    });
    if (onSending) onSending(settled);
    try {
      // The opener's own door when it handed one; else the build's engine, by the contractor's account.
      const filed = file
        ? await file(rate, body, criteria)
        : subject
          ? await (await loadReviewFormEngine()).file(subject, projectDate, rate, body, criteria)
          : { ok: false as const, message: NOT_FILED, again: true };
      if (!filed.ok) {
        setError(filed.message);
        // A refusal by name, for the opener to say once its box closes; a failure worth another try is the form's alone.
        if (onRefused && filed.again === false) onRefused({ already: filed.already === true, message: filed.message });
        return;
      }
      setDone(true);
      // Inside a box the opener reads its own page again (a chat reads its room); on its own the form reads the page it is on.
      if (onSent) onSent();
      else router.refresh();
    } catch {
      setError(NOT_FILED);
    } finally {
      setBusy(false);
      answered();
    }
  }

  if (done) {
    return (
      <p
        role="status"
        // The form gives way to its thanks behind a ✓, arriving as globals.css's entrance (stilled by its reduced-motion rule).
        style={{ animation: "enter-up var(--duration-slow) var(--ease-enter) both" }}
        className="flex items-center gap-3 rounded-2xl bg-accent-soft px-5 py-4 text-sm font-semibold text-accent"
      >
        <SentMark />
        {REVIEW_COPY.done}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="card mb-6 p-6">
      <h3 className="font-bold">قيّم {subjectName}</h3>
      <p className="mt-1 text-sm text-ink-faint">{REVIEW_COPY.lede}</p>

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
        {/* Star one at the start of the line, as the app's row lays them out right to left. */}
        <div className="mt-2 flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} من ٥`}
              aria-pressed={rate === n}
              onClick={() => {
                setRate(n);
                setHint(hintAfter({ kind: "stars" }));
              }}
              className={`size-10 rounded-full text-lg transition-colors duration-fast ${
                n <= rate ? "bg-accent text-white" : "bg-black/5 text-ink-faint"
              }`}
            >
              ★
            </button>
          ))}
          <span aria-live="polite" className="ms-2 text-sm font-bold text-accent">
            {scoreLabel(rate)}
          </span>
        </div>
      </fieldset>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-ink-muted">{REVIEW_COPY.criteria}</legend>
        {criteriaRows(CONTRACTOR_CRITERIA, criteria, (key, n) => setCriteria((now) => pickCriterion(now, key, n)))}
      </fieldset>

      <div className="mt-5">
        <label
          className="block text-sm font-medium text-ink-muted"
          htmlFor="review-body"
        >
          {REVIEW_COPY.bodyLabel}
        </label>
        <textarea
          id="review-body"
          rows={4}
          maxLength={MAX_BODY}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={REVIEW_COPY.bodyHint}
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
        />
        <p className="mt-1 text-xs text-ink-faint">
          {body.length} / {MAX_BODY}
        </p>
        {/* The note under the words (review_widgets.dart's kRateCustomerNote, in both project boxes since 23 Nov): a rating is published
            and final. */}
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">{RATING_FINAL}</p>
      </div>

      {/* The app's declaration: a review is published under the reviewer's name on a page the contractor sells work
          from, and the app's terms make the reviewer answerable for it. */}
      <label className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-ink-muted">
        <input
          type="checkbox"
          checked={sworn}
          onChange={(e) => {
            setSworn(e.target.checked);
            setHint(hintAfter({ kind: "pledge" }));
          }}
          className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
        />
        <span>{REVIEW_COPY.sworn}</span>
      </label>

      {(hint ?? error) && (
        <p role="alert" data-rating-box-hint={hint ? "" : undefined} className="rise-in mt-3 text-sm font-medium text-red-700">
          {hint ?? error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !projectDate}
        aria-busy={busy || undefined}
        className="btn btn-primary mt-5 min-w-40 px-6 transition-transform duration-fast active:scale-[0.98] disabled:opacity-50 aria-busy:opacity-90"
      >
        <SendFace sending={busy}>{REVIEW_COPY.send}</SendFace>
      </button>
    </form>
  );
}
