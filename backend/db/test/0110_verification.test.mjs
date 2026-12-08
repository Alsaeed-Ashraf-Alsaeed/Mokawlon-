// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0110_verification.sql`.
//
// The badge is the one field in this database that customers act on, so the
// tests are mostly about who cannot write it. The rest are the two defects the
// Cloud Functions had to be rewritten to fix — a trigger that fired on its own
// mirror write, and a moderator's name left on a decision they never took —
// asked here as questions about the schema rather than about a handler.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const DART = 'mobile-app/lib/data/models/verification.dart';
const FUNCS = 'backend/functions/index.js';
const SQL = 'backend/db/migrations/0110_verification.sql';

let db, cols;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

let seq = 0;
const contractor = async () => (await db.query(
  `INSERT INTO accounts (phone, name) VALUES ($1,'مؤسسة البناء الحديث') RETURNING id`,
  [`+9665610${String(++seq).padStart(4, '0')}`])).rows[0].id;

/** A submission as the form writes one: the seven fields the create rule pins. */
async function submit(over = {}) {
  const id = over.account_id ?? await contractor();
  const base = { account_id: id, contractor_name: 'مؤسسة البناء الحديث',
                 document: 'commercialRegistration', document_number: '1010101010', ...over };
  const withDoc = base.document_ordinal !== null;
  delete base.document_ordinal;
  await db.query('BEGIN');
  try {
    if (withDoc) {
      await db.query(
        `INSERT INTO verification_documents (account_id, ordinal, object_path)
         VALUES ($1, 1, $2)`, [id, `verification/${id}/cr.jpg`]);
      base.document_ordinal = 1;
    }
    const k = Object.keys(base);
    await db.query(
      `INSERT INTO verification_requests (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)})`,
      Object.values(base));
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
// The sign-in each elevation was made on: a moderator acts through one, and the
// database has to be told which.
const sessionOf = new Map();
async function elevate() {
  const mod = await contractor();
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const session = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
     RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1,$2, now() + interval '1 hour')`, [mod, session]);
  sessionOf.set(mod, session);
  return mod;
}
const badge = (id) => one(
  `SELECT verification_status::text AS v FROM accounts WHERE id=$1`, [id]);
const state = async (id) => (await db.query(
  `SELECT status::text, note, decided_by, decided_at, submissions, last_scan_at,
          registry_outcome::text, number_well_formed, document_digits
     FROM verification_requests WHERE account_id=$1`, [id])).rows[0];
/** The worker's claim, taken as it must be before an answer counts, and its id,
 *  which every answer carries. A window the request already spent is aged first,
 *  so a test about an answer is not refused for a cooldown it is not about. */
async function claimFor(id, submissions) {
  await db.query(`UPDATE verification_requests
                     SET last_scan_at = now() - verification_scan_cooldown() - interval '1 second'
                   WHERE account_id = $1 AND last_scan_at IS NOT NULL`, [id]);
  const n = submissions ?? (await state(id)).submissions;
  const claim = await one('SELECT verification_claim_scan($1, $2) AS v', [id, n]);
  assert.ok(claim, 'the claim an answer needs was not won');
  return claim;
}
/** A claim with the scan a confirmation needs already filed: one that worked and
 *  matched, so a test about the registry starts where the worker would on the
 *  ordinary path. A request with no document gets none. */
async function claimScanned(id, submissions) {
  const claim = await claimFor(id, submissions);
  const ordinal = await one('SELECT document_ordinal AS v FROM verification_requests WHERE account_id = $1', [id]);
  if (ordinal != null) {
    assert.equal(await one(`SELECT verification_record_scan($1, $2, $3, true, true, 'match') AS v`,
      [id, claim, ordinal]), true, 'the scan a confirmation needs was not filed');
  }
  return claim;
}

// ---------------------------------------------------------------------------

describe('VerificationRules is one function now, not three copies', () => {
  test('the numbers are the ones the Dart names', () => {
    const dart = read(DART);
    const cr = Number(/crLength = (\d+)/.exec(dart)[1]);
    const lo = Number(/minFreelanceLength = (\d+)/.exec(dart)[1]);
    const hi = Number(/maxFreelanceLength = (\d+)/.exec(dart)[1]);
    assert.deepEqual([cr, lo, hi], [10, 6, 20]);
    const sql = read(SQL);
    assert.match(sql, new RegExp(`length\\(verification_digits\\(raw\\)\\) <> ${cr}`));
    assert.match(sql, new RegExp(`NOT BETWEEN ${lo} AND ${hi}`));
  });

  test('and so are the Arabic sentences the contractor is shown', () => {
    // Ported verbatim: a contractor rejected by the schema must read the same
    // words as one rejected by the client, or the two look like two products.
    const dart = read(DART);
    for (const m of ["'أدخل رقم الوثيقة'", "'رقم الوثيقة غير صحيح'"]) {
      assert.ok(dart.includes(m), `${m} is not in the Dart any more`);
      assert.ok(read(SQL).includes(m.slice(1, -1)), `${m} is not in the SQL`);
    }
    assert.match(dart, /رقم السجل التجاري يتكون من \$crLength أرقام/);
    assert.ok(read(SQL).includes('رقم السجل التجاري يتكون من 10 أرقام'));
  });

  test('a pasted number with spaces and dashes is a number', async () => {
    assert.equal(await one("SELECT verification_digits('10-1010 1010') AS v"), '1010101010');
    // "rejecting that would be pedantry, not validation"
    assert.equal(await one(
      "SELECT verification_number_ok('commercialRegistration','10-1010 1010') AS v"), true);
  });

  test('and so is one typed on an Arabic keyboard', async () => {
    assert.equal(await one("SELECT verification_digits('١٠١٠١٠١٠١٠') AS v"), '1010101010');
  });

  test('nine digits is not a commercial registration', async () => {
    assert.equal(await one(
      "SELECT verification_number_ok('commercialRegistration','101010101') AS v"), false);
    assert.equal(await one(
      "SELECT verification_number_ok('freelanceCertificate','101010101') AS v"), true);
  });

  test('an empty number says so before it says anything else', async () => {
    assert.equal(await one(
      "SELECT verification_number_problem('commercialRegistration','---') AS v"),
      'أدخل رقم الوثيقة');
  });
});

describe('a client may only ever ask', () => {
  test('the model says why', () => {
    // In the past tense since the app went API-only (2 Nov 2026): it is the Firebase
    // build's reason, kept where the model is.
    assert.match(read(DART), /every field a client could write was a field a\s*\/\/\/ client could lie about/);
  });

  test('a submission is born pending, whatever it claims', async () => {
    for (const over of [{ status: 'verified' }, { note: 'موثق' }, { last_scan_at: new Date() }]) {
      await assert.rejects(() => submit(over), (e) => e.code === '23514',
        `insert accepted ${Object.keys(over)[0]}`);
    }
    const id = await submit();
    const r = await state(id);
    assert.equal(r.status, 'pending');
    assert.equal(r.note, 'تم استلام طلبك وهو قيد المراجعة');
    assert.equal(await badge(id), 'pending');
  });

  test('and the badge is not a column the application role can write', async () => {
    for (const col of ['verification_status', 'verified_at', 'verification_note']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','accounts',$1,'UPDATE') AS v`, [col]),
        false, `accounts.${col} is writable by the app role`);
    }
  });

  test('and the application role holds exactly the columns a contractor writes, and no others', async () => {
    // Stated here, independently of the lock calls. Reading the list out of the
    // `app_lock_cols` call made a column dropped from that call vanish from the
    // test at the same moment, so the test could not see the one change it was
    // for (the three lock-list mutations survived it). A typed list beside the
    // lock calls had the opposite gap: it missed `scan_claimed_submissions` the
    // round it was added (`mokawlon-e6`). So every column the table actually has
    // is held to this map, in both directions. A server-owned column the app can
    // suddenly write fails, and so does a new column nobody declared either way.
    // 0180's write-surface check compares table-level grants, which a single
    // column never moves.
    // RE-DECIDED in 0284 (c8, batch 46a, built): the door is the only writer. With direct
    // INSERT a contractor assembled a pending ask pointing at ANOTHER contractor's file, no
    // upload behind it — and 46b serves that path to the moderator. So the app role writes
    // NOTHING here; `verification_submit` and `verification_withdraw` do.
    const WRITES = {
      verification_requests: { update: [], insert: [] },
      verification_documents: { update: [], insert: [] },
    };
    for (const [table, allowed] of Object.entries(WRITES)) {
      const { rows } = await db.query(
        `SELECT column_name AS col,
                has_column_privilege('mokawlon_app', table_name, column_name, 'UPDATE') AS upd,
                has_column_privilege('mokawlon_app', table_name, column_name, 'INSERT') AS ins
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND is_generated <> 'ALWAYS'`, [table]);
      assert.ok(rows.length >= 10, `${table}: read ${rows.length} columns from the catalogue`);
      for (const { col, upd, ins } of rows) {
        assert.equal(upd, allowed.update.includes(col),
          upd ? `${table}.${col} is writable by the app role and nobody said it should be`
              : `${table}.${col} is no longer writable by the app role`);
        assert.equal(ins, allowed.insert.includes(col),
          ins ? `${table}.${col} can be set on insert by the app role and nobody said it should be`
              : `${table}.${col} can no longer be set on insert by the app role`);
      }
    }
  });

  test('but the submission itself stays the contractor’s own words — through the door, since 0284', async () => {
    for (const col of ['contractor_name', 'document', 'document_number',
                       'document_ordinal', 'submitted_at']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','verification_requests',$1,'UPDATE') AS v`,
        [col]), false, `${col} is writable by the app role without the door`);
    }
    assert.equal(await one(`SELECT has_function_privilege('mokawlon_app', 'verification_submit(verification_document,text,uuid)', 'EXECUTE') AS v`), true);
  });

  test('a malformed number is refused for free, and says which way', async () => {
    const id = await submit({ document_number: '123' });
    const r = await state(id);
    assert.equal(r.status, 'rejected');
    assert.equal(r.note, 'رقم السجل التجاري يتكون من 10 أرقام');
    assert.equal(r.number_well_formed, false);
    assert.equal(await badge(id), 'rejected');
    // And it is never worth paying to corroborate one.
    assert.equal(await one('SELECT verification_claim_scan($1, 1) AS v', [id]), null);
    assert.equal((await state(id)).last_scan_at, null, 'a refused claim spent a window');
  });
});

describe('the ask is a door with a checked upload (0283)', () => {
  /** A completed `verification_doc` upload of `id`'s, as U1/U2 leave one. */
  const upload = async (id, over = {}) => (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
     VALUES ($1, 'verification_doc', $2, 'application/pdf', 2048, ${over.pending ? 'NULL' : 'now()'}) RETURNING id`,
    [id, `verification/${id}/${crypto.randomUUID()}.pdf`])).rows[0].id;
  const asMe = async (id, sql, params = []) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
      const out = (await db.query(sql, params)).rows[0]; await db.query('COMMIT'); return out;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const submitDoor = (id, number, u, doc = 'commercialRegistration') =>
    asMe(id, `SELECT * FROM verification_submit($1::verification_document, $2, $3)`, [doc, number, u]);

  test('the key is copied from the upload the store confirmed; not mine, not completed, or filed already is refused; the trigger decides the rest', async () => {
    const id = await contractor(); const stranger = await contractor();
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [id, stranger]);
    const u = await upload(id);
    assert.equal((await submitDoor(stranger, '1010101010', u)).outcome, 'unknown_document', 'somebody else\'s upload was filed');
    assert.equal((await submitDoor(id, '1010101010', await upload(id, { pending: true }))).outcome, 'unknown_document', 'an unfinished upload was filed');
    const first = await submitDoor(id, '1010101010', u);
    assert.deepEqual([first.outcome, first.status, first.note, first.submissions], ['submitted', 'pending', 'تم استلام طلبك وهو قيد المراجعة', 1]);
    const { rows: [d] } = await db.query('SELECT object_path, upload_id, bytes FROM verification_documents WHERE account_id = $1 AND ordinal = 1', [id]);
    assert.equal(d.upload_id, u); assert.equal(d.object_path, (await db.query('SELECT object_key FROM uploads WHERE id = $1', [u])).rows[0].object_key); assert.equal(Number(d.bytes), 2048);
    assert.equal(await badge(id), 'pending');
    assert.equal((await submitDoor(id, '1010101010', u)).outcome, 'duplicate_document');
    // A resubmission through the door is counted, and a malformed number refused for free.
    const again = await submitDoor(id, '123', await upload(id));
    assert.deepEqual([again.outcome, again.status, again.submissions, again.note], ['submitted', 'rejected', 2, 'رقم السجل التجاري يتكون من 10 أرقام']);
    assert.equal(await one('SELECT document_ordinal AS v FROM verification_requests WHERE account_id = $1', [id]), 2);
    // A customer has no ask; a caller with no session is refused by name.
    const customer = (await db.query(`INSERT INTO accounts (phone, name) VALUES ('+966561099001','عميل') RETURNING id`)).rows[0].id;
    assert.equal((await submitDoor(customer, '1010101010', await upload(customer))).outcome, 'not_a_contractor');
    await assert.rejects(() => db.query(`SELECT * FROM verification_submit('commercialRegistration', '1010101010', $1)`, [u]), (e) => e.constraint === 'signed_in');
  });

  test('a referenced document is not a detached upload; a pending ask is withdrawn, a decided one is not', async () => {
    const worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.connect();
    try {
      const id = await contractor();
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      const u = await upload(id);
      assert.equal((await submitDoor(id, '1010101010', u)).outcome, 'submitted');
      // The GUARD, behind 0304's invariant: the document let go while the request still holds it — a
      // state no door can build any more — is still not swept. Then taken back, so the withdrawal's own
      // release is what the assertions below measure.
      await letGoWhileHeld(db, u);
      assert.ok(!(await worker.query('SELECT id FROM uploads_detached(200)')).rows.some((r) => r.id === u), 'the sweep listed a document a request holds');
      await db.query('UPDATE uploads SET detached_at = NULL WHERE id = $1', [u]);
      assert.equal((await asMe(id, 'SELECT * FROM verification_withdraw()')).outcome, 'withdrawn');
      assert.equal(await badge(id), 'unverified');
      // The withdrawn ask let its documents go (0284): the rows are gone, the upload is detached for the sweep, the slots are free.
      assert.equal(await one('SELECT count(*)::int AS v FROM verification_documents WHERE account_id = $1', [id]), 0, 'a withdrawn ask kept its documents');
      assert.ok(await one('SELECT detached_at AS v FROM uploads WHERE id = $1', [u]), 'the withdrawn document\'s upload was not let go');
      assert.equal((await asMe(id, 'SELECT * FROM verification_withdraw()')).outcome, 'none');
      assert.equal((await submitDoor(id, '12', await upload(id))).status, 'rejected');
      assert.equal((await asMe(id, 'SELECT * FROM verification_withdraw()')).outcome, 'decided');
    } finally { await worker.end(); }
  });
});

describe('the trigger does not fire on its own mirror write', () => {
  test('the function it replaces produced 167 notifications from one submission', () => {
    assert.match(read(FUNCS), /produced 167 notifications/);
  });

  test('a mirror write is not a resubmission', async () => {
    const id = await submit();
    await claimScanned(id);
    await db.query(`SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),'nameMismatch','مؤسسة البناء الحديث ذ.م.م')`,
                   [id]);
    const r = await state(id);
    assert.equal(r.submissions, 1, 'the mirror write counted as a submission');
    assert.equal(r.registry_outcome, 'nameMismatch');
    assert.equal(r.status, 'pending', 'a name mismatch escalates rather than refusing');
  });

  test('a new submitted_at is, and it resets every mirror', async () => {
    const id = await submit();
    await claimScanned(id);
    await db.query(`SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),'nameMismatch','X')`, [id]);
    await db.query('UPDATE verification_requests SET submitted_at=now() WHERE account_id=$1', [id]);
    const r = await state(id);
    assert.equal(r.submissions, 2);
    assert.equal(r.registry_outcome, null);
    assert.equal(r.status, 'pending');
    assert.equal(r.note, 'تم استلام طلبك وهو قيد المراجعة');
  });

  test('and it clears the moderator who decided the LAST one', async () => {
    // "a second badge write, a second inbox row, and an audit trail naming a
    // person who never looked at it."
    const id = await submit();
    const mod = await elevate();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, sessionOf.get(mod)]);
    await db.query(`SELECT verification_decide($1, 1,'rejected','الصورة غير واضحة')`, [id]);
    await db.query('COMMIT');
    assert.equal((await state(id)).decided_by, mod);
    await db.query('UPDATE verification_requests SET submitted_at=now() WHERE account_id=$1', [id]);
    const r = await state(id);
    assert.equal(r.decided_by, null, 'the previous verdict still names a moderator');
    assert.equal(r.decided_at, null);
  });
});

describe('the badge answers to the evidence it was given for', () => {
  // A request the registry confirmed: verified, and the badge with it.
  const confirmed = async () => {
    const id = await submit();
    await claimScanned(id);
    await db.query(
      `SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),'confirmed','مؤسسة البناء الحديث')`, [id]);
    assert.equal(await badge(id), 'verified');
    return id;
  };
  const submittedAt = async (id) => new Date(await one(
    'SELECT submitted_at AS v FROM verification_requests WHERE account_id=$1', [id]));

  test('changing anything that was checked sends the request and the badge back, and forgets the registry', async () => {
    // `mokawlon-90`: a verified contractor replaced the registration number
    // without moving `submitted_at`, and the early return kept the request and
    // the badge verified on a number nobody had checked. Each piece of the
    // evidence counts on its own, and the registry's answer goes with the
    // number it was about (`mokawlon-2f`).
    const cases = [
      ['the name', `contractor_name = 'مؤسسة أخرى للمقاولات'`, 'pending'],
      ['the kind of document', `document = 'freelanceCertificate'`, 'pending'],
      ['the number', `document_number = '1010101011'`, 'pending'],
      ['the number, to a malformed one', `document_number = '123'`, 'rejected'],
      ['the file', 'document_ordinal = 2', 'pending'],
    ];
    for (const [what, set, expected] of cases) {
      const id = await confirmed();
      const before = await submittedAt(id);
      await db.query(
        `INSERT INTO verification_documents (account_id, ordinal, object_path)
         VALUES ($1, 2, $2)`, [id, `verification/${id}/cr-2.jpg`]);
      await db.query(`UPDATE verification_requests SET ${set} WHERE account_id=$1`, [id]);
      const r = await state(id);
      assert.equal(r.status, expected, `changing ${what} left the request ${r.status}`);
      assert.equal(await badge(id), expected, `changing ${what} left the badge behind`);
      assert.equal(r.submissions, 2, `changing ${what} was not counted as a submission`);
      assert.equal(r.registry_outcome, null, `the registry's answer outlived a change of ${what}`);
      assert.equal(await one('SELECT verified_at AS v FROM accounts WHERE id=$1', [id]), null);
      assert.ok(await submittedAt(id) > before, `changing ${what} kept its old place in the queue`);
    }
  });

  test('a resubmission takes the badge back into review with it', async () => {
    // `UPDATE OF status, note` fired only when the statement named them, and a
    // resubmission names `submitted_at`: the request went back to pending in a
    // BEFORE trigger, and the profile stayed verified while it sat in the queue.
    const id = await confirmed();
    await db.query('UPDATE verification_requests SET submitted_at=now() WHERE account_id=$1', [id]);
    assert.equal((await state(id)).status, 'pending');
    assert.equal(await badge(id), 'pending',
      'the profile stayed verified while the request was in the queue');
    assert.equal(await one('SELECT verification_note AS v FROM accounts WHERE id=$1', [id]),
      'تم استلام طلبك وهو قيد المراجعة');
  });

  test('but a write that changes none of it is not a resubmission, and leaves the account row alone', async () => {
    const id = await confirmed();
    const version = () => one('SELECT xmin::text AS v FROM accounts WHERE id=$1', [id]);
    const before = await version();
    // The evidence written back as it was, and a mirror write of the kind the
    // worker makes. Neither moves the status or its note.
    await db.query(
      `UPDATE verification_requests
          SET contractor_name = contractor_name, document = document,
              document_number = document_number, document_ordinal = document_ordinal
        WHERE account_id=$1`, [id]);
    await db.query('UPDATE verification_requests SET last_scan_at = now() WHERE account_id=$1', [id]);
    const r = await state(id);
    assert.equal(r.status, 'verified');
    assert.equal(r.submissions, 1);
    assert.equal(r.registry_outcome, 'confirmed');
    assert.equal(await badge(id), 'verified');
    assert.equal(await version(), before,
      'a write that moved neither the status nor its note rewrote the account row');
  });
});

describe('a verdict lands on the submission it judged, or not at all', () => {
  // Each of these takes seconds or minutes, and the contractor's edits do not
  // wait: a moderator's open screen, the registry lookup, the OCR pass
  // (`mokawlon-2f`). Each now carries back what it read. The worker's answers
  // run on the worker's own login, as in production.
  let worker;
  before(async () => {
    worker = new pg.Client({ connectionString: (databaseUrl())
      .replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.connect();
  });
  after(() => worker?.end());
  const asWorker = async (sql, params) => (await worker.query(sql, params)).rows[0]?.v;
  const swap = (id) => db.query(
    `UPDATE verification_requests SET document_number = '1010101011' WHERE account_id = $1`, [id]);

  test('a moderator’s verdict on a request that changed after it was opened is refused', async () => {
    const id = await submit();
    const mod = await elevate();
    const decide = async (account, submissions) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                       [mod, sessionOf.get(mod)]);
        await db.query(`SELECT verification_decide($1, $2, 'verified')`, [account, submissions]);
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const opened = (await state(id)).submissions;
    await swap(id);
    await assert.rejects(() => decide(id, opened),
      (e) => e.code === '23514' && e.constraint === 'verification_replaced',
      'a verdict on the old number landed on the new one');
    assert.equal((await state(id)).status, 'pending');
    assert.equal(await badge(id), 'pending');
    // A request that does not exist is a different refusal.
    const nobody = await one('SELECT gen_random_uuid() AS v');
    await assert.rejects(() => decide(nobody, 1), (e) => e.code === '23503');
    // ...and the verdict on the submission as it now stands goes through.
    await decide(id, (await state(id)).submissions);
    assert.equal((await state(id)).status, 'verified');
    assert.equal(await badge(id), 'verified');
  });

  test('the registry’s answer about a number since replaced decides nothing, and moves no window', async () => {
    const id = await submit();
    const asked = (await state(id)).submissions;
    // The job claims before it pays, as the worker must.
    const claim = await asWorker('SELECT verification_claim_scan($1, $2) AS v', [id, asked]);
    assert.ok(claim, 'the claim was not won');
    const claimed = (await state(id)).last_scan_at;
    await swap(id);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'مؤسسة البناء الحديث')::text AS v`,
      [id, claim]), null, 'a stale answer was recorded');
    const r = await state(id);
    assert.equal(r.status, 'pending', 'a confirmation of the old number verified the new one');
    assert.equal(r.registry_outcome, null);
    assert.equal(await badge(id), 'pending');
    assert.deepEqual(r.last_scan_at, claimed, 'an answer moved the window its claim opened');
    const fresh = await claimScanned(id, r.submissions);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'مؤسسة البناء الحديث')::text AS v`,
      [id, fresh]), 'verified');
  });

  test('a scan is filed under the file and submission it read, not whatever the request points at when it returns', async () => {
    const id = await submit();
    const read = await state(id);
    const claim = await asWorker('SELECT verification_claim_scan($1, $2) AS v', [id, read.submissions]);
    assert.ok(claim, 'the claim was not won');
    const claimed = (await state(id)).last_scan_at;
    await db.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 2, $2)`,
      [id, `verification/${id}/cr-2.jpg`]);
    await db.query('UPDATE verification_requests SET document_ordinal = 2 WHERE account_id = $1', [id]);
    const docs = async () => (await db.query(
      `SELECT scanned_at IS NOT NULL AS scanned, scan_matched
         FROM verification_documents WHERE account_id = $1 ORDER BY ordinal`, [id])).rows;
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, false, 'number not found') AS v`,
      [id, claim]), false, 'a stale scan was recorded');
    assert.deepEqual((await docs()).map((d) => d.scanned), [false, false],
      'a stale scan was filed under a file');
    const r = await state(id);
    assert.equal(r.status, 'pending', 'a mismatch on the old file rejected the new one');
    assert.deepEqual(r.last_scan_at, claimed, 'an answer moved the window its claim opened');
    // Under a claim for the current submission, so that only the file can refuse
    // what follows.
    const current = await claimFor(id, r.submissions);
    // The current submission, but a file the request no longer names: refused
    // too, or a mismatch on file 1 would reject a submission that points at
    // file 2 (`mokawlon-e6`).
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, false, 'number not found') AS v`,
      [id, current]), false, 'a scan of a file the request no longer names was filed');
    assert.deepEqual((await docs()).map((d) => d.scanned), [false, false]);
    assert.equal((await state(id)).status, 'pending');
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 2, true, true, 'match') AS v`, [id, current]), true);
    assert.deepEqual((await docs()).map((d) => [d.scanned, d.scan_matched]), [[false, null], [true, true]]);
  });

  test('a scan that returns while a resubmission is committing waits for it, then files nothing', async () => {
    // The check and the writes after it were separate statements, so a
    // resubmission that committed between them was rejected on the old
    // number's mismatch (`mokawlon-e6`). Here the resubmission holds the row
    // while the answer arrives: the answer has to wait for it, and then see it.
    const id = await submit();
    const asked = (await state(id)).submissions;
    // Claimed, so that only the resubmission can refuse this answer.
    const claim = await claimFor(id, asked);
    const contractorSide = new pg.Client({ connectionString: databaseUrl() });
    await contractorSide.connect();
    try {
      await contractorSide.query('BEGIN');
      await contractorSide.query(
        `UPDATE verification_requests SET document_number = '1010101011' WHERE account_id = $1`, [id]);
      let settled = false;
      const answer = worker.query(
        `SELECT verification_record_scan($1, $2, 1, true, false, 'number not found') AS v`, [id, claim])
        .then((r) => r.rows[0].v).finally(() => { settled = true; });
      answer.catch(() => {});
      // Until the answer is waiting on the row, or has finished without
      // waiting, which is the defect, and the assertions below say so.
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if (await one('SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
                      [worker.processID])) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await contractorSide.query('COMMIT');
      assert.equal(await answer, false, 'an answer about the replaced number was filed');
    } finally {
      await contractorSide.query('ROLLBACK').catch(() => {});
      await contractorSide.end();
    }
    const r = await state(id);
    assert.equal(r.submissions, asked + 1);
    assert.equal(r.status, 'pending', 'the resubmission was rejected on the old number’s mismatch');
    assert.equal(await one(
      `SELECT scanned_at IS NOT NULL AS v FROM verification_documents
        WHERE account_id = $1 AND ordinal = 1`, [id]), false,
      'the old answer was filed under the file the resubmission kept');
  });

  test('an answer with no claim behind it counts for nothing', async () => {
    // "The claim is the charge" was a rule the worker kept, not one the table
    // did: an unclaimed registry confirmation verified, and an unclaimed scan
    // was filed (`mokawlon-2f`).
    const id = await submit();
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, gen_random_uuid(), 'confirmed', 'مؤسسة البناء الحديث')::text AS v`, [id]),
      null, 'a registry answer with no claim verified the request');
    assert.equal(await badge(id), 'pending');
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, gen_random_uuid(), 1, true, false, 'number not found') AS v`, [id]), false,
      'a scan with no claim was filed');
    assert.equal((await state(id)).status, 'pending');
    // Nor does a NULL claim, which names none.
    await assert.rejects(() => asWorker(
      `SELECT verification_record_scan($1, NULL, 1, true, true, 'match') AS v`, [id]),
      (e) => e.code === '22023');
    // ...and the same answers under a claim count. The worker carries the id it
    // was given: it cannot read the request row to look one up, which is right.
    const claim = await claimFor(id);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, claim]), true);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'مؤسسة البناء الحديث')::text AS v`, [id, claim]),
      'verified');
  });

  test('nor does one under a claim for another submission, or one whose window has closed', async () => {
    const id = await submit();
    const before = await claimFor(id, 1);
    await swap(id);
    const current = (await state(id)).submissions;
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, before]), false,
      'an answer rode on a claim made for the submission before');
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [id, before]), null);
    // Claimed for the current submission, and then the window closes before the answer lands.
    const late = await claimFor(id, current);
    await db.query(`UPDATE verification_requests
                       SET last_scan_at = now() - verification_scan_cooldown() - interval '1 second'
                     WHERE account_id = $1`, [id]);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, late]), false,
      'an answer landed after its window closed');
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [id, late]), null);
    assert.equal(await badge(id), 'pending');
  });

  test('and a claim that was overtaken is not the claim any more', async () => {
    // A job claimed and hung past its window; another job claimed the same
    // submission and paid again. The first job's late answer used to count under
    // the second's window, and decide the request (`mokawlon-2f`).
    const id = await submit();
    const a = await claimFor(id);
    const b = await claimFor(id);
    assert.notEqual(a, b, 'two claims in successive windows share an id');
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, false, 'number not found') AS v`, [id, a]), false,
      "an overtaken claim's scan was filed");
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [id, a]), null,
      "an overtaken claim's registry answer counted");
    assert.equal((await state(id)).status, 'pending');
    assert.equal(await one(
      'SELECT scanned_at IS NULL AS v FROM verification_documents WHERE account_id = $1', [id]), true);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, b]), true);
  });

  test('a scan answer on a request already decided files nothing', async () => {
    // A verdict can land while the paid job is out, and the scan used to file
    // under it: "does not match" under a verified badge, or the evidence an
    // automatic rejection rested on rewritten (`mokawlon-2f`).
    const scanned = (id) => one(
      'SELECT scanned_at IS NOT NULL AS v FROM verification_documents WHERE account_id = $1', [id]);
    const id = await submit();
    const claim = await claimFor(id);
    await db.query(`UPDATE verification_requests SET status = 'verified', decided_at = now()
                     WHERE account_id = $1`, [id]);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, false, 'number not found') AS v`, [id, claim]), false,
      'a scan filed onto a verdict');
    assert.equal(await scanned(id), false);
    assert.equal((await state(id)).status, 'verified');
    // The registry's own verdict, reached after a scan that failed: a worked retry
    // under the same claim still does not file onto it.
    const other = await submit();
    const second = await claimFor(other);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, false, NULL, 'the provider was down') AS v`, [other, second]), true);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'notFound')::text AS v`, [other, second]), 'rejected');
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [other, second]), false,
      'a scan filed onto an automatic rejection');
    assert.equal(await one(
      'SELECT scan_ok AS v FROM verification_documents WHERE account_id = $1', [other]), false,
      'the evidence under a verdict changed');
  });

  test('one claim pays for one answer of each kind: a scan, and then the registry', async () => {
    // One claim pays for both calls, so "one answer that counts" is one of each.
    // Counted across both, a matching scan would refuse the confirmation that
    // follows it, and nothing would ever verify on its own (`mokawlon-2f`).
    const id = await submit();
    const claim = await claimFor(id);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, claim]), true);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [id, claim]), 'verified');
    // And the registry's slot is its own: after a scan that worked, a name
    // mismatch stays pending, and a second registry answer under the claim is refused.
    const other = await submit();
    const second = await claimFor(other);
    assert.equal(await asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [other, second]), true);
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'nameMismatch', 'X')::text AS v`, [other, second]), 'pending');
    assert.equal(await asWorker(
      `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [other, second]), null);
  });

  test('the decision takes both answers under one claim, in either order', async () => {
    // The scan is the one check that the image shows the number typed; a real
    // company's number and registered name are public, and the registry confirms
    // them for anyone. So a confirmation verifies only together with a scan that
    // worked under the same claim, whichever of the two arrives second
    // (`mokawlon-2f`, `mokawlon-e6`).
    const scan = (id, claim, ok, matched, note) => asWorker(
      `SELECT verification_record_scan($1, $2, 1, $3, $4, $5) AS v`, [id, claim, ok, matched, note]);
    const registry = (id, claim, outcome) => asWorker(
      `SELECT verification_record_registry($1, $2, $3, 'X')::text AS v`, [id, claim, outcome]);

    // The registry first: recorded, and waiting for a scan that works.
    const first = await submit();
    const c1 = await claimFor(first);
    assert.equal(await registry(first, c1, 'confirmed'), 'pending', 'a confirmation took the badge before any scan');
    assert.equal((await state(first)).registry_outcome, 'confirmed');
    // The queue says what the registry's answer decided, which is nothing yet (`mokawlon-2f`).
    const decision = (id) => one(
      'SELECT registry_decision::text AS v FROM verification_queue WHERE account_id = $1', [id]);
    assert.equal(await decision(first), null, 'the queue read a held confirmation as a verdict');
    assert.equal(await scan(first, c1, false, null, 'the provider was down'), true);
    assert.equal((await state(first)).status, 'pending', 'a failed scan completed the pair');
    assert.equal(await scan(first, c1, true, true, 'match'), true);
    assert.equal((await state(first)).status, 'verified', 'the pair was complete and nothing decided');
    assert.equal(await decision(first), 'verified');
    assert.equal(await badge(first), 'verified');

    // The scan first, failing; then the registry; then the scan retried (`mokawlon-2f`).
    const retried = await submit();
    const c2 = await claimFor(retried);
    assert.equal(await scan(retried, c2, false, null, 'the provider was down'), true);
    assert.equal(await registry(retried, c2, 'confirmed'), 'pending');
    assert.match((await state(retried)).note, /المراجعة اليدوية/);
    assert.equal(await scan(retried, c2, true, true, 'match'), true);
    assert.equal((await state(retried)).status, 'verified');

    // A mismatch is the veto, whatever the registry said first, and its evidence stays.
    const vetoed = await submit();
    const c3 = await claimFor(vetoed);
    assert.equal(await registry(vetoed, c3, 'confirmed'), 'pending');
    assert.equal(await scan(vetoed, c3, true, false, 'number not found'), true);
    assert.equal((await state(vetoed)).status, 'rejected');
    assert.equal(await decision(vetoed), null, 'the queue showed a confirmation the scan overruled as a verdict');
    assert.equal(await one('SELECT scan_matched AS v FROM verification_documents WHERE account_id = $1', [vetoed]), false);

    // No document: a confirmation waits for a person, the queue says why nobody
    // approved it automatically, and a rejection applies as it is.
    const bare = await submit({ document_ordinal: null });
    assert.equal(await registry(bare, await claimFor(bare), 'confirmed'), 'pending',
      'a confirmation took the badge with no document at all');
    const queued = (await db.query(
      `SELECT registry_outcome::text AS outcome, document_scanned FROM verification_queue WHERE account_id = $1`,
      [bare])).rows[0];
    assert.deepEqual(queued, { outcome: 'confirmed', document_scanned: false });
    // A person approving it is the person's decision, not the registry's (`mokawlon-e6`).
    const approver = await elevate();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                     [approver, sessionOf.get(approver)]);
      await db.query(`SELECT verification_decide($1, 1, 'verified')`, [bare]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await state(bare)).status, 'verified');
    assert.equal(await decision(bare), null, 'the queue credited the registry with a moderator’s approval');
    const refused = await submit({ document_ordinal: null });
    assert.equal(await registry(refused, await claimFor(refused), 'notFound'), 'rejected');
    assert.equal(await decision(refused), 'rejected', 'the queue hid a rejection the registry made');
  });

  test('and an answer under an earlier claim does not complete this one', async () => {
    const scan = (id, claim) => asWorker(
      `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, claim]);
    const registry = (id, claim, outcome) => asWorker(
      `SELECT verification_record_registry($1, $2, $3, 'X')::text AS v`, [id, claim, outcome]);
    const scanned = await submit();
    assert.equal(await scan(scanned, await claimFor(scanned)), true);
    assert.equal(await registry(scanned, await claimFor(scanned), 'confirmed'), 'pending',
      "an earlier claim's scan stood in for this one");
    // Held beside a scan that matched, so the note blames nothing (`mokawlon-2f`).
    assert.equal((await state(scanned)).note,
      await one(`SELECT note_ar AS v FROM registry_decisions WHERE outcome = 'nameMismatch'`),
      'the held note said the image was unreadable beside a scan that matched');
    const confirmed = await submit();
    assert.equal(await registry(confirmed, await claimFor(confirmed), 'confirmed'), 'pending');
    assert.equal(await scan(confirmed, await claimFor(confirmed)), true);
    assert.equal((await state(confirmed)).status, 'pending', "an earlier claim's confirmation stood in for this one");
  });

  test('two answers in flight together still decide together', async () => {
    // Each answer reads the other's evidence before it writes, so each takes the
    // request's lock first: a registry answer that arrives while the scan is
    // being filed waits for it, and then sees it (`mokawlon-2f`).
    const id = await submit();
    const claim = await claimFor(id);
    const scanSide = new pg.Client({ connectionString: databaseUrl() });
    await scanSide.connect();
    try {
      await scanSide.query('BEGIN');
      assert.equal((await scanSide.query(
        `SELECT verification_record_scan($1, $2, 1, true, true, 'match') AS v`, [id, claim])).rows[0].v, true);
      let settled = false;
      const answer = worker.query(
        `SELECT verification_record_registry($1, $2, 'confirmed', 'X')::text AS v`, [id, claim])
        .then((r) => r.rows[0].v).finally(() => { settled = true; });
      answer.catch(() => {});
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if ((await scanSide.query(
          'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
          [worker.processID])).rows[0].v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await scanSide.query('COMMIT');
      assert.equal(await answer, 'verified', 'the registry decided without the scan filed beside it');
    } finally {
      await scanSide.query('ROLLBACK').catch(() => {});
      await scanSide.end();
    }
  });
});

describe('one claim buys one answer that counts', () => {
  // An answer did not use up its claim, so inside one window a second, different
  // answer was still filed: a retry path or a second worker could turn a match
  // into a rejection, or a name mismatch into a badge (`mokawlon-e6`). A failure
  // is not an answer, so it leaves room for one.
  const scanWith = (id, ok, matched, note) => db.query(
    'SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, $2, $3, $4) AS v', [id, ok, matched, note])
    .then((r) => r.rows[0].v);
  const registryWith = (id, outcome) => db.query(
    'SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), $2)::text AS v', [id, outcome]).then((r) => r.rows[0].v);
  const doc = async (id) => (await db.query(
    'SELECT scan_ok, scan_matched, scan_note FROM verification_documents WHERE account_id = $1', [id])).rows[0];

  test('the first scan that worked is the answer, and a second is not filed', async () => {
    const id = await submit();
    await claimFor(id);
    assert.equal(await scanWith(id, true, true, 'match'), true);
    assert.equal(await scanWith(id, true, false, 'number not found'), false,
      'a second answer under one claim overwrote the first');
    assert.deepEqual(await doc(id), { scan_ok: true, scan_matched: true, scan_note: 'match' });
    assert.equal((await state(id)).status, 'pending', 'a match was turned into a rejection');
  });

  test('a scan that failed leaves room for one that works', async () => {
    const id = await submit();
    await claimFor(id);
    assert.equal(await scanWith(id, false, null, 'the provider was down'), true);
    assert.equal(await scanWith(id, true, true, 'match'), true, 'a failure used up the claim');
    assert.deepEqual(await doc(id), { scan_ok: true, scan_matched: true, scan_note: 'match' });
  });

  test('a name mismatch is not overturned by a confirmation under the same claim', async () => {
    const id = await submit();
    await claimScanned(id);
    assert.equal(await registryWith(id, 'nameMismatch'), 'pending');
    assert.equal(await registryWith(id, 'confirmed'), null,
      'a second registry answer under one claim verified the request');
    assert.equal(await badge(id), 'pending');
    assert.equal((await state(id)).registry_outcome, 'nameMismatch');
  });

  test('but a registry that could not answer leaves room for one that can', async () => {
    const id = await submit();
    await claimScanned(id);
    assert.equal(await registryWith(id, 'unavailable'), 'pending');
    assert.equal(await registryWith(id, 'confirmed'), 'verified', 'a transient outcome used up the claim');
  });

  test('and after an answer that counts, a failure of the same kind is refused too', async () => {
    // A flaky retry must not overwrite a real result with "not read" or with
    // "unavailable" (`mokawlon-2f`).
    const id = await submit();
    await claimFor(id);
    assert.equal(await scanWith(id, true, true, 'match'), true);
    assert.equal(await scanWith(id, false, null, 'the provider was down'), false);
    assert.deepEqual(await doc(id), { scan_ok: true, scan_matched: true, scan_note: 'match' });
    assert.equal(await registryWith(id, 'nameMismatch'), 'pending');
    assert.equal(await registryWith(id, 'unavailable'), null);
    assert.equal((await state(id)).registry_outcome, 'nameMismatch');
  });

  test('a new claim, once the window has passed, buys a new answer', async () => {
    const id = await submit();
    await claimFor(id);
    assert.equal(await scanWith(id, true, true, 'match'), true);
    assert.equal(await registryWith(id, 'nameMismatch'), 'pending');
    await claimFor(id);
    assert.equal(await scanWith(id, true, true, 'match again'), true,
      'an answer under an earlier claim refused the new one');
    assert.equal(await registryWith(id, 'confirmed'), 'verified',
      'an outcome under an earlier claim refused the new one');
  });

  test('and only the two outcomes that say nothing about the registration are transient', async () => {
    assert.deepEqual((await db.query(
      'SELECT outcome::text AS o FROM registry_decisions WHERE transient ORDER BY 1')).rows.map((r) => r.o),
      ['notConfigured', 'unavailable']);
  });
});

describe('the paid work has a ceiling', () => {
  test('ten minutes, the number the function names', async () => {
    const [, a, b] = /SCAN_COOLDOWN_MS = (\d+) \* (\d+) \* 1000;/.exec(read(FUNCS));
    const minutes = (Number(a) * Number(b)) / 60;
    assert.equal(minutes, 10);
    assert.equal(await one('SELECT verification_scan_cooldown()::text AS v'), '00:10:00');
  });

  test('a fresh submission may claim its paid check, once', async () => {
    const id = await submit();
    assert.ok(await one('SELECT verification_claim_scan($1, 1) AS v', [id]));
    assert.ok((await state(id)).last_scan_at, 'a claim that won opened no window');
    assert.equal(await one('SELECT verification_claim_scan($1, 1) AS v', [id]), null,
      'a second job paid inside the window the first one opened');
  });

  test('two claims at the same moment: one pays, the other is told no', async () => {
    // Check-then-act was the defect: every job read a window nobody had opened
    // yet (`mokawlon-e6`). The first claim holds the row until it commits; the
    // second has to wait for it, and then see the window it opened.
    const id = await submit();
    const first = new pg.Client({ connectionString: databaseUrl() });
    await first.connect();
    try {
      await first.query('BEGIN');
      assert.ok((await first.query('SELECT verification_claim_scan($1, 1) AS v', [id])).rows[0].v);
      let settled = false;
      const second = db.query('SELECT verification_claim_scan($1, 1) AS v', [id])
        .then((r) => r.rows[0].v).finally(() => { settled = true; });
      second.catch(() => {});
      // Until the second is waiting on the row, or has finished without
      // waiting, which is the defect, and the assertion below says so.
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if ((await first.query(
          'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
          [db.processID])).rows[0].v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await first.query('COMMIT');
      assert.equal(await second, null, 'two jobs paid inside one window');
    } finally {
      await first.query('ROLLBACK').catch(() => {});
      await first.end();
    }
  });

  test('and a claim that rolls back spends nothing: the claim waiting behind it wins', async () => {
    // A job that claims and then aborts before paying must not leave the window
    // spent (`mokawlon-e6`).
    const id = await submit();
    const first = new pg.Client({ connectionString: databaseUrl() });
    await first.connect();
    try {
      await first.query('BEGIN');
      assert.ok((await first.query('SELECT verification_claim_scan($1, 1) AS v', [id])).rows[0].v);
      let settled = false;
      const second = db.query('SELECT verification_claim_scan($1, 1) AS v', [id])
        .then((r) => r.rows[0].v).finally(() => { settled = true; });
      second.catch(() => {});
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if ((await first.query(
          'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
          [db.processID])).rows[0].v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await first.query('ROLLBACK');
      assert.ok(await second, 'an aborted claim left its window spent');
    } finally {
      await first.query('ROLLBACK').catch(() => {});
      await first.end();
    }
  });

  test('a claim for a submission since replaced pays for nothing, and opens no window', async () => {
    const id = await submit();
    await db.query(
      `UPDATE verification_requests SET document_number = '1010101011' WHERE account_id = $1`, [id]);
    assert.equal(await one('SELECT verification_claim_scan($1, 1) AS v', [id]), null,
      'a job paid for a submission that had been replaced');
    assert.equal((await state(id)).last_scan_at, null);
    assert.ok(await one('SELECT verification_claim_scan($1, 2) AS v', [id]));
  });

  test('nor is a decided request paid for again', async () => {
    const id = await submit();
    await db.query(`UPDATE verification_requests SET status = 'rejected', decided_at = now()
                     WHERE account_id = $1`, [id]);
    assert.equal((await state(id)).status, 'rejected');
    assert.equal(await one('SELECT verification_claim_scan($1, 1) AS v', [id]), null);
  });

  test('the badge carries the date the decision was taken, not the date it was loaded', async () => {
    // `verified_at` was `coalesce(verified_at, now())`, so every account the
    // ETL migrates would wear a badge dated migration day — and `verifiedAt` is
    // a live field in `webapp/src/lib/models/user.ts` and `company_model.dart`,
    // so it is on the screen. `mokawlon-3a` proved it end to end in the ETL's
    // own session context: the request kept `decided_at` from 2026-09-02 and
    // the account said today.
    //
    // The date was never lost — `verification_requests_check` forces
    // `decided_at IS NOT NULL` on a decided row — it just did not reach the
    // badge.
    // THE ETL'S PATH, which is the one that was wrong: the loader writes the
    // request row with the decision it already has, rather than calling
    // `verification_decide` as a moderator would.
    const id = await submit();
    const when = '2024-03-05T08:11:00+03:00';
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`UPDATE verification_requests
                         SET status='verified', decided_at=$2, decided_by=$1
                       WHERE account_id=$1`, [id, when]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(new Date(await one(
      'SELECT verified_at AS v FROM accounts WHERE id=$1', [id])).toISOString(),
    new Date(when).toISOString(), 'the badge is dated when the row was written, not when it was decided');

    // ...and the fallback survives: a decided row that carries no `decided_at`
    // still gets a badge date rather than none.
    const id2 = await submit();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`UPDATE verification_requests
                         SET status='verified', decided_at=now() WHERE account_id=$1`, [id2]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.ok(await one('SELECT verified_at AS v FROM accounts WHERE id=$1', [id2]));
  });

  test('a scan that succeeded must say whether it matched', async () => {
    // With `p_matched` NULL and `p_ok` true, `scan_matched` was set to NULL and
    // the rejection below it — `IF p_ok AND NOT p_matched` — did not fire,
    // because `NOT NULL` is NULL. So the request stayed `pending` with its paid
    // window already spent, and the case became un-rescannable and undecided at
    // the same time, from one
    // missing boolean in the worker's reply. Money spent, nothing learned,
    // nobody told. (The one-NULL probe, against the worker's own fixture.)
    const id = await submit();
    await assert.rejects(
      () => db.query('SELECT verification_record_scan($1, gen_random_uuid(), 1, true, NULL, $2)', [id, 'n']),
      (e) => e.code === '22023', 'a successful scan with no answer was recorded');
    await assert.rejects(
      () => db.query('SELECT verification_record_scan($1, gen_random_uuid(), 1, NULL, true, $2)', [id, 'n']),
      (e) => e.code === '22023');
    assert.equal(await one('SELECT status::text AS v FROM verification_requests WHERE account_id=$1',
                           [id]), 'pending');
    // A FAILED scan carries no answer by definition and is unaffected.
    await claimFor(id);
    assert.equal(await one(
      `SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, false, NULL, 'the provider was down') AS v`, [id]), true);
    assert.equal((await state(id)).status, 'pending', 'a failed scan was held against the contractor');
  });

  test('a resubmission inside the window may not claim another — the window survives it', async () => {
    // "otherwise a caller could keep the window open forever by resubmitting
    // into it."
    const id = await submit();
    assert.ok(await one('SELECT verification_claim_scan($1, 1) AS v', [id]));
    await db.query('UPDATE verification_requests SET submitted_at=now() WHERE account_id=$1', [id]);
    const r = await state(id);
    assert.equal(r.submissions, 2);
    assert.ok(r.last_scan_at, 'the window was reset by a resubmission');
    assert.equal(await one('SELECT verification_claim_scan($1, 2) AS v', [id]), null,
      'a resubmission bought a second paid check inside the window');
  });

  test('and once the window passes, the next claim wins', async () => {
    const id = await submit();
    await db.query(`UPDATE verification_requests
                      SET last_scan_at = now() - verification_scan_cooldown() - interval '1 second'
                    WHERE account_id=$1`, [id]);
    assert.ok(await one('SELECT verification_claim_scan($1, 1) AS v', [id]));
  });

  test('a scan that does not find the number rejects; one that does, does not', async () => {
    const mismatch = await submit();
    await claimFor(mismatch);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, false, 'number not found')`, [mismatch]);
    assert.equal((await state(mismatch)).status, 'rejected');
    assert.equal(await badge(mismatch), 'rejected');

    const match = await submit();
    await claimFor(match);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, true, 'match')`, [match]);
    // "A match is corroboration, never proof." It stays pending, and a human decides.
    assert.equal((await state(match)).status, 'pending');
  });

  test('a scan that failed is never held against the contractor', async () => {
    const id = await submit();
    await claimFor(id);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, false, false, 'no text found')`, [id]);
    assert.equal((await state(id)).status, 'pending');
    const d = (await db.query(
      'SELECT scan_ok, scan_matched FROM verification_documents WHERE account_id=$1', [id])).rows[0];
    assert.equal(d.scan_ok, false);
    assert.equal(d.scan_matched, null, 'a failed scan reported a verdict');
  });

  test('and a submission with no document cannot be scanned at all', async () => {
    const id = await submit({ document_ordinal: null });
    await assert.rejects(() => db.query(
      `SELECT verification_record_scan($1, gen_random_uuid(), 1, true, true, 'match')`, [id]), (e) => e.code === '23514');
  });
});

describe('what the registry says, and what it means, are two tables apart', () => {
  test('every outcome wathq.js can answer has a row, and no others', async () => {
    const js = [...read('backend/functions/wathq.js')
      .matchAll(/^\s{2}(?:CONFIRMED|NAME_MISMATCH|INACTIVE|NOT_FOUND|UNAVAILABLE|NOT_CONFIGURED): '(\w+)'/gm)]
      .map((m) => m[1]);
    assert.equal(js.length, 6);
    const rows = (await db.query('SELECT outcome::text FROM registry_decisions ORDER BY 1')).rows
      .map((r) => r.outcome);
    assert.deepEqual(rows, [...js].sort());
  });

  test('only one of them approves, and it is the earned one', async () => {
    const approving = (await db.query(
      `SELECT outcome::text FROM registry_decisions WHERE decided = 'verified'`)).rows;
    assert.deepEqual(approving.map((r) => r.outcome), ['confirmed']);
    assert.match(read(FUNCS), /The only automatic approval/);
    assert.match(read(FUNCS), /the only one that is actually earned/);
  });

  test('a confirmation verifies, and stamps the badge', async () => {
    const id = await submit();
    await claimScanned(id);
    assert.equal(await one(
      `SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),'confirmed','مؤسسة البناء الحديث')::text AS v`, [id]),
      'verified');
    assert.equal(await badge(id), 'verified');
    assert.ok(await one('SELECT verified_at AS v FROM accounts WHERE id=$1', [id]));
    assert.equal(await one('SELECT verification_note AS v FROM accounts WHERE id=$1', [id]),
                 'تم التحقق من السجل التجاري');
  });

  test('no such registration, or a cancelled one, refuses', async () => {
    for (const [outcome, note] of [['notFound', 'لا يوجد سجل تجاري بهذا الرقم'],
                                   ['inactive', 'السجل التجاري غير نشط']]) {
      const id = await submit();
      await claimScanned(id);
      await db.query('SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),$2)', [id, outcome]);
      const r = await state(id);
      assert.equal(r.status, 'rejected');
      assert.equal(r.note, note);
      assert.equal(await badge(id), 'rejected');
    }
  });

  test('and a registry we could not reach decides nothing', async () => {
    for (const outcome of ['unavailable', 'notConfigured']) {
      const id = await submit();
      await claimScanned(id);
      await db.query('SELECT verification_record_registry($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1),$2)', [id, outcome]);
      const r = await state(id);
      assert.equal(r.status, 'pending', `${outcome} decided something`);
      assert.equal(r.note, 'تم استلام طلبك وهو قيد المراجعة');
    }
  });

  test('an outcome the registry cannot return is not storable', async () => {
    await assert.rejects(() => db.query(
      "UPDATE verification_requests SET registry_outcome='notChecked'"), (e) => e.code === '22P02');
    // "never scanned" is the absence of an answer, not one of them.
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM verification_requests WHERE registry_outcome IS NULL`) >= 1,
      true);
  });
});

describe('the human decision', () => {
  test('a moderator decides, and signs it', async () => {
    const id = await submit();
    const mod = await elevate();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, sessionOf.get(mod)]);
    await db.query(`SELECT verification_decide($1, 1,'verified')`, [id]);
    await db.query('COMMIT');
    const r = await state(id);
    assert.equal(r.status, 'verified');
    assert.equal(r.decided_by, mod);
    assert.equal(r.note, 'تم توثيق حسابك بعد المراجعة');
    assert.equal(await badge(id), 'verified');
  });

  test('and nobody else can, however the request is addressed', async () => {
    const id = await submit();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [id]);
    await assert.rejects(() => db.query(`SELECT verification_decide($1, 1,'verified')`, [id]),
      (e) => e.code === '42501');
    await db.query('ROLLBACK');
    assert.equal(await badge(id), 'pending');
  });

  test('a verdict is verified or rejected — never back to unverified', async () => {
    const id = await submit();
    const mod = await elevate();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, sessionOf.get(mod)]);
    await assert.rejects(() => db.query(`SELECT verification_decide($1, 1,'unverified')`, [id]),
      (e) => e.code === '23514');
    await db.query('ROLLBACK');
    // Nor is it a status a request can hold at all.
    await assert.rejects(() => db.query(
      "UPDATE verification_requests SET status='unverified' WHERE account_id=$1", [id]),
      (e) => e.code === '23514');
  });
});

describe('the papers stay papers', () => {
  test('a download URL is not a storage path', async () => {
    // "a Firebase download URL carries a token that grants access regardless of
    // what storage.rules says, so persisting one would hand out exactly the
    // access those rules deny."
    const id = await contractor();
    await assert.rejects(() => db.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1,1,'https://firebasestorage.googleapis.com/v0/b/x/o/verificationDocs%2Fa.jpg')`,
      [id]), (e) => e.code === '23514');
    await db.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1,1,'verification/abc/cr.jpg')`, [id]);
  });

  test('analytics keeps the funnel and none of the papers', async () => {
    for (const col of ['document_number', 'document_digits', 'contractor_name',
                       'registry_name', 'registry_detail', 'note', 'scan_claim_id']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','verification_requests',$1,'SELECT') AS v`,
        [col]), false, `analytics reads verification_requests.${col}`);
    }
    for (const col of ['status', 'submitted_at', 'decided_at', 'registry_outcome']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','verification_requests',$1,'SELECT') AS v`,
        [col]), true, `analytics cannot read verification_requests.${col}`);
    }
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','verification_documents','object_path','SELECT') AS v"),
      false);
  });

  test('every document ever attached is kept, not only the latest', async () => {
    const id = await submit();
    await db.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1, 2, $2)`, [id, `verification/${id}/cr-2.jpg`]);
    await db.query(
      'UPDATE verification_requests SET document_ordinal=2, submitted_at=now() WHERE account_id=$1',
      [id]);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM verification_documents WHERE account_id=$1', [id]), 2);
  });

  test('and the same file cannot be filed twice', async () => {
    const id = await submit();
    await assert.rejects(() => db.query(
      `INSERT INTO verification_documents (account_id, ordinal, object_path)
       VALUES ($1, 2, $2)`, [id, `verification/${id}/cr.jpg`]), (e) => e.code === '23505');
  });

  test('a request cannot point at a document that is not there', async () => {
    const id = await submit();
    await assert.rejects(() => db.query(
      'UPDATE verification_requests SET document_ordinal=9 WHERE account_id=$1', [id]),
      (e) => e.code === '23503');
  });

  test('the papers go when the account goes', async () => {
    const id = await submit();
    await db.query('DELETE FROM accounts WHERE id=$1', [id]);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM verification_documents WHERE account_id=$1', [id]), 0);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM verification_requests WHERE account_id=$1', [id]), 0);
  });
});

describe('the triage screen reads one row', () => {
  test('the queue is oldest first, and the index says so', () => {
    assert.match(read('webapp/src/lib/data/moderation.ts'),
      /not the contractor who has been waiting\n\s*\/\/ a fortnight/);
    assert.match(read(SQL),
      /verification_queue_pending ON verification_requests \(submitted_at, account_id\)\s*\n\s*WHERE status = 'pending'/);
  });

  test('an unscanned request reads as the trigger reported one', async () => {
    const id = await submit({ document_ordinal: null });
    const row = (await db.query(
      `SELECT document_scanned, document_matches, document_scan_note, document_path
         FROM verification_queue WHERE account_id=$1`, [id])).rows[0];
    assert.equal(row.document_scanned, false);
    assert.equal(row.document_matches, null);
    assert.equal(row.document_scan_note, 'لم يُفحص المستند بعد');   // 0286: Arabic, like the rest of the screen
    assert.equal(row.document_path, null);
  });

  test('and a scanned one carries its evidence', async () => {
    const id = await submit();
    await claimFor(id);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, true, 'match')`, [id]);
    const row = (await db.query(
      `SELECT document_scanned, document_matches, document_scan_note, contractor_phone
         FROM verification_queue WHERE account_id=$1`, [id])).rows[0];
    assert.equal(row.document_scanned, true);
    assert.equal(row.document_matches, true);
    assert.equal(row.document_scan_note, 'match');
    assert.match(row.contractor_phone, /^\+9665/);
  });

  test('a scan shows beside the submission it read, not beside the one that replaced it', async () => {
    // A contractor who corrects only the number keeps the file, and the file
    // keeps its scan, which read the old number (`mokawlon-e6`).
    const id = await submit();
    await claimFor(id);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, true, 'match')`, [id]);
    const queue = async () => (await db.query(
      `SELECT submissions, document_scanned, document_matches, document_scan_note
         FROM verification_queue WHERE account_id = $1`, [id])).rows[0];
    assert.deepEqual(await queue(), { submissions: 1, document_scanned: true,
      document_matches: true, document_scan_note: 'match' });
    await db.query(
      `UPDATE verification_requests SET document_number = '1010101011' WHERE account_id = $1`, [id]);
    assert.deepEqual(await queue(), { submissions: 2, document_scanned: false,
      document_matches: null, document_scan_note: 'لم يُفحص المستند بعد' },
      'a match on the replaced number was shown as evidence for the new one');
    // The evidence is kept, only not offered for a number it never read.
    assert.equal(await one(
      'SELECT scan_matched AS v FROM verification_documents WHERE account_id = $1', [id]), true);
    // And the new submission's own scan shows as soon as it lands.
    await claimFor(id, 2);
    await db.query(`SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, true, 'match')`, [id]);
    assert.deepEqual(await queue(), { submissions: 2, document_scanned: true,
      document_matches: true, document_scan_note: 'match' });
  });

  test('and a scan with nothing to say reads as scanned, not as "not scanned"', async () => {
    // The fallback followed the note's emptiness rather than the scan, so a
    // worker that passed no note produced scanned, matches, "not scanned"
    // (`mokawlon-2f`).
    const id = await submit();
    await claimFor(id);
    await db.query('SELECT verification_record_scan($1, (SELECT scan_claim_id FROM verification_requests WHERE account_id = $1), 1, true, true, NULL)', [id]);
    const row = (await db.query(
      `SELECT document_scanned, document_matches, document_scan_note
         FROM verification_queue WHERE account_id=$1`, [id])).rows[0];
    assert.deepEqual(row, { document_scanned: true, document_matches: true, document_scan_note: '' });
  });
});

describe('the verification document is fully covered', () => {
  const LANDS = {
    contractorPhone: ['verification_requests', 'account_id'],
    contractorName: ['verification_requests', 'contractor_name'],
    document: ['verification_requests', 'document'],
    documentNumber: ['verification_requests', 'document_number'],
    submittedAt: ['verification_requests', 'submitted_at'],
    documentPath: ['verification_documents', 'object_path'],
    status: ['verification_requests', 'status'],
    note: ['verification_requests', 'note'],
    documentScanned: ['verification_documents', 'scan_ok'],
    documentMatches: ['verification_documents', 'scan_matched'],
    documentScanNote: ['verification_documents', 'scan_note'],
    registryOutcome: ['verification_requests', 'registry_outcome'],
    registryName: ['verification_requests', 'registry_name'],
    registryDetail: ['verification_requests', 'registry_detail'],
    lastScanAt: ['verification_requests', 'last_scan_at'],
    decidedBy: ['verification_requests', 'decided_by'],
    decidedAt: ['verification_requests', 'decided_at'],
  };

  test('every field the Dart model reads back lands somewhere', () => {
    const block = /factory VerificationRequest\.fromJson[\s\S]*?\n  \}/.exec(read(DART))[0];
    const fields = [...new Set([...block.matchAll(/json\['(\w+)'\]/g)].map((m) => m[1]))];
    assert.ok(fields.length >= 14, `fromJson parsed as ${fields.length} fields`);
    const unaccounted = fields.filter((f) => !(f in LANDS));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('and so does every field the two triggers mirror', () => {
    // The mirrors are written by the function, not the client, so they are not
    // in `toJson` — they are the fields a moderator triages on.
    const written = [...new Set([...read(FUNCS)
      .matchAll(/^\s{6}(documentScanned|documentMatches|documentScanNote|registryOutcome|registryName|registryDetail|lastScanAt|decidedAt|decidedBy|status|note):/gm)]
      .map((m) => m[1]))];
    assert.ok(written.length >= 9, `the trigger mirror parsed as ${written.length} fields`);
    const unaccounted = written.filter((f) => !(f in LANDS));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
  });

  test('and every field the website queue renders', () => {
    const block = /export interface VerificationRow \{([\s\S]*?)\n\}/.exec(
      read('webapp/src/lib/data/moderation.ts'));
    const fields = [...block[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
    const unaccounted = fields.filter((f) => !(f in LANDS));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
  });

  test('the caps are the ones the rules enforce', () => {
    const rules = /match \/verificationRequests\/\{contractorPhone\} \{[\s\S]*?\n    \}/
      .exec(read('firestore.rules'))[0];
    const sql = read(SQL);
    assert.match(rules, /isString\('contractorName', 120\)/);
    assert.match(sql, /length\(contractor_name\) <= 120/);
    assert.match(rules, /isString\('documentNumber', 40\)/);
    assert.match(sql, /length\(document_number\) <= 40/);
    assert.match(rules, /isString\('documentPath', 400\)/);
    assert.match(sql, /length\(object_path\) BETWEEN 1 AND 400/);
    assert.match(rules, /isString\('note', 500\)/);
    assert.match(sql, /length\(note\) <= 500/);
  });
});

describe('a moderator may judge a contractor they are tied to, but not their own request', () => {
  // Decision W (a moderator does not decide a case they are part of) was dropped for verification by 0524 (owner, 27 Nov 2026, «1-a»): any
  // moderator approves, refuses or removes the badge of any OTHER person, whatever ties they share. What stays is the identity: his OWN
  // request goes to another moderator (`verification_party`). The ties, arm by arm and every verdict, are 0524's own test file; this block
  // keeps the case 0110 always had (a report the moderator filed) at the new answer, and the direction case it held, which is now vacuous for W.
  const asGiven = async (mod, body) => {
    await db.query('BEGIN');
    await db.query(
      `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
              set_config('app.session_id',$2,true)`, [mod, sessionOf.get(mod)]);
    try { const out = await body(); await db.query('COMMIT'); return out; }
    catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const tie = (from, to) => db.query(
    `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary)
     VALUES ($1, $2, 'profile', 'spam', 'بلاغ')`, [from, to]);

  test('a moderator who reported them decides their badge, and so does another (0524: the tie no longer routes a request away)', async () => {
    const mod = await elevate(), other = await elevate();
    const who = await submit();
    await tie(mod, who);                       // the moderator's own act: the arm the old door refused on
    assert.equal(await one(`SELECT accounts_related($1, $2) AS v`, [mod, who]), true, 'CONTROL: the old door\'s question still says tied');
    await asGiven(mod, () => db.query(`SELECT verification_decide($1, 1, 'verified')`, [who]));
    assert.equal(await badge(who), 'verified', 'the tied moderator\'s verdict did not land');
    // The control that the door works for anybody: another moderator takes it away (0564: through 0531's door, not a verdict).
    await asGiven(other, () => db.query(`SELECT verification_remove($1, 1, 'انتهت صلاحية الوثيقة')`, [who]));
    assert.equal(await badge(who), 'rejected');
  });

  test('being reported BY them never barred either (the direction case 0110 held: the answer is the same both ways round now)', async () => {
    const mod = await elevate();
    const who = await submit();
    await tie(who, mod);                       // the contractor's act
    await asGiven(mod, () => db.query(`SELECT verification_decide($1, 1, 'verified')`, [who]));
    assert.equal(await badge(who), 'verified');
  });

  test('a moderator\'s own request is refused him by name, and another moderator decides it', async () => {
    const mod = await elevate(), other = await elevate();
    const me = await submit({ account_id: mod });
    await assert.rejects(
      () => asGiven(mod, () => db.query(`SELECT verification_decide($1, 1, 'verified')`, [me])),
      (e) => e.code === '42501' && e.constraint === 'verification_party');
    assert.equal(await badge(me), 'pending', 'a refused verdict moved the badge');
    await asGiven(other, () => db.query(`SELECT verification_decide($1, 1, 'verified')`, [me]));
    assert.equal(await badge(me), 'verified');
  });
});

describe('decision Y — a rename sends the badge back to review', () => {
  /** Verified through the real door: a submission a moderator decides. */
  const verify = async () => {
    const id = await submit();
    const mod = await elevate();
    const { submissions } = await state(id);
    await db.query('BEGIN');
    try {
      await db.query(
        `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
                set_config('app.session_id',$2,true)`, [mod, sessionOf.get(mod)]);
      await db.query(`SELECT verification_decide($1,$2,'verified')`, [id, submissions]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await badge(id), 'verified', 'the fixture never got verified');
    return id;
  };
  const rename = (id, name) => db.query('UPDATE accounts SET name=$2 WHERE id=$1', [id, name]);
  const stamp = (id) => one('SELECT verified_at AS v FROM accounts WHERE id=$1', [id]);

  test('the badge goes, and the identity check does not', async () => {
    const id = await verify();                        // the positive control is inside verify()
    await db.query("UPDATE accounts SET nafath_verified_at = now() WHERE id=$1", [id]);
    const nafath = await one('SELECT nafath_verified_at AS v FROM accounts WHERE id=$1', [id]);
    await rename(id, 'مؤسسة أخرى للمقاولات');
    assert.equal(await badge(id), 'unverified');
    assert.equal(await stamp(id), null);
    assert.equal(await one('SELECT verification_note AS v FROM accounts WHERE id=$1', [id]), '');
    // NAFATH SURVIVES. It verifies a legal identity, not a trade name — dropping
    // it here would revoke something the owner never asked to revoke, and
    // nothing else would notice.
    assert.deepEqual(await one('SELECT nafath_verified_at AS v FROM accounts WHERE id=$1', [id]),
      nafath, 'a display-name change discarded the identity check');
  });

  test('and a request still in the queue keeps its place', async () => {
    // Where this departs from the email precedent it otherwise copies: clearing
    // a timestamp is idempotent, but this writes an enum with intermediate
    // states. An unconditional reset would knock a PENDING request back to
    // `unverified` over a rename no moderator has looked at yet.
    const id = await submit();
    assert.equal(await badge(id), 'pending', 'the fixture was not pending');
    await rename(id, 'اسم آخر');
    assert.equal(await badge(id), 'pending', 'the rename knocked it out of the queue');
    assert.equal((await state(id)).status, 'pending');
  });

  test('and an unverified account renaming is left alone', async () => {
    const id = await contractor();
    assert.equal(await badge(id), 'unverified');
    await rename(id, 'اسم ثالث');
    assert.equal(await badge(id), 'unverified');
  });

  test('the verification statement itself is exempt, when its stamp is newer', async () => {
    // The definer writes the name and the stamp together; that is the decision
    // being made, not a rename escaping it.
    const id = await verify();
    await db.query(
      "UPDATE accounts SET name=$2, verified_at = now() + interval '1 second' WHERE id=$1",
      [id, 'الاسم الذي جرى فحصه']);
    assert.equal(await badge(id), 'verified', 'the verification undid itself');
  });

  test('but copying the OLD stamp across carries no verification', async () => {
    // A row copy, or an ORM writing every column, would otherwise re-assert a
    // verification nobody made — the same finding the email trigger carries.
    const id = await verify();
    const was = await stamp(id);
    await db.query('UPDATE accounts SET name=$2, verified_at=$3 WHERE id=$1',
      [id, 'اسم منسوخ', was]);
    assert.equal(await badge(id), 'unverified', 'an unchanged stamp carried the badge across');
  });

  test('the loader is not a rename', async () => {
    // Measured rather than assumed: the initial load INSERTs `name` and only
    // UPDATEs `slug`, so nothing fires there. The exposure is the delta sync and
    // any re-run touching a row after the badges are written — where a migrated
    // name edit would strip a badge nobody re-examined, visible afterwards only
    // as a lower count (`mokawlon-2f`).
    const id = await verify();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('UPDATE accounts SET name=$2 WHERE id=$1', [id, 'اسم من الترحيل']);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await badge(id), 'verified', 'the loader stripped a migrated badge');
  });

  test('and a change that folds to the same name is not a rename either', async () => {
    // ة against ه is the commonest of these, and it is a typo fix rather than a
    // different business. `ar_fold` is what the generated columns already use.
    const id = await verify();
    const folded = await one('SELECT ar_fold($1) = ar_fold($2) AS v',
      ['مؤسسة البناء الحديث', 'مؤسسه البناء الحديث']);
    assert.equal(folded, true, 'the fixture is not actually fold-equivalent');
    await rename(id, 'مؤسسه البناء الحديث');
    assert.equal(await badge(id), 'verified', 'a typo fix cost the contractor their badge');
  });

  // Both clients send the name trimmed on every save of the profile, an unchanged one included (the site
  // `draft.name.trim()`, the app Dart's `trim()`), and the loader writes a name as Firebase held it. The set of
  // characters they trim is read from the engine here, not from 0357: every BMP character JavaScript's trim strips,
  // and U+0085, which Dart's String.trim strips besides (measured with `dart run`; JavaScript's keeps it).
  const JS_TRIMS = [];
  for (let cp = 0; cp <= 0xffff; cp++) {
    if ((cp < 0xd800 || cp > 0xdfff) && ('x' + String.fromCharCode(cp)).trim() === 'x') JS_TRIMS.push(cp);
  }
  const CLIENT_TRIMS = [...JS_TRIMS, 0x85];
  const dartTrim = (s) => s.replace(/^[\s\u0085]+|[\s\u0085]+$/g, '');

  test('and a save that changes nothing keeps it: a name is judged without the edge characters either client trims (0357, FR18 A-a)', async () => {
    assert.equal(JS_TRIMS.length, 25, 'the engine\'s trim set is not the one ECMA-262 names: ' + JS_TRIMS.map((c) => c.toString(16)));
    const id = await verify();
    const asLoaded = async (name) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','etl',true)");
        await db.query('UPDATE accounts SET name=$2 WHERE id=$1', [id, name]);
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const base = 'مؤسسة الحافة للمقاولات';
    let saves = 0;
    for (const cp of CLIENT_TRIMS) {
      const c = String.fromCharCode(cp);
      // At either edge, alone and beside a ZWSP, which `ar_fold` strips itself and no client trims: what a client
      // trims off can leave a ZWSP at the edge, and the comparison has to take it with the rest.
      for (const stored of [base + c, c + base, base + '​' + c, c + '​' + base]) {
        for (const sent of new Set([stored.trim(), dartTrim(stored)])) {
          await asLoaded(stored);
          await rename(id, sent);
          saves++;
          assert.equal(await badge(id), 'verified', `U+${cp.toString(16).padStart(4, '0')}: a save that changed nothing took the badge (${JSON.stringify(stored)} → ${JSON.stringify(sent)})`);
        }
      }
    }
    assert.ok(saves > CLIENT_TRIMS.length * 4, `${saves} saves`);
    // CONTROL, on the same account: the trigger is live here, so the greens above are its answer, not its absence.
    await rename(id, 'مؤسسة الحافة للمقاولات ٢');
    assert.equal(await badge(id), 'unverified', 'a rename kept the badge');
  });

  test('the set 0357 trims after the fold is the clients\' trim set and the ZWSP, and the ETL\'s lift compares by the same', async () => {
    const literals = (text) => [...text.matchAll(/U&'((?:\\[0-9A-F]{4})+)'/g)].map((m) => m[1]);
    const codes = (lit) => lit.match(/\\[0-9A-F]{4}/g).map((h) => parseInt(h.slice(1), 16));
    const mig = literals(read('backend/db/migrations/0357_a_save_that_changes_nothing_keeps_the_badge.sql'));
    const etl = literals(read('backend/etl/src/load/moderation.mjs'));
    assert.equal(mig.length, 2, 'the trigger\'s WHEN trims both sides');
    assert.equal(etl.length, 1, 'the ETL declares its set once (EDGE)');
    assert.deepEqual(new Set([...mig, ...etl]).size, 1, 'the trigger\'s two sides and the ETL\'s EDGE are one set');
    const want = [...CLIENT_TRIMS, 0x200b].sort((a, b) => a - b);
    assert.deepEqual(codes(mig[0]).sort((a, b) => a - b), want);
    // AND THE TRIGGER INSTALLED HERE trims that set, read from the catalogue. Behaviour cannot see every member:
    // where the database's ctype counts a character as [[:space:]] (U+000B and U+0085 do on this one), `ar_fold` has
    // already made it ' ', so the set's own copy of it changes nothing here, and does on a database whose ctype differs.
    const def = await one(`SELECT pg_get_triggerdef(t.oid) AS v FROM pg_trigger t
                             WHERE t.tgname = 'accounts_rename_unverifies' AND t.tgrelid = 'accounts'::regclass`);
    const sides = [...def.matchAll(/btrim\(ar_fold\((old|new)\.name\), '([^']*)'::text\)/g)];
    assert.deepEqual(sides.map((m) => m[1]), ['old', 'new'], 'the installed trigger trims both sides: ' + def.slice(0, 200));
    for (const [, side, chars] of sides) {
      assert.deepEqual([...chars].map((c) => c.codePointAt(0)).sort((a, b) => a - b), want, `${side}.name's set as installed`);
    }
  });

  test('and re-verifying after a rename brings it back, while a bystander is untouched', async () => {
    // The lapsed-suspension shape again (`mokawlon-2f`): a rename that
    // permanently poisoned re-verification would look identical to one that
    // correctly dropped the badge, until somebody tried to get it back.
    const bystander = await verify();
    const id = await verify();
    await rename(id, 'مقاولات الشرق');
    assert.equal(await badge(id), 'unverified');
    // The contractor resubmits under the new name — the real path, which
    // `trg_verification_submit` returns to pending.
    await db.query('UPDATE verification_requests SET contractor_name=$2 WHERE account_id=$1',
      [id, 'مقاولات الشرق']);
    assert.equal((await state(id)).status, 'pending', 'the resubmission did not re-queue');
    const mod = await elevate();
    const { submissions } = await state(id);
    await db.query('BEGIN');
    try {
      await db.query(
        `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
                set_config('app.session_id',$2,true)`, [mod, sessionOf.get(mod)]);
      await db.query(`SELECT verification_decide($1,$2,'verified')`, [id, submissions]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await badge(id), 'verified', 'the rename poisoned re-verification');
    assert.equal(await badge(bystander), 'verified', 'an unrelated contractor lost their badge');
  });

  test('and a rename cannot carry its own badge across', async () => {
    // `mokawlon-3a` found this by reading the WHEN arms against the test NAMES
    // rather than by suspecting a bug: the stamp arms are covered — newer stamp
    // exempt, copied stamp not — but nothing covered a caller that renames while
    // RE-ASSERTING the status itself with the stamp untouched.
    //
    // It comes out unverified, because a BEFORE trigger's assignment overwrites
    // whatever the caller wrote. The behaviour is right today; what is missing is
    // that its correctness rests on the trigger being BEFORE and on the
    // assignment order, and NOTHING else here would notice either changing. Move
    // it to AFTER, or let the caller's value survive, and a rename carries its
    // own badge across — the invisible failure named for the fold, arriving by a
    // different door.
    const id = await verify();
    await db.query(
      "UPDATE accounts SET name=$2, verification_status='verified' WHERE id=$1",
      [id, 'مقاولات الشمال']);
    assert.equal(await badge(id), 'unverified',
      'the caller re-asserted the badge in the same statement and it stood');
  });

  test('and renaming back does not re-verify', async () => {
    const id = await verify();
    const original = await one('SELECT name AS v FROM accounts WHERE id=$1', [id]);
    await rename(id, 'اسم مؤقت');
    assert.equal(await badge(id), 'unverified');
    await rename(id, original);
    assert.equal(await badge(id), 'unverified',
      'the badge came back for a name nobody re-checked');
  });
});
