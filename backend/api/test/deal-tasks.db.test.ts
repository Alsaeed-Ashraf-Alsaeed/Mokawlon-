// منصة مقاولون — S-H: what a deal still asks of the caller, for the banner the app keeps on top until it is done, over HTTP, against the
// database (owner, 12 Nov 2026: «a banner on the top that should be always there for the other party to tell them to accept or refuse and
// to rate»).
//
// The deals are made through the routes where the step is what is being proved (a proposal, an answer, a rating), and written as the
// loader writes rows where a fixture needs more of them than the meters allow (ten an hour per owner). Proved here: both lists always
// present; a proposal is to answer, a confirmed deal to rate, and each leaves when it is done; what asks nothing (a decline, a
// withdrawal, a proposal whose ad left the live set, the publisher's side, a stranger); a block hides the answer the door would refuse
// and keeps the rating the door would take; a property rated once asks its next taker nothing; a gone publisher asks nothing; ten
// each, newest first; a blank title reads as a word; nothing about the publisher rides on it; and both statements walk their index.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { myDealTasks, NO_TITLE } from '../../core/src/deal-tasks.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966552180190', T = '+966552180191', S = '+966552180192';
const PHONES = [O, T, S];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** o: publishes the ads. t: contacts them and is named. s: a stranger, and the second taker of a reopened ad. */
let o: Who, t: Who, s: Who;
const TITLE = 'شقة للبيع في حي الياسمين';
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const fresh = async () => {
  const ids = [o.id, t.id, s.id];
  await inEtl('DELETE FROM property_deals WHERE owner_id = ANY($1) OR taker_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM properties WHERE owner_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM listings WHERE owner_id = ANY($1)', [ids]);
  await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = ANY($1)', [ids]);
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'chat_by_advert')");
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
};
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  for (const table of ['property_deals WHERE owner_id IN (M) OR taker_id IN (M)', 'account_ratings WHERE account_id IN (M)',
    'advert_contacts WHERE owner_id IN (M) OR other_id IN (M)', 'notifications WHERE account_id IN (M)', 'blocks WHERE blocker_id IN (M) OR blocked_id IN (M)',
    'properties WHERE owner_id IN (M)', 'conversations WHERE party_low IN (M) OR party_high IN (M)']) {
    await inEtl(`DELETE FROM ${table.replaceAll('(M)', `(${mine})`)}`, [PHONES]);
  }
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}

let n = 0;
/** One property of `by`, live as the board reads it (the photo floor, a licence, approved). */
async function advert(by: Who, title = TITLE): Promise<string> {
  let id: string;
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [by.id, `tasks-${process.pid}-${++n}`, title])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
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
    const first = serve();
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try { o = await signIn(O, 'ناشر'); t = await signIn(T, 'آخذ'); s = await signIn(S, 'غريب'); } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await fresh(); });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

const tasks = (app: Server, who: Who) => app.inject({ method: 'GET', url: '/api/v1/me/deal-tasks', headers: who.headers });
const body = async (app: Server, who: Who) => { const r = await tasks(app, who); assert.equal(r.statusCode, 200, r.body); return JSON.parse(r.body); };
const NONE = { toAnswer: [], toRate: [] };
/** `who` contacts `ad` through the app; the pair's one thread comes back. */
async function contact(app: Server, who: Who, ad: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { propertyId: ad } });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().id as string;
}
/** o proposes `ad` to the other party of `thread`. */
async function propose(app: Server, ad: string, thread: string): Promise<{ id: string; proposedAt: string }> {
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
  const r = await app.inject({ method: 'POST', url: `/api/v1/properties/${ad}/deal`, headers: o.headers, payload: { threadId: thread } });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().deal;
}
const answer = async (app: Server, who: Who, deal: string, accept: boolean) => {
  const r = await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/answer`, headers: who.headers, payload: { accept } });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().deal as { id: string; answeredAt: string };
};
const rate = (app: Server, who: Who, deal: string) =>
  app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: who.headers, payload: { rate: 4.5, body: 'ممتاز' } });

describe('S-H: what a deal still asks of the caller', () => {
  test('a proposal is to answer, then a confirmed deal is to rate, then nothing; the publisher and a stranger are asked nothing at any step', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      for (const who of [o, t, s]) assert.deepEqual(await body(app, who), NONE, 'both lists are always there, empty');
      const ad = await advert(o);
      const thread = await contact(app, t, ad);
      const d = await propose(app, ad, thread);
      const asked = await tasks(app, t);
      assert.deepEqual(JSON.parse(asked.body), { toAnswer: [{ dealId: d.id, kind: 'property', title: TITLE, threadId: thread, at: d.proposedAt, propertyWanted: false }], toRate: [] });
      // Nothing of the publisher's rides on it: no account id, no phone.
      assert.ok(!asked.body.includes(o.id));
      for (const p of PHONES) assert.ok(!asked.body.includes(p.slice(4)));
      assert.deepEqual(await body(app, o), NONE, 'the publisher proposed and waits: it is asked nothing');
      assert.deepEqual(await body(app, s), NONE);
      const yes = await answer(app, t, d.id, true);
      assert.deepEqual(await body(app, t), { toAnswer: [], toRate: [{ dealId: d.id, kind: 'property', title: TITLE, threadId: thread, at: yes.answeredAt, propertyWanted: false }] });
      assert.deepEqual(await body(app, o), NONE, 'the publisher is never asked to rate');
      assert.equal((await rate(app, t, d.id)).statusCode, 200);
      assert.deepEqual(await body(app, t), NONE, 'rated: the banner has nothing left');
      // A stale banner's tap is refused by the door as it already is: answering a settled deal, rating a rated property.
      const again = await app.inject({ method: 'POST', url: `/api/v1/deals/${d.id}/answer`, headers: t.headers, payload: { accept: true } });
      assert.deepEqual([again.statusCode, again.json().error.reason], [409, 'deal_settled']);
      const twice = await rate(app, t, d.id);
      assert.deepEqual([twice.statusCode, twice.json().error.reason], [409, 'already_rated']);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/deal-tasks', headers: APP })).statusCode, 401, 'not signed in');
    } finally { await app.close(); }
  });

  test('a decline, a withdrawal and a proposal whose ad left the live set by time ask nothing', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad1 = await advert(o), ad2 = await advert(o, 'دور للإيجار'), ad3 = await advert(o, 'أرض تجارية');
      const thread = await contact(app, t, ad1);
      await contact(app, t, ad2); const thread3 = await contact(app, t, ad3);
      const d1 = await propose(app, ad1, thread);
      await answer(app, t, d1.id, false);
      const d2 = await propose(app, ad2, thread);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${d2.id}/withdraw`, headers: o.headers })).statusCode, 200);
      const d3 = await propose(app, ad3, thread);
      assert.deepEqual((await body(app, t)).toAnswer.map((x: { dealId: string }) => x.dealId), [d3.id]);
      // The ad's run ends: no row changes, and the strip of that ad's own thread (0436) reads the proposal as voided; the banner
      // does not ask for it.
      await inEtl("UPDATE properties SET expires_at = now() - interval '1 second' WHERE id = $1", [ad3]);
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/chats/${thread3}/deal`, headers: t.headers })).json().deal.state, 'voided');
      assert.deepEqual(await body(app, t), NONE);
    } finally { await app.close(); }
  });

  test('a block hides the proposal (the answer door refuses it) and keeps the rating (the rating door takes it), either way round', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad1 = await advert(o), ad2 = await advert(o, 'فيلا للبيع');
      const thread = await contact(app, t, ad1);
      await contact(app, t, ad2);
      const took = await propose(app, ad1, thread);
      const yes = await answer(app, t, took.id, true);
      const open = await propose(app, ad2, thread);
      assert.deepEqual((await body(app, t)).toAnswer.map((x: { dealId: string }) => x.dealId), [open.id]);
      for (const [blocker, blocked] of [[o, t], [t, o]]) {
        await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker.id, blocked.id]);
        assert.deepEqual(await body(app, t),
          { toAnswer: [], toRate: [{ dealId: took.id, kind: 'property', title: TITLE, threadId: thread, at: yes.answeredAt, propertyWanted: false }] }, `${blocker === o ? 'o' : 't'} blocked`);
        const refused = await app.inject({ method: 'POST', url: `/api/v1/deals/${open.id}/answer`, headers: t.headers, payload: { accept: true } });
        assert.deepEqual([refused.statusCode, refused.json().error.code], [403, 'blocked'], 'CONTROL: the door refuses what the banner hides');
        await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [blocker.id]);
      }
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      assert.equal((await rate(app, t, took.id)).statusCode, 200, 'CONTROL: the door takes what the banner keeps');
      assert.deepEqual(await body(app, t), NONE);
    } finally { await app.close(); }
  });

  test('a property is rated once: its next taker is asked nothing to rate; a publisher who left is still asked for', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const first = await propose(app, ad, await contact(app, t, ad));
      await answer(app, t, first.id, true);
      assert.equal((await rate(app, t, first.id)).statusCode, 200);
      // Reopened (0401), taken by s: confirmed, but the property has its one rating.
      await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [ad]);
      const second = await propose(app, ad, await contact(app, s, ad));
      await answer(app, s, second.id, true);
      assert.deepEqual(await body(app, s), NONE);
      // A confirmed, unrated deal of a publisher whose account is then deleted: the door still takes the rating (the owner, 16 Nov
      // 2026, «a»), so the banner still asks for it — and once it is given, asks nothing.
      const ad2 = await advert(o, 'شقة أخرى');
      const third = await propose(app, ad2, await contact(app, t, ad2));
      await answer(app, t, third.id, true);
      assert.equal((await body(app, t)).toRate.length, 1);
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [o.id]);
      const left = await body(app, t);
      assert.deepEqual(left.toRate.map((x: { dealId: string }) => x.dealId), [third.id], 'a publisher who left is still asked for');
      assert.equal((await rate(app, t, third.id)).statusCode, 200, 'the door takes it');
      assert.deepEqual(await body(app, t), NONE, 'rated: nothing left to ask');
    } finally { await app.close(); }
  });

  test('ten of each, newest deal first, and a blank title reads as a word', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      // More deals than the meters let one owner propose in an hour: written as the loader writes them, each ad with the thread its
      // contact opened, as the route opens one (0436: an ad's own thread).
      const made: { answer: string[]; rate: string[] } = { answer: [], rate: [] };
      const threadOf = new Map<string, string>();
      // Ten is the wire's promise, written here and not read from the code (a constant read from the code moves with it: measured).
      const TEN = 10;
      for (let k = 0; k < TEN + 2; k++) {
        for (const state of ['proposed', 'confirmed'] as const) {
          const ad = await advert(o, k === TEN + 1 ? 'عقار جديد' : TITLE);
          const th = (await inEtl(`INSERT INTO conversations (party_low, party_high, advert_kind, advert_id)
            VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'property', $3) RETURNING id`, [o.id, t.id, ad])).rows[0].id as string;
          const id = (await inEtl(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
            VALUES ($1, $2, $3, $4, $5::text::property_deal_state, now() - interval '1 hour' + $6::int * interval '1 minute',
                    CASE WHEN $5::text = 'confirmed' THEN now() END) RETURNING id`,
            [ad, o.id, t.id, k === TEN + 1 ? '   ' : TITLE, state, k])).rows[0].id as string;
          (state === 'proposed' ? made.answer : made.rate).unshift(id);
          threadOf.set(id, th);
        }
      }
      const got = await body(app, t);
      assert.deepEqual(got.toAnswer.map((x: { dealId: string }) => x.dealId), made.answer.slice(0, TEN));
      assert.deepEqual(got.toRate.map((x: { dealId: string }) => x.dealId), made.rate.slice(0, TEN));
      assert.deepEqual([made.answer.length, got.toAnswer.length, got.toRate.length], [12, 10, 10]);
      assert.deepEqual([got.toAnswer[0].title, got.toRate[0].title, got.toAnswer[1].title], [NO_TITLE, NO_TITLE, TITLE]);
      for (const x of [...got.toAnswer, ...got.toRate]) assert.equal(x.threadId, threadOf.get(x.dealId), 'a task names a thread that is not its ad\'s own');
    } finally { await app.close(); }
  });

  test('a good asks the same (S-G2): to answer, then to rate until rated once, mixed newest first with a property\'s; a good gone from the board asks nothing', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const GOOD = 'أسمنت مقاوم للكبريتات';
      const good = async (title = GOOD): Promise<string> => {
        let id = '';
        await owner!.query('BEGIN');
        try {
          await owner!.query("SELECT set_config('app.role', 'etl', true)");
          id = (await owner!.query(
            `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
             VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
            [o.id, `tasks-good-${process.pid}-${++n}`, title])).rows[0].id as string;
          await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [id]);
          await owner!.query('COMMIT');
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
        return id;
      };
      const contactGood = async (g: string) => {
        const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { listingId: g } });
        assert.equal(r.statusCode, 200, r.body);
        return r.json().id as string;
      };
      const proposeGood = async (g: string, thread: string) => {
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${g}/deal`, headers: o.headers, payload: { threadId: thread } });
        assert.equal(r.statusCode, 200, r.body);
        return r.json().deal as { id: string; proposedAt: string };
      };
      // A property's proposal first, then a good's: newest first across the two kinds.
      const ad = await advert(o);
      const thread = await contact(app, t, ad);
      const g1 = await good();
      const gThread = await contactGood(g1);
      assert.notEqual(gThread, thread, 'CONTROL: the good has a thread of its own (0436)');
      const pd = await propose(app, ad, thread);
      const gd = await proposeGood(g1, gThread);
      // Each task names its own advert's thread. A good's says how much it takes (goods PT1c-c): this one, proposed with no
      // amount, takes the whole good, in no unit of its own.
      const WHOLE = { goodQuantity: null, goodUnitKey: null, goodUnitRaw: null, goodRent: false, goodWanted: false };
      assert.deepEqual(await body(app, t), { toAnswer: [
        { dealId: gd.id, kind: 'good', title: GOOD, threadId: gThread, at: gd.proposedAt, ...WHOLE },
        { dealId: pd.id, kind: 'property', title: TITLE, threadId: thread, at: pd.proposedAt, propertyWanted: false },
      ], toRate: [] });
      assert.deepEqual(await body(app, o), NONE, 'the publisher of a good is asked nothing either');
      // Yes to the good: it is to rate; rated, it is gone, and the door refuses a second rating of that good.
      const yes = await answer(app, t, gd.id, true);
      assert.deepEqual(await body(app, t), { toAnswer: [{ dealId: pd.id, kind: 'property', title: TITLE, threadId: thread, at: pd.proposedAt, propertyWanted: false }],
        toRate: [{ dealId: gd.id, kind: 'good', title: GOOD, threadId: gThread, at: yes.answeredAt, ...WHOLE }] });
      assert.equal((await rate(app, t, gd.id)).statusCode, 200);
      assert.deepEqual((await body(app, t)).toRate, [], 'rated once: the good asks nothing more');
      assert.deepEqual([(await rate(app, t, gd.id)).json().error.reason], ['already_rated'], 'CONTROL: the door agrees');
      // A good whose run ends by time: the row is not touched (0413's trigger fires on the live columns, not the clock), so only the
      // banner's own check of the live set keeps it from asking.
      const g2 = await good('حديد تسليح ١٢ ملم');
      const g2Thread = await contactGood(g2);
      const gd2 = await proposeGood(g2, g2Thread);
      assert.deepEqual((await body(app, t)).toAnswer.map((x: { dealId: string }) => x.dealId), [gd2.id, pd.id]);
      await inEtl("UPDATE listings SET expires_at = now() - interval '1 second' WHERE id = $1", [g2]);
      assert.equal((await owner!.query('SELECT state::text AS s FROM listing_deals WHERE id = $1', [gd2.id])).rows[0].s, 'proposed', 'CONTROL: the row still says proposed');
      assert.deepEqual((await body(app, t)).toAnswer.map((x: { dealId: string }) => x.dealId), [pd.id]);
      // And the strips agree with the banner: the property's thread shows its proposal, still answerable; the lapsed good's own thread
      // shows its proposal as voided, and asks nothing.
      const shown = (await app.inject({ method: 'GET', url: `/api/v1/chats/${thread}/deal`, headers: t.headers })).json().deal;
      assert.deepEqual([shown.id, shown.kind, shown.state], [pd.id, 'property', 'proposed']);
      const lapsed = (await app.inject({ method: 'GET', url: `/api/v1/chats/${g2Thread}/deal`, headers: t.headers })).json().deal;
      assert.deepEqual([lapsed.id, lapsed.kind, lapsed.state], [gd2.id, 'good', 'voided']);
    } finally { await app.close(); }
  });

  test('goods PT1c-c: a good\'s task says how much it takes, in its unit, to answer and then to rate; the seller\'s own words for a unit too', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const good = async (unitKey: string | null, unitRaw: string | null): Promise<string> => {
        let id = '';
        await owner!.query('BEGIN');
        try {
          await owner!.query("SELECT set_config('app.role', 'etl', true)");
          id = (await owner!.query(
            `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, price_unit, quantity, unit_key, unit_raw,
                                   status, reviewed_at, is_active, expires_at)
             VALUES ($1, $2, 'أسمنت', 'cement', 'sale', 'sale', 22, 'perUnit', 500, $3, $4, 'approved', now(), true, now() + interval '30 days')
             RETURNING id`,
            [o.id, `tasks-part-${process.pid}-${++n}`, unitKey, unitRaw])).rows[0].id as string;
          await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [id]);
          await owner!.query('COMMIT');
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
        return id;
      };
      const ask = async (g: string, quantity: number) => {
        const th = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { listingId: g } });
        assert.equal(th.statusCode, 200, th.body);
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${g}/deal`, headers: o.headers, payload: { threadId: th.json().id, quantity } });
        assert.equal(r.statusCode, 200, r.body);
        return r.json().deal as { id: string };
      };
      const sacks = await ask(await good('كيس', null), 120);
      const words = await ask(await good(null, 'شوال'), 2.5);
      const amounts = (list: Array<Record<string, unknown>>) =>
        list.map((x) => [x.dealId, x.goodQuantity, x.goodUnitKey, x.goodUnitRaw]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const both = [[sacks.id, 120, 'كيس', null], [words.id, 2.5, null, 'شوال']].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      assert.deepEqual(amounts((await body(app, t)).toAnswer), both, 'to answer: the amount and the unit each was proposed in');
      await answer(app, t, sacks.id, true);
      await answer(app, t, words.id, true);
      const after = await body(app, t);
      assert.deepEqual(after.toAnswer, []);
      assert.deepEqual(amounts(after.toRate), both, 'to rate: the same amount, the same unit');
    } finally { await app.close(); }
  });

  test('goods PT1d (0558): a good is asked once of each buyer, on the newer of two takes; another buyer\'s rating leaves theirs; a rental asks on each rental', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const good = async (rent: boolean): Promise<string> => {
        let id = '';
        await owner!.query('BEGIN');
        try {
          await owner!.query("SELECT set_config('app.role', 'etl', true)");
          id = (await owner!.query(
            `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, price_unit, quantity, unit_key,
                                   status, reviewed_at, is_active, expires_at)
             VALUES ($1, $2, 'أسمنت', 'cement', $3, $3, 22, $4::price_unit, $5, $6, 'approved', now(), true, now() + interval '30 days')
             RETURNING id`,
            [o.id, `tasks-pt1d-${process.pid}-${++n}`, rent ? 'rent' : 'sale', rent ? 'perDay' : 'perUnit', rent ? 0 : 500, rent ? null : 'كيس'])).rows[0].id as string;
          await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [id]);
          await owner!.query('COMMIT');
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
        return id;
      };
      /** o proposes `g` to `who` (an amount, or the whole good) through the routes, and `who` says yes. */
      const take = async (g: string, who: Who, quantity?: number): Promise<{ id: string; thread: string }> => {
        const th = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { listingId: g } });
        assert.equal(th.statusCode, 200, th.body);
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${g}/deal`, headers: o.headers,
          payload: quantity === undefined ? { threadId: th.json().id } : { threadId: th.json().id, quantity } });
        assert.equal(r.statusCode, 200, r.body);
        await answer(app, who, r.json().deal.id, true);
        return { id: r.json().deal.id as string, thread: th.json().id as string };
      };
      const toRate = async (who: Who) => (await body(app, who)).toRate.map((x: { dealId: string }) => x.dealId);
      const g = await good(false);
      const A = await take(g, t, 10);
      const B = await take(g, t, 15);
      const C = await take(g, s, 20);
      assert.equal(A.thread, B.thread, 'CONTROL: one thread for the pair and the good');
      assert.deepEqual(await toRate(t), [B.id], 'two takes of one good ask once, on the newer');
      assert.deepEqual(await toRate(s), [C.id]);
      assert.deepEqual((await body(app, s)).toRate.map((x: { goodRent: boolean }) => x.goodRent), [false], 'a sale is asked as a sale');
      const strip = (await app.inject({ method: 'GET', url: `/api/v1/chats/${B.thread}/deal`, headers: t.headers })).json().deal;
      assert.deepEqual([strip.id, strip.canRate], [B.id, true], 'the strip offers it too');
      // t rates through the OLDER deal: the banner's row goes, and the newer deal is already rated.
      assert.equal((await rate(app, t, A.id)).statusCode, 200);
      assert.deepEqual(await toRate(t), []);
      const twice = await rate(app, t, B.id);
      assert.deepEqual([twice.statusCode, twice.json().error.reason], [409, 'already_rated']);
      assert.deepEqual(await toRate(s), [C.id], 'another buyer\'s rating leaves s\'s question');
      assert.equal((await rate(app, s, C.id)).statusCode, 200);
      assert.deepEqual(await toRate(s), []);
      assert.equal(Number((await owner!.query("SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND type = 'newRating'", [o.id])).rows[0].n), 2,
        'the seller is told of each buyer\'s rating');
      // A rental, rented twice by t: asked on each, newest first, and rated on each.
      const r = await good(true);
      const D = await take(r, t);
      await inEtl("UPDATE listings SET deal_status = 'available' WHERE id = $1", [r]);
      const E = await take(r, t);
      assert.deepEqual(await toRate(t), [E.id, D.id]);
      // goods RT2: the banner asks each rental as a rental (0561), and each sale as a sale
      const rents = async (who: Who) => (await body(app, who)).toRate.map((x: { dealId: string; goodRent: boolean }) => [x.dealId, x.goodRent]);
      assert.deepEqual(await rents(t), [[E.id, true], [D.id, true]]);
      assert.equal((await rate(app, t, D.id)).statusCode, 200);
      assert.deepEqual(await toRate(t), [E.id]);
      assert.equal((await rate(app, t, E.id)).statusCode, 200);
      assert.deepEqual(await toRate(t), []);
    } finally { await app.close(); }
  });

  test('each statement walks its own state\'s index, a property\'s and a good\'s, against tables where the other indexes are dearer', async (c) => {
    if (needDb(c)) return;
    // NOT ON AN EMPTY TABLE: there every index costs one page, and the planner took `property_deals_one_open` (every open proposal on the
    // site) for the caller's proposals as readily as this one (measured). And not for a caller with few deals: there the plain
    // `property_deals_taker` reads them all in a page, and the planner rightly takes it (measured too). The index is for the person it
    // was made for — one who has collected many deals that ask nothing (400 declined here) — beside a site with other open proposals
    // (400 to somebody else), the statistics read, as a board's plan is read against data of a size.
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      const ads = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
        SELECT $1, 'tasks-plan-' || $2 || '-' || g, 'إعلان', 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)
          FROM generate_series(1, 800) g RETURNING id`, [o.id, String(process.pid)])).rows.map((r) => r.id as string);
      await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) SELECT p, k, 'https://x/' || k || '.webp' FROM unnest($1::uuid[]) p, generate_series(1, 3) k`, [ads]);
      await owner!.query(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at)
        SELECT p, $2, CASE WHEN n <= 400 THEN $3 ELSE $4 END::uuid, 'إعلان', (CASE WHEN n <= 400 THEN 'declined' ELSE 'proposed' END)::property_deal_state,
               CASE WHEN n <= 400 THEN now() END
          FROM unnest($1::uuid[]) WITH ORDINALITY AS u(p, n)`, [ads, o.id, t.id, s.id]);
      // The same for goods (S-G2): 800 listings of o's, 400 declined by t and 400 open to s, so 0426's two indexes are measured as 0410's are.
      const goods = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active)
        SELECT $1, 'tasks-plan-good-' || $2 || '-' || g, 'سلعة للبيع', 'cement', 'sale', 'sale', 22, 'approved', now(), true
          FROM generate_series(1, 800) g RETURNING id`, [o.id, String(process.pid)])).rows.map((r) => r.id as string);
      await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) SELECT l, 1, 'https://x/g.webp' FROM unnest($1::uuid[]) l`, [goods]);
      await owner!.query(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, answered_at)
        SELECT l, $2, CASE WHEN n <= 400 THEN $3 ELSE $4 END::uuid, 'سلعة', (CASE WHEN n <= 400 THEN 'declined' ELSE 'proposed' END)::property_deal_state,
               CASE WHEN n <= 400 THEN now() END
          FROM unnest($1::uuid[]) WITH ORDINALITY AS u(l, n)`, [goods, o.id, t.id, s.id]);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    await owner!.query('ANALYZE property_deals'); await owner!.query('ANALYZE listing_deals');
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [t.id]);
      for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) await client.query(`SET LOCAL ${off} = off`);
      const used: string[] = [];
      await myDealTasks({ query: async (sql: string, params?: unknown[]) => {
        const plan = (await client.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan;
        type Node = Record<string, unknown> & { Plans?: Node[] };
        const walk = (x: Node): void => {
          if (x['Relation Name'] === 'property_deals' || x['Relation Name'] === 'listing_deals') used.push(String(x['Index Name'] ?? x['Node Type']));
          // A policy's own reads (SubPlan, InitPlan) are not the list's scan; the fenced CTE is (an InitPlan named `CTE mine`).
          (x.Plans ?? []).filter((y) => !['SubPlan', 'InitPlan'].includes(String(y['Parent Relationship'])) || String(y['Subplan Name']).startsWith('CTE ')).forEach(walk);
        };
        walk(plan as Node);
        return client.query(sql, params);
      } } as never);
      // Each statement is the two kinds' branches, each on its own state's partial index (0410 for a property, 0426 for a good; a
      // good's «to rate» by its rater since 0568, goods B10 the wanted half, and a property's since 0570, wanted properties).
      assert.deepEqual(used, ['property_deals_taker_proposed', 'listing_deals_taker_proposed', 'property_deals_rater_confirmed', 'listing_deals_rater_confirmed']);
    } finally { await client.query('ROLLBACK'); client.release(); }
  });
});
