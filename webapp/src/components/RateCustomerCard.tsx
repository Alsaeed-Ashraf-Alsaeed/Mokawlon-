// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 *   the stars and the comment (the completion card's RatingForm, the contractor's hint). Sent through F4.
 * - Anything else — a live hire, a hire that is not theirs, 404, a read that failed — draws nothing.
 *
 * Sent: the card becomes the rated line, with no toast. F4's `already_reviewed` (another tab, or the app, sent one
 * first) says «سبق أن قيّمت هذا المشروع», and F5 is asked again so the card draws what is on record. Any other refusal
 * is the API's own sentence; a send that broke before any answer, the app's «تعذر إضافة التقييم، حاول مرة أخرى».
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { planSideShared, type PlanSide } from "@/components/PlanEntry";
import { RATED_CUSTOMER, RatingForm } from "@/components/me/PlanCompletionCard";
import type { ApiResult } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { rateOtherParty } from "@/lib/api/plans";
import { myCounterpartyReview, type MyCounterpartyReview } from "@/lib/api/reviews";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";

/** The app's words (C2): the card's title and its button, the sentence for each way a project ends, and the line for a
 *  send that broke before any answer (each_worker_page.dart's, the customer's card). */
export const RATE_CUSTOMER_TITLE = "قيّم العميل";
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

/** What a send came to: filed; already on record; or refused, in words for the reader. */
export type Sent = { ok: true } | { ok: false; already: boolean; message: string };

/** F4, and what its answer says to the reader. */
export async function sendRating(
  requestId: string,
  stars: number,
  body: string,
  rate: (project: string, rate: number, body?: string) => Promise<ApiResult<{ id: string }>> = rateOtherParty,
): Promise<Sent> {
  try {
    const r = await rate(requestId, stars, body);
    if (r.ok) return { ok: true };
    if (r.error.code === "already_reviewed") return { ok: false, already: true, message: RATE_CUSTOMER_ALREADY };
    return { ok: false, already: false, message: apiMessage(r.error) };
  } catch {
    return { ok: false, already: false, message: RATE_NOT_FILED };
  }
}

/** What the card becomes after a send: the thanks; already on record, the sentence and what F5 now says is on record;
 *  any other refusal, its sentence, with the ask kept so the reader can send again. */
export async function afterSend(
  requestId: string,
  sent: Sent,
  reask: (project: string) => Promise<ApiResult<MyCounterpartyReview>> = myCounterpartyReview,
): Promise<{ standing?: Standing; notice?: string; error?: string }> {
  if (sent.ok) return { standing: "rated" };
  if (!sent.already) return { error: sent.message };
  return { notice: sent.message, standing: standingFrom(await reask(requestId)) };
}

/** The card itself, for a standing already known. */
export function RateCustomerView({
  status,
  standing,
  open,
  busy,
  notice,
  error,
  onOpen,
  onRate,
}: {
  status: EndedStatus;
  standing: Standing;
  open: boolean;
  busy: boolean;
  notice: string | null;
  error: string | null;
  onOpen: () => void;
  onRate: (stars: number, body: string) => void;
}) {
  const said = notice ? <p role="status" className="text-sm font-semibold text-accent">{notice}</p> : null;
  if (standing === "rated") {
    return (
      <div className="card flex flex-col gap-1 bg-tint p-4">
        {said}
        <p role="status" className="text-sm leading-relaxed">{RATED_CUSTOMER}</p>
      </div>
    );
  }
  if (standing !== "owed") return said ? <div className="card bg-tint p-4">{said}</div> : null;
  return (
    <section className="card flex flex-col gap-2 bg-tint p-4" aria-label={RATE_CUSTOMER_TITLE}>
      <h2 className="font-bold">{RATE_CUSTOMER_TITLE}</h2>
      {said}
      <p className="text-sm leading-relaxed text-ink-muted">{rateCustomerLine(status)}</p>
      {open ? (
        <RatingForm role="contractor" busy={busy} onRate={onRate} />
      ) : (
        <button type="button" onClick={onOpen} className="btn btn-primary self-start px-5 py-2 text-sm">
          {RATE_CUSTOMER_OPEN}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

/** Asked once per sign-in in this tab: mounted only while the mark is held, so a sign-out takes its answer with it. */
function Asked({ requestId, status }: { requestId: string; status: EndedStatus }) {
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
  const onRate = (stars: number, body: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    void sendRating(requestId, stars, body)
      .then((sent) => afterSend(requestId, sent))
      .then((next) => {
        if (next.error !== undefined) setError(next.error);
        if (next.notice !== undefined) setNotice(next.notice);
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
      onOpen={() => setOpen(true)}
      onRate={onRate}
    />
  );
}

export function RateCustomerCard({ requestId, status }: { requestId: string; status: EndedStatus }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <Asked key={requestId} requestId={requestId} status={status} /> : null;
}
