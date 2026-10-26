// منصة مقاولون — a report is filed (O1). Batch 47, migration 0288.
//
// A report is a row the caller inserts under `reports_file` (RLS: the reporter is the caller,
// or nobody — a guest may file one, 0120), and the trigger keeps it a filing: pending, no
// verdict. Nothing about it is readable back by the filer (the queue is the moderator's), so
// the answer is the id and nothing more. The moderators are told by 0288's trigger.
import { randomUUID } from 'node:crypto';
import type { Queryer } from './properties.ts';
import { cutText } from './text.ts';

export const REPORT_KINDS = ['profile', 'good', 'askedService', 'chatMessage', 'comment', 'offer', 'ideaPhoto', 'review', 'sponsoredAd', 'property'] as const;
export const REPORT_REASONS = ['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other'] as const;
export type ReportKind = typeof REPORT_KINDS[number];
export type ReportReason = typeof REPORT_REASONS[number];

export interface ReportDraft {
  reportedUserId: string; kind: ReportKind; reason: ReportReason;
  details?: string | null; contentId?: string | null; contentKey?: string | null; contentSummary?: string | null;
}

export type FileOutcome = { outcome: 'filed'; id: string } | { outcome: 'unknown' | 'self' | 'rate_limited' };

/** The filer's share: an address files ten an hour and thirty a day, signed in or not. */
export const REPORT_FILINGS = { perHour: 10, perDay: 30 } as const;

/** O1. File. `unknown` when the reported account is not one; `self` when it is the caller's own. */
export async function fileReport(tx: Queryer, draft: ReportDraft, ip: string | null | undefined): Promise<FileOutcome> {
  if (ip) {
    const { rows: [m] } = await tx.query(`SELECT rate_limit_take('report_file', $1, $2, interval '1 hour', $3) AS ok`, [ip, REPORT_FILINGS.perHour, REPORT_FILINGS.perDay]);
    if (m?.ok !== true) return { outcome: 'rate_limited' };
  }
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
