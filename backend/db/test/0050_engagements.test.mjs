// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0050_engagements.sql`.
//
// `hires` answers one question — may this person review that person, for this
// job — and the rules spend five helper functions and two billed cross-document
// reads per review write on it. These tests are about the two behaviours that
// apparatus was protecting, and the bug it was fixed for:
//
//   * a repeat hire must not overwrite the first, because the review for it
//     would then be denied forever;
//   * approving a quote and rejecting its rivals must land together, because
//     every combination of them landing apart has already shipped.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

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

/** A customer, a contractor, and an open request with a pending quote. */
async function scene(tag) {
  const [cu, co] = (await db.query(
    `INSERT INTO accounts (phone) VALUES ($1),($2) RETURNING id`,
    [`+96655310${tag}1`, `+96655310${tag}2`])).rows.map((r) => r.id);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [co]);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at)
     VALUES ($1,$2,'عظم فيلا','open',now()) RETURNING id`, [cu, `r-eng-${tag}`])).rows[0].id;
  const app = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, price, duration_days)
     VALUES ($1,$2,250000,90) RETURNING id`, [req, co])).rows[0].id;
  return { cu, co, req, app };
}
const approve = (app) => db.query(
  "UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [app]);

// ---------------------------------------------------------------------------

describe('the hire record is fully covered', () => {
  const LANDS = {
    contractorPhone: ['engagements', 'contractor_id'],
    serviceDates:    ['engagements', 'request_id'],   // one row per element
    hiredAt:         ['engagements', 'hired_at'],
    serviceDate:     ['engagements', 'legacy_service_date'],
  };
  const DROPPED = {
    contractorName: 'a snapshot of accounts.name — JOIN',
    projectSummary: 'an excerpt of requests.details — JOIN',
  };

  test('every field lands or is dropped with a reason', () => {
    const dart = read('mobile-app/lib/data/models/hire_record.dart');
    const block = /Map<String, dynamic> toJson\(\)[\s\S]*?\n      \};/.exec(dart);
    assert.ok(block, 'HireRecord.toJson not found');
    const fields = [...new Set([...block[0].matchAll(/'(\w+)':/g)].map((m) => m[1]))];
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `hire fields with nowhere to go: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('`serviceDate` is a display pointer and is derived, not stored', () => {
    // `advances = serviceDate > stored` — it may only move forward, and it is
    // the newest element of the set. `hire_history` orders by the same thing,
    // so it cannot fall behind the way a stored pointer could.
    assert.match(read('backend/functions/index.js'), /advances\s*=\s*typeof stored !== 'string' \|\| serviceDate > stored/);
    assert.ok(!has('engagements', 'service_date'));
    assert.ok(has('engagements', 'legacy_service_date'), 'the old pointer still lands somewhere');
  });
});

describe('a repeat hire no longer overwrites the first', () => {
  test('two projects with the same contractor are two engagements', async () => {
    // REVIEWS_MIGRATION.md:105 — "a customer who hires the same contractor
    // twice would overwrite the first project, and the review for it would be
    // denied forever". The array was the fix; a row makes it unrepresentable.
    const s = await scene(1);
    await approve(s.app);
    const second = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-eng-12','تشطيب','open',now()) RETURNING id`, [s.cu])).rows[0].id;
    const app2 = (await db.query(
      'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,90000) RETURNING id',
      [second, s.co])).rows[0].id;
    await approve(app2);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM engagements WHERE customer_id=$1 AND contractor_id=$2`,
      [s.cu, s.co]), 2);
  });

  test('but the same project cannot be hired twice', async () => {
    const s = await scene(2);
    await approve(s.app);
    await assert.rejects(() => db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id)
       VALUES ($1,$2,$3)`, [s.req, s.cu, s.co]), (e) => e.code === '23505');
  });

  test('a person cannot be engaged with themselves', async () => {
    const s = await scene(3);
    await assert.rejects(() => db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$2)`,
      [s.req, s.cu]), (e) => e.code === '23514');
  });
});

describe('approving a quote lands as one transaction', () => {
  let s, rival;
  before(async () => {
    s = await scene(4);
    const other = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966553099099') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [other]);
    rival = (await db.query(
      'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,300000) RETURNING id',
      [s.req, other])).rows[0].id;
    await approve(s.app);
  });

  test('the engagement exists', async () => {
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM engagements WHERE request_id=$1', [s.req]), 1);
  });

  test('every rival was rejected, in the same breath', async () => {
    // Three separate writes once shipped every combination of landing apart.
    assert.equal(await one('SELECT status AS v FROM applications WHERE id=$1', [rival]), 'rejected');
    assert.ok(await one('SELECT decided_at AS v FROM applications WHERE id=$1', [rival]));
  });

  test('the request left the board', async () => {
    assert.equal(await one('SELECT status AS v FROM requests WHERE id=$1', [s.req]), 'inProgress');
    assert.equal(await one('SELECT count(*)::int AS v FROM request_board WHERE id=$1', [s.req]), 0);
  });

  test('the agreed price was frozen at the moment of hiring', async () => {
    // What the two parties shook on is copied onto the engagement at hire…
    assert.equal(Number(await one(
      'SELECT agreed_price AS v FROM engagements WHERE request_id=$1', [s.req])), 250000);
    // …and the quote it came from no longer moves either. This test used to
    // edit the hired quote's price to show the engagement kept its figure,
    // which was only worth showing because the quote could still be edited
    // after the hire — and it should not have been (`mokawlon-e6`).
    await assert.rejects(() => db.query('UPDATE applications SET price = 999999 WHERE id=$1', [s.app]),
      (e) => e.code === '23514' && /hired quote is the deal that was agreed/.test(e.message));
    // The loader is the one writer the freeze lets through, and even then the
    // engagement keeps what was agreed.
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('UPDATE applications SET price = 999999 WHERE id=$1', [s.app]);
      assert.equal(Number(await one(
        'SELECT agreed_price AS v FROM engagements WHERE request_id=$1', [s.req])), 250000);
    } finally { await db.query('ROLLBACK'); }
  });

  test('both party rows exist, one per direction', async () => {
    // `hiredTogether` had to do TWO lookups because a hire may be filed under
    // either party and the rule could not know which.
    const parties = (await db.query(
      `SELECT p.account_id, p.counterparty_id, p.role FROM engagement_parties p
        JOIN engagements e ON e.id = p.engagement_id WHERE e.request_id = $1
        ORDER BY p.role`, [s.req])).rows;
    assert.equal(parties.length, 2);
    // `ORDER BY role` gives declaration order, not the alphabet: party_role is
    // declared ('customer','contractor'), so the customer sorts first. That is
    // the same property that makes `ORDER BY status` read as a lifecycle.
    assert.deepEqual(parties.map((p) => p.role), ['customer', 'contractor']);
    assert.equal(parties[0].account_id, parties[1].counterparty_id);
    assert.equal(parties[1].account_id, parties[0].counterparty_id);
  });

  test('the entitlement is answerable in one lookup, from either side', async () => {
    const fromCustomer = await one('SELECT engagement_between($1,$2,$3) AS v', [s.cu, s.co, s.req]);
    const fromContractor = await one('SELECT engagement_between($1,$2,$3) AS v', [s.co, s.cu, s.req]);
    assert.ok(fromCustomer);
    assert.equal(fromCustomer, fromContractor);
  });

  test('and says no for a pair that never worked together', async () => {
    const stranger = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966553088088') RETURNING id`)).rows[0].id;
    assert.equal(await one('SELECT engagement_between($1,$2,$3) AS v', [s.cu, stranger, s.req]), null);
  });
});

describe('changing your mind removes the entitlement without losing the record', () => {
  let s;
  before(async () => {
    s = await scene(5);
    await approve(s.app);
  });

  test('un-approving cancels the engagement rather than deleting it', async () => {
    // A review already written against it must still resolve; deleting the row
    // would take it with the composite foreign key.
    await db.query("UPDATE applications SET status='rejected' WHERE id=$1", [s.app]);
    const row = (await db.query(
      'SELECT cancelled_at, cancelled_by, cancel_reason FROM engagements WHERE request_id=$1',
      [s.req])).rows[0];
    assert.ok(row.cancelled_at);
    assert.equal(row.cancelled_by, s.cu);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM engagements WHERE request_id=$1', [s.req]), 1);
  });

  test('the request goes back on the board', async () => {
    assert.equal(await one('SELECT status AS v FROM requests WHERE id=$1', [s.req]), 'open');
  });

  test('a cancelled engagement no longer entitles a review', async () => {
    assert.equal(await one('SELECT engagement_between($1,$2,$3) AS v', [s.cu, s.co, s.req]), null);
  });

  test('re-approving revives it rather than making a second', async () => {
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [s.app]);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM engagements WHERE request_id=$1', [s.req]), 1);
    assert.equal(await one(
      'SELECT cancelled_at AS v FROM engagements WHERE request_id=$1', [s.req]), null);
    assert.ok(await one('SELECT engagement_between($1,$2,$3) AS v', [s.cu, s.co, s.req]));
  });

  test('completed and cancelled cannot both be true', async () => {
    await assert.rejects(() => db.query(
      `UPDATE engagements SET completed_at = now(), cancelled_at = now(), cancelled_by = $1
        WHERE request_id = $2`, [s.cu, s.req]), (e) => e.code === '23514');
  });
});

describe('an entitlement is not something a client can mint', () => {
  test('the app role cannot write an engagement or a party row', async () => {
    // `hires` is `allow write: if false` for the same reason.
    for (const t of ['engagements', 'engagement_parties']) {
      for (const verb of ['INSERT', 'UPDATE', 'DELETE']) {
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = verb === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal(await one(
          `SELECT ${ask}('mokawlon_app',$1,$2) AS v`, [t, verb]), false, `${t} ${verb}`);
      }
      assert.equal(await one(
        `SELECT has_table_privilege('mokawlon_app',$1,'SELECT') AS v`, [t]), true, t);
    }
  });

  test('a party row cannot name itself as its own counterparty', async () => {
    const s = await scene(6);
    await approve(s.app);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [s.req]);
    await assert.rejects(() => db.query(
      `INSERT INTO engagement_parties (engagement_id, account_id, counterparty_id, role)
       VALUES ($1,$2,$2,'customer')`, [eng, s.cu]), (e) => e.code === '23514');
  });

  test('deleting the request takes the engagement and both party rows', async () => {
    const s = await scene(7);
    await approve(s.app);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [s.req]);
    await db.query('DELETE FROM requests WHERE id=$1', [s.req]);
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE id=$1', [eng]), 0);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM engagement_parties WHERE engagement_id=$1', [eng]), 0);
  });

  test('jobs done can finally name the engagement they belong to', async () => {
    const s = await scene(8);
    await approve(s.app);
    const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [s.req]);
    await db.query(
      `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, engagement_id)
       VALUES ($1,'job-1','فيلا',$2)`, [s.co, eng]);
    assert.equal(await one(
      'SELECT engagement_id AS v FROM contractor_jobs_done WHERE account_id=$1', [s.co]), eng);
    // And a job cannot claim an engagement that does not exist.
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, engagement_id)
       VALUES ($1,'job-2', gen_random_uuid())`, [s.co]), (e) => e.code === '23503');
  });
});

describe('the history a customer sees', () => {
  test('every hire between two people, newest first', async () => {
    const s = await scene(9);
    await approve(s.app);
    const rows = (await db.query(
      `SELECT engagement_id, hired_at FROM hire_history
        WHERE account_id = $1 AND counterparty_id = $2 ORDER BY hired_at DESC`,
      [s.cu, s.co])).rows;
    assert.equal(rows.length, 1);
    // And from the other side, with the role reversed.
    const back = (await db.query(
      `SELECT role FROM hire_history WHERE account_id = $1 AND counterparty_id = $2`,
      [s.co, s.cu])).rows;
    assert.deepEqual(back.map((r) => r.role), ['contractor']);
  });

  test('an engagement\u2019s parties are who it is between', async () => {
    // The comment above the derivation says «derived, so they cannot disagree
    // with it», and nothing made that true: the trigger was AFTER INSERT only
    // and the party columns were ordinary updatable ones. `mokawlon-3a`
    // measured the consequence — the two policies that describe the SAME
    // relationship answering opposite. `engagements_party` reads the live
    // columns and is right; the `accounts` SELECT policy reads the derived
    // table and is wrong, so the contractor taken off the job keeps read access
    // to the customer's account row and the one who holds it gets none.
    //
    // Latent: nothing in these migrations updates a party column today. That is
    // the reason to close it rather than the reason not to — an invariant that
    // holds by accident is the standing this repository calls untested.
    const { cu, co, app } = await scene(77);
    await approve(app);
    const eng = await one('SELECT id AS v FROM engagements WHERE application_id=$1', [app]);
    const other = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966553107701') RETURNING id`)).rows[0].id;
    for (const col of ['contractor_id', 'customer_id']) {
      await assert.rejects(
        () => db.query(`UPDATE engagements SET ${col} = $1 WHERE id = $2`, [other, eng]),
        (e_) => e_.code === '23514', `${col} was reassignable`);
    }
    // ...and the rows that describe it are still the two it started with.
    const pairs = (await db.query(
      `SELECT account_id, counterparty_id FROM engagement_parties
        WHERE engagement_id = $1 ORDER BY role`, [eng])).rows;
    assert.deepEqual(pairs.map((r) => [r.account_id, r.counterparty_id]),
      [[cu, co], [co, cu]]);
    // A column that is NOT a party still moves, so this has not frozen the row.
    await db.query('UPDATE engagements SET completed_at = now() WHERE id = $1', [eng]);
    await db.query('DELETE FROM accounts WHERE id = $1', [other]);
  });

  test('and a request holds one live engagement, not two', async () => {
    // Both doors that finish a job complete and credit «the engagement for this
    // request that is not cancelled», so both assume at most one. The index
    // declares it. A second contractor hired while the first is live is refused;
    // once the first is cancelled, the second is allowed.
    const s = await scene(78);
    await approve(s.app);
    const other = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+96655310783') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [other]);
    await assert.rejects(() => db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$3)`,
      [s.req, s.cu, other]), (err) => err.code === '23505', 'two live engagements on one request');
    await db.query(`UPDATE engagements SET cancelled_at=now(), cancelled_by=$1,
                      cancel_reason='re-hired' WHERE request_id=$2 AND contractor_id=$3`,
                   [s.cu, s.req, s.co]);
    await db.query(`INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$3)`,
                   [s.req, s.cu, other]);
  });
});
