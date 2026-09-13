// منصة مقاولون — hires → engagements, and the reconciliation that is the point.
//
// `hires` was a hand-built join table: a document per pair, with the composite
// key packed into the id and a `serviceDates` array standing in for "which
// jobs". The schema replaces it with `engagements` plus `engagement_parties`,
// two rows per engagement so a review's composite foreign key can say "you may
// only review someone who hired you, FOR THAT JOB" without a single read at
// write time.
//
// The reconciliation is the reason this loader exists rather than being three
// lines inside `requests`. An engagement is supposed to be the consequence of
// an approved application — `trg_application_approval` is what creates one now
// — so every `hires` row should have an approved application behind it. The
// migration plan predicts that ZERO of them will, and that every hire row will
// be quarantined as `hire_without_approval`, because approving an application
// is what opens the review gate and nobody has ever done it.
//
// Today the export holds 0 hires and 0 approved applications, so this loader
// writes nothing. That zero is the finding, not an absence of one: it means
// `engagements`, `engagement_parties`, `reviews` and `project_plans` all start
// empty, and the composite FK that took two billed `get()`s per review has
// never had a row to protect.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'engagements';
export const source = '*/hires';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = [];
export const targets = ['engagements', 'engagement_parties'];
export const after = ['requests'];
export const REASONS_HERE = ['hire_without_approval'];

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'engagements');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  // The approved applications, which are what an engagement is made of. The
  // trigger builds `engagements` from an approval, so the ETL's job is to
  // present the approvals rather than to write engagements by hand — a loader
  // that inserts them directly would be a second implementation of
  // `trg_application_approval`, agreeing with it until it did not.
  const { rows: approved } = await sql.query(
    `SELECT a.id, a.request_id, a.contractor_id, r.customer_id
       FROM applications a JOIN requests r ON r.id = a.request_id
      WHERE a.status = 'approved'`);

  const pairs = new Set(approved.map((a) => `${a.customer_id}|${a.contractor_id}`));

  let matched = 0;
  for (const d of docs) {
    // `hires/{contractorPhone}` under `users/{customerPhone}`, with the jobs in
    // `serviceDates`. The pair is the identity; the dates are which jobs.
    const customerPhone = d.path.split('/')[1];
    const contractorPhone = d.id;
    const { rows: [cust] } = await sql.query(
      'SELECT id FROM accounts WHERE legacy_phone = $1', [customerPhone]);
    const { rows: [cont] } = await sql.query(
      'SELECT id FROM accounts WHERE legacy_phone = $1', [contractorPhone]);

    if (!cust || !cont || !pairs.has(`${cust.id}|${cont.id}`)) {
      await q.add(source, d.path, 'hire_without_approval',
                  !cust || !cont
                    ? 'one of the two parties did not load'
                    : 'no approved application stands behind this hire',
                  JSON.stringify(d.data));
      continue;
    }
    matched++;
  }

  log(`  approved applications=${approved.length}  hires=${docs.length}  reconciled=${matched}`);
  log(`  quarantined: ${q.summary()}`);
  if (!approved.length && !docs.length) {
    log('  nothing to do, and that is the finding: no application has ever been');
    log('  approved, so no engagement, review or payment plan has ever existed.');
  }
  return { sourceRows: docs.length, loaded: matched, quarantined: q.total, flags: q.flags };
}
