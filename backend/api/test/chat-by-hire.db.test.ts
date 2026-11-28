// منصة مقاولون — J2 BY HIRE, over HTTP, against the database (owner item 21a, 10 Nov 2026): «فتح المحادثة» on the project page of
// the contractor HIRED on it. The page names no customer to anybody, so the server finds the customer from the caller's own hire:
// POST /api/v1/requests/:id/chat (core's openThreadAsHired; chat-by-advert.db.test.ts holds the adverts' door beside it).
//
// WHAT IS PROVED, with a REAL hire made through the doors (D3 posts, the quote, the customer's decision — which itself opens the
// pair's thread, 0259) and, where a state is not reachable through a door, the owner writing the row the door would have:
//  - the hired contractor opens: the thread the decision opened is FOUND (`created: false`), one made after it was gone is
//    CREATED for this project (`created: true`, the project as its request, the caller's summary), and both name the customer;
//    it is the pair's one thread, so J2 by account finds the same;
//  - EVERY MISS IS ONE ANSWER, BYTE FOR BYTE — no such project, a deleted one, the project's own customer, an applicant who was
//    not hired, a contractor un-hired earlier, a signed-in stranger: the same status and the same body, and NO thread is made
//    for any of them. The caller's own hire is the only way to a 200, so a non-party never reaches the customer's handle;
//  - "HIRED" IS D2's WORD (request-detail.ts, the `cancelledAt` read): a hire in force, a finished one and one that ENDED WITH
//    THE PROJECT'S CANCEL (the same stamp) open; a contractor un-hired EARLIER (another stamp) does NOT — the chosen answer for
//    a former hire is 404, so this door and D2's «ملغي» agree on who is a party;
//  - a block: a pair whose thread exists is answered with it and `otherId` null (J3 answers 404 on it), a pair with none is
//    refused openly, 403, as J2 does;
//  - a customer who has LEFT or is SUSPENDED hides the project (0309's owner_visible) and with it the hire: the same 404 — held by
//    the inner join on the project, which nothing else says;
//  - THE DOOR'S OWN PREDICATE, beside the row policy that shows a caller their own hires: read with every hire visible (the owner
//    role) the customer, an applicant, a stranger and a former hire are still `unknown`;
//  - the path and the body: a malformed id, an unknown field (a `requestId` beside the id among them), a summary over 200
//    characters or with a NUL are 400; a guest is 401.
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
import { openThreadAsHired } from '../../core/src/chat.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966590013001', HIRED = '+966590013002', APPLICANT = '+966590013003',
  OUTSIDER = '+966590013004', FORMER = '+966590013005', LEAVER = '+966590013006', SUSPECT = '+966590013007';
const PHONES = [CUSTOMER, HIRED, APPLICANT, OUTSIDER, FORMER, LEAVER, SUSPECT];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, hired: Who, applicant: Who, outsider: Who, former: Who, leaver: Who, suspect: Who;
let city = 0, trade = 0;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00998';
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
    customer = await signIn(CUSTOMER, 'عميل المحادثة', false);
    hired = await signIn(HIRED, 'مقاول مُعيَّن', true);
    applicant = await signIn(APPLICANT, 'مقاول قدّم عرضًا', true);
    outsider = await signIn(OUTSIDER, 'زائر مسجّل', false);
    former = await signIn(FORMER, 'مقاول سابق', true);
    leaver = await signIn(LEAVER, 'عميل يغادر', false);
    suspect = await signIn(SUSPECT, 'عميل يُوقَف', false);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['ترميم مطبخ كامل مع تغيير الخزائن والأرضية', 'تركيب نظام تكييف مركزي لفيلا من دورين', 'دهان داخلي لشقة من أربع غرف وصالة',
  'بناء ملحق خارجي بمساحة أربعين مترًا مربعًا', 'تغيير شبكة الكهرباء القديمة في منزل شعبي', 'عزل حراري لسطح فيلا وتغيير البلاط',
  'تركيب سيراميك لحمامين مع تمديد السباكة', 'إنشاء مظلة سيارات حديدية لمدخل المنزل', 'صيانة مصعد قديم في عمارة سكنية من أربعة أدوار',
  'تغليف واجهة مبنى تجاري بألواح الألمنيوم', 'تركيب نظام إنذار حريق في مستودع صغير', 'ترميم سقف خشبي لمجلس عربي قديم'];
for (const j of JOBS) assert.ok(j.length >= 20, `D3 takes twenty characters at least: ${j}`);
let n = 0;

/** A project posted through D3 and opened — three days ago, so no other stamp in its page can be the cancel's. */
async function open(app: Server, by: Who = customer): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: by.headers,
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
const decide = async (app: Server, req: string, appId: string, by: Who = customer) => {
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${appId}/decision`, headers: by.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
};
/** Posted, quoted by HIRED and APPLICANT, and HIRED hired (the other quote is rejected by the hire): in progress, with the
 *  pair's thread the decision opened (0259). */
async function hiredProject(app: Server, by: Who = customer): Promise<string> {
  const req = await open(app, by);
  const mine = await quote(app, hired, req, 1000);
  await quote(app, applicant, req, 900);
  await decide(app, req, mine, by);
  return req;
}
/** FORMER's hire of an earlier time, cancelled a day ago by the customer: a contractor un-hired EARLIER, on a project that is
 *  not cancelled by that (another stamp). The row is written by the owner, as general's cancelled-band test writes it. */
async function unhired(req: string): Promise<void> {
  await owner!.query(
    `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, cancel_reason)
     VALUES ($1, $2, $3, now() - interval '2 days', now() - interval '1 day', $2, 'un-hired earlier')`, [req, customer.id, former.id]);
}
const door = (app: Server, id: string, headers: Record<string, string>, payload: unknown = {}) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${id}/chat`, headers, payload: payload as object });
/** The pair's thread about project `req` as the table holds it (0436: a pair has one thread per project, per advert, and one
 *  general one), or, with no `req`, any thread of the pair; null when there is none. */
async function threadOf(a: Who, b: Who, req: string | null = null): Promise<{
  id: string; request_id: string | null; project_summary: string; advert_kind: string | null; advert_id: string | null;
} | null> {
  const { rows } = await owner!.query(
    `SELECT id, request_id, project_summary, advert_kind, advert_id FROM conversations
      WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)
        AND ($3::uuid IS NULL OR (advert_kind = 'request' AND advert_id = $3::uuid))`, [a.id, b.id, req]);
  return rows[0] ?? null;
}
/** A write the loader would make (app.role etl): the account's own triggers then follow it, as they do for the real doors. */
async function inEtl(sql: string, params: unknown[]): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const dropThread = (a: Who, b: Who) => owner!.query(
  'DELETE FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [a.id, b.id]);
/** A block as the LOADER writes it (0528: a block through the app is refused while a hire is under way between the two, `block_hired` / `block_working`, and these tests block a hired pair: a hire loaded under a
 *  block is history, 0261; the doors keep refusing it). The lift is the person's own. */
async function block(by: Who, whom: Who, on: boolean): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', $2, true)", [by.id, on ? 'etl' : 'user']);
    if (on) await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [by.id, whom.id]);
    else await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [by.id, whom.id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

describe('J2 BY HIRE: the contractor hired on a project opens its thread with the customer', () => {
  test('the hired contractor FINDS the thread the decision opened, and CREATES one for this project when none stands — each names the customer, and it is the project\'s own thread (0436)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hiredProject(app);
      const opened = await threadOf(customer, hired, req);
      assert.ok(opened, 'the decision (0259) did not open the project\'s thread: the fixture is not what it says');
      assert.deepEqual([opened.request_id, opened.advert_kind, opened.advert_id], [req, 'request', req]);

      // FOUND: the decision's own thread.
      const found = await door(app, req, hired.headers, { projectSummary: 'عنوان آخر لا يُستعمل' });
      assert.equal(found.statusCode, 200, found.body);
      assert.deepEqual(found.json(), { id: opened.id, created: false, otherId: customer.id });
      assert.equal((await threadOf(customer, hired, req))!.project_summary, opened.project_summary, 'a found thread was rewritten with the caller\'s summary');

      // CREATED: with none standing, for this project and with the caller's summary, once; then found again.
      await dropThread(customer, hired);
      const made = await door(app, req, hired.headers, { projectSummary: 'عنوان المشروع' });
      assert.equal(made.statusCode, 200, made.body);
      const madeBody = made.json() as { id: string; created: boolean; otherId: string };
      assert.deepEqual([madeBody.created, madeBody.otherId], [true, customer.id]);
      const row = (await threadOf(customer, hired, req))!;
      assert.deepEqual([row.id, row.request_id, row.project_summary, row.advert_kind, row.advert_id], [madeBody.id, req, 'عنوان المشروع', 'request', req]);
      const again = await door(app, req, hired.headers, {});
      assert.deepEqual(again.json(), { id: madeBody.id, created: false, otherId: customer.id });

      // J3 reads it as about this project, from both sides. J2 by account WITH the project finds the same one; by account
      // alone it is the pair's GENERAL thread, another one (0436: a thread per project, and one about nothing).
      const mine = (await app.inject({ method: 'GET', url: `/api/v1/chats/${madeBody.id}`, headers: hired.headers })).json().thread;
      assert.deepEqual([mine.requestId, mine.otherId, mine.advertKind, mine.advertId], [req, customer.id, 'request', req]);
      const theirs = (await app.inject({ method: 'GET', url: `/api/v1/chats/${madeBody.id}`, headers: customer.headers })).json().thread;
      assert.deepEqual([theirs.requestId, theirs.otherId, theirs.advertKind, theirs.advertId], [req, hired.id, 'request', req]);
      const withProject = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: customer.headers, payload: { otherUserId: hired.id, requestId: req } });
      assert.deepEqual(withProject.json(), { id: madeBody.id, created: false, otherId: hired.id });
      const general = (await app.inject({ method: 'POST', url: '/api/v1/chats', headers: customer.headers, payload: { otherUserId: hired.id } })).json();
      assert.notEqual(general.id, madeBody.id, 'by account alone found the project\'s thread');
      const g = (await app.inject({ method: 'GET', url: `/api/v1/chats/${general.id}`, headers: customer.headers })).json().thread;
      assert.deepEqual([g.requestId, g.advertKind, g.advertId], [null, null, null]);
    } finally { await app.close(); }
  });

  test('EVERY MISS IS ONE ANSWER, byte for byte — no such project, a deleted one, the customer\'s own, an applicant not hired, a contractor un-hired earlier, a stranger — and none of them makes a thread', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hiredProject(app);
      await unhired(req);
      const gone = await hiredProject(app);
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
      for (const w of [customer, applicant, former, outsider]) await dropThread(w, customer);
      const misses: Array<[string, string, Who]> = [
        ['no such project', NOWHERE, hired],
        ['a deleted project (the hired contractor\'s own)', gone, hired],
        ['the project\'s own customer', req, customer],
        ['an applicant who was not hired', req, applicant],
        ['a contractor un-hired earlier', req, former],
        ['a signed-in stranger', req, outsider],
      ];
      const answers: Array<{ who: string; status: number; body: string }> = [];
      for (const [who, id, caller] of misses) {
        const res = await door(app, id, caller.headers, { projectSummary: 'محاولة' });
        answers.push({ who, status: res.statusCode, body: res.body });
      }
      for (const a of answers) {
        assert.equal(a.status, 404, `${a.who}: ${a.status} ${a.body}`);
        assert.deepEqual(answers[0], { ...a, who: answers[0].who }, `${a.who} is answered differently from ${answers[0].who}`);
      }
      const err = JSON.parse(answers[0].body).error as Record<string, unknown>;
      assert.deepEqual(Object.keys(err), ['code'], 'the miss names a field or a reason: that is a second answer');
      assert.equal(err.code, 'not_found');
      for (const [label, w] of [['the applicant', applicant], ['the former hire', former], ['the stranger', outsider], ['the customer to themself', customer]] as const) {
        if (w === customer) continue;
        assert.equal(await threadOf(w, customer), null, `${label} was given a thread by a miss`);
      }
      // CONTROL: the same door, the same project, the hired contractor: a 200. The misses are the caller's, not the project's.
      const ok = await door(app, req, hired.headers, {});
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(ok.json().otherId, customer.id);
    } finally { await app.close(); }
  });

  test('A HIRE THAT ENDED WITH THE PROJECT\'S CANCEL still opens, a finished one opens, and a contractor un-hired EARLIER does not — D2\'s own word for a party', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const cancelled = await hiredProject(app);
      await unhired(cancelled);
      const c = await app.inject({ method: 'POST', url: `/api/v1/requests/${cancelled}/cancel`, headers: customer.headers });
      assert.equal(c.statusCode, 200, c.body);
      const stamps = await owner!.query(
        `SELECT (SELECT cancelled_at FROM requests WHERE id = $1) AS project,
                (SELECT cancelled_at FROM engagements WHERE request_id = $1 AND contractor_id = $2) AS hire,
                (SELECT cancelled_at FROM engagements WHERE request_id = $1 AND contractor_id = $3) AS earlier`, [cancelled, hired.id, former.id]);
      const s = stamps.rows[0];
      assert.ok(s.project instanceof Date && s.hire instanceof Date && s.earlier instanceof Date, 'the fixture is not a real cancel');
      assert.equal(s.hire.getTime(), s.project.getTime(), 'the cancel did not end the hire with the project\'s stamp');
      assert.notEqual(s.earlier.getTime(), s.project.getTime(), 'the earlier hire carries the cancel\'s own stamp');
      const ended = await door(app, cancelled, hired.headers, {});
      assert.equal(ended.statusCode, 200, `a hire the cancel ended is refused: ${ended.body}`);
      assert.equal(ended.json().otherId, customer.id);
      const former404 = await door(app, cancelled, former.headers, {});
      assert.equal(former404.statusCode, 404, 'a contractor un-hired earlier opened a thread on a cancelled project');
      assert.equal(former404.body, (await door(app, cancelled, outsider.headers, {})).body, 'the former hire is answered differently from a stranger');

      // A finished hire. Ended as history (0491: the customer's own door finishes alone only for a contractor gone; and a close
      // by both writes its cards into this pair's chat, which the block test below must drop): the rows D6 wrote before 0491.
      const done = await hiredProject(app);
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query('SELECT request_complete($1)', [done]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      const finished = await door(app, done, hired.headers, {});
      assert.equal(finished.statusCode, 200, `a finished hire is refused: ${finished.body}`);
      assert.equal(finished.json().otherId, customer.id);
    } finally { await app.close(); }
  });

  test('A BLOCK: a pair whose thread stands is answered with it and `otherId` null; a pair with none is refused openly, 403 — as J2', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hiredProject(app);
      const thread = (await threadOf(customer, hired, req))!;
      await block(customer, hired, true);
      try {
        const found = await door(app, req, hired.headers, {});
        assert.equal(found.statusCode, 200, found.body);
        assert.deepEqual(found.json(), { id: thread.id, created: false, otherId: null });
        await dropThread(customer, hired);
        const refused = await door(app, req, hired.headers, {});
        assert.equal(refused.statusCode, 403, refused.body);
        assert.equal(JSON.parse(refused.body).error.code, 'blocked');
        assert.equal(await threadOf(customer, hired), null, 'a refused call made a thread');
      } finally { await block(customer, hired, false); }
    } finally { await app.close(); }
  });

  test('THE DOOR\'S OWN PREDICATE, not the row policy\'s alone: read with every hire visible (the owner role, no row policy), the customer, an applicant, a stranger and a contractor un-hired earlier are still `unknown` and only the hired contractor is opened', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hiredProject(app);
      await unhired(req);
      // `engagements` shows a caller their own hires today (engagements_party); a policy that showed more — a moderator's,
      // as the neighbouring tables have for a dispute — would turn a missing predicate into a thread opened with the customer.
      const outcomeOf = async (who: Who): Promise<string> => {
        await owner!.query('BEGIN');
        try {
          await owner!.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who.id]);
          const out = await openThreadAsHired({ query: async (sql: string, params: readonly unknown[] = []) => ({ rows: (await owner!.query(sql, [...params])).rows }) }, req);
          return out.outcome;
        } finally { await owner!.query('ROLLBACK'); }
      };
      const seen = (await owner!.query('SELECT count(*)::int AS n FROM engagements WHERE request_id = $1', [req])).rows[0].n as number;
      assert.equal(seen, 2, 'the fixture does not show the owner role both hires');
      assert.deepEqual(
        [await outcomeOf(hired), await outcomeOf(customer), await outcomeOf(applicant), await outcomeOf(outsider), await outcomeOf(former)],
        ['opened', 'unknown', 'unknown', 'unknown', 'unknown']);
    } finally { await app.close(); }
  });

  test('A CUSTOMER WHO HAS LEFT, OR WHO IS SUSPENDED, hides the project (owner_visible, 0309) and with it the hire: the hired contractor is the same 404 as every other miss — the door\'s INNER JOIN on the project says so, and nothing else does', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const miss = await door(app, NOWHERE, hired.headers, {});
      assert.equal(miss.statusCode, 404);
      for (const [label, who, write] of [
        ['deleted', leaver, 'UPDATE accounts SET deleted_at = now() WHERE id = $1'],
        ['suspended', suspect, "UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1"],
      ] as const) {
        const req = await hiredProject(app, who);
        // CONTROL: while the customer is live this is a hire like any other, and the door opens.
        const live = await door(app, req, hired.headers, {});
        assert.equal(live.statusCode, 200, `${label}: the fixture is not a live hire: ${live.body}`);
        assert.equal(live.json().otherId, who.id);
        await inEtl(write, [who.id]);
        const row = (await owner!.query('SELECT owner_visible FROM requests WHERE id = $1', [req])).rows[0];
        assert.equal(row.owner_visible, false, `${label}: the account's trigger did not hide the project: the premise of this test is not true`);
        const gone = await door(app, req, hired.headers, {});
        assert.deepEqual([gone.statusCode, gone.body], [miss.statusCode, miss.body], `${label}: the hired contractor is answered differently from every other miss`);
      }
    } finally { await app.close(); }
  });

  test('THE PATH AND THE BODY: a malformed id, an unknown field, a summary over 200 characters or with a NUL are 400; a guest is 401', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hiredProject(app);
      const status = async (id: string, headers: Record<string, string>, payload: unknown) => (await door(app, id, headers, payload)).statusCode;
      assert.equal(await status('not-a-uuid', hired.headers, {}), 400);
      assert.equal(await status(req, hired.headers, { foo: 1 }), 400);
      assert.equal(await status(req, hired.headers, { requestId: req }), 400, 'a requestId beside the id: the project is the path\'s');
      assert.equal(await status(req, hired.headers, { projectSummary: 'ن'.repeat(201) }), 400);
      assert.equal(await status(req, hired.headers, { projectSummary: 'a\u0000b' }), 400);
      assert.equal(await status(req, hired.headers, { projectSummary: 'ن'.repeat(200) }), 200, 'the bound is 200 inclusive, as J2\'s');
      assert.equal(await status(req, hired.headers, { projectSummary: null }), 200);
      assert.equal(await status(req, APP, {}), 401, 'a guest');
    } finally { await app.close(); }
  });
});
