// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import type { ComplaintRow } from "@/lib/data/moderation";
import { riyadhStamp } from "@/lib/models/askedService";
import {
  COMPLAINT_ACTIONS,
  COMPLAINT_ACTION_LABEL,
  COMPLAINT_CATEGORY_SHORT,
  COMPLAINT_STATUS_LABEL,
  asComplaintAction,
  asComplaintCategory,
  asComplaintStatus,
  type ComplaintAction,
  type ComplaintStatus,
} from "@/lib/models/complaint";

/**
 * Working the complaints register.
 *
 * The write goes through the **client** SDK, like `ReportQueue` and for the
 * same reason: `firestore.rules` requires `resolvedBy == request.auth.uid` and
 * confines the change to five keys, so the database itself attests who
 * decided. The Admin SDK would sign the decision with whatever we passed it and
 * check nothing — which, in the one record a regulator may ask us to produce,
 * is the difference between an audit trail and a spreadsheet.
 *
 * Those five keys are all a moderator may touch. The timeline stage, the
 * processing duration, the SLA clock, whether the commitment was met, and the
 * message to the complainant are all written afterwards by
 * `onComplaintDecided`, from the server. A moderator decides; the server
 * records what the decision meant and when.
 *
 * **An action is required, not optional.** المادة الثامنة/٨ obliges the
 * register to carry "الإجراءات التي تمت بشأنها", and a status label is not an
 * action — "resolved" does not say whether the advertisement was corrected,
 * removed, or found compliant. Picking one from the fixed vocabulary is what
 * makes the register countable, and it is enforced below rather than in the
 * rules because it is a policy about how we work, not a safety property of the
 * database.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads a register stamp as Riyadh wall-clock, which is how it was written. */
function parse(stamp: string): Date | null {
  const s = stamp.trim();
  if (!s) return null;
  const d = new Date(`${s.replace(" ", "T")}+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * How long this case has been open, excluding time it spent waiting on the
 * complainant — the same arithmetic `processingOf` does on the server, so the
 * queue and the complainant are reading one number.
 */
function openMs(c: ComplaintRow, now: number): number | null {
  const started = parse(c.createdAt);
  if (!started) return null;
  let paused = c.slaPausedMs || 0;
  const since = parse(c.slaPausedSince);
  if (since) paused += now - since.getTime();
  return Math.max(0, now - started.getTime() - paused);
}

/** The closed half of the register — mirrors `CLOSED_COMPLAINT_STATUSES`. */
const CLOSED = ["resolved", "rejected", "withdrawn"];

export function ComplaintQueue({
  initial,
  view = "open",
}: {
  initial: ComplaintRow[];
  /** Which half is being read. Decides the empty state and whether a row
   *  offers controls or shows its record. */
  view?: "open" | "closed" | "all";
}) {
  /**
   * Who the **browser** is signed in as.
   *
   * Not the same thing as `me`, and the difference is the whole reason this
   * hook is here. `me` comes from the HTTP-only session cookie, read on the
   * server; this write is authorised by the client SDK's own Firebase Auth
   * session, held in IndexedDB. `firestore.rules` requires
   * `resolvedBy == request.auth.uid`, so it is the *client* identity that has
   * to sign the decision.
   *
   * The two are normally the same and can diverge: the cookie lasts fourteen
   * days and the browser session can be cleared, blocked in a private window,
   * or restored for a different account. When they diverged, every decision
   * was refused by the rules and surfaced as "تعذر حفظ القرار" with nothing
   * to act on — the moderator could see the queue, because that read is
   * server-side, and could change nothing in it.
   */
  const { phone: signedInAs, loading: sessionLoading } = useSession();

  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  /**
   * The refusal, and which case it belongs to.
   *
   * Held per case rather than as one string for the whole queue, because a
   * message rendered above the list is a message nobody reads: the buttons sit
   * at the foot of a tall card, and on a queue of any length the explanation
   * appears off-screen. A moderator then sees a button that does nothing —
   * which is exactly how the first real closure on this platform was reported
   * as broken, when the form was simply refusing an empty action.
   */
  const [error, setError] = useState<{ caseNumber: string; message: string } | null>(
    null,
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actions, setActions] = useState<Record<string, ComplaintAction>>({});

  // One clock for the whole render, read once on mount. `Date.now()` in a
  // render body is impure — two rows in the same list could disagree about
  // what "now" is — and a triage queue measured in days has no use for a
  // ticking counter anyway.
  const [now] = useState(() => Date.now());

  async function decide(c: ComplaintRow, status: ComplaintStatus) {
    const caseNumber = c.caseNumber;

    // Signed with the client identity, so `resolvedBy == request.auth.uid`
    // holds by construction rather than by coincidence.
    if (!signedInAs) {
      setError({
        caseNumber,
        message:
          "هذا المتصفح غير مسجل الدخول. سجّل الخروج ثم الدخول مرة أخرى بحساب المشرف حتى تتمكن من حفظ القرار.",
      });
      return;
    }
    const note = (notes[caseNumber] ?? "").trim().slice(0, 1000);
    const action = actions[caseNumber] ?? "none";

    // The published procedure forbids closing without a recorded reason:
    // "لا تُغلق أي شكوى دون تسجيل سبب الإغلاق والإجراء المتخذ في السجل".
    if ((status === "resolved" || status === "rejected") && !note) {
      setError({
        caseNumber,
        message:
          "اكتب سبب الإغلاق في خانة «ما يُسجَّل في السجل» أعلاه — لا تُغلق شكوى دون تسجيل النتيجة.",
      });
      return;
    }
    if (status !== "received" && action === "none") {
      setError({
        caseNumber,
        message:
          "اختر «الإجراء المتخذ» من القائمة أعلاه أولاً. اللائحة تلزم السجل بتسجيل الإجراء الذي تم بشأن الشكوى، والحالة وحدها ليست إجراءً.",
      });
      return;
    }
    if (status === "awaitingComplainant" && !note) {
      setError({
        caseNumber,
        message: "اكتب ما تطلبه من مقدم الشكوى في الخانة أعلاه — يصله النص كما هو.",
      });
      return;
    }

    setBusy(caseNumber);
    setError(null);
    try {
      await updateDoc(doc(db, "complaints", caseNumber), {
        status,
        lastAction: action,
        resolvedBy: signedInAs,
        resolvedAt: riyadhStamp(),
        resolutionNote: note,
      });
      // `inReview` and `awaitingComplainant` keep the case in the queue — both
      // are open work. Closing takes it out.
      setRows((r) =>
        status === "resolved" || status === "rejected"
          ? r.filter((x) => x.caseNumber !== caseNumber)
          : r.map((x) =>
              x.caseNumber === caseNumber
                ? { ...x, status, lastAction: action, resolutionNote: note }
                : x,
            ),
      );
    } catch {
      setError({
        caseNumber,
        message: "تعذر حفظ القرار. تأكد من اتصالك ثم حاول مرة أخرى.",
      });
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="mt-10 text-center text-ink-faint">
        {view === "closed"
          ? "لم تُغلق أي شكوى بعد"
          : view === "all"
            ? "لا توجد شكاوى في السجل"
            : "لا توجد شكاوى مفتوحة"}
      </p>
    );
  }

  return (
    <>
      {/* Said before anything is attempted, not after it fails. A moderator
          who can read the queue but whose browser session is gone would
          otherwise discover it one refused decision at a time. */}
      {!sessionLoading && !signedInAs && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-amber-800"
        >
          يمكنك عرض الشكاوى لكن لا يمكنك حفظ أي قرار: هذا المتصفح غير مسجل
          الدخول بحساب المشرف. سجّل الخروج ثم الدخول مرة أخرى.
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((c) => {
          const elapsed = openMs(c, now);
          const days = elapsed === null ? null : Math.floor(elapsed / DAY_MS);
          const due = parse(c.dueAt);
          const overdue = due !== null && now > due.getTime();
          const paused = Boolean(parse(c.slaPausedSince));
          const isClosed = CLOSED.includes(c.status);

          return (
            <li key={c.caseNumber} className="card p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  dir="ltr"
                  className="rounded-full bg-accent-soft px-3 py-1 text-sm font-bold tabular-nums text-accent"
                >
                  {c.caseNumber}
                </span>
                <span className="text-sm text-ink-muted">
                  {COMPLAINT_CATEGORY_SHORT[asComplaintCategory(c.category)]}
                </span>
                <span className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-muted">
                  {COMPLAINT_STATUS_LABEL[asComplaintStatus(c.status)]}
                </span>
                {c.appealCount > 0 && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                    تظلم ×{c.appealCount}
                  </span>
                )}
                {isClosed ? (
                  <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent">
                    مدة المعالجة {c.processingLabel || "—"}
                  </span>
                ) : paused ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                    المدة متوقفة — بانتظار مقدم الشكوى
                  </span>
                ) : (
                  days !== null && (
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                        overdue ? "bg-red-50 text-red-700" : "text-ink-faint"
                      }`}
                    >
                      مدة المعالجة {days} يوم
                      {overdue ? " · تجاوزت الموعد" : ""}
                    </span>
                  )
                )}
                <span className="text-xs tabular-nums text-ink-faint">
                  قُيدت {c.createdAt.slice(0, 16)} · الموعد {c.dueAt.slice(0, 10)}
                </span>
              </div>

              <p className="mt-3 font-bold">{c.subject}</p>
              {c.details && (
                <p className="mt-2 whitespace-pre-line rounded-2xl bg-ground p-4 text-sm leading-relaxed">
                  {c.details}
                </p>
              )}

              <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                <div className="flex gap-2">
                  <dt className="text-ink-faint">مقدم الشكوى</dt>
                  <dd className="font-medium">{c.complainantName}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-faint">جواله</dt>
                  <dd dir="ltr" className="font-medium tabular-nums">
                    <a href={`tel:${c.complainantPhone}`} className="text-accent">
                      {c.complainantPhone}
                    </a>
                  </dd>
                </div>
                {c.complainantEmail && (
                  <div className="flex gap-2">
                    <dt className="text-ink-faint">بريده</dt>
                    <dd dir="ltr" className="font-medium">{c.complainantEmail}</dd>
                  </div>
                )}
                {c.complainantNationalId && (
                  <div className="flex gap-2">
                    <dt className="text-ink-faint">الهوية</dt>
                    <dd dir="ltr" className="font-medium tabular-nums">
                      {c.complainantNationalId}
                    </dd>
                  </div>
                )}
                {c.againstPhone && (
                  <div className="flex gap-2">
                    <dt className="text-ink-faint">ضد</dt>
                    <dd dir="ltr" className="font-medium tabular-nums">
                      <Link
                        href={`/contractor/${encodeURIComponent(c.againstPhone)}`}
                        className="text-accent"
                      >
                        {c.againstPhone}
                      </Link>
                    </dd>
                  </div>
                )}
                {c.reference && (
                  <div className="flex gap-2">
                    <dt className="text-ink-faint">مرجع الإعلان</dt>
                    <dd dir="ltr" className="font-medium">{c.reference}</dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt className="text-ink-faint">المصدر</dt>
                  <dd className="font-medium">
                    {c.source === "app" ? "التطبيق" : "الموقع"}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-faint">السجل</dt>
                  <dd className="font-medium">
                    {c.stages} مرحلة
                    {c.evidenceCount > 0 && ` · ${c.evidenceCount} مرفق`}
                  </dd>
                </div>
              </dl>

              {/* A closed case is a record, not a work item: it shows what was
                  decided, when, and how long it took — the two things
                  المادة ٨/٨ obliges the register to carry — and offers no
                  controls, because the decision is already signed and the
                  timeline that recorded it cannot be rewritten. */}
              {isClosed ? (
                <div className="mt-4 rounded-2xl border border-line bg-ground p-4">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                    <span>
                      <span className="text-ink-faint">أُغلقت </span>
                      <span className="font-semibold tabular-nums">
                        {c.closedAt.slice(0, 16) || "—"}
                      </span>
                    </span>
                    <span>
                      <span className="text-ink-faint">مدة المعالجة </span>
                      <span className="font-semibold">{c.processingLabel || "—"}</span>
                    </span>
                    <span>
                      <span className="text-ink-faint">الإجراء </span>
                      <span className="font-semibold">
                        {COMPLAINT_ACTION_LABEL[asComplaintAction(c.lastAction)]}
                      </span>
                    </span>
                    {c.resolvedBy && (
                      <span dir="ltr" className="text-xs tabular-nums text-ink-faint">
                        {c.resolvedBy}
                      </span>
                    )}
                  </div>
                  {c.resolutionNote && (
                    <p className="mt-3 whitespace-pre-line border-t border-line/70 pt-3 text-sm leading-relaxed">
                      {c.resolutionNote}
                    </p>
                  )}
                </div>
              ) : (
                <>
              {/* الإجراء المتخذ. Required before anything but re-opening, and
                  stamped onto the timeline stage by `onComplaintDecided`. */}
              <label className="mt-4 block">
                <span className="mb-1.5 block text-sm font-medium">
                  الإجراء المتخذ <span className="text-red-600">*</span>
                </span>
                <select
                  value={actions[c.caseNumber] ?? asComplaintAction(c.lastAction)}
                  onChange={(e) =>
                    setActions((a) => ({
                      ...a,
                      [c.caseNumber]: asComplaintAction(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                >
                  {COMPLAINT_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {COMPLAINT_ACTION_LABEL[a]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="mt-3 block">
                <span className="mb-1.5 block text-sm font-medium">
                  ما يُسجَّل في السجل ويصل لمقدم الشكوى
                </span>
                <textarea
                  value={notes[c.caseNumber] ?? c.resolutionNote ?? ""}
                  onChange={(e) =>
                    setNotes((n) => ({ ...n, [c.caseNumber]: e.target.value }))
                  }
                  maxLength={1000}
                  rows={2}
                  placeholder="يظهر هذا النص لمقدم الشكوى ويصله في رسالة على جواله."
                  className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                />
              </label>

              {error?.caseNumber === c.caseNumber && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm font-medium leading-relaxed text-red-700"
                >
                  {error.message}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {c.status !== "inReview" && (
                  <button
                    type="button"
                    disabled={busy === c.caseNumber}
                    onClick={() => decide(c, "inReview")}
                    className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                  >
                    بدء المعالجة
                  </button>
                )}
                {c.status !== "awaitingComplainant" && (
                  <button
                    type="button"
                    disabled={busy === c.caseNumber}
                    onClick={() => decide(c, "awaitingComplainant")}
                    className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                  >
                    طلب إيضاح
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy === c.caseNumber}
                  onClick={() => decide(c, "resolved")}
                  className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
                >
                  تمت المعالجة
                </button>
                <button
                  type="button"
                  disabled={busy === c.caseNumber}
                  onClick={() => decide(c, "rejected")}
                  className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                >
                  إغلاق دون إجراء
                </button>
              </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
