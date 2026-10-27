// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «إبلاغ» and «حظر» on the new backend (W-10a): ModerationMenuLive's menu,
 * the same words and the same form, sent to the API — the report to O1, the
 * block to M2 and its undo to M3, by the author's account. What each answer
 * means is decided in `lib/models/moderationApi.ts`; this file draws it.
 *
 * A block here goes to the server's list (M1–M3), the one the app's API build
 * keeps. The page it is pressed on is one render for everybody and is not
 * changed by it; the note under the buttons says what the block does change.
 */
import { useState } from "react";
import { blockAccount, contractorAt, fileReport } from "@/lib/api/moderation";
import { deleteMyBlock } from "@/lib/api/me";
import {
  MODERATION_COPY, accountOf, sendBlock, sendReport, type ModerationDoors, type ModerationSubject,
} from "@/lib/models/moderationApi";
import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason, type ReportedContentKind } from "@/lib/models/report";

const DOORS: ModerationDoors = {
  contractorAt: (slug) => contractorAt(slug),
  fileReport: (body, signed) => fileReport(body, signed),
  blockAccount: (id) => blockAccount(id),
  unblock: (id) => deleteMyBlock(id),
};

export function ReportOrBlockApi({ subject, kind, contentId, contentSummary, signed }: {
  subject: ModerationSubject;
  kind: ReportedContentKind;
  contentId: string;
  contentSummary: string;
  /** The visitor holds the sign-in's mark (the gate listens for it): the report goes as them or not at all, and a block
   *  is offered. */
  signed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // C2's answer for an address, asked once: the account does not change while the page is open.
  const [account, setAccount] = useState<string | null>("account" in subject ? subject.account : null);

  async function whom(): Promise<string | null> {
    if (account) return account;
    const found = await accountOf(subject, DOORS);
    if (!found.ok) {
      setError(found.message);
      return null;
    }
    setAccount(found.account);
    return found.account;
  }

  async function onReport(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await whom();
      if (!id) return;
      const out = await sendReport(signed, id, { kind, reason, details, contentId, contentSummary }, DOORS);
      if (out.ok) {
        setSent(true);
        setOpen(false);
      } else {
        // Kept open: a report that says it was sent when it was not is the one failure worth ruling out.
        setError(out.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onBlock() {
    if (busy || !signed) return;
    if (!blocked && !window.confirm(MODERATION_COPY.blockConfirm)) return;
    setBusy(true);
    setError(null);
    try {
      const id = await whom();
      if (!id) return;
      const out = await sendBlock(blocked, id, DOORS);
      if (out.ok) setBlocked(!blocked);
      else setError(out.message);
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
            {MODERATION_COPY.reportSent}
          </span>
        ) : (
          <button type="button" className={link} onClick={() => setOpen(!open)}>
            إبلاغ عن هذا المحتوى
          </button>
        )}

        {signed && (
          <button type="button" disabled={busy} className={link} onClick={onBlock}>
            {blocked ? "إلغاء الحظر" : "حظر هذا الحساب"}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {blocked && <p className="text-xs text-ink-faint">{MODERATION_COPY.blockedNote}</p>}

      {open && !sent && (
        <form onSubmit={onReport} className="card mt-1 p-5">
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
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-faint">
              إلغاء
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
