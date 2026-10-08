// منصة مقاولون — 0324: a loaded hire leaves its rivals as the source left them, and a time the loader stood
// in is not a reply.
//
// The rivals' half is pinned in 0259's test, beside the door it passes through: under the loader a hire
// leaves them pending; the customer's own hire still rejects them. This file holds the reply clock: a
// quote counts as a reply, in the count and in the minutes the contractor card averages, only when its
// project was published, it was filed at or after that, and neither time is the loader's stand-in.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
// Told apart by a legacy tag, not a phone.
const TAG = 'lb3b-0324-';
let db, customer, contractor;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => etl(() => db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]));

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await cleanup();
  await etl(async () => {
    const account = async (tag) => (await db.query(
      "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id", [TAG + tag])).rows[0].id;
    customer = await account('customer');
    contractor = await account('contractor');
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
  });
});
after(async () => { if (db) await cleanup(); await db?.end(); });

let n = 0;
/** A project published at `published`, and the contractor's quote on it filed at `filed`; then the
 *  contractor's count and minutes. As the loader writes them. */
async function reply(published, filed) {
  return etl(async () => {
    const req = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at)
       VALUES ($1, $2, 'مشروع لاختبار ساعة الرد', 'open', $3, $3) RETURNING id`,
      [customer, `${TAG}${++n}`, published])).rows[0].id;
    await db.query('INSERT INTO applications (request_id, contractor_id, filed_at) VALUES ($1, $2, $3)', [req, contractor, filed]);
    const { rows: [p] } = await db.query(
      'SELECT quote_responses AS n, quote_response_minutes::float AS minutes FROM contractor_profiles WHERE account_id = $1',
      [contractor]);
    return p;
  });
}

describe('0324 a time the loader stood in is not a reply', () => {
  test('THE STAND-IN: the clock\'s literal is the loader\'s UNDATED_PHOTO_AT, the same instant', async () => {
    const { rows: [f] } = await db.query("SELECT pg_get_functiondef('trg_applications_count'::regproc) AS d");
    // A plpgsql body is kept as written, so the literal reads as the migration wrote it.
    const literals = [...f.d.matchAll(/timestamptz '([0-9-]+ [0-9:]+\+[0-9]{2})'/g)].map((m) => m[1]);
    assert.equal(literals.length, 2, `the clock names the stand-in at both ends: ${literals}`);
    for (const l of literals) {
      assert.equal(new Date(l.replace(' ', 'T') + ':00').getTime(), new Date(UNDATED_PHOTO_AT).getTime(),
        `the clock's ${l} is not the loader's ${UNDATED_PHOTO_AT}`);
    }
  });

  test('A REPLY: an hour after publication counts; before it, or at the stand-in at either end, does not', async () => {
    const before = await reply('2026-09-01T10:00:00+03:00', '2026-09-01T11:00:00+03:00');
    assert.deepEqual(before, { n: 1, minutes: 60 }, 'CONTROL: a real reply, an hour after publication');
    assert.deepEqual(await reply('2026-09-01T10:00:00+03:00', '2026-09-01T09:00:00+03:00'), { n: 1, minutes: 60 },
      'a quote filed before its project was published scored as an instant reply');
    assert.deepEqual(await reply('2026-09-01T10:00:00+03:00', UNDATED_PHOTO_AT), { n: 1, minutes: 60 },
      'a quote filed at the stand-in scored as a reply');
    assert.deepEqual(await reply(UNDATED_PHOTO_AT, '2026-09-01T11:00:00+03:00'), { n: 1, minutes: 60 },
      'a quote on a project published at the stand-in added twenty-six years');
    assert.deepEqual(await reply('2026-09-01T10:00:00+03:00', '2026-09-01T12:00:00+03:00'), { n: 2, minutes: 180 },
      'CONTROL: the clock still runs after the refusals');
  });
});
