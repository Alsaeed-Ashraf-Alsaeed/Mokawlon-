// منصة مقاولون — a contractor's completed jobs (`users.jobsDone`) → contractor_jobs_done, without the
// customer's phone.
//
// THE OWNER'S ANSWERS (13 October 2026, YOUR-STEPS): move them over without the phone, and keep each old
// title unless it holds a phone number. A record was
// `{id, title, completedAt}`, put on the contractor's own user document by `recordCompletedJob`
// (users_firestore.dart) when a project finished — the customer's «تم إنجاز المشروع», or the last
// milestone paid — and its id is `{customerPhone}|{serviceDate}` (user_cubit.dart,
// project_plan_cubit.dart). That document is publicly readable, so Firebase published those phones.
// `contractor_jobs_done` is readable by every role the API connects as (`USING (true)`), so a phone
// loaded into `legacy_job_id` would sit where any route could serve it. None is: the id is rewritten.
//
// - A record whose project loaded is keyed `job_key(request)`, the key both live doors write
//   (`plan_recount`, `request_complete`), with the contractor's hire on it, where one loaded, as
//   `engagement_id`. 0040's header says the ETL rewrites the legacy ids through `job_key` wherever it
//   can resolve the request; until LB-6e nothing did.
// - One whose project did not load is `legacy:N`, its place among that contractor's unlinked records:
//   a number, so nothing of the old id survives. Flagged `job_unlinked`.
// - THE TITLE IS THE OLD ONE, cut to 200: the first 60 characters of the project's description
//   (`_excerpt(serviceDetails, max: 60)` in user_cubit.dart, `serviceDetails.slice(0, 60)` in the site's
//   CompleteProject.tsx) or its schedule's largest stage (`_jobTitle`, project_plan_cubit.dart) — the same
//   text the new app sends D6 when a customer finishes a project. A description is public as typed (29
//   September), but no customer's phone moves over in a job: a title holding a Saudi phone number of any
//   kind (mobile, landline, unified, toll-free) or an identity number, however its digits are written or
//   spaced, or the record's own customer's number anywhere among its digits, loads as «مشروع» and is
//   registered without its digits (`job_title_withheld`). The rule is
//   `titleCarriesNumber` (phone-identity.mjs), wider than P1's on purpose: P1 cannot read a number spaced
//   by any character outside its separators, and here a false positive costs a title, never the load. A
//   title that is empty takes what D6 gives a completion with none: the project's first trade, else «مشروع»
//   (0306).
//
// AFTER `plans`. A schedule the load finished has written its row by then, dated by its last readable
// payment (0329), and a record of the same project adds no row: `ON CONFLICT DO NOTHING` keeps the
// schedule's, whose time the server stamped, where `completedAt` is the device's clock. Counted `merged`.
// The record's title, where it may move, then replaces the trade that row took, since the owner chose the
// old title; one holding a number leaves the schedule's own, and is registered as withheld all the same.
//
// WHAT FIREBASE SHOWED was a count and nothing of any one record, and the two front ends counted
// differently. The app counted the list's length, every element — a repeat appended before the transaction
// made `recordCompletedJob` idempotent, a null. The site counted only the strings in it (`asStringList`,
// user.ts; contractorDetail.ts), so for a list of records it showed 0. So the count here can be lower
// than the app's: a repeated id, or two ids naming one project, is one job (`job_deduped`), and an element
// that is not a record is parked (`job_not_a_record`). It is higher than the site's, and it can be higher
// than the app's too, by a project the load finishes through its schedule that the list never named
// (LB-6d).
//
// EVERY `users` DOCUMENT IS COUNTED, as the runner requires of a loader that reads a collection: one with
// no list, an empty one, or something else both apps read as none, is `no_jobs_done`, expected. The
// reasons are this loader's own and no other's: `accounts` and `contractors` read `users` too, and
// `clearOpen` would take their open rows for a reason they share (`bad_element`, `account_not_loaded`).
//
// NOT `recorded_by`, which neither live door writes either. It does not keep who hired whom private, and
// nothing here does: `request:{uuid}` names the project, and a finished project's customer is readable on
// the board. The owner chose on 13 October 2026 to leave that pair readable (YOUR-STEPS).
import { load, jobCustomerNumber } from '../verifiers.mjs';
import { titleCarriesNumber } from '../phone-identity.mjs';
import { Quarantine } from '../quarantine.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'jobs';
export const source = 'users';
export const entities = ['contractor_jobs_done'];
export const targets = ['contractor_jobs_done'];
export const after = ['contractors', 'requests', 'engagements', 'plans'];
export const REASONS_HERE = ['jobs_without_profile', 'job_not_a_record', 'job_title_withheld', 'no_jobs_done'];
export const FLAGS_HERE = ['field_truncated', 'job_deduped', 'job_time_assumed', 'job_unlinked',
                           'partial_document'];

const TITLE_MAX = 200;   // contractor_jobs_done_title_check
// Text as `asString` reads it: a string as it is, a finite number or a boolean written out, anything
// else empty.
const textOf = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v)
  : typeof v === 'boolean' ? String(v) : '');
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// What was written, kept beside the parsed time as the other loaders keep theirs.
const writtenText = (v) => (v === undefined || v === null || v === ''
  ? null : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 60));

// The project a record names: its customer, by the id's phone as the identity map wrote it
// (`legacy_phone`) or as `norm_phone` reads it; the request that customer posted under the id's date
// (`legacy_key`, 0040); and this contractor's hire on it. One row at most, so no order: both phone columns
// are unique and the accounts loader writes `phone` as `norm_phone(legacy_phone)`, so the two readings name
// one account; a date names one request per customer, and a hire is one per request and contractor.
const PROJECT = `
  SELECT r.id AS request, e.id AS engagement
    FROM requests r
    JOIN accounts a ON a.id = r.customer_id
    LEFT JOIN engagements e ON e.request_id = r.id AND e.contractor_id = $3
   WHERE (a.legacy_phone = $1 OR a.phone = norm_phone($1)) AND r.legacy_key = $2`;

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'contractor_jobs_done');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: idRows } = await sql.query(
    `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'`);
  const accountOf = new Map(idRows.map((r) => [r.source_path, r.entity_id]));
  const { rows: profiles } = await sql.query('SELECT account_id FROM contractor_profiles');
  const isContractor = new Set(profiles.map((r) => r.account_id));

  const counts = { lists: 0, jobs: 0, linked: 0, merged: 0 };
  for (const d of docs) {
    const list = d.data?.jobsDone;
    if (!Array.isArray(list) || list.length === 0) {
      await q.expected(source, d.path, 'no_jobs_done',
                       list === undefined || list === null ? 'no completed-jobs list'
                         : Array.isArray(list) ? 'an empty completed-jobs list'
                         : `a completed-jobs list that is a ${typeof list}, which both apps read as none`,
                       null);
      continue;
    }
    const account = accountOf.get(d.path);
    if (!account || !isContractor.has(account)) {
      await q.add(source, d.path, 'jobs_without_profile',
                  !account ? 'its account did not load; see that account'
                           : 'its account loaded with no contractor profile to credit',
                  JSON.stringify(list));
      continue;
    }

    const ids = new Set(), projects = new Set();
    let unlinked = 0;
    for (const [i, job] of list.entries()) {
      const at = `${d.path}#jobsDone[${i + 1}]`;
      if (!isMap(job)) {
        await q.addPart(source, at, 'job_not_a_record', 'an element that is not a map', JSON.stringify(job),
                        'partial_document');
        continue;
      }
      const jobId = textOf(job.id).trim();
      if (!jobId) {
        await q.addPart(source, at, 'job_not_a_record', 'a map with no id', JSON.stringify(job),
                        'partial_document');
        continue;
      }
      if (ids.has(jobId)) { q.flag('job_deduped'); continue; }
      ids.add(jobId);

      const bar = jobId.indexOf('|');
      const project = bar > 0 && bar === jobId.lastIndexOf('|') && bar < jobId.length - 1
        ? (await sql.query(PROJECT, [jobId.slice(0, bar), jobId.slice(bar + 1), account])).rows[0] ?? null
        : null;
      if (project) {
        if (projects.has(project.request)) { q.flag('job_deduped'); continue; }
        projects.add(project.request);
      }
      const written = textOf(job.title).trim();
      const withheld = written !== '' && titleCarriesNumber(written, jobCustomerNumber(jobId));
      const when = parseDate(job.completedAt);
      // An empty title is D6's: the project's first trade, else «مشروع» — which is also what a record whose
      // project did not load gets, $2 being null. Cut once, here, in characters as `left` counts them.
      const { rows: [row] } = await sql.query(
        `INSERT INTO contractor_jobs_done
           (account_id, legacy_job_id, title, completed_at, legacy_date_text, engagement_id)
         VALUES ($1, coalesce(job_key($2::uuid), $3),
                 left(coalesce(nullif($4, ''),
                               (SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                                 WHERE rt.request_id = $2::uuid ORDER BY rt.ordinal LIMIT 1),
                               'مشروع'), ${TITLE_MAX}),
                 $5, $6, $7)
         ON CONFLICT (account_id, legacy_job_id) DO NOTHING
         RETURNING id`,
        [account, project?.request ?? null, project ? null : `legacy:${unlinked + 1}`,
         withheld ? 'مشروع' : written, when ?? UNDATED_PHOTO_AT,
         writtenText(job.completedAt), project?.engagement ?? null]);
      if (!row) {   // the schedule the load finished wrote this project's row; it takes the record's title
        counts.merged++;
        if (written !== '' && !withheld) {
          await sql.query(
            `UPDATE contractor_jobs_done SET title = left($3, ${TITLE_MAX})
              WHERE account_id = $1 AND legacy_job_id = job_key($2::uuid)`, [account, project.request, written]);
          if ([...written].length > TITLE_MAX) q.flag('field_truncated');
        } else if (withheld) {
          await q.addPart(source, `${at}.title`, 'job_title_withheld',
                          "a title holding a phone or an identity number; the finished schedule's row kept its own",
                          JSON.stringify({ field: 'title', length: written.length }));
        }
        continue;
      }
      counts.jobs++;
      if (project) counts.linked++;
      else { unlinked++; q.flag('job_unlinked'); }
      if (withheld) {
        await q.addPart(source, `${at}.title`, 'job_title_withheld',
                        'a title holding a phone or an identity number, loaded as «مشروع»',
                        JSON.stringify({ field: 'title', length: written.length }));
      } else if ([...written].length > TITLE_MAX) q.flag('field_truncated');
      if (when === null) q.flag('job_time_assumed');
    }
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1, 'contractor_jobs_done', $2, $3)`, [d.path, account, runId]);
    counts.lists++;
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length, loaded: counts.lists, quarantined: q.total, flags: q.flags,
           rows: counts };
}
