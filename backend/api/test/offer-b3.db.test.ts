// منصة مقاولون — offrw B3 over HTTP, against the database (migration 0515): an offer is SENT once (D13 answers `quote_sent_once`), «answer first» (D16 answers
// `answer_first`), a counter on a priceless offer (D15 `price_not_set`), a parts price's lines (D15 `lines_mismatch` without lines), «حدد السعر» pricing again at zero,
// the offer card's lists' own shape in core (`details_shape`), the details message counted trimmed and in code points (NIT-9), and the previous API's SQL against the
// new schema. What the DOORS do is proved against the database in backend/db/test/0515_*.test.mjs; this file proves the ROUTES and CORE.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every race here MAKES its overlap and PROVES it: a third connection holds the project's row, each request is started and seen WAITING on a lock (pg_locks, not
// granted) before the holder lets go, so a pass is the order of the locks and not the luck of the timing.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { fileQuote, setOfferDetails, setOfferPrice } from '../../core/src/application-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198560', CONTRACTOR = '+966552198561', RIVAL = '+966552198562', SECOND = '+966552198563';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, SECOND];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, second: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  // As the loader: these fixtures hold negotiation rounds, which are append-only (batch 34).
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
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
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

/** One statement as the loader: the milestones and the price lines are the contractor's, written by the loader or the doors, never by a session of the owner's. */
async function etl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
let n = 0;
/** An open project of the customer's, written straight (the D3 path is another file's), and its slug unique. */
async function project(): Promise<string> {
  const r = await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع لاختبار جولة السعر وحجوزاتها', 'open', now(), now()) RETURNING id`, [customer.id, `p-b3-${process.pid}-${++n}`]);
  return r.rows[0].id as string;
}
/** A pending quote of `who` on `req`, with milestones when `stages` is given (as the loader writes them: a key, a title, an amount). */
async function quote(req: string, who: Who, price: number, stages: number[] = []): Promise<string> {
  const q = (await owner!.query(
    'INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, $3, $4) RETURNING id', [req, who.id, 'عرض', price])).rows[0].id as string;
  for (const [i, amount] of stages.entries())
    await etl('INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [q, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount, 7 * (i + 1), `ملاحظة ${i + 1}`]);
  return q;
}
const round = (app: Server, who: Who, req: string, q: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/rounds`, headers: who.headers, payload: body });
const decide = (app: Server, req: string, q: string, decision: 'approved' | 'rejected') =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/decision`, headers: customer.headers, payload: { decision } });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; field?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const stagesOf = async (q: string) => (await owner!.query(
  'SELECT stage_key AS k, title, amount::float AS amount, duration_days AS d, note FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const rows = async (q: string) => (await owner!.query(
  'SELECT ordinal, kind::text AS kind, price::float AS price, duration_days AS d FROM negotiation_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const priceOf = async (q: string) => Number((await owner!.query('SELECT price FROM applications WHERE id = $1', [q])).rows[0].price);
const CONFLICT = (reason: string, field?: string) => ({ status: 409, code: 'conflict', reason, ...(field ? { field } : {}) });

const RIYADH_DAY = (off: number) => `((now() AT TIME ZONE 'Asia/Riyadh')::date + ${off})`;
const send = (app: Server, who: Who, req: string, body: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: body });
const SENT = { message: 'عرض مناسب لمشروعك وتنفيذ متقن', price: 100000 };
const told = async (who: Who) => Number((await owner!.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1', [who.id])).rows[0].c);
const appRow = async (q: string) => (await owner!.query(
  'SELECT price::float AS price, message, status::text AS status, filed_price::float AS filed, starts_on::text AS s FROM applications WHERE id = $1', [q])).rows[0];
const quoteIdOf = async (req: string, who: Who) => (await owner!.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, who.id])).rows[0]?.id as string | undefined;
/** The period the offer card draws from: both dates, Riyadh days. */
async function dated(q: string, from = 10, to = 40): Promise<void> {
  await owner!.query(`UPDATE applications SET starts_on = ${RIYADH_DAY(from)}, ends_on = ${RIYADH_DAY(to)} WHERE id = $1`, [q]);
}
/** The contractor's own call of the previous core's SQL text: what core ran before this batch, against today's schema. */
async function asActor<T>(who: Who, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who.id]);
    return await fn(c);
  } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
}

describe('D13 — an offer is SENT once (0515, API-SO)', () => {
  test('API-SO: a second send of a pending offer is 409 quote_sent_once; nothing is written, nobody is told, the first send\'s terms stand', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const first = await send(app, contractor, req, SENT);
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().isNew, true);
      const q = (await quoteIdOf(req, contractor))!;
      const before = [await told(customer), await told(contractor), await appRow(q)];
      // The second send: a new price, a new message — an old build's «تعديل عرضك», a second device's, a stale draft.
      const again = await send(app, contractor, req, { message: 'رسالة جديدة مختلفة تمامًا', price: 80000 });
      assert.deepEqual(refusal(again), CONFLICT('quote_sent_once'));
      assert.deepEqual([await told(customer), await told(contractor), await appRow(q)], before, 'a refused send wrote nothing and told nobody');
      assert.equal((await owner!.query('SELECT count(*)::int AS c FROM applications WHERE request_id = $1', [req])).rows[0].c, 1, 'one offer per contractor per project');
    } finally { await app.close(); }
  });

  test('API-SO: an old build\'s edit (the whole body, milestones and lines included) changes nothing: the milestones, the lines and the terms stand', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const q = await quote(req, contractor, 150000, [80000, 70000]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 100000), ($1, 2, 'مواد', 50000)", [q]);
      const stagesBefore = await stagesOf(q);
      const res = await send(app, contractor, req, { message: 'تعديل من نسخة قديمة', price: 90000, priceLines: [{ label: 'x', amount: 90000 }],
        proposedStages: [{ stageKey: 's1', title: 'جديد', amount: 90000 }] });
      assert.deepEqual(refusal(res), CONFLICT('quote_sent_once'));
      assert.deepEqual(await stagesOf(q), stagesBefore);
      assert.equal((await appRow(q)).price, 150000);
      assert.equal((await owner!.query('SELECT count(*)::int AS c FROM quote_price_lines WHERE application_id = $1', [q])).rows[0].c, 2);
    } finally { await app.close(); }
  });

  test('API-SO: a quote that is closed answers by ITS state, as before (hired, passed over, refused, withdrawn), whatever the project\'s; a pending one on a closed project is still `quote_sent_once`', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const reqA = await project(); const qa = await quote(reqA, contractor, 100000);
      await etl("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [qa]);
      assert.deepEqual(refusal(await send(app, contractor, reqA, SENT)), CONFLICT('already_approved'));
      const reqB = await project(); const qb = await quote(reqB, contractor, 100000);
      await etl("UPDATE applications SET status = 'rejected', decided_at = now(), lost_to_hire_at = now() WHERE id = $1", [qb]);
      assert.deepEqual(refusal(await send(app, contractor, reqB, SENT)), CONFLICT('not_picked'));
      const reqC = await project(); const qc = await quote(reqC, contractor, 100000);
      await etl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [qc]);
      assert.deepEqual(refusal(await send(app, contractor, reqC, SENT)), CONFLICT('quote_refused'));
      const reqD = await project(); const qd = await quote(reqD, contractor, 100000);
      await etl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [qd]);
      assert.deepEqual(refusal(await send(app, contractor, reqD, SENT)), CONFLICT('quote_withdrawn'));
      const reqE = await project(); await quote(reqE, contractor, 100000);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [reqE]);
      assert.deepEqual(refusal(await send(app, contractor, reqE, SENT)), CONFLICT('quote_sent_once'), 'the quote\'s own answer, before the project\'s');
      const reqF = await project();
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [reqF]);
      assert.deepEqual(refusal(await send(app, contractor, reqF, SENT)), CONFLICT('not_open'), 'with no offer of one\'s own, the project\'s state is the answer');
    } finally { await app.close(); }
  });

  test('API-SO (DB-LEGACY-ETL part 3): offers LOADED as the loader writes them — no dates, the old cost_* breakdown, no price, every status — are sent once too', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [status, expected] of [['pending', 'quote_sent_once'], ['approved', 'already_approved'], ['rejected', 'quote_refused'], ['withdrawn', 'quote_withdrawn']] as const) {
        const req = await project();
        const q = (await owner!.query(
          'INSERT INTO applications (request_id, contractor_id, message, price, cost_labour, cost_materials, duration_days) VALUES ($1, $2, $3, 0, 60000, 40000, 45) RETURNING id',
          [req, contractor.id, 'عرض قديم بلا مواعيد'])).rows[0].id as string;
        if (status === 'withdrawn') await etl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [q]);
        else if (status !== 'pending') await etl('UPDATE applications SET status = $2::application_status, decided_at = now() WHERE id = $1', [q, status]);
        const before = await appRow(q);
        assert.deepEqual(refusal(await send(app, contractor, req, SENT)), CONFLICT(expected), `a loaded ${status} offer`);
        assert.deepEqual(await appRow(q), before, `a loaded ${status} offer was changed by a send`);
      }
    } finally { await app.close(); }
  });
});

describe('the first send\'s races (0515, API-RACE)', () => {
  const waitingBackends = async (min: number): Promise<boolean> => {
    for (let i = 0; i < 200; i++) {
      const r = await owner!.query("SELECT count(*)::int AS c FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE NOT l.granted AND a.datname = current_database() AND a.pid <> pg_backend_pid()");
      if (r.rows[0].c >= min) return true;
      await sleep(50);
    }
    return false;
  };
  const holdProject = async (req: string): Promise<pg.Client> => {
    const h = new pg.Client({ connectionString: CONN }); await h.connect();
    await h.query('BEGIN'); await h.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [req]);
    return h;
  };

  test('API-RACE: two simultaneous first sends of ONE contractor (two devices): one insert (200, isNew), the loser is quote_sent_once; no deadlock, one row', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const h = await holdProject(req);
      let results: Awaited<ReturnType<typeof send>>[] = [];
      try {
        const going = Promise.all([send(app, contractor, req, SENT), send(app, contractor, req, { ...SENT, price: 90000 })]);
        assert.equal(await waitingBackends(2), true, 'both sends did not queue behind the project');
        await h.query('COMMIT');
        results = await going;
      } finally { await h.query('ROLLBACK').catch(() => {}); await h.end(); }
      const codes = results.map((r) => r.statusCode).sort();
      assert.deepEqual(codes, [200, 409], results.map((r) => r.body).join(' | '));
      const loser = results.find((r) => r.statusCode === 409)!;
      assert.deepEqual(refusal(loser), CONFLICT('quote_sent_once'));
      assert.equal((await owner!.query('SELECT count(*)::int AS c FROM applications WHERE request_id = $1', [req])).rows[0].c, 1);
      assert.equal(Number((await owner!.query("SELECT count(*) AS c FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'عرض جديد على طلبك'", [customer.id, req])).rows[0].c), 1, 'the customer is told of the new offer once');
    } finally { await app.close(); }
  });

  test('API-RACE: the SAME counter sent twice at once: one round (200), the other is not_your_turn (409); no deadlock', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 100000);
      const h = await holdProject(req);
      let results: Awaited<ReturnType<typeof round>>[] = [];
      try {
        const body = { kind: 'counter', price: 90000, note: 'سعر أقل قليلًا' };
        const going = Promise.all([round(app, contractor, req, q, body), round(app, contractor, req, q, body)]);
        assert.equal(await waitingBackends(2), true, 'both rounds did not queue behind the project');
        await h.query('COMMIT');
        results = await going;
      } finally { await h.query('ROLLBACK').catch(() => {}); await h.end(); }
      assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409], results.map((r) => r.body).join(' | '));
      assert.deepEqual(refusal(results.find((r) => r.statusCode === 409)!), CONFLICT('not_your_turn'));
      assert.equal((await rows(q)).length, 1);
    } finally { await app.close(); }
  });

  test('API-RACE: the second layer — a send that meets the offer another wrote in the same instant (the unique key) is `already_sent`, never a 500', async () => {
    // A transaction that has read no offer of the caller's, and whose INSERT meets one: what the project's lock prevents is simulated, so the mapping is proved without the lock.
    const calls: string[] = [];
    const tx = { async query(sql: string) {
      calls.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      if (sql.includes('nafath_stops_me')) return { rows: [{ stops: false }] };
      if (sql.includes('FROM contractor_profiles')) return { rows: [{ ok: 1 }] };
      if (sql.includes('FROM requests WHERE id')) return { rows: [{ status: 'open', customer_id: 'someone-else', deleted_at: null, owner_visible: true }] };
      if (sql.includes('app_account_id()::text')) return { rows: [{ id: 'me' }] };
      if (sql.includes('FROM applications a')) return { rows: [] };
      if (sql.startsWith('INSERT INTO applications')) throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505', constraint: 'applications_request_id_contractor_id_key' });
      return { rows: [] };
    } };
    const out = await fileQuote(tx, 'req-id', { message: 'عرض', price: 1000 });
    assert.deepEqual(out, { outcome: 'already_sent' });
    assert.ok(calls.some((c) => c.startsWith('ROLLBACK TO SAVEPOINT')), 'the savepoint was rolled back');
    // Any OTHER unique violation is not this answer: it is thrown.
    const other = { async query(sql: string) {
      if (sql.includes('nafath_stops_me')) return { rows: [{ stops: false }] };
      if (sql.includes('FROM contractor_profiles')) return { rows: [{ ok: 1 }] };
      if (sql.includes('FROM requests WHERE id')) return { rows: [{ status: 'open', customer_id: 'someone-else', deleted_at: null, owner_visible: true }] };
      if (sql.includes('app_account_id()::text')) return { rows: [{ id: 'me' }] };
      if (sql.includes('FROM applications a')) return { rows: [] };
      if (sql.startsWith('INSERT INTO applications')) throw Object.assign(new Error('duplicate'), { code: '23505', constraint: 'some_other_key' });
      return { rows: [] };
    } };
    await assert.rejects(() => fileQuote(other, 'req-id', { message: 'عرض', price: 1000 }), /duplicate/);
  });
});

describe('D16 — the hire waits for the answers the customer owes (0515, API-AF, API-HIRE-ANSWER-FIRST-CODE)', () => {
  test('API-AF: the contractor\'s counter waits -> the hire is 409 answer_first and nothing is hired; the customer\'s decline of it frees the hire', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 100000);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 90000, note: 'سعر أقل قليلًا' })).statusCode, 200);
      const res = await decide(app, req, q, 'approved');
      assert.deepEqual(refusal(res), CONFLICT('answer_first'));
      assert.deepEqual((await owner!.query('SELECT a.status::text AS a, r.status::text AS r FROM applications a JOIN requests r ON r.id = a.request_id WHERE a.id = $1', [q])).rows[0], { a: 'pending', r: 'open' });
      assert.equal((await round(app, customer, req, q, { kind: 'declined' })).statusCode, 200);
      const ok = await decide(app, req, q, 'approved');
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal((await appRow(q)).status, 'approved');
      assert.equal((await appRow(q)).price, 90000, 'hired at the standing price: the contractor\'s own counter moved the offer\'s price, and the customer declined it as a counter, not as a hire');
    } finally { await app.close(); }
  });

  test('API-AF: the contractor\'s schedule proposal waits -> 409 answer_first; the customer\'s refusal frees it; the customer\'s own proposal does not block', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 100000); await dated(q);
      const sched = (who: Who, body: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/schedule`, headers: who.headers, payload: body });
      const day = async (off: number) => (await owner!.query(`SELECT ${RIYADH_DAY(off)}::text AS d`)).rows[0].d as string;
      const p = await sched(contractor, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'أحتاج وقتًا إضافيًا', seenRounds: 0 });
      assert.equal(p.statusCode, 200, p.body);
      assert.deepEqual(refusal(await decide(app, req, q, 'approved')), CONFLICT('answer_first'));
      const r = await sched(customer, { kind: 'refused', note: 'لا', seenRounds: 1 });
      assert.equal(r.statusCode, 200, r.body);
      const ok = await decide(app, req, q, 'approved');
      assert.equal(ok.statusCode, 200, ok.body);
      // The customer's own waiting proposal: the other project.
      const req2 = await project(); const q2 = await quote(req2, contractor, 100000); await dated(q2);
      const mine = await app.inject({ method: 'POST', url: `/api/v1/requests/${req2}/applications/${q2}/schedule`, headers: customer.headers, payload: { kind: 'proposed', startsOn: await day(11), endsOn: await day(41), note: 'موعد يناسبني', seenRounds: 0 } });
      assert.equal(mine.statusCode, 200, mine.body);
      assert.equal((await decide(app, req2, q2, 'approved')).statusCode, 200, 'the customer\'s own waiting proposal does not block the hire');
    } finally { await app.close(); }
  });

  test('API-AF: the project\'s own questions are answered first: a closed project with a waiting counter is not_open, not answer_first; a refusal of the offer is never asked', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 100000);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 90000, note: 'سعر أقل قليلًا' })).statusCode, 200);
      assert.equal((await decide(app, req, q, 'rejected')).statusCode, 200, 'a refusal is not a hire');
      const reqB = await project(); const qb = await quote(reqB, contractor, 100000);
      assert.equal((await round(app, contractor, reqB, qb, { kind: 'counter', price: 90000, note: 'سعر أقل قليلًا' })).statusCode, 200);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [reqB]);
      assert.deepEqual(refusal(await decide(app, reqB, qb, 'approved')), CONFLICT('not_open'));
    } finally { await app.close(); }
  });
});

describe('D15 — a counter needs a price on the table, and a parts price\'s lines add up (0515)', () => {
  test('API-PN: a counter on a priceless offer is 409 price_not_set from either side; the answers to a legacy waiting counter still pass', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 0);
      assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter', price: 80000, note: 'سعري' })), CONFLICT('price_not_set'));
      assert.deepEqual(refusal(await round(app, contractor, req, q, { kind: 'counter', price: 90000, note: 'سعري' })), CONFLICT('price_not_set'));
      assert.deepEqual(await rows(q), []);
      const reqB = await project(); const qb = await quote(reqB, contractor, 0);
      await etl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'customer', 'counter', 70000, 'سعري')", [qb, customer.id]);
      const acc = await round(app, contractor, reqB, qb, { kind: 'accepted' });
      assert.equal(acc.statusCode, 200, acc.body);
      assert.equal(await priceOf(qb), 70000);
    } finally { await app.close(); }
  });

  test('API-PL: a contractor\'s counter on a PARTS price without line amounts is 422 lines_mismatch (field priceLines), the round goes back; with lines that add up it is 200', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000);
      await owner!.query("UPDATE applications SET price_mode = 'parts', filed_price = 200000 WHERE id = $1", [q]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 120000), ($1, 2, 'مواد', 80000)", [q]);
      const noLines = { kind: 'counter', price: 190000, note: 'خصم' };
      assert.deepEqual(refusal(await round(app, contractor, req, q, noLines)), { status: 422, code: 'lines_mismatch', field: 'priceLines' });
      assert.deepEqual(await rows(q), []); assert.equal(await priceOf(q), 200000);
      const ok = await round(app, contractor, req, q, { ...noLines, lineAmounts: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }] });
      assert.equal(ok.statusCode, 200, ok.body);
      // The customer's acceptance of it is not asked of the lines.
      assert.equal((await round(app, customer, req, q, { kind: 'accepted' })).statusCode, 200);
    } finally { await app.close(); }
  });
});

describe('«حدد السعر» prices again while the price reads zero (0515, LOW-2)', () => {
  test('API-PS: priced, put back to zero by the deployed re-file, priced again (200), then 409 already_priced', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const q = (await owner!.query('INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, $3, 0) RETURNING id', [req, contractor.id, 'عرض بلا سعر بعد المعاينة'])).rows[0].id as string;
      const day = async (off: number) => (await owner!.query(`SELECT ${RIYADH_DAY(off)}::text AS d`)).rows[0].d as string;
      const price = (body: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/me/price`, headers: contractor.headers, payload: body });
      const first = await price({ price: 150000, startsOn: await day(10), endsOn: await day(40) });
      assert.equal(first.statusCode, 200, first.body);
      await owner!.query('UPDATE applications SET price = 0 WHERE id = $1', [q]);
      const again = await price({ price: 120000 });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual(again.json().changes.map((c: { kind: string }) => c.kind), ['priced', 'priced']);
      assert.equal(await priceOf(q), 120000);
      assert.deepEqual(refusal(await price({ price: 90000 })), CONFLICT('already_priced'));
    } finally { await app.close(); }
  });
});

describe('the offer card\'s lists have a shape of their own (0515, details_shape)', () => {
  test('SHAPE: a list the door cannot read is the outcome `shape` in core, never a thrown 500 — the milestones\' names, the parts\' names, and the milestones sent with a price', async (t) => {
    if (needDb(t)) return;
    const req = await project(); const q = await quote(req, contractor, 100000, [60000, 40000]);
    await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 70000), ($1, 2, 'مواد', 30000)", [q]);
    const outcome = (fn: (c: pg.PoolClient) => Promise<{ outcome: string }>) => asActor(contractor, async (c) => (await fn(c)).outcome);
    assert.equal(await outcome((c) => setOfferDetails(c, req, { stageTitles: [{ stageKey: 's1', title: 'ب'.repeat(121) }, { stageKey: 's2', title: 'ص' }] })), 'shape', 'a name past 120');
    assert.equal(await outcome((c) => setOfferDetails(c, req, { lineLabels: [{ ordinal: 0, label: 'x' }, { ordinal: 2, label: 'y' }] })), 'shape', 'a place that is no place');
    assert.equal(await outcome((c) => setOfferDetails(c, req, { stageTitles: Array.from({ length: 13 }, (_, i) => ({ stageKey: `k${i}`, title: 'م' })) })), 'shape', 'thirteen milestones');
    // A price that stands, no period yet: the milestones sent with the dates must be a list of keys.
    const req2 = await project(); await quote(req2, contractor, 100000, [60000, 40000]);
    const day = async (off: number) => (await owner!.query(`SELECT ${RIYADH_DAY(off)}::text AS d`)).rows[0].d as string;
    assert.equal(await outcome((c) => setOfferPrice(c, req2, { startsOn: '2099-01-01', endsOn: '2099-02-01', proposedStages: [{ title: 'no key' } as never] })), 'shape', 'a milestone with no key');
    // And the answers that are not shapes still are what they were: a name that is simply empty.
    assert.equal(await outcome((c) => setOfferDetails(c, req, { stageTitles: [{ stageKey: 's1', title: '   ' }, { stageKey: 's2', title: 'ص' }] })), 'stage_unnamed');
    void day;
  });
});

describe('the details message is counted TRIMMED and in code points (0515, NIT-9)', () => {
  const details = (app: Server, req: string, message: string) =>
    app.inject({ method: 'PATCH', url: `/api/v1/requests/${req}/applications/me/details`, headers: contractor.headers, payload: { message } });
  test('NIT-9: 500 letters with spaces at both ends are saved (200); 501 letters are 422 message_long (field message); 1001 characters are a 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); await quote(req, contractor, 100000);
      const five = 'ب'.repeat(500);
      const padded = await details(app, req, `   ${five}   `);
      assert.equal(padded.statusCode, 200, padded.body);
      assert.equal((await owner!.query('SELECT char_length(message) AS c FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, contractor.id])).rows[0].c, 500, 'saved trimmed');
      assert.deepEqual(refusal(await details(app, req, 'ص'.repeat(501))), { status: 422, code: 'message_long', field: 'message' });
      assert.deepEqual(refusal(await details(app, req, `  ${'ص'.repeat(501)}  `)), { status: 422, code: 'message_long', field: 'message' });
      assert.equal((await details(app, req, 'ص'.repeat(1001))).statusCode, 400, 'a body past what is read at all');
    } finally { await app.close(); }
  });
  test('NIT-9: marks and emoji count as one each, as the app counts them: 500 emoji (1000 UTF-16 units) are saved, 501 are message_long', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); await quote(req, contractor, 100000);
      const emoji = String.fromCodePoint(0x1F600);
      const ok = await details(app, req, emoji.repeat(500));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual(refusal(await details(app, req, emoji.repeat(501))), { status: 422, code: 'message_long', field: 'message' });
      // A letter with three marks is four code points, and counted as four.
      const marked = 'بَّ'.repeat(125);       // 125 × (ب + fatha + shadda = 3 code points) = 375
      assert.equal((await details(app, req, marked + 'ص'.repeat(126))).statusCode, 422, '375 + 126 = 501 code points');
    } finally { await app.close(); }
  });
});

describe('the previous API\'s SQL against the new schema (API-OLDCALL-ROUND, 0515)', () => {
  test('OLDCALL: the call 0512\'s core issued (eight arguments) and the first API\'s (five) both resolve to the restated door', async (t) => {
    if (needDb(t)) return;
    const req = await project(); const q = await quote(req, contractor, 100000);
    const eight = await asActor(customer, (c) => c.query('SELECT application_round($1, $2::round_kind, $3, $4, $5, $6::jsonb, $7::jsonb, $8::int) AS n', [q, 'counter', 90000, 0, 'سعري', null, null, null]));
    assert.equal(eight.rows[0].n, 'countered');
    const req2 = await project(); const q2 = await quote(req2, contractor, 100000);
    const five = await asActor(customer, (c) => c.query('SELECT application_round($1, $2::round_kind, $3, $4, $5) AS n', [q2, 'counter', 90000, 0, 'سعري']));
    assert.equal(five.rows[0].n, 'countered');
  });
});
