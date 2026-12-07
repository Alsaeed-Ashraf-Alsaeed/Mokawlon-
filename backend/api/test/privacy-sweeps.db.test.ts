// منصة مقاولون — the privacy sweeps, as the worker runs them: one round of `runSweeps`, as the worker role, against the database (0540, 0541).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026: the privacy policy says sign-in records are deleted, and the addresses stored beside them cleared, ninety days after they ended. The database
// holds the rules (backend/db/test/0540_*, 0541_*, 0543_*); THIS file holds that the worker actually asks: each of the eight sweeps is in the round, runs as the worker role, handles a
// row planted ninety days and a minute past its end in each of the eight places, leaves a row planted a minute inside its ninety days alone, and a second round has nothing to do.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { assertWorkerRole, runSweeps } from '../src/worker.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let worker: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
const TAG = `p540api${process.pid}`;
const PHONE_PREFIX = `+999${String(process.pid).padStart(7, '0')}`;
let n = 0;
const PAST = "now() - interval '90 days 1 minute'";
const INSIDE = "now() - interval '89 days 23 hours 59 minutes'";
const EIGHT = ['otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear',
  'moderator_elevation_ips_clear', 'nafath_transaction_ips_clear', 'complaint_intake_ips_clear', 'content_views_prune'];
// A view's end is a Riyadh DAY (0543): the old one is the day before the cut, the young one is the cut's own day. `viewDay` is a SQL date expression.
const OLD_DAY = "(((now() - interval '90 days') AT TIME ZONE 'Asia/Riyadh')::date - 1)";
const YOUNG_DAY = "(((now() - interval '90 days') AT TIME ZONE 'Asia/Riyadh')::date)";
const things: string[] = [];

const inEtl = async (sql: string, params: unknown[] = []) => {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
};
async function clean(): Promise<void> {
  const mine = `SELECT id FROM complaints WHERE subject LIKE '${TAG}%'`;
  await owner!.query('DELETE FROM otp_requests WHERE phone LIKE $1', [`${PHONE_PREFIX}%`]);
  await owner!.query('DELETE FROM signup_tickets WHERE phone LIKE $1', [`${PHONE_PREFIX}%`]);
  await owner!.query('DELETE FROM rate_limits WHERE key LIKE $1', [`${TAG}%`]);
  await inEtl(`DELETE FROM complaint_timeline WHERE complaint_id IN (${mine})`);
  await inEtl(`DELETE FROM complaint_evidence WHERE complaint_id IN (${mine})`);
  await inEtl(`DELETE FROM complaints WHERE subject LIKE '${TAG}%'`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}-%'`); // sessions, elevations, handshakes and the moderator row go with it
  await owner!.query('DELETE FROM content_views WHERE viewer_key LIKE $1', [`${TAG}%`]);
  if (things.length > 0) await owner!.query('DELETE FROM content_view_counts WHERE content_id = ANY($1::uuid[])', [things]);
}
before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.query('SELECT 1');
    await clean();
  } catch (err) {
    worker = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && worker) await clean(); } finally { await worker?.end(); await owner?.end(); } });

/** One row in each of the eight places, ending at `end` (a SQL expression; a view's end is `viewDay`, a SQL date), each carrying an address or a viewer. Answers how to read each back. */
async function plantAll(end: string, viewDay: string): Promise<{ kind: string; held: () => Promise<boolean> }[]> {
  const addr = () => `203.0.113.${(++n % 250) + 1}`;
  const acct = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}-${++n}`, 'سجل'])).rows[0].id as string;
  await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [acct]);
  const phone = `${PHONE_PREFIX}${String(++n).padStart(3, '0')}`, ticketHash = randomBytes(32), key = `${TAG}-${++n}`;
  await owner!.query(`INSERT INTO otp_requests (phone, code_hash, expires_at, last_sent_at, request_ip) VALUES ($1, $2, ${end}, ${end} - interval '5 minutes', $3)`, [phone, randomBytes(32), addr()]);
  await owner!.query(`INSERT INTO signup_tickets (token_hash, phone, created_at, expires_at, proof_hash, ip) VALUES ($1, $2, ${end} - interval '15 minutes', ${end}, $3, $4)`, [ticketHash, phone, randomBytes(32), addr()]);
  await owner!.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
                      VALUES ('otp_ip_send', $1, ${end}, 1, ((${end}) AT TIME ZONE 'Asia/Riyadh')::date, 1, ${end})`, [key]);
  const sess = (await owner!.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, user_agent, ip, created_at, last_used_at, expires_at)
     VALUES ($1, gen_random_uuid(), $2, 'ua', $3, ${end} - interval '90 days', ${end} - interval '90 days', ${end}) RETURNING id`, [acct, randomBytes(32), addr()])).rows[0].id as string;
  const holder = (await owner!.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, created_at, last_used_at, expires_at) VALUES ($1, gen_random_uuid(), $2, ${end} - interval '90 days', ${end} - interval '90 days', ${end}) RETURNING id`,
    [acct, randomBytes(32)])).rows[0].id as string;
  const elevation = (await owner!.query(
    `INSERT INTO moderator_elevations (account_id, session_id, elevated_at, expires_at, ip) VALUES ($1, $2, ${end} - interval '11 hours', ${end}, $3) RETURNING id`, [acct, holder, addr()])).rows[0].id as string;
  const handshake = (await owner!.query(
    `INSERT INTO nafath_transactions (account_id, state, nonce, created_at, expires_at, ip) VALUES ($1, $2, $3, ${end} - interval '5 minutes', ${end}, $4) RETURNING id`,
    [acct, randomBytes(24).toString('base64url'), randomBytes(24).toString('base64url'), addr()])).rows[0].id as string;
  const caseNumber = (await owner!.query(
    `SELECT case_number FROM complaint_register(p_name := 'سعد', p_phone := $1, p_category := 'ad', p_subject := $2, p_details := $3, p_ip := $4::inet)`,
    [`0${5}${String(process.pid % 1000).padStart(3, '0')}${String(++n).padStart(5, '0')}`, `${TAG} intake ${++n}`, 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.', addr()])).rows[0].case_number as string;
  await inEtl(`UPDATE complaints SET registered_at = ${end} WHERE case_number = $1`, [caseNumber]);
  const viewer = `${TAG}-viewer-${++n}`, thing = randomUUID();
  things.push(thing);
  await owner!.query(`INSERT INTO content_views (target, content_id, viewer_key, day) VALUES ('property', $1, $2, ${viewDay})`, [thing, viewer]);
  const has = async (sql: string, params: unknown[]) => Number((await owner!.query(sql, params)).rows[0].n) > 0;
  return [
    { kind: 'otp_requests_prune', held: () => has('SELECT count(*) AS n FROM otp_requests WHERE phone = $1', [phone]) },
    { kind: 'signup_tickets_prune', held: () => has('SELECT count(*) AS n FROM signup_tickets WHERE token_hash = $1', [ticketHash]) },
    { kind: 'rate_limits_prune', held: () => has("SELECT count(*) AS n FROM rate_limits WHERE scope = 'otp_ip_send' AND key = $1", [key]) },
    { kind: 'session_traces_clear', held: () => has('SELECT count(*) AS n FROM sessions WHERE id = $1 AND (ip IS NOT NULL OR user_agent IS NOT NULL)', [sess]) },
    { kind: 'moderator_elevation_ips_clear', held: () => has('SELECT count(*) AS n FROM moderator_elevations WHERE id = $1 AND ip IS NOT NULL', [elevation]) },
    { kind: 'nafath_transaction_ips_clear', held: () => has('SELECT count(*) AS n FROM nafath_transactions WHERE id = $1 AND ip IS NOT NULL', [handshake]) },
    { kind: 'complaint_intake_ips_clear', held: () => has('SELECT count(*) AS n FROM complaints WHERE case_number = $1 AND intake_ip IS NOT NULL', [caseNumber]) },
    { kind: 'content_views_prune', held: () => has('SELECT count(*) AS n FROM content_views WHERE viewer_key = $1', [viewer]) },
  ];
}
/** The rows that stay when only the address is cleared: the session, the elevation, the handshake and the complaint are all still there. */
const rowsStay = async (): Promise<number[]> => (await Promise.all([
  owner!.query('SELECT count(*) AS n FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE a.legacy_phone LIKE $1', [`${TAG}-%`]),
  owner!.query('SELECT count(*) AS n FROM moderator_elevations e JOIN accounts a ON a.id = e.account_id WHERE a.legacy_phone LIKE $1', [`${TAG}-%`]),
  owner!.query('SELECT count(*) AS n FROM nafath_transactions t JOIN accounts a ON a.id = t.account_id WHERE a.legacy_phone LIKE $1', [`${TAG}-%`]),
  owner!.query('SELECT count(*) AS n FROM complaints WHERE subject LIKE $1', [`${TAG}%`]),
])).map((r) => Number(r.rows[0].n));

describe('the privacy sweeps, in the worker\'s round (0540, 0541)', () => {
  test('one round deletes or clears what is ninety days past its end in each of the eight places, leaves what is not, and the next round has nothing to do', async (t) => {
    if (worker === null) { t.skip(`no database: ${why}`); return; }
    await assertWorkerRole(worker);
    // A first round to take whatever older than ninety days another file left behind, so the counts below are about the rows planted here.
    await runSweeps(worker);
    const old = await plantAll(PAST, OLD_DAY), young = await plantAll(INSIDE, YOUNG_DAY);
    assert.deepEqual(await Promise.all(old.map((o) => o.held())), EIGHT.map(() => true), 'the fixtures do not hold what they should');
    assert.deepEqual(old.map((o) => o.kind), EIGHT);
    const stayBefore = await rowsStay();

    const round = await runSweeps(worker, (line) => assert.fail(`a sweep failed: ${line}`));
    for (const name of EIGHT) {
      assert.equal(typeof round[name], 'number', `${name} is not in the worker's round, or it failed: ${JSON.stringify(round[name])}`);
      assert.ok((round[name] as number) >= 1, `${name} ran and handled nothing, so it did not reach the row planted for it`);
    }
    assert.deepEqual(await Promise.all(old.map((o) => o.held())), EIGHT.map(() => false), 'a row ninety days past its end was kept, or kept its address');
    assert.deepEqual(await Promise.all(young.map((o) => o.held())), EIGHT.map(() => true), 'a row inside its ninety days was touched');
    assert.deepEqual(await rowsStay(), stayBefore, 'a sweep that only clears an address deleted a row');

    const again = await runSweeps(worker);
    for (const name of EIGHT) assert.equal(again[name], 0, `${name}: a second round found something to do`);
    assert.deepEqual(await Promise.all(young.map((o) => o.held())), EIGHT.map(() => true));
  });

  test('the worker\'s login is the one that ran them: the privacy sweeps are not the application\'s to call', async (t) => {
    if (worker === null) { t.skip(`no database: ${why}`); return; }
    const app = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    try {
      for (const name of EIGHT) await assert.rejects(() => app.query(`SELECT ${name}(1)`), (e: { code?: string }) => e.code === '42501', name);
    } finally { await app.end(); }
  });
});
