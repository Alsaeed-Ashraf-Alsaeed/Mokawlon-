// منصة مقاولون — complaints → the register.
//
// The one table whose rows are EVIDENCE. REGA can ask to see it, «المادة
// الثامنة/٨» requires the case number, its date, the actions taken and the
// time they took, and `complaints_guard` refuses a delete or an edit of the
// intake once it is in. So this loader gets three things right that no other
// loader has to:
//
// **The case number is carried, never allocated.** `complaint_register()`
// takes the next sequence for the year, which is exactly wrong here: these
// cases already have numbers, a complainant can quote one, and a number that
// changes in a migration is a number the register cannot answer for. The
// parts are parsed out of the existing string and the GENERATED `case_number`
// column must reproduce it character for character — which the verifier
// asserts rather than assumes.
//
// **The migrated numbers carry no token, and that is the boundary rather than
// a defect.** `complaint_open` authenticates on the pair `case_number AND
// complainant_phone`, and a new case number ends in four random characters
// which make the case-number half unguessable. Firestore issued
// `MK-2026-000001` and `MK-2026-000002` with no such suffix, so for those two
// rows the case-number half is sequential and the credential is effectively
// the phone alone.
//
// Reissuing would break the numbers the complainants hold, so they stay. It is
// worth naming because it is the INVERSE of the pattern behind most of this
// week's findings — `blocks`, `content_views`, the demo meter, the missing
// `countDemoAttempt` — where the port dropped a protection the original had.
// Here the original had none and the port adds one, and the migrated rows are
// simply on the older side of that line. (`mokawlon-3a`, who checked the export
// before calling it a defect and found it was not one.)
//
// **The counter is advanced past what was loaded.** `complaint_counters` is
// what allocates the next number, and leaving it at zero would hand case
// MK-2026-000001 to a second complainant. Numbers are never reused.
//
// **Nothing is quarantined.** `complaint_check_relaxed` exists because a
// register row is never dropped: a row that fails a CHECK is loaded under the
// owner session and flagged for a person to read, rather than parked where
// only the migration can see it.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';
import { readEnum } from '../enum-read.mjs';

export const id = 'complaints';
export const source = 'complaints';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['complaints'];
export const targets = ['complaints', 'complaint_timeline', 'complaint_evidence',
                        'complaint_counters'];
export const after = ['accounts'];
// `bad_element` only. `complaint_check_relaxed` is in the vocabulary for a row
// that fails a CHECK and is loaded anyway under the owner session — a register
// row is never dropped — but nothing here takes that path yet, and declaring a
// reason a loader does not park lets it delete another loader's rows for it.
// Caught by the drift test the moment the loader list stopped being typed by
// hand and started being read from the directory.
export const REASONS_HERE = ['bad_element'];

export const FLAGS_HERE = ['case_number_unparseable', 'enum_value_unknown', 'partial_document', 'stage_time_assumed',
                           'stage_signer_dropped', 'evidence_time_assumed', 'registered_time_assumed', 'due_time_assumed',
                           'review_time_assumed', 'sla_pause_dropped', 'closed_time_dropped'];

/**
 * THE CATEGORY STAYS AS FILED (LB-2d, rev). Only `complaints.js` writes it, after
 * `COMPLAINT_CATEGORIES.includes(category)`, exactly this list, and it feeds `complaint_digest`, the
 * register's provability hash: a fallback would make the hash certify a category nobody chose. So a
 * value outside the list stops the load, BY NAME: the cast's bare 22P02 would name neither the
 * complaint nor the value, in a load of every collection.
 */
export const COMPLAINT_CATEGORIES = ['ad', 'advertiser', 'service', 'payment', 'privacy', 'other'];
/**
 * The rest of the register's enums publish nothing — they are between the complainant and the
 * moderators — so they are read as the app and the trigger read them, flagged (rev): a status the app
 * does not name is `received` (`ComplaintStatus.fromKey`), an action is `none` (`fromKey`, and
 * `onComplaintDecided` maps an unknown one to none), and a timeline entry's actor is the platform
 * (`ComplaintStage.fromJson`). Moderators can type any string as `lastAction` (firestore.rules checks
 * only that it is a string of at most 40); the rest only the server writes, from closed lists.
 *
 * EXACTLY, NEVER TRIMMED (LB-2d, rev). Every Firebase reader matched these values exactly: the app's
 * `fromKey` and `isMine` (`actor == 'complainant'`), the tracking page's `publicView`, which decided
 * the complainant's buttons on the raw status (`OPEN_STATUSES.includes`, `CLOSED_STATUSES.includes`),
 * and `onComplaintDecided` (`COMPLAINT_ACTIONS.includes`). So a padded ` resolved ` showed as received
 * and offered no appeal; trimmed, it would load closed and appealable. Every value is listed in
 * `exact`, so a padded one falls back like any other unknown, flagged.
 */
const STATUSES = ['received', 'inReview', 'awaitingComplainant', 'appealed', 'resolved', 'rejected', 'withdrawn'];
const ACTIONS = ['underStudy', 'clarificationRequested', 'adCorrected', 'adRemoved', 'advertiserWarned', 'advertiserSuspended',
                 'listingLicenceChecked', 'refunded', 'platformFixed', 'referredToAuthority', 'noViolationFound', 'outOfScope',
                 'duplicate', 'none'];
const ACTORS = ['platform', 'complainant'];
const COMPLAINT_STATUS = { values: STATUSES, fallback: 'received', exact: STATUSES };
const COMPLAINT_ACTION = { values: ACTIONS, fallback: 'none', exact: ACTIONS };
const COMPLAINT_ACTOR = { values: ACTORS, fallback: 'platform', exact: ACTORS };
/** Whether the row holds the document's value exactly as written: an absent value never is. */
const asWritten = (read, value) => typeof value === 'string' && read.value === value;
export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'complaints');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));
  // Which statuses are open, from the table that defines them (ETL-CLOSEDAT): an open case holds no closing time.
  const { rows: openRows } = await sql.query('SELECT status::text AS s FROM complaint_statuses WHERE is_open');
  const OPEN = new Set(openRows.map((r) => r.s));
  if (OPEN.size === 0) throw new Error('complaint_statuses names no open status; the closing time of an open case cannot be told');

  let loaded = 0, timeline = 0, evidence = 0;
  const maxSeq = new Map();          // reg_year → the highest sequence loaded

  for (const d of docs) {
    const data = d.data ?? {};
    const parts = parseCaseNumber(data.caseNumber ?? d.id);
    if (!parts) {
      // Not a quarantine: a register row is never dropped. It loads with the
      // year and sequence the register would have given it, and the flag says
      // a person must look, because the case number is what a complainant
      // quotes.
      q.flag('case_number_unparseable');
    }
    const { year, seq, token } = parts ?? {
      year: new Date(parseDate(data.createdAt) ?? Date.now()).getUTCFullYear(),
      seq: 900000 + loaded, token: null,
    };

    // Computed by the database's own function, from the same eight fields it
    // hashes at registration. `complaint_digest` is what makes a row provable
    // against the complaint that was filed, so a second implementation here
    // would defeat the only thing it is for.
    if (!COMPLAINT_CATEGORIES.includes(data.category)) {
      throw new Error(
        `complaint ${d.path}: category ${JSON.stringify(data.category ?? null)} is not one the intake accepts `
        + `(${COMPLAINT_CATEGORIES.join(', ')}). The record was changed outside the intake; correct it in `
        + 'Firestore and rerun.');
    }
    const status = readEnum(COMPLAINT_STATUS, data.status);
    const lastAction = readEnum(COMPLAINT_ACTION, data.lastAction);
    // Counted once per complaint, after its timeline, whose entries are read the same way.
    // Flagged whenever the row does not hold what the document held, an ABSENT value included: the
    // server writes every one of these at every step. Except `lastAction`, which the intake leaves
    // out until the first decision, so a complaint without one is simply undecided.
    let stageUndated = false, signerDropped = false, evidenceUndated = false;
    let enumsUnknown = !asWritten(status, data.status)
      || (data.lastAction !== undefined && data.lastAction !== null && !asWritten(lastAction, data.lastAction));
    const { rows: [dig] } = await sql.query(
      `SELECT complaint_digest($1,$2,$3,$4::complaint_category,$5,$6,$7,$8) AS v`,
      [data.complainantName ?? '', data.complainantPhone ?? '', data.complainantEmail ?? '',
       data.category, data.subject ?? '', data.details ?? '',
       data.reference ?? '', data.againstPhone ?? '']);

    // THE REGISTER'S TIMES, each read as written and none left to the column (LB-5). The server writes them
    // at every registration and every close, and both apps' moderator screens write the decision time beside
    // the decider, so each shape below takes a hand edit; each is flagged once per complaint, and none stops
    // the load.
    // - No readable registration time: the loader's stand-in, 1 January 2000, Riyadh, never the column's
    //   `DEFAULT now()`. With that, the migration's date was the date of registration, first in Q7, and a
    //   closed complaint stopped the whole load, closed before it was registered (`complaints_check`;
    //   mokawlon-2a's reviewer, B4).
    // - No readable deadline: `due_at` is required and has no default, so it stopped the load. It takes the
    //   deadline the register gives a case registered at that time, as `complaint_register` computes it;
    //   with no registration time either, the stand-in itself, so a screen can tell it is none.
    // - A decider named, an account here, and no readable decision time: `complaints_check1` stopped the load
    //   (the reviewer's B5). The closing time stands in, which the trigger that closed the case stamped
    //   seconds after the decision; on a case still open, the registration time, the earliest it can be.
    // - A pause beside a close: `complaints_check2` refuses the pair, and every server close clears the
    //   pause in the same write. It loads without the pause, as `processingOf` read it: a closed case is
    //   never paused.
    // - A closing time on an OPEN case (ETL-CLOSEDAT; rev11's CD-a on CLOSED-DECIDE): a moderator moved a closed
    //   case back to an open status, which Firebase's rule allows, and `onComplaintDecided` stamps `closedAt` only
    //   on a closure and never clears it. Firebase then froze the open case's clock at that time (`processingOf`
    //   reads `closedAt` whatever the status), and stamped a new one at the next closure. On this side an open
    //   case holds none: every door that opens one clears it (the تظلم) or refuses (0352), and `complaints_check2`
    //   refuses the pause a move to «awaitingComplainant» would set beside it. It loads without the closing time and
    //   without that closure's verdict and frozen duration (`met_sla`, `processing_minutes`, `processing_label`), as
    //   the تظلم leaves a reopened case; its clock runs from registration as the next closure would have counted it.
    //   The values are in the export.
    const registered = parseDate(data.createdAt);
    const registeredAt = registered ?? UNDATED_PHOTO_AT;
    if (registered === null) q.flag('registered_time_assumed');
    let dueAt = parseDate(data.dueAt);
    if (dueAt === null) {
      q.flag('due_time_assumed');
      dueAt = registered === null ? UNDATED_PHOTO_AT : (await sql.query(
        'SELECT add_business_days($1::timestamptz, complaint_sla_days())::text AS v', [registered])).rows[0].v;
    }
    // The time as read still dates the earlier decision when the decider's own time is missing (below).
    const closedRead = parseDate(data.closedAt);
    let closed = closedRead;
    // And the earlier closure's record with it (rev11's FEATURE REVIEW 24, F-1): the تظلم, the one door here that
    // reopens a case, clears `closed_at` and `met_sla` in one write, and only a closure writes them and the frozen
    // duration. Kept, Q2 and Q7 served the case late (the running clock) and on time (`met_sla`) at once.
    const reopened = closed !== null && OPEN.has(status.value);
    if (reopened) {
      q.flag('closed_time_dropped');
      closed = null;
    }
    const resolver = byPhone.get(data.resolvedBy) ?? null;
    let resolvedAt = parseDate(data.resolvedAt);
    if (resolvedAt === null && resolver) {
      q.flag('review_time_assumed');
      resolvedAt = closedRead ?? registeredAt;
    }
    let pausedSince = parseDate(data.slaPausedSince);
    if (pausedSince !== null && closed !== null) {
      q.flag('sla_pause_dropped');
      pausedSince = null;
    }
    const row = await insertRow(sql, 'complaints', {
      reg_year: year, reg_seq: seq, case_token: token,
      complainant_name: data.complainantName ?? null,
      complainant_phone: data.complainantPhone ?? null,
      complainant_email: data.complainantEmail || null,
      // Empty in both live rows. When one is present it arrives already
      // encrypted — `0130` takes `bytea`, never the key, because a function
      // that takes the KEK logs it on every validation failure.
      complainant_national_id_enc: null,
      against_id: byPhone.get(data.againstPhone) ?? null,
      against_phone: data.againstPhone || null,
      category: data.category,
      subject: data.subject ?? null,
      details: data.details ?? null,
      reference: data.reference || null,
      source: data.source || null,
      status: status.value,
      registered_at: registeredAt,
      due_at: dueAt,
      closed_at: closed,
      // `slaPausedMs` becomes an interval — the column is `interval`, not a
      // count of milliseconds, so the unit is in the type rather than in a name.
      sla_paused: data.slaPausedMs ? `${data.slaPausedMs} milliseconds` : null,
      sla_paused_since: pausedSince,
      processing_minutes: reopened ? null : data.processingMinutes ?? null,
      processing_label: reopened ? null : data.processingLabel || null,
      met_sla: !reopened && typeof data.metSla === 'boolean' ? data.metSla : null,
      appeal_count: data.appealCount ?? null,
      last_action: lastAction.value,
      resolution_note: data.resolutionNote || null,
      resolved_by: resolver,
      resolved_at: resolvedAt,
      intake_ip: data.ip || null,
      source_digest: dig.v,
    }, 'id, case_number',
       { category: 'complaint_category', status: 'complaint_status',
         last_action: 'complaint_action', sla_paused: 'interval', intake_ip: 'inet' });

    // The generated column must reproduce the number the complainant holds.
    // Checked here as well as in the verifier, because a mismatch means the
    // parse was wrong and the rest of this row is built on it.
    const original = data.caseNumber ?? d.id;
    if (parts && row.case_number !== original) {
      throw new Error(
        `case number changed in migration: ${original} became ${row.case_number}. `
        + 'A register cannot answer for a number it altered.');
    }

    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'complaints',$2,$3)`, [d.path, row.id, runId]);
    maxSeq.set(year, Math.max(maxSeq.get(year) ?? 0, seq));

    // A parked entry is named by its place in the source list, not by how many loaded before it: two
    // in a row were both `[1]` (LB-4).
    let n = 0;
    for (const [i, t] of (Array.isArray(data.timeline) ? data.timeline : []).entries()) {
      if (!t || typeof t !== 'object') {
        await q.addPart(source, `${d.path}#timeline[${i + 1}]`, 'bad_element',
                        'a timeline entry that is not a map', JSON.stringify(t),
                        'partial_document');
        continue;
      }
      // A stage with no status is received, as the app showed it (`ComplaintStatus.fromKey`), not the
      // complaint's status: the record of what was done does not borrow a later state (rev, LB-2d).
      const tStatus = readEnum(COMPLAINT_STATUS, t.status);
      const tAction = readEnum(COMPLAINT_ACTION, t.action);
      const tActor = readEnum(COMPLAINT_ACTOR, t.actor);
      if (!asWritten(tStatus, t.status) || !asWritten(tAction, t.action) || !asWritten(tActor, t.actor)) enumsUnknown = true;
      // Two shapes only a hand edit makes, since every server write dates its stage and writes a
      // complainant's with `by: ''` (rev, LB-2e). A stage with no readable time takes the loader's
      // stand-in, never the column's `DEFAULT now()`: the migration's date is not the date of an
      // action. And a complainant's stage loads unsigned, since only the platform's stages carry a signer
      // (`complaint_timeline_check`), where one once stopped the whole load: flagged when it named anyone,
      // an account here or not, since the export is then where that name is (mokawlon-2a's reviewer, B3).
      const at = parseDate(t.at);
      if (at === null) stageUndated = true;
      const signer = byPhone.get(t.by) ?? null;
      const complainants = tActor.value === 'complainant';
      if (complainants && t.by !== undefined && t.by !== null && String(t.by).trim() !== '') signerDropped = true;
      await insertRow(sql, 'complaint_timeline', {
        complaint_id: row.id, ordinal: ++n,
        status: tStatus.value, action: tAction.value,
        actor: tActor.value, by_id: complainants ? null : signer,
        note: t.note || null, at: at ?? UNDATED_PHOTO_AT,
        // Every Firestore entry is public BY CONSTRUCTION, not by judgement (0276, c8 checked it
        // against the source): the one internal note class — a conflicted decision's admission —
        // is a 0130 invention; `backend/functions/complaints.js` has no conflict concept at all,
        // so no exported entry can be one.
        public: true,
      }, null, { status: 'complaint_status', action: 'complaint_action',
                 actor: 'complaint_actor' });
      timeline++;
    }
    if (enumsUnknown) q.flag('enum_value_unknown');
    if (stageUndated) q.flag('stage_time_assumed');
    if (signerDropped) q.flag('stage_signer_dropped');

    let e = 0;
    for (const [i, f] of (Array.isArray(data.evidence) ? data.evidence : []).entries()) {
      if (!f || typeof f !== 'object') {
        await q.addPart(source, `${d.path}#evidence[${i + 1}]`, 'bad_element',
                        'an evidence entry that is not a map', JSON.stringify(f),
                        'partial_document');
        continue;
      }
      // Firebase Storage held the file: a loaded row is complete at its own moment (0277). A file with no
      // readable time, which only a hand edit makes (every server write dates one, `at: stamp`), is complete
      // at the loader's stand-in. Without one it would load incomplete at the column's `DEFAULT now()`: an
      // upload nobody finished, which the complainant's tracking page hides at once and the worker's sweep
      // deletes an hour later, the stored file and then its row (mokawlon-2a's reviewer, B1).
      const fileAt = parseDate(f.at);
      if (fileAt === null) evidenceUndated = true;
      await insertRow(sql, 'complaint_evidence', {
        completed_at: fileAt ?? UNDATED_PHOTO_AT,
        complaint_id: row.id, ordinal: ++e,
        object_path: evidenceKey(f.path, row.case_number), name: f.name ?? null,
        content_type: f.contentType ?? null, bytes: f.bytes ?? null,
        at: fileAt ?? UNDATED_PHOTO_AT,
      });
      evidence++;
    }
    if (evidenceUndated) q.flag('evidence_time_assumed');
    loaded++;
  }

  // The counter, last. Leaving it behind hands a number that is already in the
  // register to the next complainant — and «رقم قيد الشكوى» is what the
  // complainant quotes and what REGA reads.
  for (const [year, seq] of maxSeq) {
    await sql.query(
      `INSERT INTO complaint_counters (reg_year, seq) VALUES ($1,$2)
       ON CONFLICT (reg_year) DO UPDATE SET seq = greatest(complaint_counters.seq, $2),
                                            updated_at = now()`,
      [year, seq]);
  }

  log(`  complaints=${loaded} timeline=${timeline} evidence=${evidence}`);
  log(`  counters: ${[...maxSeq].map(([y, s]) => `${y}=${s}`).join(' ') || 'unchanged'}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length, loaded, quarantined: q.total, flags: q.flags };
}

/** `MK-2026-000001` or `MK-2026-000001-A7K2`. */
export function parseCaseNumber(s) {
  const m = /^MK-(\d{4})-(\d{6})(?:-([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}))?$/.exec(String(s ?? ''));
  return m ? { year: Number(m[1]), seq: Number(m[2]), token: m[3] ?? null } : null;
}

/**
 * `complaintEvidence/MK-2026-000001/1.png` → `evidence/MK-2026-000001/1.png`.
 *
 * The bucket prefix changes with the migration — MinIO holds `evidence/`,
 * Firebase Storage held `complaintEvidence/` — and `complaint_evidence_guard`
 * refuses any key that does not begin `evidence/{case_number}/`. That guard is
 * not fussiness about naming: a CHECK sees only its own row, so the shape
 * could say «evidence/MK-…» while naming somebody else's case, and this is
 * what makes the table safe rather than merely well-formed.
 *
 * A path that does not match the expected shape is rebuilt from the case
 * number and the file's own name rather than passed through, because passing
 * it through means the row is refused and the evidence is lost — and evidence
 * is the one thing in this table that cannot be reconstructed later.
 */
export function evidenceKey(path, caseNumber) {
  const want = `evidence/${caseNumber}/`;
  const s = String(path ?? '');
  if (s.startsWith(want)) return s;
  const tail = s.split('/').pop() || 'file';
  return want + tail;
}
