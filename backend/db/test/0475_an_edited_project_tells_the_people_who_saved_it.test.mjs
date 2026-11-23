// منصة مقاولون — 0475: a customer's edit tells the people who saved the project, once each, in the words of the
// branch that reaches them: a quote holder as a quote holder, an invited contractor as invited, everyone else as a saver.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552170007', plain: '+966552170008', quoting: '+966552170012', invited: '+966552170013',
  turnedDown: '+966552170014', gone: '+966552170015' };
const QUOTE = 'عدّل سالم تفاصيل الطلب الذي قدّمت عليه، راجع العرض الذي أرسلته';
const INVITED = 'عدّل سالم تفاصيل الطلب الذي دُعيت إليه';
const SAVER = 'عدّل سالم تفاصيل المشروع الذي حفظته';
let db, app, cityId;
const id = {};
let seq = 0;

const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** 0511 (L4): request_resubmit and request_edit_tells_applicants have no caller, and EXECUTE is revoked from every app-facing role. What these tests hold is
 *  the BODY, so it is called as the owner role (the definer runs as its owner either way), with the session settings the API gives a request. */
const asBody = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const cleanup = () => asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, who === 'customer' ? 'سالم' : `مقاول ${who}`])).rows[0].id;
    if (who !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** An open project of the customer's that every contractor here saved; one holds a pending quote, one an invitation
 *  and no quote, one a quote turned down; and the last saver's account is deleted. */
async function project() {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'open', $3, now()) RETURNING id`,
    [id.customer, `edit-savers-${process.pid}-${++seq}`, cityId])).rows[0].id;
  // The customer saved it too: nothing stops a customer saving their own project, and the edit is theirs.
  for (const who of ['customer', 'plain', 'quoting', 'invited', 'turnedDown', 'gone']) {
    await asEtl('INSERT INTO saved_requests (account_id, request_id) VALUES ($1, $2)', [id[who], p]);
  }
  await asEtl(`INSERT INTO applications (request_id, contractor_id, message, price, status) VALUES ($1, $2, 'عرض', 1000, 'pending')`, [p, id.quoting]);
  await asEtl(`INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at) VALUES ($1, $2, 'عرض', 900, 'rejected', now())`, [p, id.turnedDown]);
  await asEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [p, id.invited]);
  return p;
}
const edit = async (p) => (await asBody(id.customer, 'SELECT request_edit_tells_applicants($1) AS n', [p])).rows[0].n;
/** Every edit notice about [p], per person, as [body, actor is the customer, by the system]. */
const told = async (p) => {
  const { rows } = await db.query(
    `SELECT a.phone, n.body, n.actor_id = $2 AS by_customer, n.by_system, n.type::text, n.target_type::text
       FROM notifications n JOIN accounts a ON a.id = n.account_id
      WHERE n.target_id = $1 AND n.title = 'تم تعديل تفاصيل الطلب' ORDER BY a.phone, n.created_at`, [p, id.customer]);
  const out = {};
  for (const [who, phone] of Object.entries(PH)) out[who] = rows.filter((r) => r.phone === phone);
  return out;
};

describe('0475 an edited project tells the people who saved it', () => {
  test('each saver is told once, in the words of the branch that reaches them; never the customer, nor a deleted account', async () => {
    const p = await project();
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [id.gone]);
    try {
      assert.equal(await edit(p), 1, 'the count returned is still the quote holders told');
      const t = await told(p);
      const bodies = Object.fromEntries(Object.entries(t).map(([who, rows]) => [who, rows.map((r) => r.body)]));
      assert.deepEqual(bodies, {
        customer: [], plain: [SAVER], quoting: [QUOTE], invited: [INVITED], turnedDown: [SAVER], gone: [],
      });
      for (const r of [...t.plain, ...t.turnedDown]) {
        assert.deepEqual([r.by_customer, r.by_system, r.type, r.target_type], [true, false, 'requestUpdate', 'request'],
          'a saver\'s notice opens the project, from the customer who edited it, as the other two do');
      }
    } finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [id.gone]); }
  });

  test('a second edit in the quarter hour tells nobody again; one past it tells each saver again', async () => {
    const p = await project();
    await edit(p);
    await edit(p);
    assert.deepEqual((await told(p)).plain.map((r) => r.body), [SAVER], 'a saver was told twice in a quarter hour');
    await db.query(`UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE target_id = $1`, [p]);
    await edit(p);
    assert.deepEqual((await told(p)).plain.map((r) => r.body), [SAVER, SAVER], 'CONTROL: past the quarter hour a saver is told again');
  });

  test('the loader\'s history tells nobody', async () => {
    const p = await project();
    assert.equal((await asEtl('SELECT request_edit_tells_applicants($1) AS n', [p])).rows[0].n, 0);
    assert.deepEqual(Object.values(await told(p)).flat(), []);
  });
});
