// منصة مقاولون — a project's milestones over HTTP, against the database (migrations 0481, 0482; the owner, 17 and 18 Nov 2026:
// design D, «sorted latest first», every change agreed by both sides, removing one too, closing with unfinished ones allowed).
//
// What the doors DO is 0481's suite (backend/db/test/0481_a_projects_milestones_are_agreed_in_its_chat.test.mjs). This file proves
// the ROUTES and the reads core adds around them:
//   M1  the page (GET /chats/:id/milestones): the hire's two people read it, each with their own side, latest first, the accepted
//       offer's milestones agreed and marked; a stranger, a chat id from nowhere, the pair's general chat, a project chat of a pair
//       with no hire, and a guest are refused, the first four as ONE answer;
//   M2  a proposal: 200 with the page; the other side reads it waiting, is told (projectMilestone), and its card is in the chat
//       (J3) with the ask as it stands; a plain message carries no card; the room's top card says «طلب بانتظارك» to them alone,
//       in J3 and in J1;
//   M3  the answer: a «لا» needs a reason, counted in code points; whoever asked cannot answer; the refused proposal leaves the
//       page, and its cards say so (the first no longer the latest); an answered ask is settled;
//   M4  a change of an agreed milestone keeps its values until accepted, and its card shows both; a second ask and an unchanged
//       one are refused;
//   M5  a proposal is revised in place by its proposer alone, still waiting on the same ask; its first card is no longer the latest;
//   M6  «تم الإنجاز» and «حذف المرحلة» are asked and confirmed; an ask on a milestone not agreed is refused, and a kind the route
//       does not take is a 400;
//   M7  only whoever asked takes an ask back; a proposal taken back leaves the page;
//   M8  the fields are the door's, counted in code points, and a refused one names its field; a stranger's bad field is still 404;
//   M9  the meter: 429 with Retry-After;
//   M10 a block closes the page (404) and refuses the doors openly (403); lifted, the page is back;
//   M11 a person who left: the page says so and the door refuses by name;
//   M12 the close: asked, standing in the way of new asks, accepted; then the project is done, every door says not_live, the page
//       is still read and both may rate;
//   M13 core's four sets are the database's CHECKs;
//   M14 the older page (J4) and the stream's one message (messageById) carry the same card;
//   M15 the order and the one at hand, where the wrong pick exists: two milestones on one start day, the newest made first; an
//       agreed milestone is the one at hand before an earlier proposal; with none agreed left, the earliest proposal is; with none
//       left at all, every one is done;
//   M17 D10 names the chat the project's close is asked in (A-a, the owner, 19 Nov 2026: «تم إنجاز المشروع» asks the contractor),
//       the hire's and not an earlier hire's, to the customer alone; none before a hire, with no chat, or once cancelled; D9 none.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { messageById } from '../../core/src/chat.ts';
import { ASK_KINDS, ASK_STATES, ASK_STEPS, MILESTONE_STATES } from '../../core/src/milestones.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them (app.role etl): a legacy tag tells them apart, never a phone.
const TAG = 'ms482-routes-';
// C the customer; K the contractor hired on the main project; S a signed-in stranger; G a contractor hired on another of C's
// projects, who leaves.
const KEYS = ['C', 'K', 'S', 'G'] as const;
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; sid: string; headers: Record<string, string> };
const who = {} as Record<(typeof KEYS)[number], Who>;
const DETAILS = 'ترميم فيلا من دورين مع تغيير الأرضيات والدهان الداخلي';
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
let n = 0;

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','etl',true)");
    const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
/** A statement as the app login, with `id` signed in: the doors the app's own routes would call to make a hire. */
async function asApp(id: string, sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    const r = await c.query(sql, params); await c.query('COMMIT'); return r;
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
const ours = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function clean(): Promise<void> {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${ours}) m)`,
    `DELETE FROM outbox WHERE aggregate = 'message' AND payload->>'sender' IN (SELECT id::text FROM (${ours}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${ours})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${ours}) m) OR key = '127.0.0.1'`,
    `DELETE FROM contractor_jobs_done WHERE account_id IN (${ours})`,
    `DELETE FROM blocks WHERE blocker_id IN (${ours}) OR blocked_id IN (${ours})`,
    `DELETE FROM conversations WHERE party_low IN (${ours}) OR party_high IN (${ours})`,
    `DELETE FROM requests WHERE customer_id IN (${ours})`,
    `DELETE FROM sessions WHERE account_id IN (${ours})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    for (const k of KEYS) {
      const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id as string;
      if (k !== 'C') await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      const sid = (await owner.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, sid, headers: { ...APP, authorization: `Bearer ${token}` } };
    }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Res = { statusCode: number; body: string; headers: Record<string, unknown>; json(): any };
const refusal = (res: Res) => ({ status: res.statusCode, ...res.json().error });

/**
 * A hire made as production makes it: C's project, open; `k`'s quote, its milestones through the contractor's own door (0303); C's
 * «قبول» (application_decide), which opens the pair's project chat (0259) and seeds the milestones (0481). The notices it wrote are
 * cleared, so a test reads its own.
 */
async function hire(k: Who, stages: { title: string; amount: number; days: number; note?: string }[] = []) {
  const req = (await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [who.C.id, `${TAG}${++n}`, DETAILS])).rows[0].id as string;
  const q = (await owner!.query(
    `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 95000) RETURNING id`, [req, k.id])).rows[0].id as string;
  if (stages.length) {
    const sent = stages.map((s, i) => ({ stageKey: `s${i + 1}`, title: s.title, amount: s.amount, durationDays: s.days, note: s.note ?? '' }));
    assert.equal((await asApp(k.id, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [req, JSON.stringify(sent)])).rows[0].outcome, 'set');
  }
  await asApp(who.C.id, 'SELECT application_decide($1, $2::application_status)', [q, 'approved']);
  const { rows: [e] } = await owner!.query(
    `SELECT id, to_char((hired_at AT TIME ZONE 'Asia/Riyadh')::date, 'YYYY-MM-DD') AS day FROM engagements WHERE application_id = $1`, [q]);
  const chat = (await owner!.query('SELECT engagement_chat($1) AS id', [e.id])).rows[0].id as string;
  assert.ok(chat, 'the hire opened the project chat of the two');
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[who.C.id, k.id]]);
  return { req, chat, eng: String(e.id), day: String(e.day) };
}

/** A calendar day `d` days after `from` (YYYY-MM-DD). */
const plus = (from: string, d: number): string => new Date(Date.parse(`${from}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);

const page = (app: Server, w: Who, chat: string) => app.inject({ method: 'GET', url: `/api/v1/chats/${chat}/milestones`, headers: w.headers });
const propose = (app: Server, w: Who, chat: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/chats/${chat}/milestones`, headers: w.headers, payload });
const change = (app: Server, w: Who, m: string, payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/milestones/${m}`, headers: w.headers, payload });
const askOn = (app: Server, w: Who, m: string, kind: string) => app.inject({ method: 'POST', url: `/api/v1/milestones/${m}/asks`, headers: w.headers, payload: { kind } });
const close = (app: Server, w: Who, chat: string) => app.inject({ method: 'POST', url: `/api/v1/chats/${chat}/close`, headers: w.headers });
const answer = (app: Server, w: Who, ask: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/project-asks/${ask}/answer`, headers: w.headers, payload });
const withdraw = (app: Server, w: Who, ask: string) => app.inject({ method: 'POST', url: `/api/v1/project-asks/${ask}/withdraw`, headers: w.headers });
const room = async (app: Server, w: Who, chat: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/chats/${chat}`, headers: w.headers });
  assert.equal(r.statusCode, 200, r.body);
  return r.json() as { thread: { about: any }; messages: any[] };
};
/** The cards of one ask in a room, oldest first. */
const cardsOf = (messages: any[], ask: string) => messages.filter((m) => m.ask?.id === ask).map((m) => m.ask);
const told = async (w: Who): Promise<number> => (await owner!.query(
  "SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'projectMilestone'", [w.id])).rows[0].n;
const ok = (res: Res): any => { assert.equal(res.statusCode, 200, res.body); return res.json(); };
const byTitle = (p: any, title: string): any => p.milestones.find((m: any) => m.title === title);

/** The main project: K hired on an offer of two milestones, ten and twenty days. */
let P: Awaited<ReturnType<typeof hire>>;
const FOUNDATION = { title: 'الحفر والأساسات', amount: 30000, days: 10, note: 'حفر وصب القواعد' };
const FRAME = { title: 'الهيكل الخرساني', amount: 50000, days: 20 };
const F = { title: 'أعمال الهدم والإزالة', details: 'إزالة البلاط القديم ونقل المخلفات', startsOn: plus(today, 40), endsOn: plus(today, 50), amount: 14000 };

describe('a project\'s milestones over HTTP (0481, 0482)', () => {
  test('M1: the page is the hire\'s two people\'s, latest first, the offer\'s milestones agreed; anybody else is refused, as one answer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      P = await hire(who.K, [FOUNDATION, FRAME]);
      const c = ok(await page(app, who.C, P.chat));
      assert.deepEqual([c.requestId, c.role, c.hire, c.otherGone, c.closing, c.canReview], [P.req, 'customer', 'hired', false, null, false]);
      // Latest first: the frame starts after the foundation's ten days.
      assert.deepEqual(c.milestones.map((m: any) => [m.title, m.details, m.startsOn, m.endsOn, m.amount, m.state, m.mine, m.fromOffer, m.ask]), [
        [FRAME.title, '', plus(P.day, 10), plus(P.day, 29), 50000, 'active', false, true, null],
        [FOUNDATION.title, 'حفر وصب القواعد', P.day, plus(P.day, 9), 30000, 'active', false, true, null],
      ]);
      const k = ok(await page(app, who.K, P.chat));
      assert.equal(k.role, 'contractor');
      assert.deepEqual(k.milestones.map((m: any) => m.mine), [true, true], 'the offer\'s milestones are the contractor\'s');
      // ONE answer for: a stranger, an id from nowhere, the pair's general chat, and a project chat of a pair with no hire on it.
      const general = ok(await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.C.headers, payload: { otherUserId: who.K.id } })).id as string;
      const unhired = (await owner!.query(
        `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, request_id)
         VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'request', $3, $3) RETURNING id`, [who.C.id, who.S.id, P.req])).rows[0].id as string;
      const missing = [[who.S, P.chat], [who.C, NOWHERE], [who.C, general], [who.S, unhired], [who.C, unhired]] as const;
      const bodies = new Set<string>();
      for (const [w, chat] of missing) {
        const r = await page(app, w, chat);
        assert.deepEqual(refusal(r), { status: 404, code: 'not_found' }, `${w.id} ${chat}`);
        bodies.add(r.body);
      }
      assert.equal(bodies.size, 1, 'one answer, byte for byte');
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/chats/${P.chat}/milestones`, headers: APP })).statusCode, 401, 'a guest');
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/chats/not-an-id/milestones', headers: who.C.headers })).statusCode, 400);
    } finally { await app.close(); }
  });

  test('M2: a proposal answers the page; the other side reads it waiting, is told, finds its card in the chat and «طلب بانتظارك» on the top card', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // A plain message first: it carries no card.
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/chats/${P.chat}/messages`, headers: who.K.headers, payload: { text: 'أهلًا، نبدأ الأسبوع القادم' } })).statusCode, 200);
      const mine = ok(await propose(app, who.C, P.chat, { ...F, title: `  ${F.title}  ` }));
      const m = mine.milestones[0];
      assert.deepEqual([m.title, m.details, m.startsOn, m.endsOn, m.amount, m.state, m.mine, m.fromOffer], [F.title, F.details, F.startsOn, F.endsOn, 14000, 'proposed', true, false],
        'latest first, trimmed by the door, the caller\'s own');
      assert.deepEqual([m.ask.kind, m.ask.mine, m.ask.change], ['add', true, null]);
      const theirs = byTitle(ok(await page(app, who.K, P.chat)), F.title);
      assert.deepEqual([theirs.id, theirs.mine, theirs.ask.id, theirs.ask.mine], [m.id, false, m.ask.id, false]);
      assert.deepEqual([await told(who.K), await told(who.C)], [1, 0], 'the other side is told, the asker is not');
      const r = await room(app, who.K, P.chat);
      const plain = r.messages.find((x) => x.text === 'أهلًا، نبدأ الأسبوع القادم');
      assert.equal(plain.ask, null, 'a plain message carries no card');
      assert.deepEqual(cardsOf(r.messages, m.ask.id), [{
        id: m.ask.id, step: 'asked', kind: 'add', state: 'open', mine: false, latest: true, milestoneId: m.id,
        values: { title: F.title, details: F.details, startsOn: F.startsOn, endsOn: F.endsOn, amount: 14000 }, was: null, reason: null,
        revision: 1,
      }]);
      assert.equal(r.messages.find((x) => x.ask?.id === m.ask.id).mine, false, 'sent by the customer');
      // The top card: the earliest agreed milestone not done is the one at hand; the other side waits on nobody.
      assert.deepEqual(r.thread.about.milestones, {
        current: { id: byTitle(ok(await page(app, who.K, P.chat)), FOUNDATION.title).id, title: FOUNDATION.title, startsOn: P.day, endsOn: plus(P.day, 9), state: 'active' },
        allDone: false, waitsForMe: true,
      });
      assert.equal((await room(app, who.C, P.chat)).thread.about.milestones.waitsForMe, false, 'the asker waits on the other side');
      const list = ok(await app.inject({ method: 'GET', url: '/api/v1/chats', headers: who.K.headers }));
      assert.equal(list.items.find((x: any) => x.id === P.chat).about.milestones.waitsForMe, true, 'J1 says so too');
      assert.equal(list.items.find((x: any) => x.id !== P.chat && x.about?.kind !== 'request')?.about?.milestones, undefined, 'only a project carries the row');
    } finally { await app.close(); }
  });

  test('M3: a «لا» needs a reason in code points; whoever asked cannot answer; the refused one leaves the page, its cards say so; then it is settled', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const m = byTitle(ok(await page(app, who.C, P.chat)), F.title);
      assert.deepEqual(refusal(await answer(app, who.C, m.ask.id, { accept: true })), { status: 409, code: 'conflict', reason: 'yours' });
      for (const reason of [undefined, null, '', '   \n ']) {
        assert.deepEqual(refusal(await answer(app, who.K, m.ask.id, { accept: false, ...(reason === undefined ? {} : { reason }) })),
          { status: 400, code: 'validation_failed', reason: 'reason_required', field: 'reason' }, JSON.stringify(reason));
      }
      // 280 code points is the most: 281 emoji (two UTF-16 units each) is one too many, 280 is not refused for its length.
      assert.deepEqual(refusal(await answer(app, who.K, m.ask.id, { accept: false, reason: '🧱'.repeat(281) })),
        { status: 400, code: 'validation_failed', reason: 'reason_too_long', field: 'reason' });
      assert.deepEqual(refusal(await answer(app, who.S, m.ask.id, { accept: false, reason: 'لا' })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await answer(app, who.K, NOWHERE, { accept: true })), { status: 404, code: 'not_found' });
      const after = ok(await answer(app, who.K, m.ask.id, { accept: false, reason: 'التواريخ لا تناسبني' }));
      assert.equal(byTitle(after, F.title), undefined, 'a refused proposal leaves the page');
      assert.equal(after.role, 'contractor', 'the page is the answerer\'s');
      const cards = cardsOf((await room(app, who.C, P.chat)).messages, m.ask.id);
      assert.deepEqual(cards.map((c) => [c.step, c.state, c.latest, c.mine, c.reason]), [
        ['asked', 'rejected', false, true, 'التواريخ لا تناسبني'],
        ['rejected', 'rejected', true, true, 'التواريخ لا تناسبني'],
      ]);
      assert.deepEqual(refusal(await answer(app, who.K, m.ask.id, { accept: true })), { status: 409, code: 'conflict', reason: 'ask_settled' });
      assert.equal((await answer(app, who.K, m.ask.id, { reason: 'x' })).statusCode, 400, 'accept is required');
    } finally { await app.close(); }
  });

  test('M4: a change of an agreed milestone keeps its values until accepted, and its card shows both; a second ask and an unchanged one are refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const was = byTitle(ok(await page(app, who.C, P.chat)), FOUNDATION.title);
      const next = { title: 'الحفر والأساسات والردم', details: 'حفر وصب القواعد ثم الردم', startsOn: was.startsOn, endsOn: plus(was.endsOn, 2), amount: 32000 };
      const asked = byTitle(ok(await change(app, who.C, was.id, next)), FOUNDATION.title);
      assert.deepEqual([asked.id, asked.amount, asked.endsOn, asked.state], [was.id, 30000, was.endsOn, 'active'], 'the old values stand');
      assert.deepEqual([asked.ask.kind, asked.ask.mine, asked.ask.change], ['change', true, next]);
      assert.deepEqual(refusal(await change(app, who.C, was.id, { ...next, amount: 33000 })), { status: 409, code: 'conflict', reason: 'open_ask' });
      assert.deepEqual(refusal(await change(app, who.K, was.id, next)), { status: 409, code: 'conflict', reason: 'open_ask' });
      assert.deepEqual(refusal(await change(app, who.S, was.id, next)), { status: 404, code: 'not_found' });
      const [card] = cardsOf((await room(app, who.K, P.chat)).messages, asked.ask.id);
      assert.deepEqual([card.kind, card.step, card.mine, card.values, card.was], ['change', 'asked', false, next,
        { title: FOUNDATION.title, details: 'حفر وصب القواعد', startsOn: was.startsOn, endsOn: was.endsOn, amount: 30000 }]);
      const landed = ok(await answer(app, who.K, asked.ask.id, { accept: true }));
      const now = landed.milestones.find((x: any) => x.id === was.id);
      assert.deepEqual([now.title, now.details, now.endsOn, now.amount, now.ask], [next.title, next.details, next.endsOn, 32000, null]);
      assert.deepEqual(refusal(await change(app, who.K, was.id, next)), { status: 409, code: 'conflict', reason: 'unchanged' });
      assert.deepEqual(refusal(await change(app, who.K, NOWHERE, next)), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('M5: a proposal is revised in place by its proposer alone, still on the same ask; its first card is no longer the latest', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const f = { title: 'تمديدات السباكة', details: '', startsOn: plus(today, 20), endsOn: plus(today, 25), amount: 9000 };
      const m = byTitle(ok(await propose(app, who.K, P.chat, f)), f.title);
      assert.deepEqual(refusal(await change(app, who.C, m.id, { ...f, amount: 8000 })), { status: 409, code: 'conflict', reason: 'not_yours' });
      const revised = byTitle(ok(await change(app, who.K, m.id, { ...f, amount: 9500 })), f.title);
      assert.deepEqual([revised.id, revised.amount, revised.state, revised.ask.id, revised.ask.kind], [m.id, 9500, 'proposed', m.ask.id, 'add']);
      // 0487: the revision moved with it, on the page and on both cards; an answer naming the one before is stale.
      assert.deepEqual([m.ask.revision, revised.ask.revision], [1, 2]);
      const cards = cardsOf((await room(app, who.C, P.chat)).messages, m.ask.id);
      assert.deepEqual(cards.map((c) => [c.step, c.state, c.latest, c.mine, c.values.amount]), [['asked', 'open', false, false, 9500], ['revised', 'open', true, false, 9500]],
        'both cards read the proposal as it stands; the newest carries its buttons');
      // A card taken down is no card: the one before it is the newest again.
      await inEtl("UPDATE messages SET deleted_at = now() WHERE ask_id = $1 AND ask_step = 'revised'", [m.ask.id]);
      try {
        assert.deepEqual(cardsOf((await room(app, who.C, P.chat)).messages, m.ask.id).map((c) => [c.step, c.latest]), [['asked', true]]);
      } finally { await inEtl("UPDATE messages SET deleted_at = NULL WHERE ask_id = $1 AND ask_step = 'revised'", [m.ask.id]); }
      assert.deepEqual(cardsOf((await room(app, who.C, P.chat)).messages, m.ask.id).map((c) => c.revision), [2, 2]);
      assert.deepEqual(refusal(await answer(app, who.C, m.ask.id, { accept: true, revision: 1 })), { status: 409, code: 'conflict', reason: 'stale' });
      assert.equal(byTitle(ok(await page(app, who.C, P.chat)), f.title).state, 'proposed', 'a stale «قبول» agreed nothing');
      assert.equal((await answer(app, who.C, m.ask.id, { accept: true, revision: 0 })).statusCode, 400, 'a revision is 1 or more');
      const agreed = byTitle(ok(await answer(app, who.C, m.ask.id, { accept: true, revision: 2 })), f.title);
      assert.deepEqual([agreed.state, agreed.ask, agreed.mine], ['active', null, false]);
    } finally { await app.close(); }
  });

  test('M6: «تم الإنجاز» and «حذف المرحلة» are asked and confirmed; an ask on a milestone not agreed is refused; another kind is a 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const frame = byTitle(ok(await page(app, who.K, P.chat)), FRAME.title);
      const asked = byTitle(ok(await askOn(app, who.K, frame.id, 'done')), FRAME.title);
      assert.deepEqual([asked.ask.kind, asked.ask.mine, asked.state], ['done', true, 'active']);
      assert.deepEqual(refusal(await askOn(app, who.C, frame.id, 'remove')), { status: 409, code: 'conflict', reason: 'open_ask' });
      const done = byTitle(ok(await answer(app, who.C, asked.ask.id, { accept: true })), FRAME.title);
      assert.deepEqual([done.state, done.ask], ['done', null]);
      assert.deepEqual(refusal(await askOn(app, who.C, frame.id, 'remove')), { status: 409, code: 'conflict', reason: 'not_active' });
      for (const kind of ['add', 'change', 'close', 'DONE']) assert.equal((await askOn(app, who.C, frame.id, kind)).statusCode, 400, kind);
      assert.deepEqual(refusal(await askOn(app, who.S, frame.id, 'done')), { status: 404, code: 'not_found' });
      // Removal: asked by one, agreed by the other (the owner, 18 Nov 2026: «yes both sides should agree»).
      const plumbing = byTitle(ok(await page(app, who.C, P.chat)), 'تمديدات السباكة');
      const removing = byTitle(ok(await askOn(app, who.C, plumbing.id, 'remove')), 'تمديدات السباكة');
      assert.equal(removing.ask.kind, 'remove');
      assert.equal(byTitle(ok(await answer(app, who.K, removing.ask.id, { accept: true })), 'تمديدات السباكة'), undefined, 'removed: it leaves the page');
      // A proposal is not agreed: neither done nor removed.
      const f = { title: 'تركيب الأبواب', details: null, startsOn: plus(today, 60), endsOn: plus(today, 61), amount: 0 };
      const proposed = byTitle(ok(await propose(app, who.K, P.chat, f)), f.title);
      assert.deepEqual([proposed.details, proposed.amount], ['', 0], 'no details and no amount are a milestone too');
      assert.deepEqual(refusal(await askOn(app, who.K, proposed.id, 'done')), { status: 409, code: 'conflict', reason: 'not_active' });
    } finally { await app.close(); }
  });

  test('M7: only whoever asked takes an ask back; a proposal taken back leaves the page; then the ask is settled', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const doors = byTitle(ok(await page(app, who.K, P.chat)), 'تركيب الأبواب');
      assert.deepEqual(refusal(await withdraw(app, who.C, doors.ask.id)), { status: 404, code: 'not_found' }, 'to the other side it is not theirs');
      assert.deepEqual(refusal(await withdraw(app, who.S, doors.ask.id)), { status: 404, code: 'not_found' });
      assert.equal(byTitle(ok(await withdraw(app, who.K, doors.ask.id)), 'تركيب الأبواب'), undefined);
      assert.deepEqual(refusal(await withdraw(app, who.K, doors.ask.id)), { status: 409, code: 'conflict', reason: 'ask_settled' });
      const cards = cardsOf((await room(app, who.C, P.chat)).messages, doors.ask.id);
      assert.deepEqual(cards.map((c) => [c.step, c.state, c.latest]), [['asked', 'withdrawn', false], ['withdrawn', 'withdrawn', true]]);
    } finally { await app.close(); }
  });

  test('M8: the fields are the door\'s, in code points, and a refused one names its field; a stranger\'s bad field is still 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const f = { title: 'دهان الواجهة', details: '', startsOn: plus(today, 70), endsOn: plus(today, 75), amount: 5000 };
      const cases: [string, object, string, string][] = [
        ['an empty title', { ...f, title: '' }, 'bad_title', 'title'],
        ['a title of spaces', { ...f, title: ' \t ' }, 'bad_title', 'title'],
        ['121 code points', { ...f, title: '🧱'.repeat(121) }, 'bad_title', 'title'],
        ['501 code points of details', { ...f, details: 'ب'.repeat(501) }, 'bad_details', 'details'],
        ['a day not on the calendar', { ...f, startsOn: '2027-02-30' }, 'bad_dates', 'dates'],
        ['a day eleven years away', { ...f, endsOn: plus(today, 4100) }, 'bad_dates', 'dates'],
        ['the end before the start', { ...f, startsOn: plus(today, 75), endsOn: plus(today, 70) }, 'dates_reversed', 'endsOn'],
        ['a negative amount', { ...f, amount: -1 }, 'bad_amount', 'amount'],
        ['an amount over 100,000,000', { ...f, amount: 100000001 }, 'bad_amount', 'amount'],
      ];
      for (const [label, body, reason, field] of cases) {
        assert.deepEqual(refusal(await propose(app, who.C, P.chat, body)), { status: 400, code: 'validation_failed', reason, field }, label);
      }
      assert.deepEqual(refusal(await propose(app, who.S, P.chat, { ...f, startsOn: '2027-02-30' })), { status: 404, code: 'not_found' }, 'unknown before the fields');
      // The wire's own guards: a body past its bounds, a field it does not take, a field missing.
      for (const body of [{ ...f, title: 'أ'.repeat(2001) }, { ...f, state: 'active' }, { title: f.title, startsOn: f.startsOn, endsOn: f.endsOn }, { ...f, startsOn: '2027-2-3' }]) {
        assert.equal((await propose(app, who.C, P.chat, body)).statusCode, 400, JSON.stringify(body).slice(0, 80));
      }
      // 120 code points, each two UTF-16 units, is a title the door takes.
      const long = byTitle(ok(await propose(app, who.C, P.chat, { ...f, title: '🧱'.repeat(120) })), '🧱'.repeat(120));
      assert.equal(long.state, 'proposed');
      ok(await withdraw(app, who.C, long.ask.id));
    } finally { await app.close(); }
  });

  test('M9: the meter refuses with 429 and a Retry-After', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query(
        `INSERT INTO rate_limits (scope, key, window_start, window_count, day_count) VALUES ('project_ask', $1, now(), 20, 20)
         ON CONFLICT (scope, key) DO UPDATE SET window_start = now(), window_count = 20, day_count = 20`, [who.C.id]);
      try {
        const r = await propose(app, who.C, P.chat, F);
        assert.deepEqual(refusal(r), { status: 429, code: 'rate_limited' });
        assert.equal(r.headers['retry-after'], '3600');
        assert.equal(byTitle(ok(await page(app, who.C, P.chat)), F.title), undefined, 'a metered refusal wrote nothing');
      } finally { await owner!.query("DELETE FROM rate_limits WHERE scope = 'project_ask' AND key = $1", [who.C.id]); }
    } finally { await app.close(); }
  });

  test('M10: a block closes the page and refuses the doors openly; lifted, the page is back', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // 0528: the customer's block of the contractor he hired is refused while the project is under way (`block_hired`), so this pair is blocked by the loader (history keeps its state, 0261).
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [who.C.id, who.K.id]);
      try {
        for (const w of [who.C, who.K]) assert.deepEqual(refusal(await page(app, w, P.chat)), { status: 404, code: 'not_found' });
        assert.deepEqual(refusal(await propose(app, who.K, P.chat, F)), { status: 403, code: 'blocked' });
        assert.deepEqual(refusal(await close(app, who.C, P.chat)), { status: 403, code: 'blocked' });
      } finally { await asApp(who.C.id, 'DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [who.C.id, who.K.id]); }
      ok(await page(app, who.K, P.chat));
    } finally { await app.close(); }
  });

  test('M11: a person who left: the page says so, and the door refuses by name', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const g = await hire(who.G);
      assert.equal(ok(await page(app, who.C, g.chat)).otherGone, false);
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [who.G.id]);
      try {
        assert.equal(ok(await page(app, who.C, g.chat)).otherGone, true);
        assert.deepEqual(refusal(await propose(app, who.C, g.chat, F)), { status: 409, code: 'conflict', reason: 'other_gone' });
      } finally { await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [who.G.id]); }
    } finally { await app.close(); }
  });

  test('M12: the close is asked and stands in the way of new asks; accepted, the project is done, every door says not_live, the page is still read, and both may rate', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const asked = ok(await close(app, who.K, P.chat));
      assert.deepEqual([asked.closing.kind, asked.closing.mine, asked.closing.change, asked.hire], ['close', true, null, 'hired']);
      const theirs = ok(await page(app, who.C, P.chat));
      assert.deepEqual([theirs.closing.id, theirs.closing.mine], [asked.closing.id, false]);
      assert.equal((await room(app, who.C, P.chat)).thread.about.milestones.waitsForMe, true, 'a close waits on the customer');
      assert.deepEqual(refusal(await close(app, who.C, P.chat)), { status: 409, code: 'conflict', reason: 'closing' });
      assert.deepEqual(refusal(await propose(app, who.C, P.chat, F)), { status: 409, code: 'conflict', reason: 'closing' });
      assert.deepEqual(refusal(await close(app, who.S, P.chat)), { status: 404, code: 'not_found' });
      const [card] = cardsOf((await room(app, who.C, P.chat)).messages, asked.closing.id);
      assert.deepEqual([card.kind, card.step, card.values, card.was, card.milestoneId], ['close', 'asked', null, null, null]);
      const done = ok(await answer(app, who.C, asked.closing.id, { accept: true }));
      assert.deepEqual([done.hire, done.closing, done.canReview], ['done', null, true]);
      assert.equal(ok(await page(app, who.K, P.chat)).canReview, true, 'both may rate');
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [P.req])).rows[0].s, 'completed');
      assert.deepEqual(refusal(await propose(app, who.K, P.chat, F)), { status: 409, code: 'conflict', reason: 'not_live' });
      const foundation = done.milestones.find((m: any) => m.state === 'active');
      assert.deepEqual(refusal(await askOn(app, who.K, foundation.id, 'done')), { status: 409, code: 'conflict', reason: 'not_live' });
      // Closed with an unfinished milestone (allowed): the top card still names it; nobody waits.
      assert.deepEqual((await room(app, who.K, P.chat)).thread.about.milestones.waitsForMe, false);
    } finally { await app.close(); }
  });

  test('M16 (0487): a hire cancelled with a request still open: the page names no close and no ask, the top card waits on nobody, '
    + 'the card reads `ended`, and an answer to it is told not_live', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const H = await hire(who.K, [{ title: 'الأساسات', amount: 30000, days: 10 }]);
      const f = { title: 'الدهانات', details: '', startsOn: plus(today, 30), endsOn: plus(today, 35), amount: 7000 };
      const m = byTitle(ok(await propose(app, who.K, H.chat, f)), f.title);
      ok(await close(app, who.K, H.chat));
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${H.req}/cancel`, headers: who.C.headers })).statusCode, 200);
      const after = ok(await page(app, who.C, H.chat));
      assert.deepEqual([after.hire, after.closing, byTitle(after, f.title).ask], ['cancelled', null, null]);
      const r = await room(app, who.C, H.chat);
      assert.equal(r.thread.about.milestones.waitsForMe, false);
      assert.deepEqual(cardsOf(r.messages, m.ask.id).map((c) => c.state), ['ended']);
      assert.deepEqual(refusal(await answer(app, who.C, m.ask.id, { accept: true })), { status: 409, code: 'conflict', reason: 'not_live' });
    } finally { await app.close(); }
  });

  test('M13: core\'s four sets are the database\'s CHECKs (a dropped milestone is never sent, so the page\'s set is the rest)', async (t) => {
    if (needDb(t)) return;
    const set = async (table: string, column: string): Promise<string[]> => {
      const { rows } = await owner!.query(
        `SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
          WHERE c.conrelid = $1::regclass AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ~ ('\\m' || $2 || '\\M') AND pg_get_constraintdef(c.oid) ~ 'ARRAY'`,
        [table, column]);
      assert.equal(rows.length, 1, `${table}.${column}: one CHECK lists its values`);
      return [...String(rows[0].def).matchAll(/'([a-zA-Z]+)'::text/g)].map((x) => x[1]).sort();
    };
    assert.deepEqual(await set('milestones', 'state'), [...MILESTONE_STATES, 'dropped'].sort());
    assert.deepEqual(await set('project_asks', 'kind'), [...ASK_KINDS].sort());
    assert.deepEqual(await set('project_asks', 'state'), [...ASK_STATES].sort());
    assert.deepEqual(await set('messages', 'ask_step'), [...ASK_STEPS].sort());
  });

  test('M14: the older page (J4) and the stream\'s one message carry the same card as the room', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const inRoom = (await room(app, who.K, P.chat)).messages.filter((m) => m.ask !== null);
      assert.ok(inRoom.length >= 2);
      const older = ok(await app.inject({ method: 'GET', url: `/api/v1/chats/${P.chat}/messages?limit=50`, headers: who.K.headers }));
      const last = inRoom[inRoom.length - 1];
      assert.deepEqual(older.items.find((m: any) => m.id === last.id).ask, last.ask);
      const streamed = await withActor(pool!, { role: 'user', accountId: who.K.id, sessionId: who.K.sid }, (tx) => messageById(tx, P.chat, last.id));
      assert.deepEqual(streamed?.ask, last.ask);
      const plainId = older.items.find((m: any) => m.text === 'أهلًا، نبدأ الأسبوع القادم').id as string;
      const plain = await withActor(pool!, { role: 'user', accountId: who.K.id, sessionId: who.K.sid }, (tx) => messageById(tx, P.chat, plainId));
      assert.deepEqual([plain?.text, plain?.ask], ['أهلًا، نبدأ الأسبوع القادم', null]);
    } finally { await app.close(); }
  });

  test('M15: one start day, the newest made first; an agreed milestone is at hand before an earlier proposal, then the earliest proposal, then none', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const h = await hire(who.K, [{ title: 'المرحلة الوحيدة', amount: 1000, days: 5 }]);
      // An earlier hire on the same project, of another contractor, un-hired: the top card reads THIS pair's hire alone.
      await owner!.query(
        `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, cancel_reason)
         VALUES ($1, $2, $3, now() - interval '2 days', now() - interval '1 day', $2, 'un-hired earlier')`, [h.req, who.C.id, who.G.id]);
      const early = { details: '', startsOn: plus(today, -3), endsOn: plus(today, -1), amount: 500 };
      const a = byTitle(ok(await propose(app, who.C, h.chat, { ...early, title: 'مرحلة سابقة أ' })), 'مرحلة سابقة أ');
      const listed = ok(await propose(app, who.C, h.chat, { ...early, title: 'مرحلة سابقة ب' }));
      const b = byTitle(listed, 'مرحلة سابقة ب');
      const only = byTitle(listed, 'المرحلة الوحيدة');
      assert.deepEqual(listed.milestones.map((m: any) => m.id), [only.id, b.id, a.id], 'latest start first; on one start day, the newest made first');
      const top = async () => (await room(app, who.K, h.chat)).thread.about.milestones;
      assert.deepEqual(await top(), { current: { id: only.id, title: 'المرحلة الوحيدة', startsOn: h.day, endsOn: plus(h.day, 4), state: 'active' }, allDone: false, waitsForMe: true },
        'the agreed one is at hand, though two proposals start before it');
      // The customer reads every hire of the project, the earlier one too (row security shows the contractor theirs alone): the
      // row is still this pair's hire's.
      assert.deepEqual((await room(app, who.C, h.chat)).thread.about.milestones,
        { current: { id: only.id, title: 'المرحلة الوحيدة', startsOn: h.day, endsOn: plus(h.day, 4), state: 'active' }, allDone: false, waitsForMe: false });
      const done = byTitle(ok(await askOn(app, who.K, only.id, 'done')), 'المرحلة الوحيدة');
      assert.equal(byTitle(ok(await answer(app, who.C, done.ask.id, { accept: true })), 'المرحلة الوحيدة').state, 'done');
      assert.deepEqual(await top(), { current: { id: a.id, title: 'مرحلة سابقة أ', startsOn: early.startsOn, endsOn: early.endsOn, state: 'proposed' }, allDone: false, waitsForMe: true },
        'none agreed is left: the earliest proposal, the older of the two on its day');
      ok(await withdraw(app, who.C, a.ask.id)); ok(await withdraw(app, who.C, b.ask.id));
      assert.deepEqual(await top(), { current: null, allDone: true, waitsForMe: false }, 'every milestone left is done');
    } finally { await app.close(); }
  });

  test('M17 (A-a; the owner, 19 Nov 2026): D10 names the chat the project\'s close is asked in, to its customer alone — the hire\'s, '
    + 'not an earlier hire\'s; none before a hire, none for a pair with no chat about it, none once the hire is cancelled; the list '
    + 'carries none', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const mine = (w: Who, req: string) => app.inject({ method: 'GET', url: `/api/v1/me/requests/${req}`, headers: w.headers });
      const open = (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
         VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [who.C.id, `${TAG}${++n}`, DETAILS])).rows[0].id as string;
      assert.equal(ok(await mine(who.C, open)).hireChatId, null, 'no hire yet: no chat named');

      // The hire, and an earlier one on the same project, of another contractor, un-hired, whose pair has a chat about the project
      // too: the wrong pick exists, and it is the customer's to read.
      const h = await hire(who.K);
      await owner!.query(
        `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, cancelled_by, cancel_reason)
         VALUES ($1, $2, $3, now() - interval '2 days', now() - interval '1 day', $2, 'un-hired earlier')`, [h.req, who.C.id, who.G.id]);
      const earlier = (await owner!.query(
        `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, request_id)
         VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'request', $3, $3) RETURNING id`, [who.C.id, who.G.id, h.req])).rows[0].id as string;
      const named = ok(await mine(who.C, h.req)).hireChatId;
      assert.equal(named, h.chat, 'the chat engagement_chat names for the hire');
      assert.notEqual(named, earlier);
      // The app's «تم إنجاز المشروع»: the close asked in the chat D10 named reaches the contractor.
      const asked = ok(await close(app, who.C, named));
      assert.deepEqual([asked.closing.kind, asked.closing.mine], ['close', true]);
      assert.deepEqual([ok(await page(app, who.K, h.chat)).closing.id, ok(await page(app, who.K, h.chat)).closing.mine], [asked.closing.id, false]);
      ok(await withdraw(app, who.C, asked.closing.id));

      // D10 is the customer's door: the contractor and a stranger have one 404.
      for (const w of [who.K, who.S]) assert.deepEqual(refusal(await mine(w, h.req)), { status: 404, code: 'not_found' });
      // The list (D9) carries none.
      const listed = (ok(await app.inject({ method: 'GET', url: '/api/v1/me/requests?limit=50', headers: who.C.headers })).items as any[])
        .find((r) => r.id === h.req);
      assert.ok(listed, 'the project is in its customer\'s list');
      assert.equal('hireChatId' in listed, false, 'the list does not carry the hire\'s chat');

      // A hire whose two people have no chat about it (one made where none opened): none named.
      const bare = await hire(who.G);
      await inEtl('DELETE FROM conversations WHERE id = $1', [bare.chat]);
      assert.equal(ok(await mine(who.C, bare.req)).hireChatId, null, 'no chat about the project: none named');

      // Cancelled: the hire is over, and no chat is named for it.
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${h.req}/cancel`, headers: who.C.headers })).statusCode, 200);
      const cancelled = ok(await mine(who.C, h.req));
      assert.deepEqual([cancelled.status, cancelled.cancelledAt === null, cancelled.hireChatId], ['closed', false, null]);
    } finally { await app.close(); }
  });
});
