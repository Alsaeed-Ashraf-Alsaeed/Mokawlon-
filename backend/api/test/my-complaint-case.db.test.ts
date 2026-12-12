// منصة مقاولون — TAP GAP part 2 over HTTP: GET /api/v1/me/complaints/:id answers a party to a case with the door's
// fields and nobody else (owner, 7 Nov: the respondent sees "The case's status only"). The door's own rules are in
// backend/db/test/0375_a_complaint_notice_opens_its_case.test.mjs.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { LEGAL, publishLegal, removeAccounts } from './legal-fixture.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
let unpublish: (() => Promise<void>) | null = null;
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the complainant, the respondent, a stranger.
const C = '+966552183681', R = '+966552183682', S = '+966552183683';
const PHONES = [C, R, S];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await owner!.query('BEGIN');
  await owner!.query("SELECT set_config('app.role', 'etl', true)");
  await owner!.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = ANY($1))', [PHONES]);
  await owner!.query('DELETE FROM complaints WHERE complainant_phone = ANY($1)', [PHONES]);
  await owner!.query('COMMIT');
  await removeAccounts(owner!, PHONES);
}
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    unpublish = await publishLegal(owner);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) { await clean(); await unpublish?.(); } } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;

/** A1, A2 and A3 for a new number, as the app makes them; the signed-in headers. */
async function register(app: Server, phone: string, name: string, role: 'customer' | 'contractor'): Promise<Record<string, string>> {
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, headers: APP });
  await post('/api/v1/auth/otp/request', { phone });
  const { signupToken } = (await post('/api/v1/auth/otp/verify', { phone, code: sent.get(phone) })).json();
  assert.ok(signupToken, `${phone} got no signup ticket`);
  const a3 = await post('/api/v1/auth/register', { signupToken, name, role, consents: LEGAL, adult: true });
  assert.equal(a3.statusCode, 200, `the registration was refused: ${a3.body}`);
  return { ...APP, authorization: `Bearer ${a3.json().accessToken}` };
}
const inbox = async (app: Server, headers: Record<string, string>) =>
  (await app.inject({ method: 'GET', url: '/api/v1/notifications', headers })).json().items as Record<string, unknown>[];
const badge = async (app: Server, headers: Record<string, string>) =>
  (await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers })).json();

describe('TAP GAP part 2: the case a complaint notice opens, over HTTP', () => {
  test('each party reads it in their words with exactly the door\'s fields; a stranger, a bad id and no sign-in get nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await register(app, C, 'سعد', 'customer');
      const r = await register(app, R, 'مؤسسة البناء', 'contractor');
      const s = await register(app, S, 'غريب', 'customer');
      const { rows: [filed] } = await owner!.query(`SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
        p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
        p_against_phone => $2)`, [`0${C.slice(4)}`, `0${R.slice(4)}`]);
      const caseId = (await owner!.query('SELECT id FROM complaints WHERE case_number = $1', [filed.case_number])).rows[0].id as string;
      const get = (headers: Record<string, string>, id = caseId) => app.inject({ method: 'GET', url: `/api/v1/me/complaints/${id}`, headers });

      const mine = await get(c);
      assert.equal(mine.statusCode, 200, mine.body);
      assert.deepEqual(Object.keys(mine.json().complaint).sort(), ['caseNumber', 'closedAt', 'dueAt', 'registeredAt', 'role', 'status', 'statusLabel']);
      assert.deepEqual([mine.json().complaint.caseNumber, mine.json().complaint.role, mine.json().complaint.statusLabel], [filed.case_number, 'complainant', 'مقيّدة ومستلمة']);
      const theirs = await get(r);
      assert.equal(theirs.json().complaint.role, 'respondent');
      assert.doesNotMatch(theirs.body, /سعد|0552183681|552183681|السعر الحقيقي|إعلان عقاري/, 'the respondent was given the complainant or the complaint');

      // The respondent's bell: the notice opens this case.
      const bell = (await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: r })).json().items as { title: string; targetType: string; targetId: string }[];
      assert.deepEqual(bell.filter((n) => n.title === 'قُدّمت شكوى بحقك').map((n) => [n.targetType, n.targetId]), [['complaint', caseId]]);

      const stranger = await get(s);
      const bad = await get(c, 'not-a-case');
      const none = await get(c, '01890a5d-ac96-774b-bcce-b30209a00999');
      assert.deepEqual([stranger.statusCode, bad.statusCode, none.statusCode], [404, 404, 404]);
      assert.deepEqual(stranger.json(), none.json(), 'a stranger was answered differently from an id that is no case');
      assert.equal((await get(APP)).statusCode, 401);
    } finally { await app.close(); }
  });
});
