// منصة مقاولون — 0391 (G2, the comments): a project's page lists its customer's ratings as a customer, each a rate and a
// comment (owner, 9 Nov, items 15 and 17). The rule is 0383's, so the same reviews the average counts are the ones
// listed; newest first, keyset by (written_at, id), bounded; never the reviewer. Hires and reviews go through the doors,
// as the app writes them; old reviews as the ETL's loader writes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt: a customer, two contractors who rated them, an old customer, and an
// old contractor who posts a project.
const PH = { customer: '+966552183899', a: '+966552183900', b: '+966552183901', oldCustomer: '+966552183902',
  oldContractor: '+966552183903' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const role = { customer: 'customer', a: 'contractor', b: 'contractor', oldCustomer: 'customer', oldContractor: 'contractor' };
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary, signed_up_as) VALUES ($1, $2, true, $3) RETURNING id',
      [phone, `g2 list ${k}`, role[k]])).rows[0].id;
    if (role[k] === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
async function cleanup() { await asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); }
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
let n = 0;
const project = async (customer) => (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
  VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`, [customer, `g2-list-${process.pid}-${++n}`])).rows[0].id;
/** A finished hire of `contractor` on a new project of `customer`, as the app makes one. */
const hired = async (customer, contractor) => {
  const req = await project(customer);
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // a hire is rated once it has ended (0389); ended as history (0491)
  return req;
};
const review = async (rater, subject, req, rate, body) => {
  await asApp(rater, 'SELECT review_write($1, $2, $3, $4, NULL)', [subject, req, rate, body]);
  return (await db.query('SELECT id FROM reviews WHERE rater_id = $1 AND subject_id = $2 ORDER BY written_at DESC LIMIT 1',
    [rater, subject])).rows[0].id;
};
/** What D2's caller reads: a guest. Every column, so a new one shows up here. */
const list = async (req, before = null, limit = 20) => (await asApp(null,
  'SELECT * FROM request_poster_reviews($1, $2::timestamptz, $3::uuid, $4)',
  [req, before?.at ?? null, before?.id ?? null, limit])).rows;
const rating = async (req) => (await asApp(null, 'SELECT ratings FROM request_poster_rating($1)', [req])).rows[0].ratings;
const brief = (rows) => rows.map((r) => `${Number(r.rate)} ${r.body}${r.reply ? ` / ${r.reply}` : ''}${r.legacy ? ' (old)' : ''}`);

describe('0391 a customer\'s ratings, each with its comment', () => {
  let first, ra1, rb, ra2;
  test('two contractors\' reviews on three hires: listed newest first, each its rate, its comment and the customer\'s reply', async () => {
    first = await hired(ids.customer, ids.a);
    assert.deepEqual(await list(first), []);
    ra1 = await review(ids.a, ids.customer, first, 4, 'عميل متعاون');
    const second = await hired(ids.customer, ids.b);
    rb = await review(ids.b, ids.customer, second, 2.5, '');
    const third = await hired(ids.customer, ids.a);
    ra2 = await review(ids.a, ids.customer, third, 5, 'دفع في الوقت');
    await asApp(ids.customer, 'SELECT review_reply($1, $2)', [rb, 'تأخرت المواد من المورد']);
    const rows = await list(first);
    assert.deepEqual(brief(rows), ['5 دفع في الوقت', '2.5  / تأخرت المواد من المورد', '4 عميل متعاون']);
    assert.deepEqual(rows.map((r) => r.id), [ra2, rb, ra1]);
    // Every project of the customer lists the same, and the list is what the average counts.
    assert.deepEqual((await list(third)).map((r) => r.id), [ra2, rb, ra1]);
    assert.equal(await rating(first), 3);
  });

  test('the columns: never the reviewer, nor the customer; the key is the written time as text', async () => {
    const [row] = await list(first, null, 1);
    assert.deepEqual(Object.keys(row).sort(), ['body', 'id', 'legacy', 'rate', 'replied_at', 'reply', 'sort_key', 'written_at']);
    assert.equal(new Date(row.sort_key).getTime(), row.written_at.getTime());
    const cols = (await db.query(`SELECT array_agg(a ORDER BY a) AS a FROM pg_proc p, unnest(p.proargnames) a
      WHERE p.proname = 'request_poster_reviews'`)).rows[0].a;
    assert.equal(cols.some((c) => /rater|customer|subject|engagement|name/.test(c)), false, cols.join(','));
  });

  test('the keyset: pages of one partition the list, and a tie on the time is broken by the id', async () => {
    // Two reviews at the same instant: the order between them is the id's, descending, and no page boundary skips or
    // repeats one.
    await asEtl('UPDATE reviews SET written_at = (SELECT written_at FROM reviews WHERE id = $1) WHERE id = $2', [ra2, rb]);
    const whole = (await list(first)).map((r) => r.id);
    assert.deepEqual(whole.slice(0, 2).sort().reverse(), whole.slice(0, 2));
    const seen = [];
    let at = null;
    for (let i = 0; i < 5; i++) {
      const page = await list(first, at, 1);
      if (page.length === 0) break;
      seen.push(page[0].id);
      at = { at: page[0].sort_key, id: page[0].id };
    }
    assert.deepEqual(seen, whole);
  });

  test('a review taken down is not listed, nor counted', async () => {
    await asEtl("UPDATE reviews SET deleted_at = now(), deleted_by = $2, delete_reason = 'g2 list' WHERE id = $1", [ra1, ids.b]);
    assert.deepEqual((await list(first)).map((r) => r.id).sort(), [ra2, rb].sort());
    assert.equal(await rating(first), 2);
  });

  test('a review the account received as a CONTRACTOR is its contractor rating, not listed here', async () => {
    // The customer becomes a contractor after posting, and is hired and rated as one on another customer's project.
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.customer]);
    const theirs = await hired(ids.oldCustomer, ids.customer);
    const asContractor = await review(ids.oldCustomer, ids.customer, theirs, 1, 'لم يكمل العمل');
    const listed = (await list(first)).map((r) => r.id);
    assert.equal(listed.includes(asContractor), false);
    assert.equal(listed.length, 2);
    // The control: the review exists, live, of the same subject.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM reviews WHERE id = $1 AND deleted_at IS NULL AND subject_id = $2',
      [asContractor, ids.customer])).rows[0].n, 1);
  });

  test('old reviews: listed for an account that signed up as a customer, and marked; not for one that signed up as a contractor', async () => {
    await asEtl(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body, written_at)
      VALUES ($1, $2, true, 3, 'من التطبيق القديم', now() - interval '400 days')`, [ids.oldCustomer, ids.a]);
    const theirs = await project(ids.oldCustomer);
    assert.deepEqual(brief(await list(theirs)), ['3 من التطبيق القديم (old)']);
    await asEtl(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body, written_at)
      VALUES ($1, $2, true, 5, 'مقاول قديم', now())`, [ids.oldContractor, ids.a]);
    assert.deepEqual(await list(await project(ids.oldContractor)), []);
  });

  test('bounded: a limit is held to 1..51, and an unknown project lists nothing', async () => {
    const many = await project(ids.oldCustomer);
    await asEtl(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body, written_at)
      SELECT $1, $2, true, 4, 'قديم ' || g, now() - make_interval(days => 500 + g) FROM generate_series(1, 60) g`,
      [ids.oldCustomer, ids.b]);
    assert.equal((await list(many, null, 1000)).length, 51);
    assert.equal((await list(many, null, 0)).length, 1);
    assert.equal((await list(many, null, null)).length, 1);
    assert.equal((await list(many, null, 7)).length, 7);
    assert.deepEqual(await list('00000000-0000-4000-8000-000000000000'), []);
  });

  test('the door is a stable definer with a fixed path, the app\'s alone', async () => {
    const f = (await db.query(`SELECT p.prosecdef, p.provolatile, p.proconfig,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
        (SELECT count(*)::int FROM aclexplode(p.proacl) x WHERE x.grantee = 0) AS everyone
      FROM pg_proc p WHERE p.proname = 'request_poster_reviews'`)).rows;
    assert.equal(f.length, 1);
    assert.deepEqual({ ...f[0] }, { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'], app: true, worker: false, ro: false, everyone: 0 });
  });
});
