// منصة مقاولون — a report is filed (O1). Batch 47, migration 0288.
//
// A report is a row the caller inserts under `reports_file` (RLS: the reporter is the caller,
// or nobody — a guest may file one, 0120), and the trigger keeps it a filing: pending, no
// verdict. Nothing about it is readable back by the filer (the queue is the moderator's), so
// the answer is the id and nothing more. The moderators are told by 0288's trigger.
import { randomUUID } from 'node:crypto';
import type { Queryer } from './properties.ts';
import { cutText } from './text.ts';
import { BY_CONTENT, contentOwner, type ContentRef } from './content-owner.ts';

export const REPORT_KINDS = ['profile', 'good', 'askedService', 'chatMessage', 'comment', 'offer', 'ideaPhoto', 'review', 'sponsoredAd', 'property'] as const;
// `fakeBusiness`: legal issue 20 (11 Dec 2026), migration 0576. The same order as the app's `ReportReason` and the enum.
export const REPORT_REASONS = ['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'fakeBusiness', 'other'] as const;
export type ReportKind = typeof REPORT_KINDS[number];
export type ReportReason = typeof REPORT_REASONS[number];

export interface ReportDraft {
  reportedUserId: string; kind: ReportKind; reason: ReportReason;
  details?: string | null; contentId?: string | null; contentKey?: string | null; contentSummary?: string | null;
}

export type FileOutcome = { outcome: 'filed'; id: string } | { outcome: 'unknown' | 'self' | 'rate_limited' | 'details_required' };

/**
 * E2E E6 (12 Dec 2026): «سبب آخر» names no reason of its own, so its words ARE the reason, and a report that says nothing reaches a
 * moderator who cannot act on it. With `other` the details need this many characters (code points, as the schema counts its 500),
 * spaces at either end not counted; every other reason keeps them optional. The app's report sheet asks the same before it sends.
 */
export const OTHER_REASON_MIN_DETAILS = 10;

/** True when [reason] is `other` and [details] are too short to say what it is (E6). */
export const reportSaysNothing = (reason: ReportReason, details: string | null | undefined): boolean =>
  reason === 'other' && [...(details ?? '').trim()].length < OTHER_REASON_MIN_DETAILS;

/** The filer's share: an address files ten an hour and thirty a day, signed in or not. */
export const REPORT_FILINGS = { perHour: 10, perDay: 30 } as const;

/** The address's share of filings, taken before anything is looked up, so a refused or unknown filing spends it too. */
async function reportShare(tx: Queryer, ip: string | null | undefined): Promise<boolean> {
  if (!ip) return true;
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('report_file', $1, $2, interval '1 hour', $3) AS ok`, [ip, REPORT_FILINGS.perHour, REPORT_FILINGS.perDay]);
  return m?.ok === true;
}

/** O1. File. `unknown` when the reported account is not one; `self` when it is the caller's own; `details_required` for «سبب آخر» with
 *  no words (E6), asked before the address's share is taken, as the schema's own refusals are. */
export async function fileReport(tx: Queryer, draft: ReportDraft, ip: string | null | undefined): Promise<FileOutcome> {
  if (reportSaysNothing(draft.reason, draft.details)) return { outcome: 'details_required' };
  if (!(await reportShare(tx, ip))) return { outcome: 'rate_limited' };
  return insertReport(tx, draft);
}

/** What a report filed by content says: the content, and the reporter's reason and words. Nothing names an account. */
export interface ContentReportDraft { content: ContentRef; reason: ReportReason; details?: string | null }

/**
 * O1b. File a report on a property, a listing, a sponsored advert or a request by its id alone; the server finds whom it
 * names (content-owner.ts) and files it as O1 would, under the same share of the address. `unknown` when the content is
 * not one the caller could open — a hidden advert answers as no advert; `self` when it is the caller's own. The
 * moderator's summary is the content's own title (a request's details), never the client's, since the client never saw
 * whom it names; `contentKey` is null, as the site and the app send it.
 */
export async function fileReportByContent(tx: Queryer, draft: ContentReportDraft, ip: string | null | undefined): Promise<FileOutcome> {
  if (reportSaysNothing(draft.reason, draft.details)) return { outcome: 'details_required' };
  if (!(await reportShare(tx, ip))) return { outcome: 'rate_limited' };
  const found = await contentOwner(tx, draft.content);
  if (!found) return { outcome: 'unknown' };
  return insertReport(tx, {
    reportedUserId: found.ownerId, kind: BY_CONTENT[draft.content.kind].reportKind, reason: draft.reason,
    details: draft.details ?? null, contentId: draft.content.id, contentKey: null, contentSummary: found.summary,
  });
}

/** The row itself, as O1 and O1b file it. */
async function insertReport(tx: Queryer, draft: ReportDraft): Promise<FileOutcome> {
  // The id is minted here and NOT returned by the INSERT: a `RETURNING` is a read, and the
  // filer may not read reports (`reports_triage` is the moderator's), so RETURNING refuses the
  // very row it inserted as a row-security violation. The filer learns the id it chose.
  const id = randomUUID();
  await tx.query('SAVEPOINT report_file');
  try {
    await tx.query(
      `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, details, content_id, content_key, content_summary)
       VALUES ($8, app_account_id(), $1, $2::report_kind, $3::report_reason, $4, $5, $6, $7)`,
      [draft.reportedUserId, draft.kind, draft.reason, cutText(draft.details ?? '', 500), draft.contentId ?? null,
       draft.contentKey === null || draft.contentKey === undefined ? null : cutText(draft.contentKey, 200), cutText(draft.contentSummary ?? '', 1000), id]);
    await tx.query('RELEASE SAVEPOINT report_file');
    return { outcome: 'filed', id };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT report_file');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.constraint === 'reports_reported_id_fkey') return { outcome: 'unknown' };
    if (e?.constraint === 'reports_check') return { outcome: 'self' };
    throw err;
  }
}
