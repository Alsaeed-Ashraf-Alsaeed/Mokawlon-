// منصة مقاولون — offrw B4a over HTTP, against the database (migration 0513): «حدد السعر», «تحديث التفاصيل» and the one re-split of an agreed offer; what
// every reader of an offer now carries (`changes`, `legacy` on an old offer's cost lines, `pendingOffersCount`); the moderator's read of an offer's
// path. What each DOOR does is proved against the database in backend/db/test/0513_*.test.mjs; this file proves the ROUTES and CORE: the body each takes,
// the status and the code each refusal answers, the answer's shape, the order in which core takes its locks (a door against a hire, a refusal and a
// rival's hire, both orders; the same «حدد السعر» twice at once), because a deadlock is a property of the whole path and not of a function.
//
// Every race here MAKES its overlap and PROVES it: a third connection holds the project's row, each request is started and seen WAITING on a lock
// (pg_locks, not granted, in THIS database) before the holder lets go, so a pass is the order of the locks and not the luck of the timing.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { moderatorOffer } from '../../core/src/application-read.ts';
import { changesOf } from '../../core/src/quote-rounds.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198564', CONTRACTOR = '+966552198565', RIVAL = '+966552198566', SECOND = '+966552198567', MODERATOR = '+966552198568';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, SECOND, MODERATOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, second: Who, moderator: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'offer_details' AND key IN (SELECT a.id::text FROM applications a JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1))", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  // As the loader: these fixtures hold negotiation rounds, which are append-only (batch 34).
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true);
    rival = await signIn(RIVAL, 'منافس', true); second = await signIn(SECOND, 'مقاول ثانٍ', true);
    moderator = await signIn(MODERATOR, 'مشرف', false);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator.id]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const elevate = async (): Promise<void> => {
  const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
  await owner!.query("UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL", [moderator.id]);
  await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator.id, session]);
};

async function etl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
let n = 0;
async function project(): Promise<string> {
  const r = await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع لاختبار أبواب بطاقة العرض الثلاثة', 'open', now(), now()) RETURNING id`, [customer.id, `p-b4-${process.pid}-${++n}`]);
  return r.rows[0].id as string;
}
/** A pending quote of `who` on `req`, with milestones when `stages` is given (as the loader writes them: a key, a title, an amount). */
async function quote(req: string, who: Who, price: number, stages: number[] = [], message = 'عرض بسعر مناسب وتنفيذ متقن'): Promise<string> {
  const q = (await owner!.query(
    'INSERT INTO applications (request_id, contractor_id, message, price, filed_price) VALUES ($1, $2, $3, $4, $4) RETURNING id', [req, who.id, message, price])).rows[0].id as string;
  for (const [i, amount] of stages.entries())
    await etl('INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [q, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount, 7 * (i + 1), `ملاحظة ${i + 1}`]);
  return q;
}
const day = async (k: number) => (await owner!.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [k])).rows[0].d as string;
const price = (app: Server, who: Who, req: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/me/price`, headers: who.headers, payload: body });
const details = (app: Server, who: Who, req: string, body: object) => app.inject({ method: 'PATCH', url: `/api/v1/requests/${req}/applications/me/details`, headers: who.headers, payload: body });
const amounts = (app: Server, who: Who, req: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/me/amounts`, headers: who.headers, payload: body });
const decide = (app: Server, req: string, q: string, decision: 'approved' | 'rejected') =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/decision`, headers: customer.headers, payload: { decision } });
type Res = { statusCode: number; body: string; json(): any };
const refusal = (res: Res) => ({ status: res.statusCode, ...res.json().error });
const CONFLICT = (reason: string, field?: string) => ({ status: 409, code: 'conflict', reason, ...(field ? { field } : {}) });
const CODE = (status: number, code: string, field?: string) => ({ status, code, ...(field ? { field } : {}) });
const changesRows = async (q: string) => (await owner!.query(
  `SELECT ordinal, kind, changed, price::float AS price, starts_on::text AS starts, ends_on::text AS ends, message, warranty, before FROM offer_changes WHERE application_id = $1 ORDER BY ordinal`, [q])).rows;
const offerRow = async (q: string) => (await owner!.query(
  `SELECT price::float AS price, filed_price::float AS filed, price_mode AS mode, starts_on::text AS starts, ends_on::text AS ends, message, warranty, negotiation::text AS negotiation
     FROM applications WHERE id = $1`, [q])).rows[0];
const stagesOf = async (q: string) => (await owner!.query(
  'SELECT stage_key AS k, title, amount::float AS amount, ends_on::text AS ends FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const stage = (k: string, title: string, amount: number, endsOn?: string) => ({ stageKey: k, title, amount, ...(endsOn ? { endsOn } : {}) });
const A_MESSAGE = (i: number) => `رسالة محدثة رقم ${i} للعميل عن العرض`;
const KEYS = (o: object) => Object.keys(o).sort();
const CHANGE_KEYS = ['at', 'changed', 'endsOn', 'kind', 'message', 'ordinal', 'price', 'startsOn', 'warranty'];

/** An agreed offer whose milestones do not add up, as the loader writes one (an accepted counter at 180,000; milestones at 200,000). */
async function agreedMismatch(req: string): Promise<string> {
  const q = await quote(req, contractor, 180000, [80000, 70000, 50000]);
  await etl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
             VALUES ($1, 1, $2, 'customer', 'counter', 180000, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 180000, 0, '')`, [q, customer.id, contractor.id]);
  await etl("UPDATE applications SET negotiation = 'agreed' WHERE id = $1", [q]);
  return q;
}

/**
 * LINE-AMOUNTS-PIN: an AGREED offer priced in PARTS whose lines do not add up (agreed at 100; the lines are 70 + 50 = 120), no milestones: the one re-split's lines list is what mends it.
 * Written as the loader writes an accepted counter, so the amounts are what the door reads and the only thing a re-split can be refused for is what it is sent.
 */
async function agreedPartsMismatch(req: string): Promise<string> {
  const q = await quote(req, contractor, 100);
  await owner!.query("UPDATE applications SET price_mode = 'parts' WHERE id = $1", [q]);
  await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 70), ($1, 2, 'مواد', 50)", [q]);
  await etl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
             VALUES ($1, 1, $2, 'customer', 'counter', 100, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', 100, 0, '')`, [q, customer.id, contractor.id]);
  await etl("UPDATE applications SET negotiation = 'agreed' WHERE id = $1", [q]);
  return q;
}
/** The column's own digits as TEXT (never through a JS number that could hide a rounding), and everything a refused re-split could have moved. */
const linesText = async (q: string) => (await owner!.query(
  'SELECT ordinal::int AS ordinal, amount::text AS amount FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const resplitStanding = async (q: string) => ({
  lines: await linesText(q), price: String((await owner!.query('SELECT price::text AS p FROM applications WHERE id = $1', [q])).rows[0].p),
  steps: await changesRows(q), notices: Number((await owner!.query('SELECT count(*) AS n FROM notifications WHERE application_id = $1', [q])).rows[0].n),
  stages: await stagesOf(q) });

describe('«حدد السعر» — POST /requests/:id/applications/me/price (0513)', () => {
  test('API-PS: a priceless offer with no period takes both in one call; the answer is the offer\'s id and its steps; the dates are days, never instants; once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 0);
      const d = await day(10), e = await day(40);
      const res = await price(app, contractor, req, { price: 150000, startsOn: d, endsOn: e });
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      assert.deepEqual(KEYS(body), ['changes', 'id']);
      assert.equal(body.id, q);
      assert.equal(body.changes.length, 1);
      assert.deepEqual(KEYS(body.changes[0]), CHANGE_KEYS, 'no id, no name, nothing the log does not hold');
      assert.deepEqual({ ...body.changes[0], at: typeof body.changes[0].at },
        { ordinal: 1, kind: 'priced', changed: ['price', 'period'], price: 150000, startsOn: d, endsOn: e, message: null, warranty: null, at: 'string' });
      assert.match(body.changes[0].startsOn, /^\d{4}-\d{2}-\d{2}$/, 'a day, never an instant');
      assert.ok(Number.isNaN(Date.parse(body.changes[0].at)) === false);
      assert.deepEqual(await offerRow(q), { price: 150000, filed: 150000, mode: 'total', starts: d, ends: e, message: 'عرض بسعر مناسب وتنفيذ متقن', warranty: '', negotiation: 'none' });
      // The customer's inbox: the notice of this write, with the offer's id; the contractor's: none.
      const inbox = await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: customer.headers });
      const mine = (inbox.json().items as { title: string; applicationId: string | null; targetId: string | null }[]).find((x) => x.title === 'تم تحديد سعر العرض ومدته');
      assert.ok(mine, inbox.body);
      assert.deepEqual([mine!.applicationId, mine!.targetId], [q, req]);
      assert.equal(((await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: contractor.headers })).json().items as { title: string }[]).filter((x) => x.title.startsWith('تم تحديد')).length, 0);
      // Once.
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 160000, startsOn: d, endsOn: e })), CONFLICT('already_priced'));
      assert.equal((await offerRow(q)).price, 150000);
    } finally { await app.close(); }
  });

  test('API-PS: milestones and parts ride with it — dated inside the period, adding up to the price; a refusal leaves the offer as it was', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 0, [0, 0]);
      const d = await day(10), m = await day(25), e = await day(40);
      const before_ = JSON.stringify([await offerRow(q), await stagesOf(q)]);
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: d, endsOn: e })), CODE(422, 'stages_undated', 'proposedStages'), 'the stored milestones are undated');
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: d, endsOn: e, proposedStages: [stage('s1', 'أ', 60000, m), stage('s2', 'ب', 30000, e)] })), CONFLICT('stages_mismatch', 'proposedStages'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, priceMode: 'parts', startsOn: d, endsOn: e, priceLines: [{ label: 'مواد', amount: 60000 }, { label: 'عمالة', amount: 30000 }],
        proposedStages: [stage('s1', 'أ', 60000, m), stage('s2', 'ب', 40000, e)] })), CODE(422, 'lines_mismatch', 'priceLines'));
      assert.equal(JSON.stringify([await offerRow(q), await stagesOf(q)]), before_);
      const ok = await price(app, contractor, req, { price: 100000, priceMode: 'parts', startsOn: d, endsOn: e, priceLines: [{ label: 'مواد', amount: 60000 }, { label: 'عمالة', amount: 40000 }],
        proposedStages: [stage('s1', 'أ', 60000, m), stage('s2', 'ب', 40000, e)] });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual(ok.json().changes[0].changed, ['price', 'period', 'stages', 'lines']);
      assert.deepEqual((await stagesOf(q)).map((s) => [s.amount, s.ends]), [[60000, m], [40000, e]]);
    } finally { await app.close(); }
  });

  test('API-PS: every refusal by its status and its code — a stranger is one 404; a missing dimension is a 422; the dates are the 0501 names', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); await quote(req, contractor, 0);
      const d = await day(10), e = await day(40);
      for (const who of [customer, rival, second, moderator]) assert.deepEqual(refusal(await price(app, who, req, { price: 100000, startsOn: d, endsOn: e })), CODE(404, 'not_found'), 'a stranger to the offer');
      assert.deepEqual(refusal(await price(app, contractor, '00000000-0000-0000-0000-000000000000', { price: 1, startsOn: d, endsOn: e })), CODE(404, 'not_found'));
      assert.deepEqual(refusal(await price(app, contractor, req, { startsOn: d, endsOn: e })), CODE(422, 'set_price_required', 'price'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 0, startsOn: d, endsOn: e })), CODE(422, 'set_price_required', 'price'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000 })), CODE(422, 'period_incomplete', 'startsOn'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: d })), CODE(422, 'period_incomplete', 'startsOn'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: e, endsOn: d })), CODE(422, 'period_backwards', 'startsOn'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: await day(-2), endsOn: e })), CODE(422, 'start_in_past', 'startsOn'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: await day(500), endsOn: await day(520) })), CODE(422, 'start_too_far', 'startsOn'));
      assert.deepEqual(refusal(await price(app, contractor, req, { price: 100000, startsOn: d, endsOn: await day(10 + 3700) })), CODE(422, 'period_too_long', 'startsOn'));
      // The body is closed and typed: an unknown field, a date that is not one, an amount past the limit, a mode that is neither.
      for (const bad of [{ price: 1, startsOn: d, endsOn: e, message: 'x' }, { price: 1, startsOn: '2026-13-45', endsOn: e }, { price: 100000001, startsOn: d, endsOn: e },
                         { price: 1, priceMode: 'half', startsOn: d, endsOn: e }, { price: 1, startsOn: `${d}T00:00:00Z`, endsOn: e }])
        assert.equal((await price(app, contractor, req, bad)).statusCode, 400, JSON.stringify(bad));
      assert.deepEqual(await changesRows((await owner!.query('SELECT id FROM applications WHERE request_id = $1', [req])).rows[0].id), []);
    } finally { await app.close(); }
  });

  test('API-PS, the review\'s HIGH-2: where the price stands «حدد السعر» never changes the money split — a different split is 409 `stages_changed` naming `proposedStages`; the offer\'s own milestones with only their dates are a 200 whose step says `stages`', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000, [90000, 60000]);
      const d = await day(5), m = await day(15), e = await day(30);
      const own = [stage('s1', 'المرحلة 1', 90000, m), stage('s2', 'المرحلة 2', 60000, e)];
      const before_ = JSON.stringify([await stagesOf(q), await offerRow(q), await changesRows(q)]);
      for (const [what, bad] of [['a key short', [own[0]]], ['the amounts re-split', [stage('s1', 'المرحلة 1', 140000, m), stage('s2', 'المرحلة 2', 10000, e)]],
                                 ['the amounts swapped between the keys', [stage('s1', 'المرحلة 1', 60000, m), stage('s2', 'المرحلة 2', 90000, e)]],
                                 ['a renamed milestone', [stage('s1', 'دفعة مقدمة', 90000, m), own[1]]]] as const)
        assert.deepEqual(refusal(await price(app, contractor, req, { startsOn: d, endsOn: e, proposedStages: bad })), CONFLICT('stages_changed', 'proposedStages'), what);
      assert.equal(JSON.stringify([await stagesOf(q), await offerRow(q), await changesRows(q)]), before_, 'a refused call wrote something');
      const ok = await price(app, contractor, req, { startsOn: d, endsOn: e, proposedStages: own });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual(ok.json().changes.map((c: any) => [c.ordinal, c.kind, c.changed, c.price, c.startsOn, c.endsOn]), [[1, 'priced', ['period', 'stages'], null, d, e]]);
      assert.deepEqual((await stagesOf(q)).map((s: any) => [s.k, s.title, s.amount, s.ends]), [['s1', 'المرحلة 1', 90000, m], ['s2', 'المرحلة 2', 60000, e]], 'the offer\'s own split, dated');
      assert.equal((await offerRow(q)).price, 150000);
    } finally { await app.close(); }
  });

  test('API-PS: the offer\'s state — a project that takes no offers, a block, a counter waiting, and the four ways an offer is closed, each its own reason', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const d = await day(10), e = await day(40), body = { price: 100000, startsOn: d, endsOn: e };
      const closed = await project(); await quote(closed, contractor, 0);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [closed]);
      assert.deepEqual(refusal(await price(app, contractor, closed, body)), CONFLICT('not_open'));
      const blocked = await project(); await quote(blocked, contractor, 0);
      await etl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [customer.id, contractor.id]);
      try { assert.deepEqual(refusal(await price(app, contractor, blocked, body)), CONFLICT('blocked')); }
      finally { await etl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [customer.id, contractor.id]); }
      const waiting = await project(); const qw = await quote(waiting, contractor, 0);
      await etl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 1, $2, 'customer', 'counter', 120000, 0, 'ميزانيتي')", [qw, customer.id]);
      await etl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [qw]);
      assert.deepEqual(refusal(await price(app, contractor, waiting, body)), CONFLICT('round_open', 'price'));
      // Refused, withdrawn, hired and passed over: the contractor's own sentences, the same four D13 and D15 answer.
      const refused = await project(), qRefused = await quote(refused, contractor, 0);
      assert.equal((await decide(app, refused, qRefused, 'rejected')).statusCode, 200);
      assert.deepEqual(refusal(await price(app, contractor, refused, body)), CONFLICT('quote_refused'));
      const withdrawn = await project(); await quote(withdrawn, contractor, 0);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${withdrawn}/applications/me`, headers: contractor.headers })).statusCode, 204);
      assert.deepEqual(refusal(await price(app, contractor, withdrawn, body)), CONFLICT('quote_withdrawn'));
      const hired = await project(), qHired = await quote(hired, contractor, 0); await quote(hired, rival, 0);
      assert.equal((await decide(app, hired, qHired, 'approved')).statusCode, 200);
      assert.deepEqual(refusal(await price(app, contractor, hired, body)), CONFLICT('already_approved'));
      assert.deepEqual(refusal(await price(app, rival, hired, body)), CONFLICT('not_picked'), 'the rival was passed over by the hire');
    } finally { await app.close(); }
  });
});

describe('«تحديث التفاصيل» — PATCH /requests/:id/applications/me/details (0513)', () => {
  test('API-DT: the message, the warranty and the names; the answer holds the offer\'s steps; the body is closed (no amount, no date, no price)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000, [90000, 60000]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مواد', 100000), ($1, 2, 'عمالة', 50000)", [q]);
      const res = await details(app, contractor, req, { message: A_MESSAGE(1), warranty: 'ضمان سنتين', stageTitles: [{ stageKey: 's1', title: 'الأساسات' }, { stageKey: 's2', title: 'التشطيب' }],
        lineLabels: [{ ordinal: 1, label: 'مواد البناء' }, { ordinal: 2, label: 'عمالة التنفيذ' }] });
      assert.equal(res.statusCode, 200, res.body);
      const ch = res.json().changes;
      assert.equal(res.json().id, q);
      assert.deepEqual(KEYS(ch[0]), CHANGE_KEYS);
      assert.deepEqual({ ...ch[0], at: typeof ch[0].at }, { ordinal: 1, kind: 'details', changed: ['message', 'warranty', 'stage_titles', 'line_labels'], price: null, startsOn: null, endsOn: null,
        message: A_MESSAGE(1), warranty: 'ضمان سنتين', at: 'string' });
      assert.equal(JSON.stringify(ch[0]).includes('before'), false, 'a party does not read the row\'s `before`');
      assert.deepEqual((await stagesOf(q)).map((s) => [s.k, s.title, s.amount]), [['s1', 'الأساسات', 90000], ['s2', 'التشطيب', 60000]]);
      assert.deepEqual((await owner!.query('SELECT label, amount::float AS a FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows, [{ label: 'مواد البناء', a: 100000 }, { label: 'عمالة التنفيذ', a: 50000 }]);
      assert.equal((await offerRow(q)).price, 150000);
      // Nothing about money or dates is a field of this door.
      for (const bad of [{ price: 1 }, { startsOn: await day(5) }, { endsOn: await day(5) }, { proposedStages: [] }, { stageAmounts: [] }, { warranty: 'ب'.repeat(121) }, { message: 'ب'.repeat(1001) }, { stageTitles: [{ stageKey: 's1' }] }])
        assert.equal((await details(app, contractor, req, bad)).statusCode, 400, JSON.stringify(bad).slice(0, 80));
      // 0515 (NIT-9): the message is counted by the door, trimmed and in code points: 501 are its own 422, and only a body past what is read at all (1000) is a 400.
      assert.deepEqual(refusal(await details(app, contractor, req, { message: 'ب'.repeat(501) })), CODE(422, 'message_long', 'message'));
    } finally { await app.close(); }
  });

  test('API-DT: every refusal by its status, its code and its field; a stranger is one 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000, [90000, 60000]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مواد', 100000), ($1, 2, 'عمالة', 50000)", [q]);
      for (const who of [customer, rival, moderator]) assert.deepEqual(refusal(await details(app, who, req, { message: A_MESSAGE(1) })), CODE(404, 'not_found'));
      assert.deepEqual(refusal(await details(app, contractor, req, { message: 'قصيرة' })), CODE(422, 'message_short', 'message'));
      assert.deepEqual(refusal(await details(app, contractor, req, { message: '            ' })), CODE(422, 'message_short', 'message'));
      assert.deepEqual(refusal(await details(app, contractor, req, { stageTitles: [{ stageKey: 's1', title: '   ' }, { stageKey: 's2', title: 'ب' }] })), CODE(422, 'stage_unnamed', 'stageTitles'));
      assert.deepEqual(refusal(await details(app, contractor, req, { lineLabels: [{ ordinal: 1, label: '  ' }, { ordinal: 2, label: 'ب' }] })), CODE(422, 'line_unnamed', 'lineLabels'));
      assert.deepEqual(refusal(await details(app, contractor, req, { stageTitles: [{ stageKey: 's1', title: 'ب' }] })), CONFLICT('stages_changed', 'stageTitles'));
      assert.deepEqual(refusal(await details(app, contractor, req, { lineLabels: [{ ordinal: 1, label: 'ب' }] })), CONFLICT('lines_changed', 'lineLabels'));
      assert.deepEqual(refusal(await details(app, contractor, req, {})), CONFLICT('nothing_changed'));
      assert.deepEqual(refusal(await details(app, contractor, req, { message: ' عرض بسعر مناسب وتنفيذ متقن ', warranty: '' })), CONFLICT('nothing_changed'), 'the stored values, however spelled');
      assert.deepEqual(await changesRows(q), [], 'a refusal wrote a step');
      // The state: a project that takes no offers, an offer that closed.
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
      assert.deepEqual(refusal(await details(app, contractor, req, { message: A_MESSAGE(1) })), CONFLICT('not_open'));
      const hired = await project(), qh = await quote(hired, contractor, 100000);
      assert.equal((await decide(app, hired, qh, 'approved')).statusCode, 200);
      assert.deepEqual(refusal(await details(app, contractor, hired, { message: A_MESSAGE(1) })), CONFLICT('already_approved'));
    } finally { await app.close(); }
  });

  test('API-DT: the bounds — four an hour is a 429 of its own, twenty steps is a 409 of its own; a refused save is charged nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000);
      for (let i = 1; i <= 4; i++) assert.equal((await details(app, contractor, req, { message: A_MESSAGE(i) })).statusCode, 200);
      assert.deepEqual(refusal(await details(app, contractor, req, { message: A_MESSAGE(5) })), CODE(429, 'details_limit'));
      assert.equal((await changesRows(q)).length, 1, 'four saves inside the window are one step');
      // Twenty details rows (loaded as rows: the door's window and meter are the db suite\'s), then the twenty-first.
      const full = await project(); const qf = await quote(full, contractor, 150000);
      for (let i = 1; i <= 20; i++)
        await etl(`INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, message, before) VALUES ($1, $2, 'details', ARRAY['message'], now() - interval '2 hours', $3, '{}'::jsonb)`, [qf, i, A_MESSAGE(i)]);
      assert.deepEqual(refusal(await details(app, contractor, full, { message: A_MESSAGE(99) })), CONFLICT('details_full'));
      assert.equal((await changesRows(qf)).length, 20);
      // The log's ordinal CHECK is out of reach through the doors (20 + 2 + 1 = 23 since 0515: a priced offer put back to zero is priced again). A row loaded outside them at ordinal 23
      // puts the next at 24: the table's own CHECK answers, and core says the cap's answer, a 409 `details_full`, never a 500.
      const odd = await project(); const qo = await quote(odd, contractor, 150000);
      await etl("INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price) VALUES ($1, 23, 'resplit', ARRAY['stages'], now() - interval '1 day', 150000)", [qo]);
      assert.deepEqual(refusal(await details(app, contractor, odd, { message: A_MESSAGE(1) })), CONFLICT('details_full'));
      assert.equal((await changesRows(qo)).length, 1, 'nothing was written');
    } finally { await app.close(); }
  });

  test('API-DT, the limit L (case 2.8): 500 code points — a vowelled, emoji-rich message passes at 500 and is a 422 message_long at 501; a legacy 900-character message does not stop a save of the warranty', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const unit = 'مَ😀';
      const at500 = unit.repeat(166) + 'اب', at501 = at500 + 'ا';
      assert.deepEqual([[...at500].length, [...at501].length], [500, 501]);
      const req = await project(); const q = await quote(req, contractor, 150000, [], 'ب'.repeat(900));
      assert.equal((await details(app, contractor, req, { warranty: 'ضمان سنة' })).statusCode, 200, 'the legacy long message is untouched by a save that does not send one');
      assert.equal((await offerRow(q)).message.length, 900);
      const ok = await details(app, contractor, req, { message: at500 });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal([...(await offerRow(q)).message].length, 500);
      // 0515 (NIT-9): 501 code points are the door's `message_long` (422) now, not the schema's 400: the same count the app makes, trimmed.
      assert.deepEqual(refusal(await details(app, contractor, req, { message: at501 })), CODE(422, 'message_long', 'message'));
    } finally { await app.close(); }
  });
});

describe('the one re-split of an agreed offer — POST /requests/:id/applications/me/amounts (0513)', () => {
  const FIX = [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 60000 }, { stageKey: 's3', amount: 50000 }];
  // The field is what quoteRefusal answers a `line_amount` with (`priceLines`), as D13's own refusal of a part is named; the rounds route says `lineAmounts` for the same name.
  const LINE_AMOUNT_RESPLIT = { status: 422, code: 'line_amount', field: 'priceLines' };
  test('API-RESPLIT: an agreed offer whose milestones do not add up takes new amounts once; the answer is its steps; the sums that are still wrong are named with this door\'s own field', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await agreedMismatch(req);
      assert.deepEqual(refusal(await amounts(app, contractor, req, { stageAmounts: [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 60000 }] })), CONFLICT('stages_changed', 'stageAmounts'));
      assert.deepEqual(refusal(await amounts(app, contractor, req, { stageAmounts: [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 60000 }, { stageKey: 's3', amount: 60000 }] })), CONFLICT('stages_mismatch', 'stageAmounts'));
      assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [80000, 70000, 50000]);
      const res = await amounts(app, contractor, req, { stageAmounts: FIX });
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual({ ...res.json().changes[0], at: 'x' }, { ordinal: 1, kind: 'resplit', changed: ['stages'], price: 180000, startsOn: null, endsOn: null, message: null, warranty: null, at: 'x' });
      assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [70000, 60000, 50000]);
      assert.deepEqual(refusal(await amounts(app, contractor, req, { stageAmounts: FIX })), CONFLICT('already_resplit'));
      // The body asks for at least one list, and is closed.
      assert.equal((await amounts(app, contractor, req, {})).statusCode, 400);
      assert.equal((await amounts(app, contractor, req, { stageAmounts: FIX, price: 1 })).statusCode, 400);
      // Not agreed, and nothing to re-split.
      const p = await project(); await quote(p, contractor, 180000, [100000]);
      assert.deepEqual(refusal(await amounts(app, contractor, p, { stageAmounts: [{ stageKey: 's1', amount: 180000 }] })), CONFLICT('not_agreed'));
      const ok = await project(); const qo = await agreedMismatch(ok);
      assert.equal((await amounts(app, contractor, ok, { stageAmounts: FIX })).statusCode, 200);
      assert.equal((await owner!.query('SELECT 1 FROM offer_changes WHERE application_id = $1', [qo])).rowCount, 1);
      for (const who of [customer, rival]) assert.deepEqual(refusal(await amounts(app, who, req, { stageAmounts: FIX })), CODE(404, 'not_found'));
      // The customer is told, with the offer's id.
      const inbox = (await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: customer.headers })).json().items as { title: string; applicationId: string | null }[];
      assert.ok(inbox.some((x) => x.title === 'تم تحديث مبالغ العرض' && x.applicationId === q));
    } finally { await app.close(); }
  });

  // LINE-AMOUNTS-PIN (offrw MONEY B5). The re-split's lines list takes what the route's schema takes (`exclusiveMinimum: 0`), and a part under half a halala rounds to NOTHING in
  // the column (numeric(12,2), CHECK > 0), a 500 if the door did not refuse first. quote_amounts_resplit (0521, line 1887 `round(amount, 2) <= 0`, raised at 1888 as CONSTRAINT
  // `line_amount`) refuses it after the door has checked the offer is agreed, not re-split yet, and its sums do not add up (so none of those is what refuses these rows), and
  // BEFORE the lists' places are compared with the offer's and before anything is written. Core maps the name to the `line_amount` outcome; the route answers 422.
  const SUB_HALALA: ReadonlyArray<readonly [number, number]> = [[0.004, 99.996], [0.0049, 99.9951], [1e-7, 99.9999999]];
  test('API-RESPLIT-HALALA (LINE-AMOUNTS-PIN): a part under half a halala (0.004, 0.0049, 1e-7), in either place, is 422 line_amount and writes nothing; the same body with the part at 0.01 is 200 and the one re-split is spent only then', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await agreedPartsMismatch(req);
      const before_ = await resplitStanding(q);
      assert.deepEqual([before_.lines, before_.price, before_.steps.length, before_.notices], [[{ ordinal: 1, amount: '70.00' }, { ordinal: 2, amount: '50.00' }], '100.00', 0, 0], 'the fixture: agreed at 100.00, lines 70.00 + 50.00, no step, no notice');
      // Every body is otherwise whole: the offer's own contractor, an agreed offer not re-split, lines that do not add up to the agreed price (so a re-split is owed), both
      // places named, and the two parts adding up to the agreed price (100). The ONLY thing wrong is the amount; the control sends the same body with that part at 0.01.
      for (const [small, rest] of SUB_HALALA) {
        for (const [what, parts] of [['first', [{ ordinal: 1, amount: small }, { ordinal: 2, amount: rest }]], ['second', [{ ordinal: 1, amount: rest }, { ordinal: 2, amount: small }]]] as const) {
          const res = await amounts(app, contractor, req, { lineAmounts: parts });
          assert.deepEqual(refusal(res), LINE_AMOUNT_RESPLIT, `${small} as the ${what} part: ${res.body}`);
          assert.deepEqual(await resplitStanding(q), before_, `${small} as the ${what} part: the refused re-split moved a part, the price, a step or a notice`);
        }
      }
      const ok = await amounts(app, contractor, req, { lineAmounts: [{ ordinal: 1, amount: 0.01 }, { ordinal: 2, amount: 99.99 }] });
      assert.equal(ok.statusCode, 200, `the control, the same body with the part at 0.01: ${ok.body}`);
      assert.deepEqual(ok.json().changes.map((c: { kind: string; changed: string[] }) => [c.kind, c.changed]), [['resplit', ['lines']]]);
      const after_ = await resplitStanding(q);
      assert.deepEqual(after_.lines, [{ ordinal: 1, amount: '0.01' }, { ordinal: 2, amount: '99.99' }]);
      assert.deepEqual([after_.steps.length, after_.notices], [1, 1], 'the refusals spent nothing: the one re-split is the control\'s, and the customer is told once');
    } finally { await app.close(); }
  });

  test('API-RESPLIT-HALALA (LINE-AMOUNTS-PIN): 0.01, 0.07 and 19.99 are stored EXACTLY, read back as text (0.07 and 19.99 are the two a binary float gets wrong)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Each amount is sent as a JSON number (what the app sends) and its expected text is written out, never computed from the number.
      for (const [a, b, wantA, wantB] of [[0.01, 99.99, '0.01', '99.99'], [0.07, 99.93, '0.07', '99.93'], [19.99, 80.01, '19.99', '80.01']] as const) {
        const req = await project(); const q = await agreedPartsMismatch(req);
        const res = await amounts(app, contractor, req, { lineAmounts: [{ ordinal: 1, amount: a }, { ordinal: 2, amount: b }] });
        assert.equal(res.statusCode, 200, `${a} + ${b}: ${res.body}`);
        assert.deepEqual(await linesText(q), [{ ordinal: 1, amount: wantA }, { ordinal: 2, amount: wantB }], `${a} was not stored as sent`);
        assert.equal((await resplitStanding(q)).price, '100.00', 'the agreed price did not move');
      }
    } finally { await app.close(); }
  });

  test('API-RESPLIT-HALALA (LINE-AMOUNTS-PIN): a part that ROUNDS UP to one halala is not refused: 0.0099 and 0.005 are stored as 0.01 (the door rounds to the halala, it does not cut)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [small, rest] of [[0.0099, 99.9901], [0.005, 99.99]] as const) {
        const req = await project(); const q = await agreedPartsMismatch(req);
        const res = await amounts(app, contractor, req, { lineAmounts: [{ ordinal: 1, amount: small }, { ordinal: 2, amount: rest }] });
        assert.equal(res.statusCode, 200, `${small}: ${res.body}`);
        assert.deepEqual(await linesText(q), [{ ordinal: 1, amount: '0.01' }, { ordinal: 2, amount: '99.99' }], `${small} rounds to 0.01`);
      }
    } finally { await app.close(); }
  });
});

describe('what every reader of an offer carries (0513)', () => {
  test('API-READ: D11, the approved quote, D12, D18 and «عروضي» carry `changes` — the same shape, no id, no name; a rival reads none of it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 0), qr = await quote(req, rival, 90000);
      const d = await day(10), e = await day(40);
      assert.equal((await price(app, contractor, req, { price: 150000, startsOn: d, endsOn: e })).statusCode, 200);
      assert.equal((await details(app, contractor, req, { message: A_MESSAGE(1) })).statusCode, 200);
      const get = async (who: Who, url: string) => (await app.inject({ method: 'GET', url, headers: who.headers }));
      const shape = (c: any[]) => c.map((x) => [x.ordinal, x.kind, x.changed]);
      const WANT = [[1, 'priced', ['price', 'period']], [2, 'details', ['message']]];
      const d11 = (await get(customer, `/api/v1/requests/${req}/applications`)).json();
      const mine = d11.items.find((x: any) => x.id === q), theirs = d11.items.find((x: any) => x.id === qr);
      assert.deepEqual(shape(mine.changes), WANT); assert.deepEqual(theirs.changes, []);
      assert.deepEqual(KEYS(mine.changes[0]), CHANGE_KEYS);
      const d12 = (await get(contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual(shape(d12.changes), WANT);
      assert.deepEqual((await get(rival, `/api/v1/requests/${req}/applications/me`)).json().changes, [], 'the rival\'s own offer has none');
      const d18 = (await get(customer, `/api/v1/requests/${req}/applications/${q}`)).json();
      assert.deepEqual(shape(d18.changes), WANT);
      assert.equal((await get(rival, `/api/v1/requests/${req}/applications/${q}`)).statusCode, 404, 'a rival cannot read the offer, so none of its steps');
      assert.equal((await get(rival, `/api/v1/requests/${req}/applications`)).statusCode, 404);
      const d19 = (await get(contractor, '/api/v1/me/offers')).json();
      assert.deepEqual(shape(d19.items.find((x: any) => x.id === q).changes), WANT);
      // The hired one: `approved` carries them too.
      assert.equal((await decide(app, req, q, 'approved')).statusCode, 200);
      const after_ = (await get(customer, `/api/v1/requests/${req}/applications`)).json();
      assert.deepEqual(shape(after_.approved.changes), WANT);
      // Nothing in any answer holds the contractor's or the customer's account id, in a step.
      for (const body of [JSON.stringify(mine.changes), JSON.stringify(d12.changes), JSON.stringify(d18.changes)]) {
        assert.equal(body.includes(contractor.id) || body.includes(customer.id), false, 'a step carries an account id');
      }
    } finally { await app.close(); }
  });

  test('API-READ, the review\'s HIGH-1: a change and a change back leaves NO step on any reader the parties use (D11, the approved quote, D12, D18, «عروضي», the save\'s own answer) and the text it carried is in none of their bodies; a moderator reads the step and every message', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000);
      const A = 'عرض بسعر مناسب وتنفيذ متقن', B = 'نص مسيء للعميل كان ظاهرا عشر دقائق ثم أعيد';
      assert.equal((await details(app, contractor, req, { message: B })).statusCode, 200);
      const back = await details(app, contractor, req, { message: A });
      assert.equal(back.statusCode, 200, back.body);
      assert.deepEqual(back.json().changes, [], 'the answer of the save that cancelled the step carries none');
      const get = async (who: Who, url: string) => (await app.inject({ method: 'GET', url, headers: who.headers })).json();
      const d11 = await get(customer, `/api/v1/requests/${req}/applications`), d12 = await get(contractor, `/api/v1/requests/${req}/applications/me`);
      const d18 = await get(customer, `/api/v1/requests/${req}/applications/${q}`), d19 = await get(contractor, '/api/v1/me/offers');
      assert.deepEqual([d11.items[0].changes, d12.changes, d18.changes, d19.items.find((x: any) => x.id === q).changes], [[], [], [], []]);
      assert.equal((await decide(app, req, q, 'approved')).statusCode, 200);
      const hired = await get(customer, `/api/v1/requests/${req}/applications`);
      assert.deepEqual(hired.approved.changes, []);
      for (const body of [d11, d12, d18, d19, hired]) assert.equal(JSON.stringify(body).includes(B), false, 'the withdrawn text is in a party\'s answer');
      // TWO LAYERS, EACH PROVED ALONE: row security hides the void step from the app role (the db suite's matrix), and core's reader hides it too. As the table's owner
      // row security does not apply, so this holds the reader's own filter: the step is there for the owner, and the reader still does not answer it.
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = $1 AND void', [q])).rows[0].n, 1, 'the void step exists');
      assert.deepEqual((await changesOf(owner!, [q])).get(q) ?? [], [], 'core\'s reader answered a void step');
      // The moderator: the void step (marked) and every message, in order.
      await elevate();
      const mod = (await app.inject({ method: 'GET', url: `/api/v1/admin/applications/${q}`, headers: moderator.headers })).json();
      assert.deepEqual(mod.changes.map((c: any) => [c.ordinal, c.void, c.message, c.before]), [[1, true, B, { message: A }]]);
      assert.deepEqual(mod.messages.map((m: any) => [m.ordinal, m.message]), [[1, B], [2, A]]);
      assert.deepEqual(KEYS(mod.messages[0]), ['at', 'message', 'ordinal']);
    } finally {
      // The step-up ends with the test: the moderator\'s own test below starts un-elevated.
      await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [moderator.id]);
      await app.close();
    }
  });

  test('API-READ, case 2.7: the old four-way cost lines of an offer with no line rows are `legacy: true` on every reader; a real line carries no flag', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 100000);
      await owner!.query('UPDATE applications SET cost_labour = 60000, cost_materials = 40000 WHERE id = $1', [q]);
      const get = async (who: Who, url: string) => (await app.inject({ method: 'GET', url, headers: who.headers })).json();
      const LEG = [{ label: 'المصنعية', amount: 60000, legacy: true }, { label: 'المواد', amount: 40000, legacy: true }];
      assert.deepEqual((await get(contractor, `/api/v1/requests/${req}/applications/me`)).priceLines, LEG);
      assert.deepEqual((await get(customer, `/api/v1/requests/${req}/applications`)).items[0].priceLines, LEG);
      assert.deepEqual((await get(customer, `/api/v1/requests/${req}/applications/${q}`)).quote.priceLines, LEG);
      assert.deepEqual((await get(contractor, '/api/v1/me/offers')).items.find((x: any) => x.id === q).priceLines, LEG);
      // A real line row: no flag.
      const req2 = await project(); const q2 = await quote(req2, contractor, 100000);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مواد', 100000)", [q2]);
      assert.deepEqual((await get(contractor, `/api/v1/requests/${req2}/applications/me`)).priceLines, [{ label: 'مواد', amount: 100000 }]);
      // A contractor of the old shape is not made to re-file or loop: a details save on it ignores the cost lines.
      assert.equal((await details(app, contractor, req, { message: A_MESSAGE(1), lineLabels: [{ ordinal: 1, label: 'x' }, { ordinal: 2, label: 'y' }] })).statusCode, 200);
      assert.deepEqual((await changesRows(q))[0].changed, ['message']);
    } finally { await app.close(); }
  });

  test('API-READ, case 1.4: the owner\'s card says how many offers WAIT (`pendingOffersCount`), where `applicationsCount` counts every quote ever filed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const qa = await quote(req, contractor, 100000), qb = await quote(req, rival, 90000), qc = await quote(req, second, 80000);
      const read = async () => {
        const list = (await app.inject({ method: 'GET', url: '/api/v1/me/requests?limit=50', headers: customer.headers })).json().items as { id: string; pendingOffersCount: number; applicationsCount: number }[];
        const one = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${req}`, headers: customer.headers })).json() as { pendingOffersCount: number; applicationsCount: number };
        const row = list.find((x) => x.id === req)!;
        assert.deepEqual([one.pendingOffersCount, one.applicationsCount], [row.pendingOffersCount, row.applicationsCount], 'D9 and D10 read the same');
        return [row.pendingOffersCount, row.applicationsCount];
      };
      assert.deepEqual(await read(), [3, 3]);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${req}/applications/me`, headers: second.headers })).statusCode, 204);
      assert.deepEqual(await read(), [2, 3], 'a withdrawal takes one off the waiting, not off the total');
      assert.equal((await decide(app, req, qb, 'rejected')).statusCode, 200);
      assert.deepEqual(await read(), [1, 3], 'a refusal');
      void qa; void qc;
      assert.equal((await decide(app, req, qa, 'approved')).statusCode, 200);
      assert.deepEqual(await read(), [0, 3], 'the hire: its own offer is no longer waiting, and the rest were passed over');
      // A project a report's takedown hid is read by its owner (`takenDown`), and no offer waits for a decision on it: 0, in the list and in the one-row read.
      const hidden = await project(); await quote(hidden, contractor, 100000); await quote(hidden, rival, 90000);
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [hidden]);
      // As the loader writes a report already closed with its takedown (a report is filed pending through the door, resolved by a moderator): the moment
      // it took down is the project's own `deleted_at`, read from the row, never round-tripped through a JavaScript date (milliseconds).
      await etl(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, took_down, took_down_at)
                 SELECT $1, $2, 'askedService', 'offensive', r.id, 'اختبار', true, r.deleted_at FROM requests r WHERE r.id = $3`, [second.id, customer.id, hidden]);
      const list = (await app.inject({ method: 'GET', url: '/api/v1/me/requests?limit=50', headers: customer.headers })).json().items as { id: string; takenDown: boolean; pendingOffersCount: number }[];
      assert.deepEqual(list.filter((x) => x.id === hidden).map((x) => [x.takenDown, x.pendingOffersCount]), [[true, 0]], 'the list: hidden by a takedown, nothing waiting');
      const one = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${hidden}`, headers: customer.headers })).json() as { takenDown: boolean; pendingOffersCount: number };
      assert.deepEqual([one.takenDown, one.pendingOffersCount], [true, 0], 'the one-row read');
      // The review's LOW-5: a CLOSED project waits for nothing (its offers cannot be decided), like a taken-down one; reopened, they count again.
      const shut = await project(); await quote(shut, contractor, 100000); await quote(shut, rival, 90000);
      const waitingOn = async (id: string): Promise<[number, number]> => {
        const row = ((await app.inject({ method: 'GET', url: '/api/v1/me/requests?limit=50', headers: customer.headers })).json().items as { id: string; pendingOffersCount: number }[]).find((x) => x.id === id)!;
        const solo = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: customer.headers })).json() as { pendingOffersCount: number };
        return [row.pendingOffersCount, solo.pendingOffersCount];
      };
      assert.deepEqual(await waitingOn(shut), [2, 2]);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [shut]);
      assert.deepEqual(await waitingOn(shut), [0, 0], 'closed: nothing waits, in the list and in the one-row read');
      await etl("UPDATE requests SET status = 'open' WHERE id = $1", [shut]);
      assert.deepEqual(await waitingOn(shut), [2, 2], 'reopened: the two counted again');
    } finally { await app.close(); }
  });
});

describe('the moderator\'s read of an offer\'s path — GET /admin/applications/:appId (0513, case 4.1)', () => {
  test('API-MOD-OFFER: an elevated moderator reads the offer, its rounds and every step with what each was before; anybody else is 403 and learns nothing; an unknown offer is a 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 150000);
      await etl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 1, $2, 'customer', 'counter', 140000, 0, 'ميزانيتي')", [q, customer.id]);
      assert.equal((await details(app, contractor, req, { message: A_MESSAGE(1), warranty: 'ضمان سنة' })).statusCode, 200);
      const url = `/api/v1/admin/applications/${q}`;
      // Not elevated: the moderator before the step-up, the offer's parties, a rival: one 403, the same for an id that does not exist.
      for (const who of [moderator, customer, contractor, rival]) {
        assert.deepEqual(refusal(await app.inject({ method: 'GET', url, headers: who.headers })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
        assert.deepEqual(refusal(await app.inject({ method: 'GET', url: '/api/v1/admin/applications/00000000-0000-0000-0000-000000000000', headers: who.headers })),
          { status: 403, code: 'forbidden', reason: 'not_elevated' });
      }
      await elevate();
      const res = await app.inject({ method: 'GET', url, headers: moderator.headers });
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      assert.deepEqual(KEYS(body), ['changes', 'messages', 'quote', 'request', 'rounds', 'schedule']);   // 0514: the offer's schedule talk, beside its rounds and steps
      assert.deepEqual(body.messages.map((m: any) => [m.ordinal, m.message]), [[1, A_MESSAGE(1)]], 'the record of what the contractor wrote'
        + ' (the first send\'s message is the step\'s `before`)');
      assert.equal(body.changes[0].void, false);
      assert.equal(body.quote.id, q);
      assert.equal(body.quote.message, A_MESSAGE(1));
      assert.deepEqual(body.rounds.map((r: any) => [r.byRole, r.kind, r.price]), [['customer', 'counter', 140000]]);
      assert.deepEqual(body.changes.map((c: any) => [c.ordinal, c.kind, c.changed, c.message, c.before]),
        [[1, 'details', ['message', 'warranty'], A_MESSAGE(1), { message: 'عرض بسعر مناسب وتنفيذ متقن', warranty: '' }]], 'every message the offer carried: the first send\'s is the row\'s `before`');
      assert.deepEqual([body.request.id, body.request.customerName, body.request.deleted], [req, 'عميل', false]);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/applications/00000000-0000-0000-0000-000000000000', headers: moderator.headers })).statusCode, 404);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/applications/not-a-uuid', headers: moderator.headers })).statusCode, 400);
    } finally { await app.close(); }
  });
});

describe('the moderator\'s read, in core (0513, case 4.1)', () => {
  test('API-MOD-OFFER, core: moderatorOffer reads nothing for an account that is not an elevated moderator — an offer\'s own parties included — whatever the route\'s guard did', async (t) => {
    if (needDb(t)) return;
    const req = await project(); const q = await quote(req, contractor, 150000);
    const as = async (who: Who) => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id;
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who.id, session]);
        return await moderatorOffer(c, q);
      } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
    };
    await elevate();
    assert.equal((await as(moderator))?.quote.id, q, 'the control: an elevated moderator reads it');
    for (const who of [contractor, customer, rival]) assert.equal(await as(who), null, 'a party, or a rival, read the offer through the moderator\'s reader');
  });
});

describe('the locks of the three doors, over HTTP, both orders (0513)', () => {
  /** How many backends are queued on a lock right now in THIS database (pg_locks is cluster-wide; its `database` is NULL for the first waiter on a
   *  transaction id, so the backend's own database is read from pg_stat_activity: see offer-round-b1.db.test.ts). */
  const queued = async (): Promise<number> => Number((await owner!.query(
    `SELECT count(DISTINCT l.pid)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE NOT l.granted AND a.datname = current_database()`)).rows[0].n);
  const waitQueued = async (k: number): Promise<boolean> => { for (let i = 0; i < 300; i++) { if (await queued() >= k) return true; await sleep(50); } return false; };
  async function holding(req: string): Promise<pg.Client> {
    const c = new pg.Client({ connectionString: CONN }); await c.connect();
    await c.query('BEGIN'); await c.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [req]);
    return c;
  }
  const settled = async <T,>(...ps: Promise<T>[]) => Promise.race([Promise.all(ps), sleep(20000, undefined, { ref: false }).then(() => { throw new Error('the requests never finished'); })]);
  const FIX = [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 60000 }, { stageKey: 's3', amount: 50000 }];
  const DOORS = [
    { name: '«حدد السعر»', setup: async (req: string) => quote(req, contractor, 0),
      go: async (app: Server, req: string) => price(app, contractor, req, { price: 100000, startsOn: await day(10), endsOn: await day(40) }), steps: 1 },
    { name: '«تحديث التفاصيل»', setup: async (req: string) => quote(req, contractor, 150000), go: async (app: Server, req: string) => details(app, contractor, req, { message: A_MESSAGE(1) }), steps: 1 },
    { name: 'the re-split', setup: async (req: string) => agreedMismatch(req), go: async (app: Server, req: string) => amounts(app, contractor, req, { stageAmounts: FIX }), steps: 1 },
  ];
  const others = [
    { name: 'a hire', go: (app: Server, req: string, q: string, _qr: string) => decide(app, req, q, 'approved'), reason: 'already_approved' },
    { name: 'a refusal', go: (app: Server, req: string, q: string, _qr: string) => decide(app, req, q, 'rejected'), reason: 'quote_refused' },
    { name: 'a rival\'s hire', go: (app: Server, req: string, _q: string, qr: string) => decide(app, req, qr, 'approved'), reason: 'not_picked' },
  ];
  for (const door of DOORS) {
    for (const o of others) {
      for (const order of ['the door first', 'the other first'] as const) {
        test(`API-LOCK-4: ${door.name} and ${o.name}, ${order}: both queued behind the project, no deadlock, named outcomes`, async (t) => {
          if (needDb(t)) return; const app = serve();
          try {
            const req = await project(); const q = await door.setup(req); const qr = await quote(req, rival, 90000);
            const mine = () => door.go(app, req), theirs = () => o.go(app, req, q, qr);
            const hold = await holding(req);
            const [firstGo, secondGo] = order === 'the door first' ? [mine, theirs] : [theirs, mine];
            let first: Promise<Res>, second: Promise<Res>;
            try {
              first = firstGo(); assert.equal(await waitQueued(1), true, 'the first request was not seen waiting for the project');
              second = secondGo(); assert.equal(await waitQueued(2), true, 'the second request was not seen waiting: the overlap was not made');
            } finally { await hold.query('COMMIT'); await hold.end(); }
            const [a, b] = await settled(first, second);
            const [doorRes, otherRes] = order === 'the door first' ? [a, b] : [b, a];
            assert.notEqual(doorRes.statusCode, 500, `the door: ${doorRes.body}`);
            assert.equal(otherRes.statusCode, 200, `${o.name}: ${otherRes.body}`);
            if (order === 'the door first') {
              assert.equal(doorRes.statusCode, 200, `the door, first: ${doorRes.body}`);
              assert.equal((await changesRows(q)).length, door.steps, 'the door that came first stands');
            } else {
              assert.deepEqual(refusal(doorRes), CONFLICT(o.reason), 'the door after the decision answers by the offer\'s own state');
              assert.equal((await changesRows(q)).length, 0, 'a refused door left a step');
            }
          } finally { await app.close(); }
        });
      }
    }
  }

  test('API-RACE: the same «حدد السعر» twice, released together: one is done, the other is already_priced; no 500, one step', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 0);
      const d = await day(10), e = await day(40);
      const hold = await holding(req);
      const go = () => price(app, contractor, req, { price: 100000, startsOn: d, endsOn: e });
      let a: Promise<Res>, b: Promise<Res>;
      try {
        a = go(); assert.equal(await waitQueued(1), true, 'the first call was not seen waiting');
        b = go(); assert.equal(await waitQueued(2), true, 'the second call was not seen waiting');
      } finally { await hold.query('COMMIT'); await hold.end(); }
      const [x, y] = await settled(a, b);
      assert.deepEqual([x.statusCode, y.statusCode].sort(), [200, 409], `${x.body} ${y.body}`);
      assert.deepEqual(refusal([x, y].find((r) => r.statusCode === 409)!), CONFLICT('already_priced'));
      assert.equal((await changesRows(q)).length, 1);
    } finally { await app.close(); }
  });
});
