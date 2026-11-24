// منصة مقاولون — 0501: an offer carries its price mode, its own price lines, a start and an end date, the price it was sent
// at and a warranty, and its terms are checked by name in one place (the owner, 20-21 Nov 2026: the offer sheet).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   S  storage: the defaults an older quote reads, each CHECK by its own name, duration_days following the period
//   G  grants: the app role writes the five new columns of a quote, none of the lines table, and no milestone's end date
//   L  the lines door: as sent, in order, trimmed, to the halala, replaced whole; each refusal by name before a row moves
//   R  who reads the lines: the quote's two parties and a moderator; never a rival, never anybody else
//   F  the freeze: a hired quote's lines and new terms are the deal
//   M  the milestones' door: end dates as sent, kept by key when left out, the list in end-date order, each its days
//   T  quote_terms_check: every rule by its name, and silence when the terms agree
//   N  the re-file notice: the price in its words, told again whenever the price moved, read in the customer's inbox
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552165001', contractor: '+966552165002', rival: '+966552165003', outsider: '+966552165004',
  moderator: '+966552165005' };
let db, app, cityId;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, who === 'customer' ? 'سالم العتيبي' : `مقاول ${who}`])).rows[0].id;
    if (who === 'contractor' || who === 'rival') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  // A moderator's session, elevated (0020, 0403), so app_is_moderator() is true on the app role's connection.
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id.moderator]);
  id.modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
    [id.moderator])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
    [id.moderator, id.modSession]);
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** As the app role, signed in as `who` (the moderator with their elevated session). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query(
      "SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [who, who === id.moderator ? id.modSession : '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** As the owner, in ETL mode: the fixtures' own door, past every trigger's guard. */
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** As the owner, signed in as `who` and NOT in ETL mode: past the grants and the policies, but not the triggers. */
const asOwnerUser = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** What a call raised: the constraint it named, else its SQLSTATE; null when it passed. */
const raised = async (run) => { try { await run(); return null; } catch (e) { return e.constraint ?? e.code; } };

/** An open project of the customer's, the contractor's quote of `status` on it, and the rival's pending one. */
const project = async (status = 'pending', price = 1000) => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
     VALUES ($1, $2, 'ترميم واجهة فيلا من دورين مع عزل السطح', 'open', $3, now()) RETURNING id`,
    [id.customer, `offer0501-${process.pid}-${++seq}`, cityId])).rows[0].id;
  for (const [who, st] of [['contractor', status], ['rival', 'pending']]) {
    await asEtl(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
       VALUES ($1, $2, 'عرض', $4, $3::application_status,
               CASE WHEN $3 IN ('approved', 'rejected') THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END)`,
      [p, id[who], st, price]);
  }
  return p;
};
const quoteOf = async (p, who = 'contractor') =>
  (await db.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [p, id[who]])).rows[0].id;
const rowOf = async (q) => (await db.query(
  `SELECT price_mode, starts_on::text AS starts_on, ends_on::text AS ends_on, filed_price::float8 AS filed_price, warranty,
          duration_days, price::float8 AS price
     FROM applications WHERE id = $1`, [q])).rows[0];
const linesOf = async (q) => (await db.query(
  'SELECT ordinal, label, amount::float8 AS amount FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const putLines = async (who, p, list) =>
  (await asApp(who, 'SELECT outcome, lines FROM quote_price_lines_set($1, $2::jsonb)', [p, JSON.stringify(list)])).rows[0];
const putStages = async (who, p, list) =>
  (await asApp(who, 'SELECT outcome, stages FROM quote_stages_set($1, $2::jsonb)', [p, JSON.stringify(list)])).rows[0];
const stagesOf = async (q) => (await db.query(
  `SELECT ordinal, stage_key, amount::float8 AS amount, duration_days, ends_on::text AS ends_on
     FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal`, [q])).rows;
/** Today in Riyadh, and a day `n` days from it, as the database counts them. */
const day = async (n = 0) => (await db.query(
  "SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [n])).rows[0].d;

describe('0501 S — the new terms on the row', () => {
  test('a quote filed before 0501 reads them at their defaults: a total, no period, no price as sent, no warranty', async () => {
    const q = await quoteOf(await project());
    assert.deepEqual(await rowOf(q), { price_mode: 'total', starts_on: null, ends_on: null, filed_price: null, warranty: '',
      duration_days: 0, price: 1000 });
  });

  test('each CHECK refuses under its own name, the names core maps to codes', async () => {
    const q = await quoteOf(await project());
    const set = (cols) => raised(() => asEtl(`UPDATE applications SET ${cols} WHERE id = $1`, [q]));
    assert.equal(await set("starts_on = '2031-01-01'"), 'applications_period_both');
    assert.equal(await set("ends_on = '2031-01-01'"), 'applications_period_both');
    assert.equal(await set("starts_on = '2031-01-10', ends_on = '2031-01-09'"), 'applications_period_order');
    assert.equal(await set("starts_on = '2031-01-01', ends_on = date '2031-01-01' + 3650"), 'applications_period_length');
    assert.equal(await set("starts_on = '2031-01-01', ends_on = date '2031-01-01' + 3649"), null);
    assert.equal((await rowOf(q)).duration_days, 3650, 'the longest period is the column\'s own limit');
    assert.equal(await set("price_mode = 'lines'"), 'applications_price_mode');
    assert.equal(await set('filed_price = -1'), 'applications_filed_price');
    // In code points, as every door counts (a limit is a number AND a unit): 120 emoji pass, 121 do not.
    assert.equal(await set(`warranty = '${'😀'.repeat(120)}'`), null);
    assert.equal(await set(`warranty = '${'ض'.repeat(121)}'`), 'applications_warranty_length');
  });

  test('duration_days follows the period, whoever writes the row; without one it stays as written', async () => {
    const q = await quoteOf(await project());
    await asEtl("UPDATE applications SET starts_on = '2031-03-01', ends_on = '2031-03-31', duration_days = 99 WHERE id = $1", [q]);
    assert.equal((await rowOf(q)).duration_days, 31);
    await asEtl('UPDATE applications SET duration_days = 5 WHERE id = $1', [q]);
    assert.equal((await rowOf(q)).duration_days, 31, 'a write of days alone cannot move them off the dates');
    await asEtl('UPDATE applications SET starts_on = NULL, ends_on = NULL, duration_days = 5 WHERE id = $1', [q]);
    assert.equal((await rowOf(q)).duration_days, 5, 'with no period the days are what was written (the old shape)');
  });

  test('a price round from an older client, which still sends days, moves the price and not a dated offer\'s days', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await asEtl("UPDATE applications SET starts_on = '2031-03-01', ends_on = '2031-03-31' WHERE id = $1", [q]);
    await asApp(id.contractor, "SELECT application_round($1, 'counter', 900, 40, 'سعر جديد بعد مراجعة الكميات')", [q]);
    const r = await rowOf(q);
    assert.deepEqual([r.price, r.duration_days], [900, 31]);
    assert.equal(r.filed_price, null, 'a round never writes the price as sent');
  });
});

describe('0501 G — what the app role may write', () => {
  test('the five new columns of a quote, as core writes the rest of its terms; and SELECT on them', async () => {
    const { rows } = await db.query(
      `SELECT c, has_column_privilege('mokawlon_app', 'applications', c, 'INSERT') AS ins,
              has_column_privilege('mokawlon_app', 'applications', c, 'UPDATE') AS upd,
              has_column_privilege('mokawlon_app', 'applications', c, 'SELECT') AS sel
         FROM unnest(ARRAY['price_mode', 'starts_on', 'ends_on', 'filed_price', 'warranty']) AS c ORDER BY c`);
    assert.deepEqual(rows.filter((r) => !(r.ins && r.upd && r.sel)), []);
  });

  test('the lines table: SELECT only; a direct write is refused, so its door is its only writer', async () => {
    const { rows: [t] } = await db.query(
      `SELECT has_table_privilege('mokawlon_app', 'quote_price_lines', 'SELECT') AS sel,
              has_table_privilege('mokawlon_app', 'quote_price_lines', 'INSERT') AS ins,
              has_table_privilege('mokawlon_app', 'quote_price_lines', 'UPDATE') AS upd,
              has_table_privilege('mokawlon_app', 'quote_price_lines', 'DELETE') AS del,
              has_table_privilege('mokawlon_worker', 'quote_price_lines', 'SELECT') AS worker,
              has_table_privilege('mokawlon_ro', 'quote_price_lines', 'SELECT') AS ro`);
    assert.deepEqual(t, { sel: true, ins: false, upd: false, del: false, worker: false, ro: false });
    const q = await quoteOf(await project());
    assert.equal(await raised(() => asApp(id.contractor,
      "INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'المواد', 10)", [q])), '42501');
  });

  test('a milestone\'s end date is the door\'s alone: no column grant on proposed_stages.ends_on', async () => {
    const { rows: [c] } = await db.query(
      `SELECT has_column_privilege('mokawlon_app', 'proposed_stages', 'ends_on', 'INSERT') AS ins,
              has_column_privilege('mokawlon_app', 'proposed_stages', 'ends_on', 'UPDATE') AS upd,
              has_column_privilege('mokawlon_app', 'proposed_stages', 'ends_on', 'SELECT') AS sel`);
    assert.deepEqual(c, { ins: false, upd: false, sel: true });
  });

  test('the doors: the lines and the terms check to the app role alone; the replaced milestones door keeps its grant', async () => {
    const { rows } = await db.query(
      `SELECT f, has_function_privilege('mokawlon_app', f, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', f, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', f, 'EXECUTE') AS ro
         FROM unnest(ARRAY['quote_price_lines_set(uuid,jsonb)', 'quote_stages_set(uuid,jsonb)',
                           'quote_terms_check(uuid,boolean,boolean,boolean)', 'quote_refiled_tells_customer(uuid,numeric)']) AS f ORDER BY f`);
    assert.deepEqual(rows.filter((r) => !(r.app && !r.worker && !r.ro)), []);
    const { rows: [t] } = await db.query(
      `SELECT has_function_privilege('mokawlon_app', 'trg_applications_period_days()', 'EXECUTE') AS days,
              has_function_privilege('mokawlon_app', 'trg_quote_price_lines_offer()', 'EXECUTE') AS lines`);
    assert.deepEqual(t, { days: false, lines: false });
  });
});

describe('0501 L — the price lines\' door', () => {
  test('the caller\'s own undecided quote takes the lines as sent: in order, trimmed, to the halala; replaced whole', async () => {
    const p = await project();
    const q = await quoteOf(p);
    assert.deepEqual(await putLines(id.contractor, p, [{ label: '  المصنعية ', amount: 1000.005 }, { label: 'المواد', amount: 500 }]),
      { outcome: 'set', lines: 2 });
    assert.deepEqual(await linesOf(q), [{ ordinal: 1, label: 'المصنعية', amount: 1000.01 }, { ordinal: 2, label: 'المواد', amount: 500 }]);
    assert.deepEqual(await putLines(id.contractor, p, [{ label: 'النقل', amount: 75 }]), { outcome: 'set', lines: 1 });
    assert.deepEqual(await linesOf(q), [{ ordinal: 1, label: 'النقل', amount: 75 }]);
    assert.deepEqual(await putLines(id.contractor, p, []), { outcome: 'set', lines: 0 });
    assert.deepEqual(await linesOf(q), []);
    const rival = await quoteOf(p, 'rival');
    assert.deepEqual(await linesOf(rival), [], 'the rival\'s quote on the same project is not touched');
  });

  test('each refusal is named and moves no row: twenty lines at most, a name, an amount that is money', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await putLines(id.contractor, p, [{ label: 'المواد', amount: 500 }]);
    const twentyOne = Array.from({ length: 21 }, (_, i) => ({ label: `بند ${i + 1}`, amount: 10 }));
    assert.equal((await putLines(id.contractor, p, twentyOne)).outcome, 'too_many_lines');
    assert.equal((await putLines(id.contractor, p, twentyOne.slice(0, 20))).outcome, 'set', 'twenty is the limit, not past it');
    await putLines(id.contractor, p, [{ label: 'المواد', amount: 500 }]);
    assert.equal((await putLines(id.contractor, p, [{ label: '   ', amount: 10 }])).outcome, 'line_unnamed');
    assert.equal((await putLines(id.contractor, p, [{ label: 'المواد', amount: 0.004 }])).outcome, 'line_amount');
    assert.equal((await putLines(id.contractor, p, [{ label: 'المواد', amount: 0 }])).outcome, 'line_amount');
    assert.equal((await putLines(id.contractor, p, [{ label: 'المواد', amount: 100000000.01 }])).outcome, 'line_amount');
    assert.deepEqual(await linesOf(q), [{ ordinal: 1, label: 'المواد', amount: 500 }]);
    for (const bad of [{}, [{ label: 'المواد' }], [{ label: 'المواد', amount: '500' }], [{ label: 'ض'.repeat(61), amount: 5 }], [5]]) {
      assert.equal(await raised(() => putLines(id.contractor, p, bad)), '22023', JSON.stringify(bad).slice(0, 40));
    }
  });

  test('no quote of the caller\'s is one answer; a decided quote is refused by name', async () => {
    const p = await project();
    assert.equal((await putLines(id.customer, p, [{ label: 'المواد', amount: 5 }])).outcome, 'unknown');
    assert.equal((await putLines(id.outsider, p, [{ label: 'المواد', amount: 5 }])).outcome, 'unknown');
    assert.equal((await putLines(id.contractor, await project('approved'), [{ label: 'المواد', amount: 5 }])).outcome, 'already_approved');
    assert.equal((await putLines(id.contractor, await project('rejected'), [{ label: 'المواد', amount: 5 }])).outcome, 'not_undecided');
  });
});

describe('0501 R — who reads the lines (the owner, 29 Sep 2026: the customer sees the split, a rival never)', () => {
  test('the contractor, the project\'s customer and a moderator read them; a rival and an outsider read none', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await putLines(id.contractor, p, [{ label: 'المصنعية', amount: 600 }, { label: 'المواد', amount: 400 }]);
    assert.equal((await asApp(id.moderator, 'SELECT app_is_moderator() AS m')).rows[0].m, true, 'the moderator arm is real');
    const seen = async (who) => (await asApp(who, 'SELECT count(*)::int AS n FROM quote_price_lines WHERE application_id = $1', [q])).rows[0].n;
    assert.deepEqual({ contractor: await seen(id.contractor), customer: await seen(id.customer), moderator: await seen(id.moderator),
      rival: await seen(id.rival), outsider: await seen(id.outsider) },
    { contractor: 2, customer: 2, moderator: 2, rival: 0, outsider: 0 });
  });
});

describe('0501 F — a hired quote\'s lines and new terms are the deal', () => {
  test('the lines are frozen once hired, and only the contractor ever writes them', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await putLines(id.contractor, p, [{ label: 'المواد', amount: 1000 }]);
    // The customer writing the contractor's lines straight into the table, past the grants: the trigger's first guard.
    assert.equal(await raised(() => asOwnerUser(id.customer, 'UPDATE quote_price_lines SET amount = 1 WHERE application_id = $1', [q])),
      '42501');
    await asEtl("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [q]);
    assert.equal((await putLines(id.contractor, p, [{ label: 'المواد', amount: 2000 }])).outcome, 'already_approved');
    for (const sql of ['UPDATE quote_price_lines SET amount = 2000 WHERE application_id = $1',
      'DELETE FROM quote_price_lines WHERE application_id = $1',
      "INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 2, 'النقل', 5)"]) {
      assert.equal(await raised(() => asOwnerUser(id.contractor, sql, [q])), '23514', sql.slice(0, 30));
    }
    assert.deepEqual(await linesOf(q), [{ ordinal: 1, label: 'المواد', amount: 1000 }]);
  });

  test('the mode, the period, the price as sent and the warranty no longer change once hired', async () => {
    const q = await quoteOf(await project());
    await asEtl(`UPDATE applications SET starts_on = '2031-05-01', ends_on = '2031-05-20', filed_price = 1000,
                   status = 'approved', decided_at = now() WHERE id = $1`, [q]);
    for (const set of ["price_mode = 'parts'", "starts_on = '2031-05-02'", "ends_on = '2031-05-21'", 'filed_price = 5',
      "warranty = 'سنتان على العزل'"]) {
      assert.equal(await raised(() => asOwnerUser(id.contractor, `UPDATE applications SET ${set} WHERE id = $1`, [q])), '23514', set);
    }
    assert.equal(await raised(() => asOwnerUser(id.contractor, "UPDATE applications SET visit_status = 'none' WHERE id = $1", [q])),
      null, 'the visit is not a term');
  });
});

describe('0501 M — a milestone\'s end date, through its door', () => {
  test('end dates as sent; the list in end-date order; each dated milestone the days from the one before it', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await asEtl("UPDATE applications SET starts_on = '2031-01-01', ends_on = '2031-01-31' WHERE id = $1", [q]);
    assert.deepEqual(await putStages(id.contractor, p, [
      { stageKey: 'roof', title: 'العزل', amount: 600, endsOn: '2031-01-20' },
      { stageKey: 'walls', title: 'الواجهة', amount: 400, endsOn: '2031-01-10' }]), { outcome: 'set', stages: 2 });
    assert.deepEqual(await stagesOf(q), [
      { ordinal: 1, stage_key: 'walls', amount: 400, duration_days: 10, ends_on: '2031-01-10' },
      { ordinal: 2, stage_key: 'roof', amount: 600, duration_days: 10, ends_on: '2031-01-20' }]);
  });

  test('left out, a milestone keeps its end date by its key; null clears it; a new key without one has none', async () => {
    const p = await project();
    const q = await quoteOf(p);
    await asEtl("UPDATE applications SET starts_on = '2031-01-01', ends_on = '2031-01-31' WHERE id = $1", [q]);
    await putStages(id.contractor, p, [{ stageKey: 'a', title: 'أ', amount: 500, endsOn: '2031-01-15' },
      { stageKey: 'b', title: 'ب', amount: 500, endsOn: '2031-01-31' }]);
    // The old shape's save (the site, paused): no endsOn anywhere, the amounts re-split.
    await putStages(id.contractor, p, [{ stageKey: 'b', title: 'ب', amount: 300 }, { stageKey: 'a', title: 'أ', amount: 700 }]);
    assert.deepEqual((await stagesOf(q)).map((s) => [s.stage_key, s.ends_on, s.amount]),
      [['a', '2031-01-15', 700], ['b', '2031-01-31', 300]]);
    await putStages(id.contractor, p, [{ stageKey: 'a', title: 'أ', amount: 700, endsOn: null },
      { stageKey: 'c', title: 'ج', amount: 300, durationDays: 4 }]);
    assert.deepEqual((await stagesOf(q)).map((s) => [s.stage_key, s.ends_on, s.duration_days]),
      [['a', null, 0], ['c', null, 4]], 'undated milestones keep the order they were sent in and their days');
  });

  test('an end date that is not a day is refused before a row moves', async () => {
    const p = await project();
    for (const endsOn of ['2031/01/01', '1 يناير', 20310101, true]) {
      assert.equal(await raised(() => putStages(id.contractor, p, [{ stageKey: 'a', title: 'أ', amount: 5, endsOn }])), '22023',
        String(endsOn));
    }
  });
});

describe('0501 T — quote_terms_check, every rule by its name', () => {
  /** The contractor's quote set to `cols` (ETL), with `lines` and `stages` in its tables, then checked as `who`. */
  // 0512: the check is one function with two more parameters; `amounts` (default true here, as core asks it of a save that sent amounts) is
  // p_amounts_changed: the lines of a parts price are held to the standing price only then.
  const terms = async ({ cols = '', lines = [], stages = [], changed = false, amounts = true, who = 'contractor', price = 1000 } = {}) => {
    const q = await quoteOf(await project('pending', price));
    if (cols) await asEtl(`UPDATE applications SET ${cols} WHERE id = $1`, [q]);
    for (const [i, [label, amount]] of lines.entries()) {
      await asEtl('INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, $2, $3, $4)', [q, i + 1, label, amount]);
    }
    for (const [i, [amount, endsOn]] of stages.entries()) {
      await asEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, ends_on)
                   VALUES ($1, $2, $3, $3, $4, $5::date)`, [q, i + 1, `s${i}`, amount, endsOn]);
    }
    return raised(() => asApp(id[who], 'SELECT quote_terms_check($1, $2, $3)', [q, changed, amounts]));
  };
  const period = "starts_on = '2031-01-01', ends_on = '2031-01-31'";

  test('an older quote, and today\'s old shape, meet every rule: no lines, no period, undated milestones of any sum', async () => {
    assert.equal(await terms(), null);
    assert.equal(await terms({ stages: [[300, null], [100, null]] }), null);
    assert.equal(await terms({ price: 0 }), null, 'a price after the visit, as today');
  });

  test('a price in parts: at least one line, and lines that add up to the price as sent', async () => {
    assert.equal(await terms({ cols: "price_mode = 'parts'" }), 'lines_required');
    assert.equal(await terms({ cols: "price_mode = 'parts'", lines: [['المصنعية', 600], ['المواد', 300]] }), 'lines_mismatch');
    assert.equal(await terms({ cols: "price_mode = 'parts'", lines: [['المصنعية', 600], ['المواد', 400]] }), null);
    // A round moved the price to 900. 0512 (the lines rule, H-3): the lines are held to the STANDING price, not to the 1,000 that was sent
    // (filed_price), which refused the very round that re-split them: lines that add up to 900 pass, lines that add up to the sent 1,000 do not.
    assert.equal(await terms({ cols: "price_mode = 'parts', filed_price = 1000, price = 900", lines: [['المصنعية', 900]] }), null);
    assert.equal(await terms({ cols: "price_mode = 'parts', filed_price = 1000, price = 900", lines: [['المصنعية', 600], ['المواد', 400]] }),
      'lines_mismatch');
    // And only when the call changed an amount: a write of text on a row whose lines never added up is not refused for them.
    assert.equal(await terms({ cols: "price_mode = 'parts'", lines: [['المصنعية', 600], ['المواد', 300]], amounts: false }), null);
    assert.equal(await terms({ cols: "price_mode = 'parts'", amounts: false }), 'lines_required', 'a parts price with no line is asked as ever');
  });

  test('a total: lines that explain it need a total; lines that do not add up to it are the sheet\'s question, not a refusal', async () => {
    assert.equal(await terms({ price: 0, lines: [['المواد', 400]] }), 'total_required');
    assert.equal(await terms({ lines: [['المواد', 400]] }), null);
  });

  test('a start date set or moved in this save: not before today in Riyadh, not more than a year ahead', async () => {
    const at = async (from, to) => `starts_on = '${await day(from)}', ends_on = '${await day(to)}'`;
    assert.equal(await terms({ cols: await at(-1, 10), changed: true }), 'start_in_past');
    assert.equal(await terms({ cols: await at(-1, 10), changed: false }), null, 'an offer whose start has passed stays editable');
    assert.equal(await terms({ cols: await at(0, 10), changed: true }), null, 'today is not the past');
    const yearOn = (await db.query("SELECT (((now() AT TIME ZONE 'Asia/Riyadh')::date + interval '1 year')::date - (now() AT TIME ZONE 'Asia/Riyadh')::date) AS n")).rows[0].n;
    assert.equal(await terms({ cols: await at(yearOn, yearOn + 5), changed: true }), null, 'a year ahead is the limit, not past it');
    assert.equal(await terms({ cols: await at(yearOn + 1, yearOn + 5), changed: true }), 'start_too_far');
  });

  test('milestones on an offer with a period: all dated, a period and a price, each priced, inside the period, one end a day, adding up', async () => {
    assert.equal(await terms({ cols: period, stages: [[500, '2031-01-10'], [500, null]] }), 'stages_undated');
    assert.equal(await terms({ stages: [[1000, '2031-01-10']] }), 'period_required');
    assert.equal(await terms({ cols: period, price: 0, stages: [[0, '2031-01-10']] }), 'period_required');
    assert.equal(await terms({ cols: period, stages: [[1000, '2031-01-10'], [0, '2031-01-20']] }), 'stage_unpriced');
    assert.equal(await terms({ cols: period, stages: [[500, '2031-01-10'], [500, '2031-02-01']] }), 'stage_outside_period');
    assert.equal(await terms({ cols: period, stages: [[500, '2030-12-31'], [500, '2031-01-31']] }), 'stage_outside_period');
    assert.equal(await terms({ cols: period, stages: [[500, '2031-01-10'], [500, '2031-01-10']] }), 'stage_same_end');
    assert.equal(await terms({ cols: period, stages: [[500, '2031-01-10'], [400, '2031-01-31']] }), 'stages_mismatch');
    assert.equal(await terms({ cols: period, stages: [[600, '2031-01-01'], [400, '2031-01-31']] }), null, 'the first and the last day are inside');
  });

  test('it answers only a party to the quote: the customer is checked, a stranger finds no quote', async () => {
    assert.equal(await terms({ cols: period, stages: [[500, '2031-01-10'], [400, '2031-01-31']], who: 'customer' }), 'stages_mismatch');
    assert.equal(await terms({ who: 'outsider' }), 'quote_is_yours');
    assert.equal(await terms({ who: 'rival' }), 'quote_is_yours');
  });
});

describe('0501 N — the re-file notice says the price', () => {
  const inbox = async (p) => (await db.query(
    `SELECT body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'تم تحديث عرض سعر على مشروعك'
      ORDER BY created_at, id`, [id.customer, p])).rows.map((r) => r.body);
  const tell = (q, before) => asApp(id.contractor, before === undefined
    ? 'SELECT quote_refiled_tells_customer($1) AS n' : 'SELECT quote_refiled_tells_customer($1, $2) AS n', before === undefined ? [q] : [q, before]);

  test('with its price; once a quarter hour while the price stays; every time the price moves', async () => {
    const p = await project('pending', 150000);
    const q = await quoteOf(p);
    await tell(q, 150000);
    assert.deepEqual(await inbox(p), ['حدّث مقاول contractor عرضه: 150,000 ريال']);
    await tell(q, 150000);
    assert.equal((await inbox(p)).length, 1, 'the same price again within the quarter hour is the same news');
    await asEtl('UPDATE applications SET price = 160000 WHERE id = $1', [q]);
    await tell(q, 150000);
    assert.deepEqual(await inbox(p), ['حدّث مقاول contractor عرضه: 150,000 ريال', 'حدّث مقاول contractor عرضه: 160,000 ريال']);
    // A caller that sends the quote alone (an API from before 0501, during a deploy) is told as before: deduped.
    await tell(q);
    assert.equal((await inbox(p)).length, 2);
  });

  test('an offer with no price yet (after the visit) is told in the old words', async () => {
    const p = await project('pending', 0);
    await tell(await quoteOf(p), 0);
    assert.deepEqual(await inbox(p), ['حدّث مقاول contractor عرضه على مشروعك.']);
  });
});
