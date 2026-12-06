// منصة مقاولون — offrw B1 over HTTP, against the database (migration 0512): the round door's new body, its refusals by code, the closed-state
// codes by the quote's status, the first send's lock, the offer's message limit, the notice's offer id, and the previous API's SQL against the new
// schema. What the DOOR does is proved against it in backend/db/test/0512_*.test.mjs; this file proves the ROUTES and CORE: the order in which
// core takes its locks (a re-split round against a hire, a refusal and a rival's hire, both orders; two first sends), because a deadlock is a
// property of the whole path and not of a function.
//
// Every race here MAKES its overlap and PROVES it: a third connection holds the project's row, each request is started and seen WAITING on a lock
// (pg_locks, not granted) before the holder lets go, so a pass is the order of the locks and not the luck of the timing. A deadlock would end one
// side in 40P01, a 500, which every assertion below would show.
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
     VALUES ($1, $2, 'مشروع لاختبار جولة السعر وحجوزاتها', 'open', now(), now()) RETURNING id`, [customer.id, `p-b1-${process.pid}-${++n}`]);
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

/** LINE-AMOUNTS-PIN: the column's own digits, as TEXT (`amount::text`, `price::text`), never read through a JS number that could hide a rounding. */
const linesText = async (q: string) => (await owner!.query(
  'SELECT ordinal::int AS ordinal, amount::text AS amount FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const priceText = async (q: string) => String((await owner!.query('SELECT price::text AS p FROM applications WHERE id = $1', [q])).rows[0].p);
/** Everything a refused round could have moved: the talk (its rows, as text), the offer's price and state, and every part's amount. */
const standing = async (q: string) => ({
  rounds: (await owner!.query('SELECT ordinal, kind::text AS kind, price::text AS price, by_role::text AS by FROM negotiation_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows,
  price: await priceText(q), lines: await linesText(q),
  state: (await owner!.query('SELECT negotiation::text AS n, status::text AS s FROM applications WHERE id = $1', [q])).rows[0] });
/** A pending offer of 200,000 priced in PARTS (120,000 + 80,000), the shape 0515's door holds a counter to. */
async function partsOffer(req: string, who: Who = contractor): Promise<string> {
  const q = await quote(req, who, 200000);
  await owner!.query("UPDATE applications SET price_mode = 'parts', filed_price = 200000 WHERE id = $1", [q]);
  await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 120000), ($1, 2, 'مواد', 80000)", [q]);
  return q;
}

describe('D15 — the round with its amounts, by key (0512)', () => {
  test('API-RD: the old whole-list body is reduced to its amounts: a title, a day count or a note it carries overwrites nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000, [80000, 70000, 50000]);
      const before_ = await stagesOf(q);
      assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 180000, note: 'ميزانيتي ١٨٠' })).statusCode, 200);
      // The contractor's counter as an old build sends it: every milestone whole, with a new title and days it never meant to change.
      const r = await round(app, contractor, req, q, { kind: 'counter', price: 190000, note: 'خصم', proposedStages: [
        { stageKey: 's1', title: 'عنوان جديد', amount: 75000, durationDays: 99, note: 'ملاحظة أخرى' },
        { stageKey: 's2', title: 'عنوان آخر', amount: 65000 }, { stageKey: 's3', title: 'ثالث', amount: 50000 }] });
      assert.equal(r.statusCode, 200, r.body);
      const after_ = await stagesOf(q);
      assert.deepEqual(after_.map((s) => s.amount), [75000, 65000, 50000]);
      assert.deepEqual(after_.map(({ amount, ...rest }) => rest), before_.map(({ amount, ...rest }) => rest), 'a title, days or a note was overwritten by the old body');
      assert.equal(await priceOf(q), 190000);
    } finally { await app.close(); }
  });

  test('API-RD: the new body: stageAmounts and lineAmounts by key, a changed key set is a named 409, nothing written', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000, [80000, 70000, 50000]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 120000), ($1, 2, 'مواد', 80000)", [q]);
      const ok = [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 70000 }, { stageKey: 's3', amount: 50000 }];
      const body = { kind: 'counter', price: 190000, note: 'خصم', stageAmounts: ok, lineAmounts: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }] };
      assert.deepEqual(refusal(await round(app, contractor, req, q, { ...body, stageAmounts: ok.slice(0, 2) })), CONFLICT('stages_changed', 'stageAmounts'));
      assert.deepEqual(refusal(await round(app, contractor, req, q, { ...body, lineAmounts: [{ ordinal: 1, amount: 110000 }] })), CONFLICT('lines_changed', 'lineAmounts'));
      assert.deepEqual(await rows(q), []); assert.equal(await priceOf(q), 200000);
      assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [80000, 70000, 50000]);
      const r = await round(app, contractor, req, q, body);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [70000, 70000, 50000]);
      assert.deepEqual((await owner!.query('SELECT amount::float AS a FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows.map((x) => x.a), [110000, 80000]);
      assert.deepEqual(await rows(q), [{ ordinal: 1, kind: 'counter', price: 190000, d: 0 }]);
      // A customer sending the lists is a stranger to the quote (404); a decline ignores them.
      assert.equal((await round(app, customer, req, q, { kind: 'declined', stageAmounts: [{ stageKey: 'x', amount: 1 }], lineAmounts: [{ ordinal: 7, amount: 1 }] })).statusCode, 200, 'a decline ignores the lists');
      const q2 = await quote(await project(), contractor, 100000, [100000]);
      const req2 = (await owner!.query('SELECT request_id AS r FROM applications WHERE id = $1', [q2])).rows[0].r as string;
      assert.deepEqual(refusal(await round(app, customer, req2, q2, { kind: 'counter', price: 90000, note: 'x', stageAmounts: [{ stageKey: 's1', amount: 90000 }] })), { status: 404, code: 'not_found' });
      // The wire's own refusals: a malformed list is a 400 with the field, not a 500.
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 1, note: 'x', stageAmounts: [{ stageKey: 's1' }] })).statusCode, 400);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 1, note: 'x', lineAmounts: [{ ordinal: 21, amount: 5 }] })).statusCode, 400);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 1, note: 'x', seenRounds: -1 })).statusCode, 400);
    } finally { await app.close(); }
  });

  test('API-RD: a parts price whose lines do not add up to the price a round sets is lines_mismatch (422), and the round goes back with them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000);
      await owner!.query("UPDATE applications SET price_mode = 'parts', filed_price = 200000 WHERE id = $1", [q]);
      await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 120000), ($1, 2, 'مواد', 80000)", [q]);
      const bad = { kind: 'counter', price: 190000, note: 'خصم', lineAmounts: [{ ordinal: 1, amount: 120000 }, { ordinal: 2, amount: 80000 }] };
      assert.deepEqual(refusal(await round(app, contractor, req, q, bad)), { status: 422, code: 'lines_mismatch', field: 'priceLines' });
      assert.deepEqual(await rows(q), [], 'the round stayed');
      assert.equal(await priceOf(q), 200000);
      const r = await round(app, contractor, req, q, { ...bad, lineAmounts: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }] });
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(await priceOf(q), 190000);
    } finally { await app.close(); }
  });

  // LINE-AMOUNTS-PIN (offrw MONEY B5). A part's amount the route's schema takes (`exclusiveMinimum: 0`) can still round to NOTHING at the halala, and the column
  // (numeric(12,2), CHECK > 0) would answer that with a 500 if the door did not refuse first. application_round (0521, line 1124 `round(amount, 2) <= 0`, raised at 1125 as
  // CONSTRAINT `line_amount`) refuses it BEFORE anything is written, core maps it to the `line_amount` outcome, and the route answers 422 `line_amount` on `lineAmounts`
  // (request-routes.ts, the rounds route). «Below one halala» is a half: the door ROUNDS, so what is refused is what rounds to zero (under 0.005), and 0.005 to 0.0099 is
  // stored as 0.01 (the last row of this group).
  const SUB_HALALA: ReadonlyArray<readonly [number, number]> = [[0.004, 99.996], [0.0049, 99.9951], [1e-7, 99.9999999]];
  const LINE_AMOUNT = { status: 422, code: 'line_amount', field: 'lineAmounts' };
  test('API-RD-HALALA (LINE-AMOUNTS-PIN): a counter whose part is under half a halala (0.004, 0.0049, 1e-7), in either place, is 422 line_amount on lineAmounts and writes nothing; the same body with the part at 0.01 is 200', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await partsOffer(req);
      const before_ = await standing(q);
      assert.deepEqual([before_.rounds.length, before_.price, before_.lines.length], [0, '200000.00', 2], 'the fixture: no round, 200000.00, two parts');
      // Every body below is otherwise whole: the contractor's own open offer, a price above zero that is not the one on the table, a message, the two parts adding
      // up to the round's price (100) and naming the offer's two places. The ONLY thing wrong with it is the amount, and the 0.01 control at the end sends the same
      // body with that one part mended.
      for (const [small, rest] of SUB_HALALA) {
        for (const [what, parts] of [['first', [{ ordinal: 1, amount: small }, { ordinal: 2, amount: rest }]], ['second', [{ ordinal: 1, amount: rest }, { ordinal: 2, amount: small }]]] as const) {
          const res = await round(app, contractor, req, q, { kind: 'counter', price: 100, note: 'خصم', lineAmounts: parts });
          assert.deepEqual(refusal(res), LINE_AMOUNT, `${small} as the ${what} part: ${res.body}`);
          assert.deepEqual(await standing(q), before_, `${small} as the ${what} part: the refused round moved the talk, the price or a part`);
        }
      }
      const ok = await round(app, contractor, req, q, { kind: 'counter', price: 100, note: 'خصم', lineAmounts: [{ ordinal: 1, amount: 0.01 }, { ordinal: 2, amount: 99.99 }] });
      assert.equal(ok.statusCode, 200, `the control, the same body with the part at 0.01: ${ok.body}`);
      const after_ = await standing(q);
      assert.deepEqual(after_.lines, [{ ordinal: 1, amount: '0.01' }, { ordinal: 2, amount: '99.99' }]);
      assert.equal(after_.rounds.length, 1);
    } finally { await app.close(); }
  });

  test('API-RD-HALALA (LINE-AMOUNTS-PIN): an ACCEPTANCE that re-splits the parts is held to the same amount (the check is not the counter\'s alone): 422 line_amount, the counter stays unanswered; 0.01 is 200 and the offer is agreed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await partsOffer(req);
      assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 80, note: 'ميزانيتي' })).statusCode, 200);
      const before_ = await standing(q);
      assert.deepEqual([before_.rounds.length, before_.state], [1, { n: 'countered', s: 'pending' }], 'the fixture: the customer\'s counter of 80 is waiting for its answer');
      for (const [small, rest] of [[0.004, 79.996], [0.0049, 79.9951]] as const) {
        const res = await round(app, contractor, req, q, { kind: 'accepted', lineAmounts: [{ ordinal: 1, amount: small }, { ordinal: 2, amount: rest }] });
        assert.deepEqual(refusal(res), LINE_AMOUNT, `${small}: ${res.body}`);
        assert.deepEqual(await standing(q), before_, `${small}: the refused acceptance moved the talk, the price or a part`);
      }
      const ok = await round(app, contractor, req, q, { kind: 'accepted', lineAmounts: [{ ordinal: 1, amount: 0.01 }, { ordinal: 2, amount: 79.99 }] });
      assert.equal(ok.statusCode, 200, `the control, the same acceptance with the part at 0.01: ${ok.body}`);
      const after_ = await standing(q);
      assert.deepEqual([after_.state.n, after_.price, after_.rounds.length], ['agreed', '80.00', 2]);
      assert.deepEqual(after_.lines, [{ ordinal: 1, amount: '0.01' }, { ordinal: 2, amount: '79.99' }]);
    } finally { await app.close(); }
  });

  test('API-RD-HALALA (LINE-AMOUNTS-PIN): 0.01, 0.07 and 19.99 are stored EXACTLY, read back as text (0.07 and 19.99 are the two a binary float gets wrong)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Each amount is sent as a JSON number (what the app sends) and its expected text is written out, never computed from the number.
      for (const [a, b, wantA, wantB] of [[0.01, 99.99, '0.01', '99.99'], [0.07, 99.93, '0.07', '99.93'], [19.99, 80.01, '19.99', '80.01']] as const) {
        const req = await project(); const q = await partsOffer(req);
        const res = await round(app, contractor, req, q, { kind: 'counter', price: 100, note: 'خصم', lineAmounts: [{ ordinal: 1, amount: a }, { ordinal: 2, amount: b }] });
        assert.equal(res.statusCode, 200, `${a} + ${b}: ${res.body}`);
        assert.deepEqual(await linesText(q), [{ ordinal: 1, amount: wantA }, { ordinal: 2, amount: wantB }], `${a} was not stored as sent`);
        assert.equal(await priceText(q), '100.00');
      }
    } finally { await app.close(); }
  });

  test('API-RD-HALALA (LINE-AMOUNTS-PIN): a part that ROUNDS UP to one halala is not refused: 0.0099 and 0.005 are stored as 0.01 (the door rounds to the halala, it does not cut)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [small, rest] of [[0.0099, 99.9901], [0.005, 99.99]] as const) {
        const req = await project(); const q = await partsOffer(req);
        const res = await round(app, contractor, req, q, { kind: 'counter', price: 100, note: 'خصم', lineAmounts: [{ ordinal: 1, amount: small }, { ordinal: 2, amount: rest }] });
        assert.equal(res.statusCode, 200, `${small}: ${res.body}`);
        assert.deepEqual(await linesText(q), [{ ordinal: 1, amount: '0.01' }, { ordinal: 2, amount: '99.99' }], `${small} rounds to 0.01`);
      }
    } finally { await app.close(); }
  });

  // THE REVIEW'S HIGH-1. A parts-priced offer with dated milestones is a shape today's form makes (the price is the lines' total, the
  // milestones divide it). Today's app has no line amounts on a round: its sheet re-splits the MILESTONES and sends the whole list
  // (`proposedStages`). Core reduces that to stageAmounts, so amounts were "sent" and the terms check held the lines (200,000) to the new
  // price (180,000): 422 lines_mismatch on a counter and an acceptance the contractor has no way to fix. The lines are held to the new price
  // only when the round re-split THEM (lineAmounts); until the app sends them, a round of milestones alone is what it was before 0512.
  test('API-RD-TODAY (0515): an old build\'s acceptance and counter on a parts-priced offer WITH milestones, no lineAmounts, are 422 lines_mismatch; lineAmounts that add up are 200; ones that do not are lines_mismatch', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const day = async (k: number) => (await owner!.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [k])).rows[0].d as string;
      /** A pending offer of 200,000 in parts (120,000 + 80,000), dated, with three milestones 80/70/50 (as the form makes it). */
      async function partsOffer(req: string): Promise<string> {
        const q = await quote(req, contractor, 200000);
        await etl("UPDATE applications SET starts_on = $2::date, ends_on = $3::date, price_mode = 'parts', filed_price = 200000 WHERE id = $1", [q, await day(10), await day(40)]);
        for (const [i, [amount, end]] of ([[80000, 20], [70000, 30], [50000, 40]] as const).entries())
          await etl('INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on) VALUES ($1, $2, $3, $4, $5, 10, $6, $7::date)',
            [q, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount, '', await day(end)]);
        await etl("INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, 1, 'مصنعية', 120000), ($1, 2, 'مواد', 80000)", [q]);
        return q;
      }
      // What today's app sends (quotes_api.dart roundToApi + stagesToApi): the whole milestone list, re-split to the round's price.
      const whole = (a: number, b: number, c: number) => [
        { stageKey: 's1', title: 'المرحلة 1', amount: a, durationDays: 10, note: '' },
        { stageKey: 's2', title: 'المرحلة 2', amount: b, durationDays: 10, note: '' },
        { stageKey: 's3', title: 'المرحلة 3', amount: c, durationDays: 10, note: '' }];
      // 0515 (B3, the plan's OD9): the DOOR now holds a contractor's counter and acceptance on a PARTS price to its lines whether or not the call sent them. An old build,
      // which re-splits the milestones alone, is refused `lines_mismatch` (a sentence it has; harmless, and the new app sends the lines); the new body, with lines that add up, passes.
      const r1 = await project(), q1 = await partsOffer(r1);
      assert.equal((await round(app, customer, r1, q1, { kind: 'counter', price: 180000, note: 'ميزانيتي' })).statusCode, 200);
      assert.deepEqual(refusal(await round(app, contractor, r1, q1, { kind: 'accepted', proposedStages: whole(70000, 60000, 50000) })), { status: 422, code: 'lines_mismatch', field: 'priceLines' },
        'an old build\'s acceptance on a parts price: no lines, so they do not add up to the accepted price');
      assert.equal(await priceOf(q1), 200000, 'the refused acceptance moved nothing');
      assert.equal((await rows(q1)).length, 1, 'and recorded nothing');
      const acc = await round(app, contractor, r1, q1, { kind: 'accepted', stageAmounts: [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 60000 }, { stageKey: 's3', amount: 50000 }],
        lineAmounts: [{ ordinal: 1, amount: 100000 }, { ordinal: 2, amount: 80000 }] });
      assert.equal(acc.statusCode, 200, `the acceptance: ${acc.body}`);
      assert.equal(await priceOf(q1), 180000);
      assert.deepEqual((await stagesOf(q1)).map((x) => x.amount), [70000, 60000, 50000]);
      assert.deepEqual((await owner!.query('SELECT amount::float AS a FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q1])).rows.map((x) => x.a), [100000, 80000],
        'the lines were re-split to the accepted price');
      // The contractor's own new price: the same, by the old body and by the new one.
      const r2 = await project(), q2 = await partsOffer(r2);
      assert.deepEqual(refusal(await round(app, contractor, r2, q2, { kind: 'counter', price: 190000, note: 'خصم', proposedStages: whole(70000, 70000, 50000) })),
        { status: 422, code: 'lines_mismatch', field: 'priceLines' });
      const c = await round(app, contractor, r2, q2, { kind: 'counter', price: 190000, note: 'خصم', stageAmounts: [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 70000 }, { stageKey: 's3', amount: 50000 }],
        lineAmounts: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }] });
      assert.equal(c.statusCode, 200, `the counter: ${c.body}`);
      assert.equal(await priceOf(q2), 190000);
      // The control: lines that do not add up are still lines_mismatch, and the round goes back.
      const r3 = await project(), q3 = await partsOffer(r3);
      assert.deepEqual(refusal(await round(app, contractor, r3, q3, { kind: 'counter', price: 190000, note: 'خصم', stageAmounts: [{ stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 70000 }, { stageKey: 's3', amount: 50000 }],
        lineAmounts: [{ ordinal: 1, amount: 120000 }, { ordinal: 2, amount: 80000 }] })), { status: 422, code: 'lines_mismatch', field: 'priceLines' });
      assert.deepEqual(await rows(q3), [], 'the refused round stayed');
    } finally { await app.close(); }
  });

  test('API-RD: a decline carries no number — its price and days are dropped before the call; the quote and its days do not move', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000);
      await owner!.query('UPDATE applications SET duration_days = 45 WHERE id = $1', [q]);
      assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 180000, note: 'ميزانيتي' })).statusCode, 200);
      assert.equal((await round(app, contractor, req, q, { kind: 'declined', price: 1, durationDays: 9 })).statusCode, 200);
      assert.equal(await priceOf(q), 200000);
      assert.deepEqual(await rows(q), [{ ordinal: 1, kind: 'counter', price: 180000, d: 0 }, { ordinal: 2, kind: 'declined', price: 0, d: 0 }]);
      assert.equal(Number((await owner!.query('SELECT duration_days FROM applications WHERE id = $1', [q])).rows[0].duration_days), 45);
    } finally { await app.close(); }
  });

  test('API-RD, talk_moved: seenRounds that is not the talk\'s is a 409 reason of its own, nothing written; the right number goes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 190000, note: 'خصم', seenRounds: 0 })).statusCode, 200);
      assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter', price: 150000, note: 'ميزانيتي', seenRounds: 0 })), CONFLICT('talk_moved'));
      assert.equal((await rows(q)).length, 1);
      assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 150000, note: 'ميزانيتي', seenRounds: 1 })).statusCode, 200);
    } finally { await app.close(); }
  });

  test('API-RD, contractor_away: a suspended contractor is not answered or countered by the customer, and a decline passes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, second, 200000);
      assert.equal((await round(app, second, req, q, { kind: 'counter', price: 190000, note: 'خصم' })).statusCode, 200);
      await owner!.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [second.id]);
      try {
        assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter', price: 150000, note: 'ميزانيتي' })), CONFLICT('contractor_away'));
        assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'accepted' })), CONFLICT('contractor_away'));
        assert.equal((await rows(q)).length, 1);
        assert.equal((await round(app, customer, req, q, { kind: 'declined' })).statusCode, 200, 'a decline passes');
      } finally { await owner!.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [second.id]); }
    } finally { await app.close(); }
  });
});

describe('D15 — the closed-state codes, by the quote\'s status, to its contractor (0512, case 7.5; the review\'s MEDIUM-1)', () => {
  test('API-RD-CLOSED-CODES: refused, withdrawn, passed over by another\'s hire and hired each answer the CONTRACTOR by their own reason; the CUSTOMER keeps the generic not_pending', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const body = { kind: 'counter', price: 150000, note: 'سعر جديد' };
      // Those four are the CONTRACTOR's sentences («سحبت عرضك…», «قبل العميل عرضك…»): said to the customer who counters an offer the
      // contractor withdrew they would read «you withdrew your offer». The customer is answered as before 0512: not_pending.
      const NOT_PENDING = CONFLICT('not_pending');
      const refused = await project(), qRefused = await quote(refused, contractor, 200000);
      assert.equal((await decide(app, refused, qRefused, 'rejected')).statusCode, 200);
      assert.deepEqual(refusal(await round(app, contractor, refused, qRefused, { ...body, price: 170000 })), CONFLICT('quote_refused'));
      assert.deepEqual(refusal(await round(app, customer, refused, qRefused, body)), NOT_PENDING, 'the customer who refused it');

      const withdrawn = await project(), qWithdrawn = await quote(withdrawn, contractor, 200000);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${withdrawn}/applications/me`, headers: contractor.headers })).statusCode, 204);
      assert.deepEqual(refusal(await round(app, contractor, withdrawn, qWithdrawn, { ...body, price: 170000 })), CONFLICT('quote_withdrawn'));
      assert.deepEqual(refusal(await round(app, customer, withdrawn, qWithdrawn, body)), NOT_PENDING, 'the customer of an offer the contractor withdrew');

      const hired = await project(), qHired = await quote(hired, contractor, 200000), qRival = await quote(hired, rival, 180000);
      assert.equal((await decide(app, hired, qHired, 'approved')).statusCode, 200);
      assert.deepEqual(refusal(await round(app, contractor, hired, qHired, body)), CONFLICT('already_approved'));
      assert.deepEqual(refusal(await round(app, customer, hired, qHired, { ...body, price: 140000 })), NOT_PENDING, 'the customer who hired it, from another device');
      assert.deepEqual(refusal(await round(app, rival, hired, qRival, { ...body, price: 170000 })), CONFLICT('not_picked'), 'the rival was passed over by the hire');
      assert.deepEqual(refusal(await round(app, customer, hired, qRival, { ...body, price: 160000 })), NOT_PENDING, 'the customer of the offer their hire passed over');
    } finally { await app.close(); }
  });
});

describe('the locks of a round and of a first send, both orders (0512, H1, H-5)', () => {
  /** How many backends are queued on a lock right now in THIS database. pg_locks is cluster-wide (a probe waiting in a second database of
   *  the same container counted, and the review's run failed a test that passes alone, LOW-5), and its `database` column is NULL for the
   *  waiter on a transaction id (the FIRST waiter; the second waits on the tuple, with its database set), so a filter on it would miss that waiter: the backend's own
   *  database is read from pg_stat_activity, which shows the owner every session's pid and database. */
  const queued = async (): Promise<number> => Number((await owner!.query(
    `SELECT count(DISTINCT l.pid)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE NOT l.granted AND a.datname = current_database()`)).rows[0].n);
  const waitQueued = async (k: number): Promise<boolean> => { for (let i = 0; i < 300; i++) { if (await queued() >= k) return true; await sleep(50); } return false; };
  /** A third connection that holds the project's row, as another door in the middle of its work does. */
  async function holding(req: string): Promise<pg.Client> {
    const c = new pg.Client({ connectionString: CONN }); await c.connect();
    await c.query('BEGIN'); await c.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [req]);
    return c;
  }
  const settled = async <T,>(...ps: Promise<T>[]) => Promise.race([Promise.all(ps), sleep(20000, undefined, { ref: false }).then(() => { throw new Error('the requests never finished'); })]);

  const OLD_BODY = { kind: 'counter', price: 190000, note: 'خصم', proposedStages: [
    { stageKey: 's1', title: 'المرحلة 1', amount: 70000 }, { stageKey: 's2', title: 'المرحلة 2', amount: 70000 }, { stageKey: 's3', title: 'المرحلة 3', amount: 50000 }] };
  const NEW_BODY = { kind: 'counter', price: 190000, note: 'خصم', stageAmounts: [
    { stageKey: 's1', amount: 70000 }, { stageKey: 's2', amount: 70000 }, { stageKey: 's3', amount: 50000 }] };
  const others = [
    { name: 'a hire', go: (app: Server, req: string, q: string, _qr: string) => decide(app, req, q, 'approved'), reason: 'already_approved' },
    { name: 'a refusal', go: (app: Server, req: string, q: string, _qr: string) => decide(app, req, q, 'rejected'), reason: 'quote_refused' },
    { name: 'a rival\'s hire', go: (app: Server, req: string, _q: string, qr: string) => decide(app, req, qr, 'approved'), reason: 'not_picked' },
  ];
  for (const [bodyName, body] of [['the old whole-list body (an old build\'s)', OLD_BODY], ['the new body', NEW_BODY]] as const) {
    for (const o of others) {
      for (const order of ['the round first', 'the other first'] as const) {
        test(`API-LOCK: a re-split round and ${o.name}, ${order}, ${bodyName}: both queued behind the project, no deadlock, named outcomes`, async (t) => {
          if (needDb(t)) return; const app = serve();
          try {
            const req = await project(); const q = await quote(req, contractor, 200000, [80000, 70000, 50000]), qr = await quote(req, rival, 180000);
            const mine = () => round(app, contractor, req, q, body), theirs = () => o.go(app, req, q, qr);
            const hold = await holding(req);
            const [firstGo, secondGo] = order === 'the round first' ? [mine, theirs] : [theirs, mine];
            let first: Promise<{ statusCode: number; body: string; json(): any }>, second: typeof first;
            try {
              first = firstGo();
              assert.equal(await waitQueued(1), true, 'the first request was not seen waiting for the project');
              second = secondGo();
              assert.equal(await waitQueued(2), true, 'the second request was not seen waiting: the overlap was not made');
            } finally { await hold.query('COMMIT'); await hold.end(); }
            const [a, b] = await settled(first, second);
            const [roundRes, otherRes] = order === 'the round first' ? [a, b] : [b, a];
            assert.notEqual(roundRes.statusCode, 500, `the round: ${roundRes.body}`);
            assert.notEqual(otherRes.statusCode, 500, `${o.name}: ${otherRes.body}`);
            // 0515: the contractor's counter, filed first, WAITS for the customer: the hire that came second is `answer_first` (named, the quote stays pending). Every other pair is as before.
            if (o.name === 'a hire' && order === 'the round first') assert.deepEqual(refusal(otherRes), CONFLICT('answer_first'), `${o.name}: ${otherRes.body}`);
            else assert.equal(otherRes.statusCode, 200, `${o.name}: ${otherRes.body}`);
            if (order === 'the round first') {
              assert.equal(roundRes.statusCode, 200, `the round, first: ${roundRes.body}`);
              assert.equal(await priceOf(q), 190000, 'the round that came first stands');
              assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [70000, 70000, 50000]);
            } else {
              assert.deepEqual(refusal(roundRes), CONFLICT(o.reason), 'the round after the decision answers by the quote\'s own state');
              assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [80000, 70000, 50000], 'a refused round left its amounts');
              assert.equal(await priceOf(q), 200000);
            }
          } finally { await app.close(); }
        });
      }
    }
  }

  test('API-LOCK-5 (DB-LOCK-5): two first sends on one project, by two contractors, released together: both are filed, none deadlocks', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const hold = await holding(req);
      const send = (who: Who) => app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: { message: 'عرضي', price: 100000 } });
      let a: ReturnType<typeof send>, b: ReturnType<typeof send>;
      try {
        a = send(contractor); assert.equal(await waitQueued(1), true, 'the first send was not seen waiting');
        b = send(second); assert.equal(await waitQueued(2), true, 'the second send was not seen waiting');
      } finally { await hold.query('COMMIT'); await hold.end(); }
      const [x, y] = await settled(a, b);
      assert.deepEqual([x.statusCode, y.statusCode], [200, 200], `${x.body} ${y.body}`);
      assert.deepEqual([x.json().isNew, y.json().isNew], [true, true]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM applications WHERE request_id = $1', [req])).rows[0].count), 2);
      assert.equal(Number((await owner!.query('SELECT applications_count FROM requests WHERE id = $1', [req])).rows[0].applications_count), 2, 'the counter moved once per quote');
    } finally { await app.close(); }
  });

  test('API-LOCK-5: one contractor sending twice at once (two devices): one quote is made and the other send reads it and is quote_sent_once — no 500', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      const hold = await holding(req);
      const send = (price: number) => app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرضي', price } });
      let a: ReturnType<typeof send>, b: ReturnType<typeof send>;
      try {
        a = send(100000); assert.equal(await waitQueued(1), true, 'the first send was not seen waiting');
        b = send(110000); assert.equal(await waitQueued(2), true, 'the second send was not seen waiting');
      } finally { await hold.query('COMMIT'); await hold.end(); }
      const [x, y] = await settled(a, b);
      // 0515: a quote is SENT once. The loser queued behind the project, read the winner's committed quote and is `quote_sent_once`.
      assert.deepEqual([x.statusCode, y.statusCode].sort(), [200, 409], `${x.body} ${y.body}`);
      assert.deepEqual(refusal([x, y].find((r) => r.statusCode === 409)!), CONFLICT('quote_sent_once'));
      assert.equal(Number((await owner!.query('SELECT count(*) FROM applications WHERE request_id = $1', [req])).rows[0].count), 1);
    } finally { await app.close(); }
  });
});

describe('the offer\'s message limit and the notice\'s offer id (0512)', () => {
  test('API-MSG: the first send\'s message is at most 500 code points (not UTF-16 units): 500 pass with marks and emoji, 501 is a 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Three code points a unit — a letter, its combining fatha, an emoji (two UTF-16 units): 166 units and two more letters are 500.
      const unit = 'مَ😀';
      const at500 = unit.repeat(166) + 'اب', at501 = at500 + 'ا';
      assert.deepEqual([[...at500].length, [...at501].length, at500.length], [500, 501, 666]);
      const send = async (message: string) => app.inject({ method: 'PUT', url: `/api/v1/requests/${await project()}/applications/me`, headers: contractor.headers, payload: { message, price: 100000 } });
      const ok = await send(at500);
      assert.equal(ok.statusCode, 200, ok.body);
      const over = await send(at501);
      assert.equal(over.statusCode, 400, over.body);
      assert.equal(over.json().error.code, 'validation_failed');
    } finally { await app.close(); }
  });

  test('API-NT: a round\'s notice reaches the other side\'s inbox with the id of the OFFER, the isolate round the message, the halalas; every other notice reads null', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor, 200000);
      assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 1000.5, note: 'abc 12' })).statusCode, 200);
      const inbox = await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: customer.headers });
      assert.equal(inbox.statusCode, 200, inbox.body);
      const items = inbox.json().items as { title: string; body: string; targetId: string | null; applicationId: string | null }[];
      const mine = items.find((x) => x.title === 'عرض مقابل جديد' && x.targetId === req);
      assert.ok(mine, JSON.stringify(items));
      assert.equal(mine!.applicationId, q);
      assert.ok(mine!.body.endsWith(`1,000.50 ريال — "${String.fromCodePoint(0x2068)}abc 12${String.fromCodePoint(0x2069)}"`), mine!.body);
      // A notice about no offer reads null (the field is on every row, never absent).
      await owner!.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', 'مرحبًا', 'ليس عن عرض')", [customer.id]);
      const again = (await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: customer.headers })).json().items as { title: string; applicationId: string | null }[];
      assert.equal(again.find((x) => x.title === 'مرحبًا')?.applicationId, null);
      // The contractor, who made the counter, is told nothing of it.
      const own = (await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: contractor.headers })).json().items as { title: string; targetId: string | null }[];
      assert.equal(own.filter((x) => x.title === 'عرض مقابل جديد' && x.targetId === req).length, 0, 'the actor was told of their own counter');
    } finally { await app.close(); }
  });
});

describe('the previous API\'s SQL against the new schema (API-OLDCALL-ROUND, 0512)', () => {
  /** The statements core ran before 0512, as the app role signed in, in one transaction. */
  async function asOld<T>(who: Who, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await pool!.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who.id]);
      const out = await work(c); await c.query('COMMIT'); return out;
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
  test('API-OLDCALL-ROUND: quote_stages_set, the five-argument round, and quote_terms_check with two arguments still resolve and do what they did', async (t) => {
    if (needDb(t)) return;
    const req = await project(); const q = await quote(req, contractor, 200000, [80000, 70000, 50000]);
    // The old fileRound: the re-split first (in the round's savepoint), then the door with five arguments, then the check with two.
    await asOld(customer, async (c) => { await c.query("SELECT application_round($1, 'counter'::round_kind, $2, $3, $4)", [q, 180000, 0, 'ميزانيتي']); });
    await asOld(contractor, async (c) => {
      await c.query('SAVEPOINT quote_round');
      const st = await c.query("SELECT outcome FROM quote_stages_set($1, $2::jsonb)", [req, JSON.stringify([
        { stageKey: 's1', title: 'المرحلة 1', amount: 70000 }, { stageKey: 's2', title: 'المرحلة 2', amount: 60000 }, { stageKey: 's3', title: 'المرحلة 3', amount: 50000 }])]);
      assert.equal(st.rows[0].outcome, 'set');
      const r = await c.query("SELECT application_round($1, 'accepted'::round_kind, $2, $3, $4) AS negotiation", [q, 0, 0, '']);
      assert.equal(r.rows[0].negotiation, 'agreed');
      await c.query('SELECT quote_terms_check($1, false)', [q]);
      await c.query('RELEASE SAVEPOINT quote_round');
    });
    assert.equal(await priceOf(q), 180000);
    assert.deepEqual((await stagesOf(q)).map((s) => s.amount), [70000, 60000, 50000]);
    // The old D13: quote_terms_check($1, $2) after a save.
    await asOld(contractor, async (c) => { await c.query('SELECT quote_terms_check($1, $2)', [q, true]); });
  });
});
