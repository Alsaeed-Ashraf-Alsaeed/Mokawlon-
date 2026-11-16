// منصة مقاولون — «ملغي» on a project's page: when the customer cancelled it (0390's `requests.cancelled_at`), told to its
// PARTIES ALONE. The owner, 9-10 Nov: a project the customer cancelled says so, on the project and in its chat, on both sides
// ("rate when done OR cancelled, both sides"); the app lane (mokawlon-25, 10 Nov) asked for the field on D2 — the one read the
// project page and the chat room both reach a project by — and set the conditions this file keeps.
//
// WHAT IS PROVED, over HTTP and on the RAW BODY (a response schema strips what it does not name, so the handler's return value
// would prove nothing): a REAL cancelled project — hired through the doors (D13, D16) and cancelled through the door — read by
// six callers, and the answer compared BY VALUE with the row's own `cancelled_at`:
//   - the CUSTOMER and the contractor whose hire the cancel ended get that time, to the millisecond;
//   - a guest, a signed-in stranger, a contractor who quoted and was not hired, and a contractor hired and UN-HIRED earlier get
//     `null`, and the time (as the ISO string, to the second, and as the epoch) is nowhere in their bytes, under any key;
//   - a CONTROL for every state that is not a cancel — open, hired, merely closed — says `null` to all six, the customer and the
//     hired contractor included.
//
// THE PARTIES CHOSEN, which the app lane left to this lane: the customer, and the contractor(s) whose own hire the cancel
// ended — "hired only", the narrower of the two on offer, because who was hired and then cancelled is the parties' to know
// (0390's own line; the public page says «مغلق» to everyone). The mark of "ended by THIS cancel" is the hire's `cancelled_at`
// equal to the project's: request_cancel stamps both with one `now()` in one transaction. A contractor hired and un-hired
// EARLIER carries a cancelled hire of another time, and is not told.
//
// The doors are proved elsewhere (0390's db test; request-cancel.db.test.ts); this file proves what D2 says to whom.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { requestById, REQUEST_DETAIL_SCHEMA } from '../../core/src/request-detail.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552183912', HIRED = '+966552183913', APPLICANT = '+966552183914',
  OUTSIDER = '+966552183915', FORMER = '+966552183916';
const PHONES = [CUSTOMER, HIRED, APPLICANT, OUTSIDER, FORMER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, hired: Who, applicant: Who, outsider: Who, former: Who;
let city = 0, trade = 0;
const store: ObjectStore = {
  name: 'fake', async delete() {}, async move() {}, async settle() {},
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head() { return null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل الشريط', false);
    hired = await signIn(HIRED, 'مقاول مُعيَّن', true);
    applicant = await signIn(APPLICANT, 'مقاول قدّم عرضًا', true);
    outsider = await signIn(OUTSIDER, 'زائر مسجّل', false);
    former = await signIn(FORMER, 'مقاول سابق', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['ترميم حمامات شقة مع تغيير التمديدات كاملة', 'تركيب مظلات حديد مجلفن لموقف سيارتين', 'دهان واجهة فيلا من دورين مع المعالجة',
  'عزل مائي لخزان علوي وسطح الملحق الخارجي', 'تبليط حوش خارجي بحجر طبيعي مع التصريف', 'تمديد كهرباء كاملة لملحق جديد من غرفتين',
  'تركيب مطبخ ألمنيوم جديد مع سطح رخام', 'صيانة شبكة سباكة قديمة وتغيير السخانات', 'بناء سور خارجي بارتفاع ثلاثة أمتار',
  'تجديد دورتي مياه مع عزل الأرضيات بالكامل', 'تشطيب شقة جديدة من الصفر مع الجبس والدهان', 'بناء ملحق خارجي غرفة ودورة مياه',
  'تركيب واجهة كلادينج لمبنى تجاري صغير', 'تنسيق حديقة منزلية مع شبكة ري بالتنقيط'];
for (const j of JOBS) assert.ok(j.length >= 20, `D3 takes twenty characters at least: ${j}`);
let n = 0;

/** A project posted through D3 and opened — three days ago, so no other stamp in its page can be the cancel's. */
async function open(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const id = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now() - interval '3 days', reviewed_at = now() - interval '3 days' WHERE id = $1", [id]);
  return id;
}
const quote = async (app: Server, who: Who, req: string, price: number): Promise<string> => {
  const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: { message: 'عرض', price } });
  assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
  return q.json().id as string;
};
const decide = async (app: Server, req: string, appId: string) => {
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${appId}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
};
/** Posted, quoted by HIRED, APPLICANT and FORMER, and HIRED hired (the others' quotes are rejected by the hire): in progress. */
async function hiredProject(app: Server): Promise<string> {
  const req = await open(app);
  const mine = await quote(app, hired, req, 1000);
  await quote(app, applicant, req, 900); await quote(app, former, req, 800);
  await decide(app, req, mine);
  return req;
}
/** A REAL cancel: a hired project, FORMER's hire of an earlier time (cancelled a day ago, by the customer), then the door. */
async function cancelledProject(app: Server): Promise<string> {
  const req = await hiredProject(app);
  await owner!.query(
    `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, cancel_reason)
     VALUES ($1, $2, $3, now() - interval '2 days', now() - interval '1 day', $2, 'un-hired earlier')`, [req, customer.id, former.id]);
  const c = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/cancel`, headers: customer.headers });
  assert.equal(c.statusCode, 200, JSON.stringify(c.json()));
  return req;
}

/** The six readers, and whether each is a party to a cancel. */
const readers = (): Array<[string, Record<string, string>, boolean]> => [
  ['a guest', APP, false],
  ['a signed-in stranger', outsider.headers, false],
  ['a contractor who quoted and was not hired', applicant.headers, false],
  ['a contractor hired and un-hired earlier', former.headers, false],
  ['the hired contractor', hired.headers, true],
  ['the customer', customer.headers, true],
];
const read = (app: Server, id: string, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers });

describe('«ملغي» on D2: when the customer cancelled the project, told to its parties alone', () => {
  test('a REAL cancel: the customer and the hire it ended read the time to the millisecond; the other four read null, and the time is nowhere in their bytes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await cancelledProject(app);
      const row = (await owner!.query('SELECT status::text AS status, cancelled_at FROM requests WHERE id = $1', [id])).rows[0];
      assert.equal(row.status, 'closed');
      assert.ok(row.cancelled_at instanceof Date, 'the fixture is not a real cancel: the row has no cancelled_at');
      const stamp = (row.cancelled_at as Date).toISOString(), epoch = String((row.cancelled_at as Date).getTime());
      // The un-hire of an earlier time exists and is a DIFFERENT stamp — or this test would not tell "ended by this cancel" from "ever hired".
      const earlier = (await owner!.query('SELECT cancelled_at FROM engagements WHERE request_id = $1 AND contractor_id = $2', [id, former.id])).rows[0];
      assert.notEqual((earlier.cancelled_at as Date).toISOString(), stamp, 'the earlier hire carries the cancel\'s own stamp');
      const live = (await owner!.query('SELECT cancelled_at FROM engagements WHERE request_id = $1 AND contractor_id = $2', [id, hired.id])).rows[0];
      assert.equal((live.cancelled_at as Date).toISOString(), stamp, 'the hire the cancel ended does not carry the project\'s stamp');

      for (const [who, headers, party] of readers()) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, who);
        const body = JSON.parse(res.body) as Record<string, unknown>;      // THE RAW BODY, parsed — not the handler's return
        assert.equal(body.status, 'closed', `${who}: the page no longer says «مغلق»`);
        assert.deepEqual(Object.keys(body).filter((k) => /cancel/i.test(k)), ['cancelledAt'], `${who}: the cancel is named under another key`);
        if (party) {
          assert.equal(body.cancelledAt, stamp, `${who}: told another time, or none`);
        } else {
          assert.equal(body.cancelledAt, null, `${who} is told when the project was cancelled`);
          for (const needle of [stamp, stamp.slice(0, 19), epoch]) {
            assert.ok(!res.body.includes(needle), `${who}: the cancel time (${needle.length} chars) is in the bytes under some key`);
          }
          assert.doesNotMatch(res.body.replace('"cancelledAt":null', ''), /cancel/i, `${who}: the bytes still mention a cancel`);
        }
      }
    } finally { await app.close(); }
  });

  test('CONTROL: a project that is NOT cancelled says null to all six — open, hired, and merely closed — the customer and the hired contractor included', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const openId = await open(app);
      const hiredId = await hiredProject(app);
      const closedId = await open(app);
      const closing = await app.inject({ method: 'POST', url: `/api/v1/requests/${closedId}/status`, headers: customer.headers, payload: { status: 'closed' } });
      assert.equal(closing.statusCode, 200, JSON.stringify(closing.json()));
      for (const [label, id, status] of [['open', openId, 'open'], ['hired', hiredId, 'inProgress'], ['merely closed', closedId, 'closed']] as const) {
        const row = (await owner!.query('SELECT status::text AS status, cancelled_at FROM requests WHERE id = $1', [id])).rows[0];
        assert.deepEqual([row.status, row.cancelled_at], [status, null], `${label}: the control is not what it says`);
        for (const [who, headers] of readers()) {
          const res = await read(app, id, headers);
          assert.equal(res.statusCode, 200, `${label}, ${who}`);
          const body = JSON.parse(res.body) as Record<string, unknown>;
          assert.equal(body.status, status, `${label}, ${who}`);
          assert.equal(body.cancelledAt, null, `${label}: ${who} is told of a cancel that never happened`);
        }
      }
    } finally { await app.close(); }
  });

  test('the answer that names the time is private to its caller: private, no-cache, varying on the credentials — for a party and for a guest alike', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await cancelledProject(app);
      for (const [who, headers] of [['the customer', customer.headers], ['a guest', APP]] as const) {
        const res = await read(app, id, headers);
        assert.match(String(res.headers['cache-control']), /private/, who);
        assert.doesNotMatch(String(res.headers['cache-control']), /public/, who);
        assert.match(String(res.headers.vary), /authorization/i, `${who}: a shared cache could hand a party's answer to another caller`);
      }
    } finally { await app.close(); }
  });

  // Declared, so the serialiser does not strip it (the oracle above reads it on the wire). Not `required`, like the other fields D2
  // gained later (customerBlockedByCaller, posterFirstName): the first test is what pins that the key is always sent.
  test('the response schema declares it, a string or null', () => {
    const declared = REQUEST_DETAIL_SCHEMA.properties.cancelledAt;
    assert.deepEqual([...declared.type].sort(), ['null', 'string']);
  });

  // The cost is part of the design (AGENTS.md): D2 is every project page, and a cancel is rare. The statement the caller makes is
  // captured and run under EXPLAIN (ANALYZE): the scalar subquery that reads the table for the time must not run for a project
  // that is not closed, and runs once for a closed one.
  test('COST: an open or hired project never reads `requests` again for the time; a closed one reads it once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const openId = await open(app);
      const hiredId = await hiredProject(app);
      const cancelledId = await cancelledProject(app);
      type PlanNode = { 'Relation Name'?: string; Alias?: string; 'Actual Loops'?: number; Plans?: PlanNode[] };
      const find = (node: PlanNode, out: PlanNode[] = []): PlanNode[] => {
        if (node['Relation Name'] === 'requests' && node.Alias === 'q') out.push(node);
        for (const p of node.Plans ?? []) find(p, out);
        return out;
      };
      const loops = async (who: Who, id: string): Promise<number[]> => {
        const sessionId = (await owner!.query(
          'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
        return withActor(pool!, { role: 'user' as const, accountId: who.id, sessionId }, async (tx) => {
          let call: { sql: string; params: unknown[] | undefined } | null = null;
          await requestById({ query: async (sql: string, params?: unknown[]) => {
            if (/FROM request_shown r/.test(sql)) call = { sql, params };
            return tx.query(sql, params);
          } }, id);
          assert.ok(call, 'D2 issued no statement of the page');
          const { sql, params } = call as { sql: string; params: unknown[] | undefined };
          const explained = await tx.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params);
          const plan = (explained.rows[0] as { 'QUERY PLAN': Array<{ Plan: PlanNode }> })['QUERY PLAN'][0].Plan;
          return find(plan).map((x) => Number(x['Actual Loops']));
        });
      };
      assert.deepEqual(await loops(customer, openId), [0], 'an open project\'s page reads the table for a cancel time it cannot have');
      assert.deepEqual(await loops(customer, hiredId), [0], 'a hired project\'s page reads the table for a cancel time it cannot have');
      assert.deepEqual(await loops(customer, cancelledId), [1], 'a closed project\'s page does not read the time exactly once');
      assert.deepEqual(await loops(outsider, cancelledId), [1], 'a stranger\'s read of a closed project differs from a party\'s');
    } finally { await app.close(); }
  });
});

describe('the site\'s location on D2: to the contractor with a LIVE hire alone (the owner, 16 Nov 2026: «only after the offer accepted»)', () => {
  /** A pin and a maps link on the project, set as the owner (the form writes both). */
  const pin = (id: string) => owner!.query(
    "UPDATE requests SET location = point(46.6753, 24.7136), location_url = 'https://maps.test/riyadh-pin' WHERE id = $1", [id]);

  test('a hired project: the hired contractor reads the pin (lat, lng in their order) and the link; the other five read null, and neither number nor the link is anywhere in their bytes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await hiredProject(app);
      await pin(id);
      // The un-hired-earlier hire: FORMER has an engagement on this project too, cancelled — it must not count.
      await owner!.query(
        `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, cancel_reason)
         VALUES ($1, $2, $3, now() - interval '2 days', now() - interval '1 day', $2, 'un-hired earlier')`, [id, customer.id, former.id]);
      for (const [who, headers] of readers()) {
        const res = await read(app, id, headers);
        assert.equal(res.statusCode, 200, who);
        const body = JSON.parse(res.body) as Record<string, unknown>;
        if (headers === hired.headers) {
          assert.deepEqual(body.siteLocation, { lat: 24.7136, lng: 46.6753, url: 'https://maps.test/riyadh-pin' }, who);
        } else {
          assert.equal(body.siteLocation, null, `${who} is told where the site is`);
          for (const needle of ['24.7136', '46.6753', 'maps.test']) {
            assert.ok(!res.body.includes(needle), `${who}: «${needle}» is in the bytes under some key`);
          }
        }
      }
    } finally { await app.close(); }
  });

  test('CONTROL: an OPEN project with a pin tells nobody, the contractors who quoted included; a CANCELLED hire ends it for the contractor it ended', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const openId = await open(app);
      await quote(app, hired, openId, 1000);
      await pin(openId);
      const cancelled = await cancelledProject(app);
      await pin(cancelled);
      for (const id of [openId, cancelled]) {
        for (const [who, headers] of readers()) {
          const res = await read(app, id, headers);
          assert.equal(res.statusCode, 200, who);
          assert.equal((JSON.parse(res.body) as Record<string, unknown>).siteLocation, null, `${who} on ${id === openId ? 'the open' : 'the cancelled'} project`);
          assert.ok(!res.body.includes('maps.test'), `${who}: the link is in the bytes`);
        }
      }
    } finally { await app.close(); }
  });

  test('a hired project with NO pin and no link says null to the hired contractor too (nothing to show)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await hiredProject(app);
      const res = await read(app, id, hired.headers);
      assert.equal((JSON.parse(res.body) as Record<string, unknown>).siteLocation, null);
    } finally { await app.close(); }
  });
});

