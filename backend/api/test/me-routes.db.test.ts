// منصة مقاولون — B1-B3 over HTTP, against the database, as the app role (14).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const BUILDER = '+966552170038';
const CUSTOMER = '+966552170039';
const PROVER = '+966552170043';
const TYPED = '+966552170044';
const TYPED_WA = '+966552170045';
const LEAVER = '+966552170053';
const WEB_LEAVER = '+966552170054';
const COPIER = '+966552185777';
// Legal 28-a batch B (0578): a person who changes their number, the number they change to, a tester account (DEMO_ACCOUNTS)
// and the number it changes to, a second tester number, and a person who asks for that tester number.
const CHANGER = '+966552185791', CHANGED_TO = '+966552185792';
const TESTER = '+966552185793', TESTER_TO = '+966552185794', TESTER_TWO = '+966552185795', ASKER = '+966552185796';
const TESTER_CODE = '246810';
const ALL = [BUILDER, CUSTOMER, PROVER, LEAVER, WEB_LEAVER, COPIER, CHANGER, CHANGED_TO, TESTER, TESTER_TO, TESTER_TWO, ASKER];
// From the reference seed: two cities of region 1, and region 1's own row.
const CITY = 14, OTHER_CITY = 15, REGION_ROW = 1;

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
const purposes = new Map<string, string>();
let auth: AuthDeps;
let trades: number[] = [];

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1'", [[...ALL, TYPED, TYPED_WA]]);
  await owner!.query("DELETE FROM rate_limits WHERE scope IN ('contact_proof', 'contact_proof_pair') AND key LIKE ANY (SELECT id::text || ':%' FROM accounts WHERE phone = ANY($1))", [ALL]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [ALL]);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 4), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code, _channel, purpose) => { sent.set(phone, code); purposes.set(phone, purpose); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 3')).rows.map((r) => Number(r.id));
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
/** Raw SQL as the app role, identity set by hand: to show what the ROLE may do, below any route. */
async function withActorDirect(accountId: string, sql: string) {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [accountId]);
    return await c.query(sql);
  } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
}
// `db` too: the contractor page (C2) is a public read on the server's read handle.
const server = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
/** The same server with tester accounts (DEMO_ACCOUNTS): each number's fixed code. */
const server2 = (demoCodes: Map<string, string>) =>
  buildServer({ probes: [], keys: [], auth: { ...auth, cfg: { ...auth.cfg, demoCodes } }, tx: pool!, db: pool! });

/** An existing account, signed in as the app: its id and the headers that carry its token. */
async function signIn(app: ReturnType<typeof server>, phone: string, contractor: boolean, canary = true) {
  const id = (await owner!.query(
    // A CANARY, which the directory leaves out, unless a test must read the contractor's
    // own page (15): the directory's readers are in other files, and those run one at a time.
    `INSERT INTO accounts (phone, name, slug, signed_up_as, is_canary) VALUES ($1, 'قبل', $2, $3::party_role, $4) RETURNING id`,
    [phone, `me-${phone.slice(-4)}-x7k2m9`, contractor ? 'contractor' : 'customer', canary])).rows[0].id as string;
  if (contractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
  const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
  assert.equal(me.accountId, id);
  return { id, headers: { ...APP, authorization: `Bearer ${me.accessToken}` } };
}

describe('the account\'s own row over HTTP (14)', () => {
  test('a contractor reads itself, changes itself, and names its trades — and nothing else is reachable', async (t) => {
    if (needDb(t)) return;
    const app = server();
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/me', headers: APP })).json(), { error: { code: 'unauthenticated' } });
    const b = await signIn(app, BUILDER, true);
    const get = async () => app.inject({ method: 'GET', url: '/api/v1/me', headers: b.headers });
    const patch = (payload: object) => app.inject({ method: 'PATCH', url: '/api/v1/me', payload, headers: b.headers });

    const first = await get();
    assert.equal(first.statusCode, 200);
    const me = first.json();
    assert.equal(me.id, b.id);
    assert.equal(me.phone, BUILDER, 'the caller does not see its own phone');
    assert.equal(me.role, 'contractor');
    assert.deepEqual(me.contractor.trades, []);
    // Email is never in the view, set or not.
    await owner!.query(`UPDATE accounts SET email = 'x@example.com' WHERE id = $1`, [b.id]);
    assert.ok(!(await get()).body.includes('example.com'), 'the email is in /me');

    // The caller's place on the moderators list (V4, 0346): none, listed and not stepped up, stepped up on THIS
    // sign-in — `isModerator` is the step-up alone. B1 only: the writes that answer the view do not carry it.
    const standing = async () => { const v = (await get()).json(); return [v.isListedModerator, v.isModerator]; };
    assert.deepEqual(await standing(), [false, false]);
    const sid = JSON.parse(Buffer.from(b.headers.authorization.split('.')[1], 'base64url').toString()).sid as string;
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [b.id]);
    assert.deepEqual(await standing(), [true, false], 'a listed moderator not stepped up reads as none, or as stepped up');
    await owner!.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [b.id, sid]);
    assert.deepEqual(await standing(), [true, true]);
    assert.equal((await patch({ aboutMe: 'نبني' })).json().isListedModerator, undefined, 'B2 answers the view without it');
    await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [b.id]);
    await owner!.query('DELETE FROM moderators WHERE account_id = $1', [b.id]);
    assert.deepEqual(await standing(), [false, false], 'a moderator stepped down is none at once');

    const changed = await patch({
      name: '  مؤسسة الإنشاء  ', cityId: CITY, aboutMe: 'نبني', locale: 'en',
      contractor: { isAvailable: false, contactPhone: '0552170038', website: 'https://example.com/work', teamSize: 12, minProjectValue: 10, maxProjectValue: 20 },
    });
    assert.equal(changed.statusCode, 200);
    const v = changed.json();
    assert.equal(v.name, 'مؤسسة الإنشاء', 'the name was not trimmed');
    assert.deepEqual(v.city, { id: CITY, name: 'الدرعية' });
    assert.equal(v.regionId, 1, 'the region was not taken from the city');
    assert.equal(v.locale, 'en');
    assert.equal(v.contractor.contactPhone, '+966552170038', 'the phone was not kept as the database keys phones');
    assert.equal(v.contractor.isAvailable, false);
    assert.equal(v.contractor.teamSize, 12);
    // The slug was not touched by a name change: the address stays the address.
    assert.equal(v.slug, me.slug);

    // A refusal writes NOTHING, even the valid half of the same patch.
    for (const [bad, field] of [
      [{ name: 'لا يُحفظ', contractor: { website: 'javascript:alert(1)' } }, 'website'],
      [{ name: 'لا يُحفظ', contractor: { website: 'https://user:pw@example.com' } }, 'website'],
      [{ name: 'لا يُحفظ', contractor: { whatsappPhone: 'not a phone' } }, 'whatsappPhone'],
      [{ name: 'لا يُحفظ', cityId: 32000 }, 'cityId'],
      [{ name: '   ' }, 'name'],
      [{ contractor: { minProjectValue: 30, maxProjectValue: 20 } }, 'maxProjectValue'],
    ] as [object, string][]) {
      const r = await patch(bad);
      assert.deepEqual([r.statusCode, r.json()], [400, { error: { code: 'invalid', field } }], JSON.stringify(bad));
    }
    assert.equal((await get()).json().name, 'مؤسسة الإنشاء', 'a refused patch saved its valid half');
    // What the schema accepts never comes back a 500 (mokawlon-a0, 14): team_size is a
    // smallint; a max below the STORED min, sent alone; null availability, which the
    // schema would have coerced to false.
    assert.equal((await patch({ contractor: { teamSize: 40000 } })).statusCode, 400);
    assert.equal((await patch({ contractor: { teamSize: 32767 } })).statusCode, 200);
    assert.equal((await patch({ contractor: { maxProjectValue: 5 } })).json().error?.field, 'maxProjectValue');
    const nul = await patch({ contractor: { isAvailable: null } });
    assert.deepEqual([nul.statusCode, nul.json()], [400, { error: { code: 'invalid', field: 'isAvailable' } }]);
    assert.equal((await get()).json().contractor.isAvailable, false, 'availability changed');
    // Fields this route does not write are refused, not dropped.
    for (const bad of [{ slug: 'x' }, { phone: '+966500000000' }, { imageUrl: 'https://e.com/a.png' }, { verificationStatus: 'verified' },
      { id: '01890a5d-ac96-774b-bcce-b30209a00001' }, {}, { contractor: { ratingAvg: 5 } }, { contractor: {} }]) {
      assert.equal((await patch(bad)).statusCode, 400, JSON.stringify(bad));
    }
    // A region's own entry is a city (the owner, 22 October 2026): «الرياض» is the region and its seat city in
    // one row, and the account takes it, with its region. It was refused here, as a region, until then.
    const seat = await patch({ cityId: REGION_ROW });
    assert.equal(seat.statusCode, 200, JSON.stringify(seat.json()));
    assert.deepEqual([seat.json().city, seat.json().regionId], [{ id: REGION_ROW, name: 'الرياض' }, 1]);

    // B3: in order, the first leads; replaced whole; an unknown trade keeps the old list.
    const put = (tradeIds: unknown) => app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds }, headers: b.headers });
    const two = await put([trades[1], trades[0]]);
    assert.equal(two.statusCode, 200);
    assert.deepEqual(two.json().contractor.trades.map((x: { id: number; primary: boolean }) => [x.id, x.primary]),
      [[trades[1], true], [trades[0], false]]);
    assert.deepEqual((await put([trades[2]])).json().contractor.trades.map((x: { id: number }) => x.id), [trades[2]]);
    assert.deepEqual((await put([trades[0], 9999])).json(), { error: { code: 'invalid', field: 'tradeIds' } });
    assert.deepEqual((await get()).json().contractor.trades.map((x: { id: number }) => x.id), [trades[2]], 'a refused list replaced the old one');
    // 0575 (legal issue 19, the owner, 11 Dec 2026): a trade the app no longer offers («عامل») is refused by name, and the list stays.
    const { rows: [labourer] } = await owner!.query("SELECT id FROM trades WHERE label = 'عامل' AND retired");
    assert.ok(labourer, 'the seed has not retired «عامل»: this measures nothing'); // CONTROL
    assert.deepEqual((await put([trades[0], Number(labourer.id)])).json(),
      { error: { code: 'conflict', reason: 'trade_retired', field: 'tradeIds' } });
    assert.deepEqual((await get()).json().contractor.trades.map((x: { id: number }) => x.id), [trades[2]], 'a retired trade replaced the old list');
    for (const bad of [[trades[0], trades[0]], Array.from({ length: 21 }, (_, i) => i + 1), ['x'], [0], [1.5]]) {
      assert.equal((await put(bad)).statusCode, 400, JSON.stringify(bad));
    }
    assert.equal((await put([])).json().contractor.trades.length, 0, 'an empty list does not clear');
    // The directory reads the same rows.
    await put([trades[0]]);
    const listed = (await owner!.query('SELECT count(*)::int AS n FROM contractor_trades WHERE account_id = $1', [b.id])).rows[0].n;
    assert.equal(listed, 1);
    await app.close();
  });

  test('a customer: no contractor half to read or write, and one account never reaches another', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const c = await signIn(app, CUSTOMER, false);
    const me = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: c.headers })).json();
    assert.equal(me.role, 'customer');
    assert.equal(me.contractor, null);
    const r = await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { name: 'لا يُحفظ', contractor: { isAvailable: true } }, headers: c.headers });
    assert.deepEqual([r.statusCode, r.json()], [409, { error: { code: 'conflict', reason: 'not_a_contractor' } }]);
    assert.equal((await owner!.query('SELECT name FROM accounts WHERE id = $1', [c.id])).rows[0].name, 'قبل', 'the refused patch saved its name');
    const s = await app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds: [trades[0]] }, headers: c.headers });
    assert.deepEqual([s.statusCode, s.json()], [409, { error: { code: 'conflict', reason: 'not_a_contractor' } }]);
    // The customer renames itself; the contractor from the test above is untouched.
    const builder = (await owner!.query('SELECT name FROM accounts WHERE phone = $1', [BUILDER])).rows[0].name;
    assert.equal((await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { name: 'عميل', cityId: OTHER_CITY }, headers: c.headers })).statusCode, 200);
    assert.equal((await owner!.query('SELECT name FROM accounts WHERE phone = $1', [BUILDER])).rows[0].name, builder);
    // A browser from another site is refused before anything is read.
    const cross = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { 'sec-fetch-site': 'cross-site' } });
    assert.equal(cross.statusCode, 403);
    await app.close();
  });

  test('A TYPED NUMBER IS PROVED BY A CODE SENT TO IT (15, BE) — and the public page shows NONE of the numbers, proved or not (10 Nov: contact through the app only)', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const p = await signIn(app, PROVER, true, false);
    // The contractor's public page. Since 10 Nov it carries no number at all (it used to carry the proved typed one, else the
    // login one, which is what this test was written to hold): the page must ANSWER (a 404 would hold nothing), name the
    // contractor, and contain none of the three numbers, before the proof, between the proofs and after a change.
    const page = async () => {
      const res = await app.inject({ method: 'GET', url: `/api/v1/contractors/me-${PROVER.slice(-4)}-x7k2m9` });
      assert.equal(res.statusCode, 200, res.body);
      for (const n of [PROVER, TYPED, TYPED_WA, '+966552170042']) assert.ok(!res.body.includes(n.slice(-9)), `the page carries ${n.slice(-4)}`);
      const body = res.json();
      assert.deepEqual([body.phone, body.whatsapp], [undefined, undefined]);
      return body;
    };
    const prove = (kind: string) => app.inject({ method: 'POST', url: '/api/v1/me/contact-proof', payload: { kind }, headers: p.headers });
    const check = (kind: string, code: string) =>
      app.inject({ method: 'POST', url: '/api/v1/me/contact-proof/verify', payload: { kind, code }, headers: p.headers });

    assert.deepEqual((await prove('contact')).json(), { error: { code: 'conflict', reason: 'no_number' } });
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: TYPED, whatsappPhone: TYPED_WA } }, headers: p.headers });
    await page();

    const asked = await prove('contact');
    assert.deepEqual([asked.statusCode, asked.json()], [200, { expiresInSeconds: 300 }]);
    const code = sent.get(TYPED)!;
    assert.match(code, /^\d{6}$/, 'the code did not go to the TYPED number');
    // Sent as a contact proof, never as a sign-in code (mokawlon-a0, 15): the gateway picks
    // its message by this, and the recipient has not asked to sign in to anything.
    assert.equal(purposes.get(TYPED), 'contact_proof');
    assert.equal(purposes.get(PROVER), 'sign_in');
    assert.ok(!asked.body.includes(code));
    // A second ask inside the minute waits; the code is not re-sent.
    const again = await prove('contact');
    assert.equal(again.statusCode, 429);
    assert.equal(again.json().error.code, 'cooldown');

    const wrong = await check('contact', code === '000000' ? '111111' : '000000');
    assert.deepEqual([wrong.statusCode, wrong.json()], [400, { error: { code: 'wrong_code', attemptsRemaining: 4 } }]);
    // The contact code does not prove the WhatsApp number: bound to its kind.
    assert.equal((await check('whatsapp', code)).json().error.code, 'no_pending_code');
    const ok = await check('contact', code);
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().contractor.contactPhoneProved, true);
    assert.equal(ok.json().contractor.whatsappPhoneProved, false);
    await page();
    assert.equal((await check('contact', code)).json().error.code, 'no_pending_code', 'a code proved twice');
    assert.deepEqual((await prove('contact')).json(), { error: { code: 'conflict', reason: 'already_proved' } });

    // The WhatsApp number, separately.
    await owner!.query(`UPDATE contact_proofs SET issued_at = now() - interval '2 minutes' WHERE kind = 'whatsapp'`);
    assert.equal((await prove('whatsapp')).statusCode, 200);
    assert.equal((await check('whatsapp', sent.get(TYPED_WA)!)).statusCode, 200);
    await page();

    // CHANGING a number unproves it at once.
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: '+966552170042' } }, headers: p.headers });
    await page();
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me', headers: p.headers })).json().contractor.contactPhoneProved, false);
    await app.close();
  });

  test('a code for a number that changed while pending proves nothing; one account sends one number two codes a day', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const id = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [PROVER])).rows[0].id;
    const headersOf = async () => {
      await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [PROVER]);
      await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: PROVER }, headers: APP });
      const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: PROVER, code: sent.get(PROVER) }, headers: APP })).json();
      return { ...APP, authorization: `Bearer ${me.accessToken}` };
    };
    const h = await headersOf();
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, headers: h });
    await owner!.query("DELETE FROM rate_limits WHERE scope IN ('contact_proof', 'contact_proof_pair', 'contact_proof_to')");
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: TYPED } }, headers: h });
    assert.equal((await post('/api/v1/me/contact-proof', { kind: 'contact' })).statusCode, 200);
    const code = sent.get(TYPED)!;
    // The number changes while the code is pending: the code proves nothing.
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: '+966552170042' } }, headers: h });
    const late = await post('/api/v1/me/contact-proof/verify', { kind: 'contact', code });
    assert.equal(late.json().error.code, 'no_pending_code');
    assert.equal((await owner!.query('SELECT contact_phone_proved_at FROM contractor_profiles WHERE account_id = $1', [id])).rows[0].contact_phone_proved_at, null);
    // One account, one number: two codes a day, then refused (0223; the stranger's own
    // ceiling, across accounts, is in backend/db's 0223 test).
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: TYPED } }, headers: h });
    await owner!.query("DELETE FROM rate_limits WHERE scope = 'contact_proof'");
    for (let i = 0; i < 1; i++) {
      await owner!.query('UPDATE contact_proofs SET issued_at = now() - interval \'2 minutes\' WHERE account_id = $1', [id]);
      assert.equal((await post('/api/v1/me/contact-proof', { kind: 'contact' })).statusCode, 200, `send ${i + 2}`);
    }
    await owner!.query('UPDATE contact_proofs SET issued_at = now() - interval \'2 minutes\' WHERE account_id = $1', [id]);
    const capped = await post('/api/v1/me/contact-proof', { kind: 'contact' });
    assert.deepEqual([capped.statusCode, capped.json()], [429, { error: { code: 'daily_limit' } }]);
    // A customer has nothing to prove.
    const c = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [CUSTOMER])).rows[0];
    assert.ok(c, 'the customer fixture is gone');
    await app.close();
  });

  test('B6: deleting needs a code sent to the login number (BG); then it marks the account and ERASES NOTHING', async (t) => {
    if (needDb(t)) return;
    const app = server();
    // Not a canary: the test must see the contractor leave the directory and its page.
    const me = await signIn(app, LEAVER, true, false);
    const del = (headers: Record<string, string>, payload?: object) =>
      app.inject({ method: 'DELETE', url: '/api/v1/me', headers, ...(payload ? { payload } : {}) });
    const askCode = () => app.inject({ method: 'POST', url: '/api/v1/me/delete-code', headers: me.headers });
    const slug = `me-${LEAVER.slice(-4)}-x7k2m9`;
    const alive = async () => (await owner!.query('SELECT deleted_at IS NULL AS a FROM accounts WHERE id = $1', [me.id])).rows[0].a;
    await app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds: [trades[0]] }, headers: me.headers });
    await owner!.query(`INSERT INTO push_tokens (token, account_id, platform, legacy) VALUES ('leaver-token-000000000000', $1, 'android', true)`, [me.id]);
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [me.id]);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/contractors/${slug}` })).statusCode, 200);

    // Refused before anything: no token; another site; no code; a code never sent.
    assert.equal((await del(APP, { code: '123456' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'DELETE', url: '/api/v1/me', payload: { code: '123456' }, headers: { 'sec-fetch-site': 'cross-site' } })).statusCode, 403);
    assert.equal((await del(me.headers, {})).statusCode, 400, 'a delete with no code');
    assert.equal((await del(me.headers)).statusCode, 400, 'a delete with no body');
    assert.deepEqual((await del(me.headers, { code: '123456' })).json(), { error: { code: 'no_pending_code' } });
    // THE WALL BEHIND THE DOOR: the app role can no longer call 0210's function itself.
    await assert.rejects(() => withActorDirect(me.id, "SELECT account_delete(app_account_id())"), (e: { code?: string }) => e.code === '42501');
    assert.equal(await alive(), true);

    const asked = await askCode();
    assert.deepEqual([asked.statusCode, asked.json()], [200, { expiresInSeconds: 300 }]);
    const code = sent.get(LEAVER)!;
    // To the account's OWN number, as a deletion code, and in no response.
    assert.equal(purposes.get(LEAVER), 'account_delete');
    assert.ok(!asked.body.includes(code));
    assert.equal((await askCode()).statusCode, 429, 'a second code inside the minute');
    const wrong = await del(me.headers, { code: code === '000000' ? '111111' : '000000' });
    assert.deepEqual([wrong.statusCode, wrong.json()], [400, { error: { code: 'wrong_code', attemptsRemaining: 4 } }]);
    // A wrong code leaves the person signed in and the account whole.
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me', headers: me.headers })).statusCode, 200);
    assert.equal(await alive(), true);

    const gone = await del(me.headers, { code });
    assert.deepEqual([gone.statusCode, gone.json()], [200, { done: true }]);
    const row = (await owner!.query(
      `SELECT a.deleted_at IS NOT NULL AS deleted, a.name, a.phone,
              (SELECT count(*)::int FROM contractor_profiles p WHERE p.account_id = a.id) AS profile,
              (SELECT count(*)::int FROM contractor_trades c WHERE c.account_id = a.id) AS trades,
              (SELECT count(*)::int FROM sessions s WHERE s.account_id = a.id AND s.revoked_at IS NULL) AS live,
              (SELECT count(*)::int FROM push_tokens t WHERE t.account_id = a.id AND t.dead_at IS NULL) AS tokens,
              (SELECT count(*)::int FROM moderators m WHERE m.account_id = a.id AND m.revoked_at IS NULL) AS moderator
         FROM accounts a WHERE a.id = $1`, [me.id])).rows[0];
    // Marked, and NOTHING erased (owner, 17 Sep): the row, its name, its number, profile, trades.
    assert.deepEqual(row, { deleted: true, name: 'قبل', phone: LEAVER, profile: 1, trades: 1, live: 0, tokens: 0, moderator: 0 });
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/contractors/${slug}` })).statusCode, 404);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/me', headers: me.headers })).json(), { error: { code: 'session_revoked' } });
    assert.equal((await del(me.headers, { code })).statusCode, 401, 'the code, again, with the dead token');
    // And the number cannot sign in again: the account keeps it (11 Sep).
    await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [LEAVER]);
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: LEAVER }, headers: APP });
    const back = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: LEAVER, code: sent.get(LEAVER) }, headers: APP });
    assert.deepEqual([back.statusCode, back.json()], [403, { error: { code: 'account_unavailable' } }]);
    await app.close();
  });

  test('legal 28-a: a person takes a copy of their own data; it is recorded, and a second inside ten minutes is 429', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const me = await signIn(app, COPIER, false);
    const take = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/v1/me/data-copy', headers });
    assert.equal((await take(APP)).statusCode, 401, 'no token');
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/data-copy', headers: me.headers })).statusCode, 404,
      'a GET, which a prefetch may repeat, is no door');
    const res = await take(me.headers);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    const { copy } = res.json();
    // The database's shape, whole: the route drops no section it does not know.
    assert.equal(copy.account.phone, COPIER);
    assert.equal(copy.account.id, me.id);
    assert.deepEqual(copy.data_requests.map((d: { kind: string }) => d.kind), ['copy']);
    for (const k of ['about', 'identity', 'consents', 'sign_ins', 'notifications', 'complaints_filed', 'complaints_about_me']) {
      assert.ok(k in copy, `the copy lost «${k}»`);
    }
    assert.equal(copy.sign_ins.length, 1, 'the sign-in this test made');
    const again = await take(me.headers);
    assert.equal(again.statusCode, 429);
    const e = again.json().error;
    assert.equal(e.code, 'too_soon');
    assert.ok(Number.isInteger(e.retryAfterSeconds) && e.retryAfterSeconds >= 1 && e.retryAfterSeconds <= 600, String(e.retryAfterSeconds));
    assert.equal(again.headers['retry-after'], String(e.retryAfterSeconds));
    const rows = (await owner!.query('SELECT kind, completed_at IS NOT NULL AS done FROM data_requests WHERE account_id = $1', [me.id])).rows;
    assert.deepEqual(rows, [{ kind: 'copy', done: true }], 'one copy, recorded once');
    await app.close();
  });

  test('legal 28-a B: a number changes only with a code to each number; other sign-ins end; the number left signs in to nothing', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const me = await signIn(app, CHANGER, false);
    const ask = (newPhone: unknown, headers: Record<string, string> = me.headers) =>
      app.inject({ method: 'POST', url: '/api/v1/me/phone-change', payload: { newPhone }, headers });
    const confirm = (oldCode: string, newCode: string, headers: Record<string, string> = me.headers) =>
      app.inject({ method: 'POST', url: '/api/v1/me/phone-change/confirm', payload: { oldCode, newCode }, headers });
    assert.equal((await ask(CHANGED_TO, APP)).statusCode, 401, 'no token');
    assert.equal((await confirm('000000', '000000', APP)).statusCode, 401, 'no token');
    const bad = await ask('not a number');
    assert.equal(bad.statusCode, 400);
    assert.deepEqual(bad.json(), { error: { code: 'invalid', field: 'newPhone' } });
    const same = await ask(CHANGER);
    assert.equal(same.statusCode, 409);
    assert.deepEqual(same.json(), { error: { code: 'conflict', reason: 'same_number' } });
    // Another sign-in of the same account, as another device would hold it.
    const other = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(convert_to($2, 'UTF8')), now() + interval '30 days') RETURNING id`, [me.id, `other-${me.id}`])).rows[0].id;
    sent.clear(); purposes.clear();
    // Typed the way people type it: the route normalises it, and answers the number as it is stored.
    const res = await ask('0' + CHANGED_TO.slice(4));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { expiresInSeconds: 300, newPhone: CHANGED_TO });
    const oldCode = sent.get(CHANGER)!, newCode = sent.get(CHANGED_TO)!;
    assert.match(oldCode, /^[0-9]{6}$/);
    assert.match(newCode, /^[0-9]{6}$/);
    assert.equal(purposes.get(CHANGER), 'phone_change_old', 'the current number is told what the code does');
    assert.equal(purposes.get(CHANGED_TO), 'phone_change_new', 'the new number is told who asked');
    const again = await ask(CHANGED_TO);
    assert.equal(again.statusCode, 429);
    assert.equal(again.json().error.code, 'cooldown');
    assert.equal(again.headers['retry-after'], String(again.json().error.retryAfterSeconds));
    const wrong = await confirm(oldCode, newCode === '000000' ? '000001' : '000000');
    assert.equal(wrong.statusCode, 400);
    assert.deepEqual(wrong.json(), { error: { code: 'wrong_code', attemptsRemaining: 4 } });
    if (oldCode !== newCode) {
      const swapped = await confirm(newCode, oldCode);
      assert.deepEqual(swapped.json(), { error: { code: 'wrong_code', attemptsRemaining: 3 } }, 'each code belongs to its side');
    }
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me', headers: me.headers })).json().phone, CHANGER);
    const done = await confirm(oldCode, newCode);
    assert.equal(done.statusCode, 200);
    assert.equal(done.json().phone, CHANGED_TO, 'the account as it now is');
    // This device stays signed in; the other sign-in ended.
    const after = await app.inject({ method: 'GET', url: '/api/v1/me', headers: me.headers });
    assert.equal(after.statusCode, 200);
    assert.equal(after.json().phone, CHANGED_TO);
    const ended = (await owner!.query('SELECT revoked_reason FROM sessions WHERE id = $1', [other])).rows[0].revoked_reason;
    assert.equal(ended, 'phone_change');
    assert.deepEqual((await owner!.query('SELECT kind FROM data_requests WHERE account_id = $1', [me.id])).rows.map((r) => r.kind), ['phone_change']);
    // A code spent is no second change.
    assert.deepEqual((await confirm(oldCode, newCode)).json(), { error: { code: 'no_pending_code' } });
    // The number left: a code is sent as to any number (A1 never says who is registered), and the verify answers 403.
    await owner!.query("UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1", [CHANGER]);
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: CHANGER }, headers: APP })).statusCode, 200);
    const back = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: CHANGER, code: sent.get(CHANGER) }, headers: APP });
    assert.equal(back.statusCode, 403);
    assert.deepEqual(back.json(), { error: { code: 'account_unavailable' } });
    await app.close();
  });

  test('legal 28-a B: a tester account changes with its own fixed code; a fixed code is never given to anyone else', async (t) => {
    if (needDb(t)) return;
    const demo = server2(new Map([[TESTER, TESTER_CODE], [TESTER_TWO, TESTER_CODE]]));
    const id = (await owner!.query(
      "INSERT INTO accounts (phone, name, slug, is_canary) VALUES ($1, 'تجربة', 'me-t793-x7k2m9', true) RETURNING id", [TESTER])).rows[0].id;
    await demo.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: TESTER }, headers: APP });
    const signedIn = (await demo.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: TESTER, code: TESTER_CODE }, headers: APP })).json();
    assert.equal(signedIn.accountId, id);
    const headers = { ...APP, authorization: `Bearer ${signedIn.accessToken}` };
    sent.clear(); purposes.clear();
    const res = await demo.inject({ method: 'POST', url: '/api/v1/me/phone-change', payload: { newPhone: TESTER_TO }, headers });
    assert.equal(res.statusCode, 200);
    assert.equal(sent.has(TESTER), false, 'the tester\'s own number: its fixed code, nothing sent');
    assert.ok(sent.has(TESTER_TO), 'a number that is no tester\'s: a fresh code, sent');
    const done = await demo.inject({ method: 'POST', url: '/api/v1/me/phone-change/confirm',
      payload: { oldCode: TESTER_CODE, newCode: sent.get(TESTER_TO) }, headers });
    assert.equal(done.statusCode, 200);
    assert.equal(done.json().phone, TESTER_TO);
    // Somebody who is not a tester asks for a tester number: a fresh code goes to it, and the fixed code proves nothing.
    const asker = await signIn(demo, ASKER, false);
    sent.clear();
    assert.equal((await demo.inject({ method: 'POST', url: '/api/v1/me/phone-change', payload: { newPhone: TESTER_TWO }, headers: asker.headers })).statusCode, 200);
    assert.ok(sent.has(ASKER), 'the asker\'s own number: a fresh code, sent, for it is no tester\'s');
    assert.ok(sent.has(TESTER_TWO), 'a fresh code to the tester number');
    // One chance in a million that the fresh code is the fixed one: never the fixed one by rule.
    assert.notEqual(sent.get(TESTER_TWO), TESTER_CODE, 'the tester number\'s fixed code is never given to somebody else');
    const guess = await demo.inject({ method: 'POST', url: '/api/v1/me/phone-change/confirm',
      payload: { oldCode: sent.get(ASKER), newCode: TESTER_CODE }, headers: asker.headers });
    assert.equal(guess.statusCode, sent.get(TESTER_TWO) === TESTER_CODE ? 200 : 400);
    await demo.close();
  });

  test('B6 from a browser: a wrong code keeps the cookies; the right one clears them', async (t) => {
    if (needDb(t)) return;
    const app = server();
    await owner!.query(`INSERT INTO accounts (phone, name, slug, is_canary) VALUES ($1, 'متصفح', 'me-web-leaver-x7k2m9', true)`, [WEB_LEAVER]);
    const WEB = { 'sec-fetch-site': 'same-origin' };
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: WEB_LEAVER }, headers: WEB });
    const a2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: WEB_LEAVER, code: sent.get(WEB_LEAVER) }, headers: WEB });
    const raw = a2.headers['set-cookie'];
    const at = (Array.isArray(raw) ? raw : [String(raw)]).find((c) => c.startsWith('mk_at='))!.split(';')[0];
    const headers = { ...WEB, cookie: at };
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/me/delete-code', headers })).statusCode, 200);
    const code = sent.get(WEB_LEAVER)!;
    const wrong = await app.inject({ method: 'DELETE', url: '/api/v1/me', payload: { code: code === '000000' ? '111111' : '000000' }, headers });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.headers['set-cookie'], undefined, 'a wrong code signed the browser out');
    const gone = await app.inject({ method: 'DELETE', url: '/api/v1/me', payload: { code }, headers });
    assert.equal(gone.statusCode, 200);
    const cleared = [gone.headers['set-cookie']].flat().join('\n');
    assert.match(cleared, /mk_at=; Path=\/; Max-Age=0/);
    assert.match(cleared, /mk_rt=; Path=\/api\/v1\/auth; Max-Age=0/);
    assert.match(cleared, /mk_in=; Path=\/; Max-Age=0/);
    await app.close();
  });
});
