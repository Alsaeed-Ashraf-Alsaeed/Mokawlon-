// منصة مقاولون — verification requests, their documents, and content reports.
//
// Seven verification requests and two reports. Small, and the most sensitive
// rows in the migration after the complaints register: a verification request
// carries a commercial registration or freelance certificate number, and a
// report carries one person's accusation against another by name.
//
// So nothing here is ever printed with its values. A quarantine row for a
// report records the shape of what went wrong and not who said what about whom
// — the register is read by whoever is debugging a load, which is a wider
// audience than the moderators the table itself is restricted to.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'moderation';
export const source = 'verificationRequests';
export const sources = ['verificationRequests', 'reports'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['verification_requests', 'reports'];
export const targets = ['verification_requests', 'verification_documents', 'reports'];
export const after = ['accounts', 'contractors', 'listings', 'properties', 'ads', 'requests'];
export const REASONS_HERE = ['verification_orphan', 'report_orphan'];

export const FLAGS_HERE = [
  'registry_never_asked',
  'report_content_unresolved',
  'report_party_missing',
  'scan_never_ran',
  'scan_time_inferred',
  'scan_untied',
];
const str = (v, max) => String(v ?? '').slice(0, max);
// `onVerificationRequestCreated` mirrors `documentScanned: false` and
// `documentScanNote: 'not scanned'` when it did not scan at all: a malformed
// number, the cooldown, or no file. `scanDocument`'s own answers never say
// that; its failures say why. So the note is how a skipped scan is told from a
// failed one (`mokawlon-e6`).
const scanRan = (d) => d.documentScanned !== undefined && d.documentScanNote !== 'not scanned';

export const FIELDS = {
  verification_requests: {
    contractor_name: (d) => str(d.contractorName, 120),
    document_number: (d) => str(d.documentNumber, 40),
    note: (d) => str(d.note, 500),
    registry_name: (d) => str(d.registryName, 200),
    registry_detail: (d) => str(d.registryDetail, 500),
    decided_at: (d) => parseDate(d.decidedAt),
    submitted_at: (d) => parseDate(d.submittedAt) ?? parseDate(d.createdAt),
    legacy_date_text: (d) => str(d.submittedAt ?? d.createdAt, 60) || null,
  },
  verification_documents: {
    object_path: (d) => str(d.documentPath, 400),
    // A SCAN THAT NEVER RAN IS NOT A SCAN THAT FAILED. Such a row loads with
    // every scan column empty, rather than as a failure at a time that never
    // happened, which anything counting paid scans would count
    // (`mokawlon-e6`). Flagged `scan_never_ran`.
    //
    // THE SOURCE HAS NO SCAN TIMESTAMP, and the schema requires one for a scan
    // that did run: `CHECK ((scanned_at IS NULL) = (scan_ok IS NULL))` — you
    // may not claim a scan result without saying when.
    //
    // The submission time is not a guess. When `onVerificationRequestCreated`
    // scans, it does so in the run the submission fired, within seconds of it
    // and before any decision. Dropping `scan_ok` instead would be
    // worse in a way that reaches a person: the admin queue computes
    // `document_scanned` from `scanned_at IS NOT NULL AND scan_ok`, so every
    // migrated request would read "not scanned" to a moderator and invite a
    // re-scan of a document already scanned — and `documentMatches: false`,
    // which is grounds to reject, would become NULL, which means "unknown".
    //
    // Flagged as `scan_time_inferred` so the approximation is countable rather
    // than remembered.
    scanned_at: (d) => (scanRan(d)
      ? parseDate(d.documentScannedAt) ?? parseDate(d.submittedAt) : null),
    scan_ok: (d) => (scanRan(d) ? d.documentScanned === true : null),
    // Only a scan that worked has an answer: `CHECK (scan_ok IS NOT FALSE OR
    // scan_matched IS NULL)`. A failure's live write carries `matched: false`,
    // which is not "the number is not in the image", and would have failed the
    // load.
    scan_matched: (d) => (scanRan(d) && d.documentScanned === true
      && typeof d.documentMatches === 'boolean' ? d.documentMatches : null),
    scan_note: (d) => (scanRan(d) ? str(d.documentScanNote, 300) : ''),
    // WHICH SUBMISSION THE SCAN ANSWERED. The source never says, and
    // `verification_queue` shows a scan only beside the submission it read
    // (`mokawlon-e6`). So NULL, which the triage screen reads as not scanned
    // with the result itself still loaded, unless the export shows the tie.
    //
    // It shows it in one state, and that is strong evidence, not proof. A
    // contractor's write can only ever set `status` to `pending` (both
    // `firestore.rules` rules pin it), and a moderator's verdict must sign
    // `decidedBy`. So a request that is decided and unsigned was last written
    // by `onVerificationRequestCreated` itself, in a run that made a scan. What
    // that cannot prove is that the run read the number the document holds now:
    // the live write is a non-transactional merge-set from the trigger's
    // snapshot, so a resubmission during the run can be overwritten by the
    // older run's result (`mokawlon-e6`) — the race 0110 closes for the new
    // system. Only a submit-then-fix inside one run's few seconds gets there,
    // and such a row is decided, not waiting in the queue.
    //
    // A pending request, or one a moderator decided, may have been edited after
    // its scan with no run at all, because the live guard does not re-scan an
    // edit that keeps `submittedAt`. Both apps stamp a fresh one on every submit
    // (`user_cubit.dart`, `VerificationForm.tsx`), but a hand-written call need
    // not, and the export cannot tell them apart. `1` is the migrated request's
    // `submissions`, which the loader leaves at its default.
    scan_submissions: (d) => (scanRan(d) && !d.decidedBy
      && ['verified', 'rejected'].includes(d.status) ? 1 : null),
  },
  reports: {
    details: (d) => str(d.details, 500),
    content_summary: (d) => str(d.contentSummary, 500),
    content_key: (d) => str(d.contentId, 200) || null,
    resolution_note: (d) => str(d.resolutionNote, 300),
    filed_at: (d) => parseDate(d.createdAt),
    legacy_date_text: (d) => str(d.createdAt, 60) || null,
    resolved_at: (d) => parseDate(d.resolvedAt),
  },
};

export const build = (table, srcEl) =>
  Object.fromEntries(Object.entries(FIELDS[table]).map(([k, f]) => [k, f(srcEl)]));

export async function run({ sql, dir, runId, log }) {
  const q = new Quarantine(sql, runId);
  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));
  const { rows: mapped } = await sql.query(
    'SELECT source_path, entity, entity_id FROM migration_id_map');
  const byPath = new Map(mapped.map((m) => [`${m.entity}:${m.source_path}`, m.entity_id]));

  let loaded = 0, considered = 0;
  const counts = { verifications: 0, documents: 0, reports: 0 };

  // -- verification ---------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'verification_requests');
    const docs = load('verificationRequests', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('verificationRequests', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      // The document id is the contractor's phone; `contractorPhone` repeats
      // it. The id wins, as everywhere else.
      const account = byPhone.get(d.id);
      if (!account) {
        await q.add('verificationRequests', d.path, 'verification_orphan',
                    'the contractor did not load; see that account',
                    // Shape only. This document holds a registration number.
                    JSON.stringify({ document: d.data?.document ?? null,
                                     status: d.data?.status ?? null }));
        continue;
      }
      const data = d.data ?? {};
      // `notChecked` is not a registry outcome and `0015_enums` says why: the
      // scan not having run is the column being NULL, and conflating the two
      // makes a registry that was unreachable indistinguishable from one
      // nobody asked. All seven rows in this export carry it, so this mapping
      // is the whole of the column's population rather than an edge case.
      const outcome = data.registryOutcome && data.registryOutcome !== 'notChecked'
        ? data.registryOutcome : null;
      if (!outcome) q.flag('registry_never_asked');
      await insertRow(sql, 'verification_requests', {
        account_id: account,
        document: data.document,
        status: data.status || 'pending',
        registry_outcome: outcome,
        decided_by: byPhone.get(data.decidedBy) ?? null,
        ...build('verification_requests', data),
      }, null, { document: 'verification_document', status: 'verification_status',
                 registry_outcome: 'registry_outcome' });
      await mapRow(sql, runId, d.path, 'verification_requests', account);
      counts.verifications++; loaded++;

      if (data.documentPath) {
        if (scanRan(data) && !data.documentScannedAt) q.flag('scan_time_inferred');
        if (data.documentScanned !== undefined && !scanRan(data)) q.flag('scan_never_ran');
        const file = build('verification_documents', data);
        if (scanRan(data) && file.scan_submissions === null) q.flag('scan_untied');
        await insertRow(sql, 'verification_documents', {
          account_id: account, ordinal: 1, ...file,
        });
        counts.documents++;
        // Point the request at its document. The composite FK
        // `(account_id, document_ordinal)` is what stops a request naming a
        // document belonging to somebody else.
        await sql.query(
          'UPDATE verification_requests SET document_ordinal = 1 WHERE account_id = $1',
          [account]);
      }
    }
  }

  // -- reports --------------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'reports');
    const docs = load('reports', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('reports', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const data = d.data ?? {};
      const reporter = byPhone.get(data.reporterPhone) ?? null;
      const reported = byPhone.get(data.reportedPhone) ?? null;
      if (!reporter && !reported) {
        await q.add('reports', d.path, 'report_orphan',
                    'neither the reporter nor the reported party loaded',
                    // Shape only: a report is one person's accusation about
                    // another, and the register is read more widely than the
                    // table.
                    JSON.stringify({ kind: data.kind ?? null, reason: data.reason ?? null }));
        continue;
      }
      // Both columns are nullable ON DELETE SET NULL, so a report survives the
      // deletion of either party — which is the point of a report.
      if (!reporter || !reported) q.flag('report_party_missing');

      // `contentId` is whatever the reporting client had to hand: a date for a
      // good, a document id for an advert. Resolved where it can be, and the
      // original string is kept in `content_key` either way, because a report
      // about deleted content is still a report somebody filed.
      const contentId = resolveContent(byPath, data.kind, data.reportedPhone, data.contentId);
      if (data.contentId && !contentId) q.flag('report_content_unresolved');

      const row = await insertRow(sql, 'reports', {
        reporter_id: reporter, reported_id: reported,
        kind: data.kind, reason: data.reason,
        status: data.status || 'pending',
        content_id: contentId,
        resolved_by: byPhone.get(data.resolvedBy) ?? null,
        ...build('reports', data),
      }, 'id', { kind: 'report_kind', reason: 'report_reason', status: 'report_status' });
      await mapRow(sql, runId, d.path, 'reports', row.id);
      counts.reports++; loaded++;
    }
  }

  log(`  verifications=${counts.verifications} documents=${counts.documents}`
      + ` reports=${counts.reports}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: considered, loaded, quarantined: q.total, flags: q.flags };
}

function resolveContent(byPath, kind, ownerPhone, raw) {
  if (!raw) return null;
  switch (kind) {
    case 'good':        return byPath.get(`listings:users/${ownerPhone}/goods/${raw}`) ?? null;
    case 'offer':       return byPath.get(`listings:listings/${raw}`) ?? null;
    case 'property':    return byPath.get(`properties:properties/${raw}`) ?? null;
    case 'sponsoredAd': return byPath.get(`sponsored_ads:sponsoredAds/${raw}`) ?? null;
    case 'askedService': return byPath.get(`requests:users/${ownerPhone}/askedServices/${raw}`) ?? null;
    // `profile`, `chatMessage`, `comment`, `ideaPhoto`, `review` name things
    // whose id is not a document path in the export. `content_key` keeps the
    // string; nothing here can honestly turn it into a uuid.
    default: return null;
  }
}

async function mapRow(sql, runId, path, entity, entityId) {
  await sql.query(
    `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
     VALUES ($1,$2,$3,$4) ON CONFLICT (source_path, entity) DO NOTHING`,
    [path, entity, entityId, runId]);
}
