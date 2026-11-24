// منصة مقاولون — offrw B4b over HTTP, against the database (migration 0514): POST /requests/:id/applications/:appId/schedule («موعد جديد», both sides), and what every
// reader of an offer now carries (`schedule`). What the DOOR does is proved against the database in backend/db/test/0514_*.test.mjs; this file proves the ROUTE and CORE: the
// body it takes, the status, code and field each refusal answers, the answer's shape, the readers (D11, D12, D18, D19, the approved quote, the moderator's read), what a rival,
// a stranger and a non-moderator read, Nafath, and the race of two moves at once, which makes its overlap and proves it in pg_locks.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { scheduleOf } from '../../core/src/quote-rounds.ts';
import { scheduleRound, type ScheduleDraft } from '../../core/src/application-write.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198569', CONTRACTOR = '+966552198570', RIVAL = '+966552198571', SECOND = '+966552198572', MODERATOR = '+966552198573';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, SECOND, MODERATOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, second: Who, moderator: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'schedule' AND split_part(key, ':', 2) IN (SELECT a.id::text FROM applications a JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1))", [PHONES]);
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

// ---- the fixture: an open project, the contractor's offer at 150,000 for day 10..40, and (when asked) three milestones on days 20, 30 and 40.
async function offer(who: Who = contractor, stages = true): Promise<{ req: string; q: string }> {
  const req = await project();
  const q = (await owner!.query(
    'INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, $3, 150000, 150000, $4::date, $5::date) RETURNING id',
    [req, who.id, 'عرض بسعر مناسب وتنفيذ متقن', await day(10), await day(40)])).rows[0].id as string;
  if (stages) {
    const ends = [await day(20), await day(30), await day(40)];
    for (const [i, amount] of [60000, 50000, 40000].entries())
      await etl('INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date)',
        [q, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount, 10, '', ends[i]]);
  }
  return { req, q };
}
const move = (app: Server, who: Who, req: string, q: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/schedule`, headers: who.headers, payload: body });
const dates3 = async (a: number, b: number, c: number) => [{ stageKey: 's1', endsOn: await day(a) }, { stageKey: 's2', endsOn: await day(b) }, { stageKey: 's3', endsOn: await day(c) }];
const rowsOf = async (q: string) => (await owner!.query('SELECT ordinal, kind, by_role AS by, starts_on::text AS s, ends_on::text AS e, shift_days FROM schedule_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const SCHEDULE_KEYS = ['at', 'by', 'endsOn', 'kind', 'note', 'ordinal', 'shiftDays', 'stageDates', 'startsOn', 'wasEndsOn', 'wasStartsOn'];
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });

describe('«موعد جديد» — POST /requests/:id/applications/:appId/schedule (0514)', () => {
  test('API-SCHED: each side proposes and answers; the answer is the offer\'s id and its rows; the dates are days, never instants; an accept moves the offer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer();
      const s = await day(12), e = await day(42);
      let res = await move(app, customer, req, q, { kind: 'proposed', startsOn: s, endsOn: e, note: 'أريد البدء بعد أسبوعين' });
      assert.equal(res.statusCode, 200, res.body);
      let body = res.json();
      assert.deepEqual(KEYS(body), ['id', 'schedule']); assert.equal(body.id, q);
      assert.equal(body.schedule.length, 1);
      assert.deepEqual(KEYS(body.schedule[0]), SCHEDULE_KEYS, 'no id, no name, nothing the table does not publish (not even the transaction that wrote the row)');
      assert.deepEqual([body.schedule[0].kind, body.schedule[0].by, body.schedule[0].startsOn, body.schedule[0].endsOn, body.schedule[0].stageDates], ['proposed', 'customer', s, e, null]);
      assert.match(body.schedule[0].startsOn, /^\d{4}-\d{2}-\d{2}$/);
      // The contractor answers with his own proposal (a counter, with his milestones' dates) and the customer accepts it.
      res = await move(app, contractor, req, q, { kind: 'proposed', startsOn: await day(14), endsOn: await day(44), stageDates: await dates3(24, 34, 44), note: 'المواد تصل متأخرة' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().schedule[1].stageDates.length, 3);
      res = await move(app, customer, req, q, { kind: 'accepted', note: 'موافق' });
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual(res.json().schedule.map((r: { kind: string }) => r.kind), ['proposed', 'proposed', 'accepted']);
      const acc = res.json().schedule[2];
      assert.deepEqual([acc.startsOn, acc.endsOn, acc.wasStartsOn, acc.wasEndsOn, acc.shiftDays], [await day(14), await day(44), await day(10), await day(40), 0]);
      assert.deepEqual([(await offerRow(q)).starts, (await offerRow(q)).ends], [await day(14), await day(44)], 'the offer\'s dates moved');
      assert.deepEqual((await stagesOf(q)).map((x) => x.ends), [await day(24), await day(34), await day(44)], 'and its milestones\' dates, written by the customer\'s accept');
      // Final: any later move is schedule_agreed.
      assert.deepEqual(refusal(await move(app, contractor, req, q, { kind: 'proposed', startsOn: await day(20), endsOn: await day(50), note: 'x' })), CONFLICT('schedule_agreed'));
    } finally { await app.close(); }
  });

  test('API-SCHED: every refusal by status, code and field; nothing written, nobody told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer();
      const base = { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'x' };
      const told = async () => (await owner!.query("SELECT count(*)::int AS n FROM notifications WHERE account_id IN ($1, $2)", [customer.id, contractor.id])).rows[0].n as number;
      const n0 = await told();
      const cases: [string, Who, object, object][] = [
        ['a start with no end', customer, { ...base, endsOn: undefined }, CODE(422, 'period_incomplete', 'startsOn')],
        ['no message', customer, { ...base, note: undefined }, CODE(422, 'schedule_note_required', 'note')],
        ['the end before the start: the END is what to change', customer, { ...base, startsOn: await day(42), endsOn: await day(12) }, CODE(422, 'period_backwards', 'endsOn')],
        ['an end that is already over', customer, { ...base, startsOn: await day(-3), endsOn: await day(-1) }, CODE(422, 'end_in_past', 'endsOn')],
        ['a start in the past', customer, { ...base, startsOn: await day(-1) }, CODE(422, 'start_in_past', 'startsOn')],
        ['a start more than a year ahead', customer, { ...base, startsOn: await day(400), endsOn: await day(430) }, CODE(422, 'start_too_far', 'startsOn')],
        ['the offer\'s own schedule', customer, { ...base, startsOn: await day(10), endsOn: await day(40) }, CONFLICT('schedule_unchanged')],
        ['a period shorter than the milestones', customer, { ...base, startsOn: await day(12), endsOn: await day(13) }, CODE(422, 'period_too_short', 'endsOn')],
        ['a contractor with no milestone dates', contractor, base, CODE(422, 'stages_undated', 'stageDates')],
        ['milestone dates with another key set', contractor, { ...base, stageDates: [{ stageKey: 'z', endsOn: await day(20) }, { stageKey: 's2', endsOn: await day(30) }, { stageKey: 's3', endsOn: await day(40) }] }, CONFLICT('stages_changed', 'stageDates')],
        ['a milestone outside the period', contractor, { ...base, stageDates: await dates3(22, 32, 43) }, CODE(422, 'stage_outside_period', 'stageDates')],
        ['two milestones on one day', contractor, { ...base, stageDates: await dates3(22, 22, 42) }, CODE(422, 'stage_same_end', 'stageDates')],
        ['an answer with nothing waiting', customer, { kind: 'refused' }, CONFLICT('schedule_nothing_waiting')],
        ['a page that read another number of rows', customer, { ...base, seenRounds: 3 }, CONFLICT('schedule_moved')],
        ['a message of 281 code points', customer, { ...base, note: '😀'.repeat(281) }, CODE(422, 'note_too_long', 'note')],
      ];
      for (const [what, who, body, want] of cases) assert.deepEqual(refusal(await move(app, who, req, q, body)), want, what);
      assert.deepEqual(refusal(await move(app, rival, req, q, base)), CODE(404, 'not_found'), 'a rival contractor: not found');
      assert.deepEqual(refusal(await move(app, customer, req, '00000000-0000-4000-8000-000000000000', base)), CODE(404, 'not_found'), 'no such offer');
      // The body is closed: a field the door does not know is a 400, and a day that is not one is a 400 before the door.
      assert.equal((await move(app, customer, req, q, { ...base, price: 1 })).statusCode, 400);
      assert.equal((await move(app, customer, req, q, { ...base, startsOn: '12/1/2026' })).statusCode, 400);
      assert.equal((await move(app, customer, req, q, { kind: 'cancelled' })).statusCode, 400);
      assert.equal((await move(app, customer, req, q, { ...base, stageDates: [{ stageKey: 's1' }] })).statusCode, 400);
      assert.deepEqual([(await rowsOf(q)).length, await told()], [0, n0], 'every refusal wrote nothing and told nobody');
      // A priceless offer has no talk (the contractor sets the price first).
      const p = await offer(contractor, false); await owner!.query('UPDATE applications SET price = 0, filed_price = 0 WHERE id = $1', [p.q]);
      assert.deepEqual(refusal(await move(app, customer, p.req, p.q, base)), CONFLICT('schedule_needs_terms'));
      // A closed project, a refused offer, a suspended contractor (the customer's moves only).
      const c = await offer(); await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [c.req]);
      assert.deepEqual(refusal(await move(app, customer, c.req, c.q, base)), CONFLICT('not_open'));
      const r = await offer(); await etl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [r.q]);
      assert.deepEqual(refusal(await move(app, contractor, r.req, r.q, { ...base, stageDates: await dates3(22, 32, 42) })), CONFLICT('schedule_ended'));
      const sp = await offer(); await etl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [contractor.id]);
      assert.deepEqual(refusal(await move(app, customer, sp.req, sp.q, base)), CONFLICT('contractor_away'));
      await etl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [contractor.id]);
    } finally { await app.close(); }
  });

  test('API-SCHED: the meter is a 429 for the fifth proposal in an hour, only proposals are metered, and a refused call is not charged', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer(contractor, false);
      for (let i = 0; i < 4; i++) {
        assert.equal((await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12 + i), endsOn: await day(42 + i), note: 'x' })).statusCode, 200, `proposal ${i + 1}`);
        assert.equal((await move(app, contractor, req, q, { kind: 'refused' })).statusCode, 200, 'an answer is never metered');
      }
      assert.deepEqual(refusal(await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(20), endsOn: await day(50), note: 'x' })), CODE(429, 'schedule_limit'));
    } finally { await app.close(); }
  });

  test('API-SCHED-READ: D11, D12, D18, D19 and the approved quote carry `schedule` (no ids, no names); a rival, a stranger and a non-moderator read none of it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer();
      const rq = (await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض منافس', 120000) RETURNING id", [req, rival.id])).rows[0].id as string;
      await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'أريد البدء بعد أسبوعين' });
      const d11 = await get(app, customer, `/api/v1/requests/${req}/applications`);
      assert.equal(d11.statusCode, 200, d11.body);
      const mine = d11.json().items.find((x: { id: string }) => x.id === q), theirs = d11.json().items.find((x: { id: string }) => x.id === rq);
      assert.equal(mine.schedule.length, 1); assert.deepEqual(KEYS(mine.schedule[0]), SCHEDULE_KEYS); assert.deepEqual(theirs.schedule, [], 'the rival\'s own offer has none');
      const d12 = await get(app, contractor, `/api/v1/requests/${req}/applications/me`);
      assert.equal(d12.statusCode, 200, d12.body); assert.equal(d12.json().schedule.length, 1);
      for (const who of [customer, contractor]) {
        const d18 = await get(app, who, `/api/v1/requests/${req}/applications/${q}`);
        assert.equal(d18.statusCode, 200, d18.body); assert.equal(d18.json().schedule.length, 1);
      }
      const d19 = await get(app, contractor, '/api/v1/me/offers');
      assert.equal(d19.statusCode, 200, d19.body);
      assert.equal(d19.json().items.find((x: { id: string }) => x.id === q).schedule.length, 1, '«عروضي»');
      // A rival reads another's offer through no door; a stranger neither.
      assert.equal((await get(app, rival, `/api/v1/requests/${req}/applications/${q}`)).statusCode, 404);
      assert.equal((await get(app, second, `/api/v1/requests/${req}/applications/${q}`)).statusCode, 404);
      assert.equal((await get(app, second, `/api/v1/requests/${req}/applications/me`)).statusCode, 404);
      // The moderator's read: a party and a moderator who has not elevated are refused; an elevated moderator reads the rows.
      for (const who of [customer, contractor]) assert.equal((await get(app, who, `/api/v1/admin/applications/${q}`)).statusCode, 403, 'a party');
      assert.equal((await get(app, moderator, `/api/v1/admin/applications/${q}`)).statusCode, 403, 'a moderator who has not elevated');
      await elevate();
      const adm = await get(app, moderator, `/api/v1/admin/applications/${q}`);
      assert.equal(adm.statusCode, 200, adm.body); assert.equal(adm.json().schedule.length, 1); assert.deepEqual(KEYS(adm.json().schedule[0]), SCHEDULE_KEYS);
      // The approved quote (after a hire): the customer's page seeds its draft from it.
      await etl("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [q]);
      const ap = await get(app, customer, `/api/v1/requests/${req}/applications`);
      assert.equal(ap.statusCode, 200, ap.body);
      assert.equal(ap.json().approved.id, q); assert.equal(ap.json().approved.schedule.length, 1, 'the approved quote carries the talk too');
    } finally { await app.close(); }
  });

  test('API-SCHED-RACE: two moves at once, one per side: both are answered, the second by the turn or as the counter, and the rows are in order', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer(contractor, false);
      const holder = new pg.Client({ connectionString: CONN }); await holder.connect();
      let a: Promise<Res>, b: Promise<Res>;
      try {
        await holder.query('BEGIN'); await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [req]);
        a = move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'أريد هذا' }) as Promise<Res>;
        b = move(app, contractor, req, q, { kind: 'proposed', startsOn: await day(14), endsOn: await day(44), note: 'وأنا هذا' }) as Promise<Res>;
        let waiting = 0;
        for (let i = 0; i < 200 && waiting < 2; i++) {
          waiting = (await owner!.query("SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity s ON s.pid = l.pid WHERE NOT l.granted AND s.datname = current_database() AND s.pid <> pg_backend_pid()")).rows[0].n;
          await sleep(50);
        }
        assert.ok(waiting >= 2, `both moves were not seen waiting on the project (${waiting})`);
        await holder.query('COMMIT');
      } finally { await holder.end().catch(() => {}); }
      const [ra, rb] = [await a!, await b!];
      assert.ok([ra.statusCode, rb.statusCode].every((c) => c === 200 || c === 409), `${ra.body} ${rb.body}`);
      const rows = await rowsOf(q);
      assert.ok(rows.length >= 1 && rows.every((r, i) => r.ordinal === i + 1), 'the rows are gapless and in order');
      if (rows.length === 2) assert.notEqual(rows[0].by, rows[1].by, 'two proposals in a row by one side never both land');
    } finally { await app.close(); }
  });

  test('API-SCHED-CORE: scheduleOf names its columns: a row carries exactly the published keys, and never the transaction that wrote it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer();
      await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'x' });
      const rows = (await scheduleOf(owner!, [q])).get(q)!;
      assert.equal(rows.length, 1);
      assert.deepEqual(KEYS(rows[0]), SCHEDULE_KEYS, 'core publishes the columns it names and no other (the table also holds `xact`)');
      assert.deepEqual([...(await scheduleOf(owner!, [])).keys()], [], 'no ids, no query');
    } finally { await app.close(); }
  });

  test('API-SCHED-NAFATH: with the switch on, an unverified caller is refused 403 nafath_required by CORE before it looks for the offer (a missing offer is the same answer), a verified one passes; switch off, nobody is asked', async (t) => {
    if (needDb(t)) return; const app = serve();
    const prior = (await owner!.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0]?.value ?? null;
    const switchTo = async (v: object | null) => { await owner!.query("DELETE FROM app_config WHERE key = 'nafath'"); if (v) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [JSON.stringify(v)]); };
    try {
      const { req, q } = await offer();
      await switchTo({ requiredForPublishers: true });
      const gone = '00000000-0000-4000-8000-000000000000';
      for (const [who, target] of [[customer, q], [contractor, q], [contractor, gone]] as [Who, string][]) {
        assert.deepEqual(refusal(await move(app, who, req, target, { kind: 'refused' })), { status: 403, code: 'forbidden', reason: 'nafath_required' }, `an unverified account on ${target === gone ? 'no offer' : 'the offer'}`);
      }
      await owner!.query('UPDATE accounts SET nafath_verified_at = now() WHERE id = ANY($1::uuid[])', [[customer.id, contractor.id]]);
      assert.equal((await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'x' })).statusCode, 200, 'verified');
      await owner!.query('UPDATE accounts SET nafath_verified_at = NULL WHERE id = ANY($1::uuid[])', [[customer.id, contractor.id]]);
      await switchTo(null);
      assert.equal((await move(app, contractor, req, q, { kind: 'refused' })).statusCode, 200, 'switch off: nobody is asked');
    } finally { await switchTo(prior); await owner!.query('UPDATE accounts SET nafath_verified_at = NULL WHERE id = ANY($1::uuid[])', [[customer.id, contractor.id]]); await app.close(); }
  });

  test('API-SCHED-INPROCESS (review NIT-9, NIT-10): the website\'s server code calls core with no schema in front: a day that does not exist and a list the table cannot hold are a SHAPE, never a throw', async (t) => {
    if (needDb(t)) return;
    const inProcess = async (who: Who, req: string, q: string, draft: ScheduleDraft) => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who.id]);
        return await scheduleRound(c, req, q, draft);
      } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
    };
    const { req, q } = await offer();
    const e = await day(42);
    assert.deepEqual(await inProcess(customer, req, q, { kind: 'proposed', startsOn: '2026-02-30', endsOn: e, note: 'x' }), { outcome: 'shape' }, 'a start that is no day');
    assert.deepEqual(await inProcess(customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: '2026-13-01', note: 'x' }), { outcome: 'shape' }, 'an end that is no day');
    assert.deepEqual(await inProcess(contractor, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: e, note: 'x',
      stageDates: [{ stageKey: 's1', endsOn: '2027-02-30' }, { stageKey: 's2', endsOn: await day(32) }, { stageKey: 's3', endsOn: e }] }), { outcome: 'shape' }, 'a milestone\'s day that is no day');
    assert.equal((await inProcess(customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: e, note: 'x' })).outcome, 'set', 'the control: the same call with real days');
    // Twelve milestones with sixty-character keys: emoji keys fit the table\'s bound, control characters (six bytes each in the stored list) do not, and say so by name.
    const twelve = async (filler: string) => {
      const o = await offer(contractor, false);
      const keys = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}${filler.repeat(58)}`);
      await etl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
                 SELECT $1, w.n::smallint, w.k, 'مرحلة ' || w.n, 12500, 1, '', ($2::date + w.n::int)
                   FROM jsonb_array_elements_text($3::jsonb) WITH ORDINALITY AS w(k, n)`, [o.q, await day(10), JSON.stringify(keys)]);
      const stageDates = await Promise.all(keys.map(async (k, i) => ({ stageKey: k, endsOn: await day(13 + i) })));
      return { ...o, stageDates };
    };
    const emoji = await twelve('😀');
    assert.equal((await inProcess(contractor, emoji.req, emoji.q, { kind: 'proposed', startsOn: await day(12), endsOn: e, note: 'x', stageDates: emoji.stageDates })).outcome, 'set', 'twelve 60-emoji keys');
    const control = await twelve('\u0001');
    assert.deepEqual(await inProcess(contractor, control.req, control.q, { kind: 'proposed', startsOn: await day(12), endsOn: e, note: 'x', stageDates: control.stageDates }),
      { outcome: 'shape' }, 'a list past the bound answers by name');
  });

  test('API-OLDCALL: an offer with a schedule talk is still sent, re-filed and countered by today\'s calls, and a body with no schedule field reads the same', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const { req, q } = await offer(contractor, false);
      await move(app, customer, req, q, { kind: 'proposed', startsOn: await day(12), endsOn: await day(42), note: 'x' });
      const round = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/rounds`, headers: customer.headers, payload: { kind: 'counter', price: 140000, note: 'أقل قليلًا' } });
      assert.equal(round.statusCode, 200, round.body);
      const d12 = await get(app, contractor, `/api/v1/requests/${req}/applications/me`);
      assert.equal(d12.statusCode, 200);
      assert.ok('thread' in d12.json() && 'changes' in d12.json() && 'schedule' in d12.json(), 'additive: every field the old reader answered is still there');
    } finally { await app.close(); }
  });
});
