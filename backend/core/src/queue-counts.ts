// منصة مقاولون — the moderators' hub (W-12a2): how many wait in each of the seven queues, for the site's /admin on the
// new backend, read in-process as the elevated moderator, as the site reads every core query.
//
// COUNTED, AND BOUNDED. A counter is maintained, never counted (AGENTS.md) — but seven maintained counters would be seven
// triggers on tables every user writes, for a page a few moderators open a few times a day. So each count reads at most
// QUEUE_COUNT_CAP + 1 rows of its queue and past the cap says "more than": the Firebase hub's count() gave the true
// total, and no moderator acts differently on the hundred and first. A LIMIT bounds what a scan returns, not what it
// reads: each count walks its queue's own partial index IN THE QUEUE'S ORDER, which is what makes the walk stop at the
// cap — without the order, the planner read every pending entry by bitmap, and the complaints by a sequential scan.
// Measured, not assumed (backend/api/test/queue-counts.db.test.ts, EXPLAIN ANALYZE at size).
//
// EACH COUNT IS ITS QUEUE'S OWN SET: the table and WHERE of the reader its page lists through — O2's page of ids, P4,
// Q7's open statuses (read from complaint_statuses, as Q7 reads them), I10, the property, listing and project queues —
// so the hub never says a number its queue does not hold, which the test compares in one snapshot. Without one thing:
// the readers' join to `accounts` (the author's name, and P4's view's), which drops no row for the only caller this
// serves — accounts_read shows a moderator every account (`OR app_is_moderator()`, held by the test) and each row's
// account is a foreign key — and which costs, per row, every accounts_read arm before that last one. Row security
// decides the rest: a moderator reads the policies' `app_is_moderator()` arms, and a caller who is not an elevated
// moderator counts noughts.
import { complaintStatusLiterals } from './complaints-admin.ts';
import type { Queryer } from './properties.ts';

/** How far each count reads before it says "more than". */
export const QUEUE_COUNT_CAP = 100;

export type QueueName = 'complaints' | 'reports' | 'verifications' | 'ads' | 'properties' | 'projects' | 'listings';

/** What waits: `count` up to the cap, and `more` when the queue holds past it. */
export interface QueueCount { count: number; more: boolean }

export type QueueCounts = Record<QueueName, QueueCount>;

/** The seven sets, each its reader's table, WHERE and ORDER BY — the order its partial index holds. */
function queueSets(openComplaints: string): Record<QueueName, string> {
  return {
    complaints: `FROM complaints c WHERE c.status IN (${openComplaints}) ORDER BY c.registered_at DESC, c.id DESC`,
    reports: `FROM reports r WHERE r.status = 'pending' ORDER BY r.filed_at DESC, r.id DESC`,
    verifications: `FROM verification_requests r WHERE r.status = 'pending' ORDER BY r.submitted_at, r.account_id`,
    ads: `FROM sponsored_ads a WHERE a.deleted_at IS NULL AND a.status = 'pending' ORDER BY a.updated_at, a.id`,
    properties: `FROM properties p WHERE p.deleted_at IS NULL AND p.status = 'pending' ORDER BY p.updated_at, p.id`,
    projects: `FROM requests r WHERE r.deleted_at IS NULL AND r.status = 'pending' ORDER BY r.posted_at, r.id`,
    listings: `FROM listings l WHERE l.deleted_at IS NULL AND l.status = 'pending' ORDER BY l.updated_at, l.id`,
  };
}

/** The hub's seven counts, in one statement after Q7's catalogue read. */
export async function queueCounts(tx: Queryer): Promise<QueueCounts> {
  const sets = queueSets(await complaintStatusLiterals(tx, true));
  const names = Object.keys(sets) as QueueName[];
  const { rows: [r] } = await tx.query(`SELECT ${names
    .map((n) => `(SELECT count(*)::int FROM (SELECT 1 ${sets[n]} LIMIT ${QUEUE_COUNT_CAP + 1}) ${n}_s) AS ${n}`).join(',\n       ')}`);
  return Object.fromEntries(names.map((n) => {
    const read = Number(r?.[n] ?? 0);
    return [n, { count: Math.min(read, QUEUE_COUNT_CAP), more: read > QUEUE_COUNT_CAP }];
  })) as QueueCounts;
}
