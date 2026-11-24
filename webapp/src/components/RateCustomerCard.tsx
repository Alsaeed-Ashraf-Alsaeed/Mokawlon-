// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «قيّم العميل»: the hired contractor rates the customer from the project's own page, once the project is done or
 * cancelled (the owner, 9 Nov, items 13 and 14: both sides rate, however it ended). The app's C2 card, agreed with the
 * app's lane word for word: under the contractor's own approved quote, where the schedule's door sits (PlanEntry).
 *
 * The page is one cached page for every visitor, so who is looking is decided here after hydration, as PlanEntry
 * decides it, and with the same read: a guest is asked nothing and sees nothing; a signed-in visitor's browser asks
 * the customer's own read of the project (D10) and, when it is not theirs, their own quote on it (D12) — both shared with
 * the door and the page's other asks while in flight. Only a contractor whose quote is the approved one is asked F5 —
 * their own rating of the other party of their hire, and whether one may be written now. The customer is asked nothing
 * new. F5 names nobody: the review is the reader's own, and the door reads who it rates from the reader's own side.
 *
 * - Rated (F5's review is there): one line, «شكرًا، تم تسجيل تقييمك لهذا العميل.» — no stars, nothing read back.
 * - Owed (no review, and can_review): the title, the sentence for how the project ended, and «قيّم العميل», which opens
 *   the box: the stars, «تقييم تفصيلي (اختياري)» with the customer's four, the words, the note and the «أقر…» confirmation, the
 *   same shape as «قيّم هذا المقاول» (the owner, 22 Nov 2026, «14-fix it»; the app's 00a3833af). Sent through F4.
 * - Anything else — a live hire, a hire that is not theirs, 404, a read that failed — draws nothing.
 *
 * Sent: the card becomes the rated line, with no toast. F4's `already_reviewed` (another tab, or the app, sent one
 * first) says «سبق أن قيّمت هذا المشروع», and F5 is asked again so the card draws what is on record. Any other refusal
 * is the API's own sentence; a send that broke before any answer, the app's «تعذر إضافة التقييم، حاول مرة أخرى».
 */
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { planSideShared, type PlanSide } from "@/components/PlanEntry";
import { RATED_CUSTOMER } from "@/components/me/PlanCompletionCard";
import { STAR_PATH } from "@/components/Stars";
import { criteriaRows } from "@/components/ratings/criteriaRows";
import { RatingBoxHeader } from "@/components/ratings/RatingBoxHeader";
import { SendFace, SentMark } from "@/components/ratings/SendFace";
import { MAX_RATING_BODY } from "@/lib/models/projectPlan";
import {
  CUSTOMER_CRITERIA, RATE_CUSTOMER_PURPOSE, RATE_CUSTOMER_TITLE, RATING_FINAL, RATING_HINT_FOR_CONTRACTOR, REVIEW_COPY, hintAfter, pickCriterion,
  rateCustomerBoxTitle, reviewRefusal, scoreLabel, type ReviewCriteria,
} from "@/lib/models/reviewCompose";
import type { ApiResult } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { fileCustomerReview, myCounterpartyReview, type MyCounterpartyReview } from "@/lib/api/reviews";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";

/** The app's words (C2): the card's title and its button, the sentence for each way a project ends, and the line for a
 *  send that broke before any answer (each_worker_page.dart's, the customer's card). */
export { RATE_CUSTOMER_TITLE };
export const RATE_CUSTOMER_OPEN = "قيّم العميل";
export const RATE_CUSTOMER_DONE = "تم إنجاز المشروع. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.";
export const RATE_CUSTOMER_CANCELLED = "أُلغي المشروع. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.";
export const RATE_NOT_FILED = "تعذر إضافة التقييم، حاول مرة أخرى";
/** F4's `already_reviewed` here: the app's toast, the same sentence as its table's for the code. */
export const RATE_CUSTOMER_ALREADY = "سبق أن قيّمت هذا المشروع";

/** How the project ended, as D2's status shows it: done, or closed — a hired project cancelled is closed too. D2 also gives
 *  the hired contractor the cancel time (cancelledAt, 0390), which this card does not read: the site is paused. */
export type EndedStatus = "completed" | "closed";

/** What the card draws: the thanks, the ask, or nothing. */
export type Standing = "rated" | "owed" | null;

export function rateCustomerLine(status: EndedStatus): string {
  return status === "completed" ? RATE_CUSTOMER_DONE : RATE_CUSTOMER_CANCELLED;
}

/** F5's answer as the card reads it: a review on record is the thanks; none, and may be written now, the ask; anything
 *  else — none and may not, or no answer — nothing. */
export function standingFrom(r: ApiResult<MyCounterpartyReview>): Standing {
  if (!r.ok) return null;
  if (r.data.review !== null && r.data.review !== undefined) return "rated";
  return r.data.canReview === true ? "owed" : null;
}

/** The reader's standing on this project: F5 only for the contractor whose quote is the approved one (PlanEntry's
 *  planSideOf), and nothing asked for anybody else. */
export async function customerStanding(
  requestId: string,
  side: (requestId: string) => Promise<PlanSide | null> = planSideShared,
  mine: (project: string) => Promise<ApiResult<MyCounterpartyReview>> = myCounterpartyReview,
): Promise<Standing> {
  const found = await side(requestId);
  if (found?.side !== "contractor") return null;
  return standingFrom(await mine(requestId));
}

/** What a send came to: filed; already on record; or refused, in words for the reader — `again` when another try may land
 *  (review_widgets.dart's RatingBoxOutcome: a failure worth another try is the box's to say, a refusal by name closes it). */
export type Sent = { ok: true } | { ok: false; already: boolean; again: boolean; message: string };

/** The app's sendMayBeTriedAgain (api_client.dart): no answer at all, the server's own fault, or a send too soon. */
export function mayTryAgain(r: { status: number; error: { code: string } }): boolean {
  return r.status === 0 || r.error.code === "network" || r.status >= 500 || r.error.code === "rate_limited";
}

/** F4 as the box sends it: the stars, the words and the customer's scores by name (reviews.ts's fileCustomerReview). */
export type RateCustomer = (
  project: string, rate: number, body?: string, criteria?: ReviewCriteria,
) => Promise<ApiResult<{ id: string }>>;

const rateCustomer: RateCustomer = (project, rate, body, criteria) => fileCustomerReview(project, { rate, body, criteria });

/** F4, and what its answer says to the reader. */
export async function sendRating(
  requestId: string,
  stars: number,
  body: string,
  rate: RateCustomer = rateCustomer,
  criteria: ReviewCriteria = {},
): Promise<Sent> {
  try {
    const r = await rate(requestId, stars, body, criteria);
    if (r.ok) return { ok: true };
    if (r.error.code === "already_reviewed") return { ok: false, already: true, again: false, message: RATE_CUSTOMER_ALREADY };
    return { ok: false, already: false, again: mayTryAgain(r), message: apiMessage(r.error) };
  } catch {
    return { ok: false, already: false, again: true, message: RATE_NOT_FILED };
  }
}

/** What the card becomes after a send (applications_section.dart's _openPartyReview): the thanks; a failure worth another
 *  try, said inside the box, which stays open with the stars and the words; a refusal by name, the box closed and its sentence
 *  said on the card; already on record, the box closed, the sentence, and what F5 now says is on record. */
export async function afterSend(
  requestId: string,
  sent: Sent,
  reask: (project: string) => Promise<ApiResult<MyCounterpartyReview>> = myCounterpartyReview,
): Promise<{ standing?: Standing; notice?: string; error?: string; closed?: true }> {
  if (sent.ok) return { standing: "rated" };
  if (sent.again) return { error: sent.message };
  if (!sent.already) return { notice: sent.message, closed: true };
  return { notice: sent.message, closed: true, standing: standingFrom(await reask(requestId)) };
}

/** The card itself, for a standing already known. */
export function RateCustomerView({
  status,
  standing,
  open,
  busy,
  notice,
  error,
  customerName = "",
  projectSummary = "",
  onOpen,
  onRate,
}: {
  status: EndedStatus;
  standing: Standing;
  open: boolean;
  busy: boolean;
  notice: string | null;
  error: string | null;
  /** The project's poster's first name, as the project this page holds it (the app's `askedService.posterFirstName`): «قيّم <name>». */
  customerName?: string;
  /** The project's one-line label (`projectLabelOf`), for the chip. Neither is read for: the page holds both. */
  projectSummary?: string;
  onOpen: () => void;
  onRate: (stars: number, body: string, criteria: ReviewCriteria) => void;
}) {
  const said = notice ? <p role="status" className="text-sm font-semibold text-accent">{notice}</p> : null;
  if (standing === "rated") {
    return (
      <div className="card flex flex-col gap-1 bg-tint p-4" style={{ animation: "enter-up var(--duration-slow) var(--ease-enter) both" }}>
        {said}
        <p role="status" className="flex items-center gap-3 text-sm leading-relaxed">
          <SentMark />
          {RATED_CUSTOMER}
        </p>
      </div>
    );
  }
  if (standing !== "owed") return said ? <div className="card bg-tint p-4">{said}</div> : null;
  return (
    <section className="card flex flex-col gap-2 bg-tint p-4" aria-label={RATE_CUSTOMER_TITLE}>
      {open ? (
        // Opened, the card is the app's box: its head names the customer and the project (`RatingBoxHeader`), and says what the rating is for.
        <RatingBoxHeader title={rateCustomerBoxTitle(customerName)} purpose={RATE_CUSTOMER_PURPOSE} projectSummary={projectSummary} />
      ) : (
        <h2 className="font-bold">{RATE_CUSTOMER_TITLE}</h2>
      )}
      {said}
      {!open && <p className="text-sm leading-relaxed text-ink-muted">{rateCustomerLine(status)}</p>}
      {open ? (
        <CustomerRatingBox busy={busy} error={error} onRate={onRate} />
      ) : (
        <button type="button" onClick={onOpen} className="btn btn-primary self-start px-5 py-2 text-sm">
          {RATE_CUSTOMER_OPEN}
        </button>
      )}
    </section>
  );
}

/**
 * «قيّم العميل»'s box (review_widgets.dart's CustomerReviewSheet, sent from the box: SendsFromBox), the same shape as «قيّم هذا
 * المقاول» (00a3833af): the stars, «تقييم تفصيلي (اختياري)» with the customer's four, each optional, «اكتب تجربتك (اختياري)», the note
 * and the «أقر…» confirmation. A tap on «أرسل التقييم» with no star, or with no confirmation, sends nothing and says which, above the
 * button; the button is not grey (the app's is not). While the send is out the button is off and says «جارٍ الإرسال…», so a second
 * tap sends nothing; everything written stays until the send is done, and a failure is said here, above the button, where the reader
 * is looking. The box is mounted for as long as it is open, so what it holds survives every failed try.
 */
export function CustomerRatingBox({
  busy, error, onRate,
}: {
  busy: boolean;
  error: string | null;
  onRate: (stars: number, body: string, criteria: ReviewCriteria) => void;
}) {
  const [stars, setStars] = useState(0);
  const [criteria, setCriteria] = useState<ReviewCriteria>({});
  const [body, setBody] = useState("");
  const [sworn, setSworn] = useState(false);
  // Why a tap sent nothing, said inside the box above the button, and gone once the star or the confirmation is given.
  const [hint, setHint] = useState<string | null>(null);
  const id = useId();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const refused = reviewRefusal(stars, sworn, body, MAX_RATING_BODY);
        setHint(hintAfter({ kind: "send", refused }));
        if (refused) return;
        onRate(stars, body.trim(), criteria);
      }}
    >
      <div className="flex justify-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            title={`${star}`}
            aria-label={`${star}`}
            aria-pressed={stars === star}
            disabled={busy}
            onClick={() => {
              setStars(star);
              setHint(hintAfter({ kind: "stars" }));
            }}
            className="grid size-11 place-items-center rounded-full text-accent transition-[transform,scale,background-color] duration-fast hover:scale-110 hover:bg-surface active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <svg width={28} height={28} viewBox="0 0 24 24" fill={star <= stars ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path d={STAR_PATH} strokeLinejoin="round" />
            </svg>
          </button>
        ))}
      </div>
      {stars > 0 && <p className="text-center text-sm font-bold text-accent">{scoreLabel(stars)}</p>}
      <fieldset>
        <legend className="text-sm font-semibold text-ink-muted">{REVIEW_COPY.criteria}</legend>
        {criteriaRows(CUSTOMER_CRITERIA, criteria, (key, n) => setCriteria((now) => pickCriterion(now, key, n)))}
      </fieldset>
      <label htmlFor={`${id}-body`} className="text-sm font-semibold text-ink-muted">{REVIEW_COPY.bodyLabel}</label>
      <textarea
        id={`${id}-body`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={MAX_RATING_BODY}
        readOnly={busy}
        placeholder={RATING_HINT_FOR_CONTRACTOR}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent read-only:opacity-70"
      />
      <span className="text-xs text-ink-faint">{body.length} / {MAX_RATING_BODY}</span>
      <p className="text-xs text-ink-muted">{RATING_FINAL}</p>
      {/* The app's confirmation (kReviewPledge): a rating is published under the rater's name on a page somebody works from. */}
      <label className="flex items-start gap-2 text-sm leading-relaxed text-ink-muted">
        <input
          type="checkbox"
          checked={sworn}
          disabled={busy}
          onChange={(e) => {
            setSworn(e.target.checked);
            setHint(hintAfter({ kind: "pledge" }));
          }}
          className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
        />
        <span>{REVIEW_COPY.sworn}</span>
      </label>
      {(hint ?? error) && (
        <p
          role="alert"
          data-rating-box-hint={hint ? "" : undefined}
          className="text-sm font-semibold text-red-600"
          style={{ animation: "enter-up var(--duration-medium) var(--ease-enter) both" }}
        >
          {hint ?? error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        aria-busy={busy || undefined}
        className="btn btn-primary self-start px-5 py-2 text-sm transition-transform duration-fast active:scale-[0.98] disabled:opacity-60"
      >
        <SendFace sending={busy}>{REVIEW_COPY.send}</SendFace>
      </button>
    </form>
  );
}

/** Asked once per sign-in in this tab: mounted only while the mark is held, so a sign-out takes its answer with it. */
function Asked({ requestId, status, customerName, projectSummary }: { requestId: string; status: EndedStatus; customerName: string; projectSummary: string }) {
  const [standing, setStanding] = useState<Standing>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void customerStanding(requestId).then((s) => {
      if (live) setStanding(s);
    }, () => {});
    return () => {
      live = false;
    };
  }, [requestId]);
  const onRate = (stars: number, body: string, criteria: ReviewCriteria) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    void sendRating(requestId, stars, body, undefined, criteria)
      .then((sent) => afterSend(requestId, sent))
      .then((next) => {
        if (next.error !== undefined) setError(next.error);
        if (next.notice !== undefined) setNotice(next.notice);
        if (next.closed) setOpen(false);
        if ("standing" in next) setStanding(next.standing ?? null);
      })
      .catch(() => setError(RATE_NOT_FILED))
      .finally(() => setBusy(false));
  };
  return (
    <RateCustomerView
      status={status}
      standing={standing}
      open={open}
      busy={busy}
      notice={notice}
      error={error}
      customerName={customerName}
      projectSummary={projectSummary}
      onOpen={() => {
        setNotice(null);
        setOpen(true);
      }}
      onRate={onRate}
    />
  );
}

/** `customerName` and `projectSummary` are what the page already holds of the project (D2's poster's first name, and its details on one
 *  line): the box names them, and nothing is read for them. */
export function RateCustomerCard({ requestId, status, customerName = "", projectSummary = "" }: {
  requestId: string;
  status: EndedStatus;
  customerName?: string;
  projectSummary?: string;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <Asked key={requestId} requestId={requestId} status={status} customerName={customerName} projectSummary={projectSummary} /> : null;
}
