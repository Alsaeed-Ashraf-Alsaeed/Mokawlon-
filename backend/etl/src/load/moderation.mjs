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
import { UNDATED_PHOTO_AT } from './contractors.mjs';
import { readEnum } from '../enum-read.mjs';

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
  'badge_lifted_renamed',
  'enum_value_unknown',
  'filed_time_assumed',
  'registry_never_asked',
  'report_content_unresolved',
  'report_party_missing',
  'review_time_assumed',
  'scan_never_ran',
  'scan_time_inferred',
  'scan_untied',
  'submitted_time_assumed',
];
const str = (v, max) => String(v ?? '').slice(0, max);
// The edge characters a name is compared without, after `ar_fold`, when the load asks whether the account still
// carries the name that was checked: 0357's set, the one `accounts_rename_unverifies` judges a rename by. Every
// character JavaScript's or Dart's trim strips, and the ZWSP `ar_fold` strips itself. The trigger holds its own copy;
// backend/db's 0110 test holds the two equal. A constant, put into the SQL as text, never a value from a document.
export const EDGE = String.raw`U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\200B\2028\2029\202F\205F\3000\FEFF'`;

// THE ENUM COLUMNS, read as Firebase read them (`enum-read.mjs`; LB-2a). Each was cast raw, so one
// value the type does not list rolled back the whole load. The apps trimmed and fell back
// (`verification.dart`, `content_report_model.dart`).
//
// A VERIFIED STATUS MUST BE EXACT. It is the public badge: `trg_verification_badge` copies a request's
// status onto the account, and the directory filters on it. Firebase granted the badge only through
// `onVerificationRequestDecided`, which acts on `status === 'verified'` exactly and returns otherwise,
// so a padded ` verified ` never badged anybody. It loads pending, for a moderator. A request never
// holds `unverified` (0110: that is the absence of a request); the app read anything else as that,
// no badge and not in the queue, and here it loads pending and goes to the moderators' queue, flagged.
// Clients could write only `pending` (the contractor) and `verified` or `rejected` (a moderator), so
// anything else is an Admin SDK or console write.
const VERIFICATION_STATUS = { values: ['pending', 'verified', 'rejected'], fallback: 'pending', exact: ['verified'] };
// What was uploaded: the app read anything else as a commercial registration
// (`verificationDocumentFrom`). NOT NULL with no default, so an absent one is flagged too.
const VERIFICATION_DOCUMENT = { values: ['commercialRegistration', 'freelanceCertificate'], fallback: 'commercialRegistration' };
// Wathq's six answers. `notChecked` is the column's NULL (`0015_enums`), and so is anything else.
const REGISTRY_OUTCOME = {
  values: ['confirmed', 'nameMismatch', 'inactive', 'notFound', 'unavailable', 'notConfigured'], fallback: null,
};
// A report's kind, reason and status, as `kindFrom`, `reasonFrom` and `reportStatusFrom` read them.
// The rules accept any string up to 40 for the first two. `profile` has no automatic takedown (0120).
const REPORT_KIND = {
  values: ['profile', 'good', 'askedService', 'chatMessage', 'comment', 'offer', 'ideaPhoto', 'review',
           'sponsoredAd', 'property'], fallback: 'profile',
};
const REPORT_REASON = { values: ['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other'], fallback: 'other' };
const REPORT_STATUS = { values: ['pending', 'resolved', 'dismissed'], fallback: 'pending' };

const requestStatus = (d) => readEnum(VERIFICATION_STATUS, d.status).value;
const outcomeOf = (d) => (d.registryOutcome === 'notChecked' ? null : readEnum(REGISTRY_OUTCOME, d.registryOutcome).value);
const submittedOf = (d) => parseDate(d.submittedAt) ?? parseDate(d.createdAt);
// `onVerificationRequestCreated` mirrors `documentScanned: false` and
// `documentScanNote: 'not scanned'` when it did not scan at all: a malformed
// number, the cooldown, or no file. `scanDocument`'s own answers never say
// that; its failures say why. So the note is how a skipped scan is told from a
// failed one (`mokawlon-e6`).
const scanRan = (d) => d.documentScanned !== undefined && d.documentScanNote !== 'not scanned';

export const FIELDS = {
  verification_requests: {
    // As Firebase read them (above). In FIELDS so L12 compares them with what loaded.
    status: (d) => requestStatus(d),
    document: (d) => readEnum(VERIFICATION_DOCUMENT, d.document).value,
    registry_outcome: (d) => outcomeOf(d),
    contractor_name: (d) => str(d.contractorName, 120),
    document_number: (d) => str(d.documentNumber, 40),
    note: (d) => str(d.note, 500),
    registry_name: (d) => str(d.registryName, 200),
    registry_detail: (d) => str(d.registryDetail, 500),
    // A decided request, or one naming who decided it, needs a time (`status = 'pending' OR
    // decided_at IS NOT NULL`, `decided_by IS NULL OR decided_at IS NOT NULL`; 0110), and Firestore may
    // hold none. The submission time stands in, the earliest the decision can have been, else 1 January
    // 2000; flagged `review_time_assumed` (LB-2a). Here, not in `run`, because L12 compares the column
    // with this definition.
    decided_at: (d) => parseDate(d.decidedAt)
      ?? (requestStatus(d) !== 'pending' || d.decidedBy ? (submittedOf(d) ?? UNDATED_PHOTO_AT) : null),
    // A registry answer needs the time it was asked (`(registry_outcome IS NULL) = (registry_checked_at
    // IS NULL)`, 0110), and the source records none: every real outcome failed the load. Firebase asks
    // Wathq in the run the submission fired and writes the answer beside `lastScanAt` (when it paid)
    // and the automatic decision's `decidedAt`, so those stand in, else the submission time, which alone
    // is flagged `scan_time_inferred`.
    registry_checked_at: (d) => (outcomeOf(d) === null ? null
      : parseDate(d.lastScanAt) ?? parseDate(d.decidedAt) ?? submittedOf(d) ?? UNDATED_PHOTO_AT),
    // A REQUEST WITH NO READABLE SUBMISSION TIME is submitted at the stand-in, 1 January 2000, never the
    // column's `DEFAULT now()`, which it took when this returned null (LB-6c). There it was the newest
    // request, last in the moderators' pending queue, oldest first (P4), and L12, which compares the
    // column with this definition, found the load's clock where it expected nothing and refused the
    // whole load. At the stand-in it is first in that queue. Firebase's queue read
    // `orderBy('submittedAt')`, which leaves out a document without the field. Flagged
    // `submitted_time_assumed`, as is a request whose `submittedAt` does not read but whose `createdAt`
    // does, which loads at that: a field the committed rules let no client write (the create and update
    // rules' keys leave it out). Firebase's queues left such a request out when the field was absent,
    // put it last when it was in words, and first when it was null or blank (mokawlon-2a's reviewer,
    // LB-6c R3).
    submitted_at: (d) => submittedOf(d) ?? UNDATED_PHOTO_AT,
    // CREATED WHEN IT WAS SUBMITTED. A resubmission merges over the one document (`users_firestore.dart`,
    // `VerificationForm.tsx`), so the export holds one submission, and the loader leaves `submissions` at
    // its default of one: the request was made at the time it was submitted. It took the load's clock,
    // after its own submission. Nothing reads it yet (`verification_queue` carries it, P4 does not).
    created_at: (d) => submittedOf(d) ?? UNDATED_PHOTO_AT,
    legacy_date_text: (d) => str(d.submittedAt ?? d.createdAt, 60) || null,
  },
  verification_documents: {
    object_path: (d) => str(d.documentPath, 400),
    // THE SOURCE HAS NO UPLOAD TIME. Both apps upload the file and then stamp `submittedAt` in the same
    // submission (`VerificationForm.tsx`, `submitVerification`), so the submission time is when it was
    // uploaded, to within seconds, as `verification_submit` dates a new one by its upload; the stand-in
    // when that does not parse either. It took the column's `DEFAULT now()`. Nothing reads it yet.
    // Not counted: no document carries a time of its own (LB-6c).
    uploaded_at: (d) => submittedOf(d) ?? UNDATED_PHOTO_AT,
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
    //
    // AND WITH NO READABLE SUBMISSION TIME EITHER, the stand-in. This returned null, beside a
    // `scan_ok` that was not, and the CHECK above refused the pair: one such document stopped the
    // whole load (LB-6c). The submission is the request's own reading, `submittedAt` and then
    // `createdAt`, as everywhere else in this file.
    scanned_at: (d) => (scanRan(d)
      ? parseDate(d.documentScannedAt) ?? submittedOf(d) ?? UNDATED_PHOTO_AT : null),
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
    // As the app read them (above). In FIELDS so L13 compares them with what loaded.
    kind: (d) => readEnum(REPORT_KIND, d.kind).value,
    reason: (d) => readEnum(REPORT_REASON, d.reason).value,
    status: (d) => readEnum(REPORT_STATUS, d.status).value,
    details: (d) => str(d.details, 500),
    content_summary: (d) => str(d.contentSummary, 500),
    content_key: (d) => str(d.contentId, 200) || null,
    resolution_note: (d) => str(d.resolutionNote, 300),
    // A report with no readable date is filed at the loader's stand-in, 1 January 2000, Riyadh, never the
    // column's `DEFAULT now()`: the load is one transaction, so every such report shared its NEWEST instant,
    // first in O2's queue, a run 0326 measured at the head (LB-5; rev, IX-1c). Flagged `filed_time_assumed`.
    filed_at: (d) => parseDate(d.createdAt) ?? UNDATED_PHOTO_AT,
    legacy_date_text: (d) => str(d.createdAt, 60) || null,
    // A resolved or dismissed report, or one naming who resolved it, needs a time (`status = 'pending'
    // OR resolved_at IS NOT NULL`, `resolved_by IS NULL OR resolved_at IS NOT NULL`; 0120). The filing
    // time stands in, the earliest the resolution can have been, else 1 January 2000; flagged
    // `review_time_assumed` (LB-2a).
    resolved_at: (d) => parseDate(d.resolvedAt)
      ?? (readEnum(REPORT_STATUS, d.status).value !== 'pending' || d.resolvedBy
        ? (parseDate(d.createdAt) ?? UNDATED_PHOTO_AT) : null),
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
      // is the whole of the column's population rather than an edge case. An
      // answer Wathq does not give is NULL too, flagged (LB-2a).
      const status = readEnum(VERIFICATION_STATUS, data.status);
      const document = readEnum(VERIFICATION_DOCUMENT, data.document);
      const outcome = outcomeOf(data);
      const outcomeUnknown = data.registryOutcome !== 'notChecked' && readEnum(REGISTRY_OUTCOME, data.registryOutcome).unknown;
      if (status.unknown || document.unknown || !String(data.document ?? '').trim() || outcomeUnknown) {
        q.flag('enum_value_unknown');
      }
      // No answer means Wathq was never asked, except an answer it does not give: counted once, above.
      if (!outcome && !outcomeUnknown) q.flag('registry_never_asked');
      // Only the submission time standing in is counted; the other two are writes of the run that asked.
      if (outcome && !parseDate(data.lastScanAt) && !parseDate(data.decidedAt)) q.flag('scan_time_inferred');
      if (!parseDate(data.decidedAt) && (status.value !== 'pending' || data.decidedBy)) q.flag('review_time_assumed');
      // By `submittedAt` alone, the field both queues ordered by: one that does not read loads at its
      // `createdAt` if that reads, a field the committed rules let no client write, else at the stand-in
      // (mokawlon-2a's reviewer, LB-6c R3).
      if (parseDate(data.submittedAt) === null) q.flag('submitted_time_assumed');
      await insertRow(sql, 'verification_requests', {
        account_id: account,
        decided_by: byPhone.get(data.decidedBy) ?? null,
        ...build('verification_requests', data),
      }, null, { document: 'verification_document', status: 'verification_status',
                 registry_outcome: 'registry_outcome' });
      await mapRow(sql, runId, d.path, 'verification_requests', account);
      counts.verifications++; loaded++;

      if (data.documentPath) {
        // By what the field READS as, not whether it is there: a `documentScannedAt` present and
        // unreadable falls back like an absent one, and was not counted (LB-6c).
        if (scanRan(data) && parseDate(data.documentScannedAt) === null) q.flag('scan_time_inferred');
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

      // A BADGE GIVEN TO A NAME THE ACCOUNT NO LONGER CARRIES IS LIFTED (owner, 17 October 2026: «remove
      // the badges they should verify from the begining»; mokawlon-2a's reviewer, T-2 F1). The request's
      // insert has just set the badge (`trg_verification_badge`, which runs for the load). Firebase let a
      // verified account rename and keep it, and decision Y (11 September) re-checks a rename only from
      // cutover on, so an account renamed before it would carry the badge beside a name nobody checked.
      // The name that was checked is the request's `contractor_name`: both clients copied the account's
      // name into it at submission. Folded with `ar_fold`, then trimmed of every edge character either client
      // trims (`EDGE`, above), as `accounts_rename_unverifies` judges a rename since 0357 (FR18 A-a): so «على»
      // for «علي» keeps it, and so does a name Firebase stored with an em space at its end. The account is left
      // as a rename after cutover leaves it — unverified,
      // `verified_at` and the note cleared — and the request stays as the record of what was checked: L12
      // compares it with its document, unchanged. The contractor submits again from the beginning; both
      // apps offer the form on the account's status, which is now `unverified`. An empty name filed as
      // «مقاول», which the site wrote for no name, differs from any name the account carries, and is lifted
      // too: no name beside that badge was ever checked.
      const { rowCount: lifted } = await sql.query(
        `UPDATE accounts a SET verification_status = 'unverified', verified_at = NULL, verification_note = ''
           FROM verification_requests r
          WHERE a.id = $1 AND r.account_id = a.id
            AND r.status = 'verified' AND a.verification_status = 'verified'
            AND btrim(ar_fold(a.name), ${EDGE}) IS DISTINCT FROM btrim(ar_fold(r.contractor_name), ${EDGE})`, [account]);
      if (lifted) q.flag('badge_lifted_renamed');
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
      const contentId = resolveContent(byPath, readEnum(REPORT_KIND, data.kind).value, data.reportedPhone, data.contentId);
      if (data.contentId && !contentId) q.flag('report_content_unresolved');

      const kind = readEnum(REPORT_KIND, data.kind);
      const reason = readEnum(REPORT_REASON, data.reason);
      const status = readEnum(REPORT_STATUS, data.status);
      // `kind` and `reason` are NOT NULL with no default, so an absent one is flagged too.
      if (kind.unknown || reason.unknown || status.unknown
          || !String(data.kind ?? '').trim() || !String(data.reason ?? '').trim()) q.flag('enum_value_unknown');
      if (!parseDate(data.resolvedAt) && (status.value !== 'pending' || data.resolvedBy)) q.flag('review_time_assumed');
      if (!parseDate(data.createdAt)) q.flag('filed_time_assumed');
      const row = await insertRow(sql, 'reports', {
        reporter_id: reporter, reported_id: reported,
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
