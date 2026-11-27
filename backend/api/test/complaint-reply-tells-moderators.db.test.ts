// منصة مقاولون — the complainant's reply and withdrawal ring the moderators who may decide the case, over HTTP (0523, pathwalk item 47).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The door-level cases (the audience, the dedupe, the words, every step) are in
// backend/db/test/0523_a_clarification_request_is_not_a_decision_and_a_reply_tells_the_moderators.test.mjs. This file walks the
// routes the apps call: the complainant answers through Q3 (`POST /api/v1/complaints/respond`, called as nobody, the pair is the
// credential) and withdraws through Q5; then each moderator's own inbox is read through K1 (`GET /api/v1/notifications`), as the
// phone reads it: a doorbell of type `system` that opens the complaint queue (`targetType complaintQueue`, no target), and the
// respondent's own notice, a `moderation` notice that opens the case. The words are written here, never read from the function.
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
// Declared in backend/etl/fixtures/known-numbers.txt. The complainant has no account: a complaint is filed by a phone.
const COMPLAINANT = '+966552190541', RESPONDENT = '+966552190542', MOD_A = '+966552190543', MOD_B = '+966552190544', DECIDER = '+966552190545';
const PHONES = [COMPLAINANT, RESPONDENT, MOD_A, MOD_B, DECIDER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let respondent: Who, modA: Who, modB: Who;
let deciderId = '', deciderSession = '';
const strangers: string[] = [];
const ISO = (s: string) => `⁦${s}⁩`;

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    const mine = '(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))';
    await owner!.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [PHONES]);
    await owner!.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`, [PHONES]);
    await owner!.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [PHONES]);
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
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
    // «Every moderator is tied» is a universal over the LIVE moderators, so this file owns that set for the run: whoever another file
    // left live is retired and given back at the end.
    strangers.push(...(await owner.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id as string));
    await owner.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL');
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    respondent = await signIn(RESPONDENT, 'مشتكى عليه'); modA = await signIn(MOD_A, 'مشرف أ'); modB = await signIn(MOD_B, 'مشرف ب');
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [modA.id, modB.id]);
    // The moderator who asks for the clarification: elevated, as the queue's decision door asks. He stays a live moderator, and is told of the
    // reply like the others (a complainant's step has no actor, so the asker is one of those who may read the answer); the test reads A and B.
    deciderId = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف القرار', true) RETURNING id", [DECIDER])).rows[0].id as string;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [deciderId]);
    deciderSession = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [deciderId])).rows[0].id as string;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [deciderId, deciderSession]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => {
  try {
    if (owner && pool) { await clean(); await owner.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1)', [strangers]); }
  } finally { await pool?.end(); await owner?.end(); }
});
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Notice = { id: string; title: string; body: string; type: string; targetType: string | null; targetId: string | null; read: boolean };
const inbox = async (app: Server, who: Who): Promise<Notice[]> => {
  const r = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: who.headers });
  assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
  return r.json().items as Notice[];
};
const post = (app: Server, path: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/complaints${path}`, headers: WEB, payload });
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope IN ('complaint_intake', 'complaint_track') AND key = '127.0.0.1'");
const fresh = () => owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[respondent.id, modA.id, modB.id, deciderId]]);
/** The queue's moderator asks the complainant for a clarification: the decision door, as the app role would call it. */
const ask = async (caseNumber: string) => {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [deciderId, deciderSession]);
    await owner!.query("SELECT complaint_decide($1, 'awaitingComplainant'::complaint_status, 'clarificationRequested'::complaint_action, 'نحتاج صورة العقد')", [caseNumber]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
};
const file = async (app: Server) => {
  const r = await post(app, '', { name: 'سعد العتيبي', phone: COMPLAINANT, category: 'ad', subject: 'إعلان عقاري بسعر غير صحيح',
    details: 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.', againstPhone: RESPONDENT });
  assert.equal(r.statusCode, 200, r.body);
  const caseNumber = r.json().caseNumber as string;
  const caseId = (await owner!.query('SELECT id FROM complaints WHERE case_number = $1', [caseNumber])).rows[0].id as string;
  return { caseNumber, caseId };
};

describe('the complainant\'s reply and withdrawal ring the moderators who may decide the case (0523, item 47)', () => {
  test('Q3 answering a request: each moderator\'s inbox holds one `system` doorbell that opens the queue, the respondent his own `moderation` notice that opens the case; a later reply of the same kind rides', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { caseNumber, caseId } = await file(app);
      await ask(caseNumber);
      await fresh();
      const r = await post(app, '/respond', { caseNumber, phone: COMPLAINANT, message: 'أرفقت التوضيح المطلوب.' });
      assert.equal(r.statusCode, 200, r.body);
      // The two moderators the test reads: the doorbell, as the phone reads the row.
      for (const [name, who] of [['A', modA], ['B', modB]] as const) {
        const rows = await inbox(app, who);
        assert.deepEqual(rows.map((n) => [n.title, n.body, n.type, n.targetType, n.targetId, n.read]), [[
          `رد على طلب الإيضاح في الشكوى ${ISO(caseNumber)}`,
          'ردّ مقدم الشكوى على طلب الإيضاح، فعادت الشكوى إلى «قيد المعالجة» واستؤنفت مدة المعالجة. اقرأ الرد في سجل الشكاوى.',
          'system', 'complaintQueue', null, false]], `moderator ${name}`);
      }
      // The respondent: his own notice of the reply (unchanged since 0373), a `moderation` notice that opens the case.
      assert.deepEqual((await inbox(app, respondent)).map((n) => [n.title, n.body, n.type, n.targetType, n.targetId]), [[
        `رد جديد على الشكوى ${ISO(caseNumber)}`, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.', 'moderation', 'complaint', caseId]]);
      // The next reply no longer answers a request, so it is another kind of notice (its own title); the one after it rides that one.
      const again = await post(app, '/respond', { caseNumber, phone: COMPLAINANT, message: 'وهذه صورة أخرى للعقد.' });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual((await inbox(app, modA)).map((n) => n.title), [   // the inbox lists the newest first
        `رد جديد على الشكوى ${ISO(caseNumber)}`, `رد على طلب الإيضاح في الشكوى ${ISO(caseNumber)}`]);
      const third = await post(app, '/respond', { caseNumber, phone: COMPLAINANT, message: 'ومرفق ثالث للتوضيح.' });
      assert.equal(third.statusCode, 200, third.body);
      assert.equal((await inbox(app, modA)).length, 2, 'a reply while the same kind of notice was unread rang the moderator again');
    } finally { await app.close(); }
  });

  test('Q5 withdrawing: each moderator is told the case was withdrawn and needs no decision', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { caseNumber } = await file(app);
      await fresh();
      const r = await post(app, '/withdraw', { caseNumber, phone: COMPLAINANT, reason: 'تمت التسوية' });
      assert.equal(r.statusCode, 200, r.body);
      for (const who of [modA, modB]) {
        assert.deepEqual((await inbox(app, who)).map((n) => [n.title, n.body, n.type, n.targetType, n.targetId]), [[
          `سُحبت الشكوى ${ISO(caseNumber)}`, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.', 'system', 'complaintQueue', null]]);
      }
      assert.deepEqual((await inbox(app, respondent)).map((n) => [n.title, n.body]), [
        [`سُحبت الشكوى ${ISO(caseNumber)}`, 'سحب مقدم الشكوى شكواه.']], 'the respondent keeps his own words');
    } finally { await app.close(); }
  });
});
