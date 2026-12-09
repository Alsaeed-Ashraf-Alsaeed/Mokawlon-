// منصة مقاولون — a property is rated by the person who took it, over HTTP, against the database (S-B, migration 0402; owner, 10 Nov 2026).
//
// The person named in a CONFIRMED deal rates its owner once; the owner answers once. The doors, the counters and the policies are proved
// in backend/db/test/0402_*.test.mjs; this file proves what the ROUTES make of them: the Deal object by value (the raw body, so a field a
// schema forgot to strip shows), the one 404 for "not yours" and "not there", the 409 reasons, the 400s the schema holds before the door
// is asked, the reply's four refusals, and the strip's read of the two new fields.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { RATE_REFUSALS, REPLY_REFUSALS } from '../../core/src/property-reviews.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966552180174', T = '+966552180175', S = '+966552180176', G = '+966552180177';
const PHONES = [O, T, S, G];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** o: publishes the ads. t: contacts them and is named. s: a stranger who has a thread with o but contacted none of o's ads. g: leaves. */
let o: Who, t: Who, s: Who, g: Who;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00998';
const TITLE = 'شقة للبيع في حي الملقا';
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;

async function inEtl<T = pg.QueryResult>(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, [PHONES]);
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}
/** Every test starts from the same empty cast: no deal, no contact, no block, no ad, no meter taken, nothing in anybody's inbox. */
const fresh = async () => {
  const ids = [o.id, t.id, s.id, g.id];
  await inEtl('DELETE FROM property_deals WHERE owner_id = ANY($1) OR taker_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM properties WHERE owner_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM listings WHERE owner_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM sponsored_ads WHERE publisher_id = ANY($1)', [ids]);
  await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = ANY($1)', [ids]);
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'chat_by_advert')");
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
};

/** Only what the people were told: for a test that has made its deal and now reads what the next step tells. */
const clearInbox = () => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[o.id, t.id, s.id, g.id]]);

let n = 0;
/** One property of `by`, live as the board reads it (the photo floor, a licence, approved); `wanted` makes it a wanted ad. */
async function advert(by: Who, title = TITLE, group: 'sale' | 'wanted' = 'sale'): Promise<string> {
  // The ad and its three photos in ONE transaction: the floor is checked at commit.
  let id: string;
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', $4, $5, 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [by.id, `deal-${process.pid}-${++n}`, title, group === 'wanted' ? 'wantedBuy' : 'sale', group])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
const contactsOf = async (ad: string) => (await owner!.query('SELECT kind, owner_id, other_id FROM advert_contacts WHERE advert_id = $1 ORDER BY other_id', [ad])).rows;
const dealRows = async (ad: string) => (await owner!.query('SELECT id, state::text, owner_id, taker_id, answered_at, property_title FROM property_deals WHERE property_id = $1 ORDER BY id', [ad])).rows;
const dealStatus = async (ad: string) => (await owner!.query('SELECT deal_status::text AS d FROM properties WHERE id = $1', [ad])).rows[0].d as string;
const notices = async (a: Who) => (await owner!.query(
  'SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications WHERE account_id = $1 ORDER BY id', [a.id])).rows;
const meters = async () => Number((await owner!.query("SELECT count(*) AS n FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')")).rows[0].n);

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
    try { o = await signIn(O, 'ناشر'); t = await signIn(T, 'آخذ'); s = await signIn(S, 'غريب'); g = await signIn(G, 'مغادر'); }
    finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await fresh(); });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const open = (app: Server, who: Who, body: object) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: body });
const propose = (app: Server, who: Who, ad: string, threadId: string) =>
  app.inject({ method: 'POST', url: `/api/v1/properties/${ad}/deal`, headers: who.headers, payload: { threadId } });
const answer = (app: Server, who: Who, deal: string, accept: unknown) =>
  app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/answer`, headers: who.headers, payload: { accept } });
const withdraw = (app: Server, who: Who, deal: string) => app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/withdraw`, headers: who.headers });
const strip = (app: Server, who: Who, thread: string) => app.inject({ method: 'GET', url: `/api/v1/chats/${thread}/deal`, headers: who.headers });
/** t contacts `ad` through the app; the pair's one thread comes back. */
async function contact(app: Server, ad: string): Promise<string> {
  const r = await open(app, t, { propertyId: ad });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().id as string;
}
/** A live ad of o's that t contacted, and the pair's thread. */
async function contacted(app: Server, title = TITLE): Promise<{ ad: string; thread: string }> {
  const ad = await advert(o, title); return { ad, thread: await contact(app, ad) };
}
/** An open proposal over HTTP: `{ ad, thread, id }`. */
async function proposed(app: Server): Promise<{ ad: string; thread: string; id: string }> {
  // several deals of one pair in a test would meet the three-a-day pair meter
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
  const c = await contacted(app);
  const r = await propose(app, o, c.ad, c.thread);
  assert.equal(r.statusCode, 200, r.body);
  return { ...c, id: r.json().deal.id as string };
}


// ---------------------------------------------------------------------------------------------------------------------------------
const review = (app: Server, who: Who, deal: string, body: unknown) =>
  app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: who.headers, payload: body as object });
const replyTo = (app: Server, who: Who, rev: string, body: unknown) =>
  app.inject({ method: 'POST', url: `/api/v1/property-reviews/${rev}/reply`, headers: who.headers, payload: body as object });
/** A deal the person named has CONFIRMED over HTTP: `{ ad, thread, id }`. */
async function confirmed(app: Server): Promise<{ ad: string; thread: string; id: string }> {
  const d = await proposed(app);
  const r = await answer(app, t, d.id, true);
  assert.equal(r.statusCode, 200, r.body);
  return d;
}
const reviewRows = async (dealId: string) => (await owner!.query(
  'SELECT id, subject_id, rater_id, rate::float8 AS rate, body, reply, deleted_at FROM property_reviews WHERE deal_id = $1', [dealId])).rows;
const counter = async (a: Who) => (await owner!.query(
  'SELECT project_count, property_count, property_sum::float8 AS property_sum FROM account_ratings WHERE account_id = $1', [a.id])).rows[0] ?? null;

describe('the vocabulary the rating doors answer in (S-B)', () => {
  test('every outcome a door can answer is one core maps — read from the doors\' own bodies, so an outcome the SQL gains must reach the route', async (c) => {
    if (needDb(c)) return;
    const outcomes = async (fn: string) => {
      const def = (await owner!.query('SELECT pg_get_functiondef(p.oid) AS d FROM pg_proc p WHERE p.proname = $1', [fn])).rows[0].d as string;
      return [...new Set([...def.matchAll(/outcome := '([a-z_]+)'/g)].map((m) => m[1]))].sort();
    };
    assert.deepEqual(await outcomes('property_review_write'), ['written', ...RATE_REFUSALS].sort());
    assert.deepEqual(await outcomes('property_review_reply'), ['replied', ...REPLY_REFUSALS].sort());
  });
});

describe('POST /api/v1/deals/:id/review — the person named rates the owner', () => {
  test('200 {deal}: the raw body by value — the rating filled, canRate false — the owner is told once who rated and the stars (0562), and both strips read it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await confirmed(app);
      assert.equal((await strip(app, t, thread)).json().deal.canRate, true, 'before: the person named may rate');
      assert.equal((await strip(app, o, thread)).json().deal.canRate, false, 'the owner never may');
      await clearInbox();
      const res = await review(app, t, id, { rate: 4.5, body: 'ممتاز، شكراً' });
      assert.equal(res.statusCode, 200, res.body);
      const d = res.json().deal;
      const row = (await reviewRows(id))[0];
      assert.equal(res.body, JSON.stringify({ deal: {
        id, kind: 'property', state: 'confirmed', mine: 'taker', proposedAt: d.proposedAt, answeredAt: d.answeredAt,
        review: { id: row.id, rate: 4.5, body: 'ممتاز، شكراً', writtenAt: d.review.writtenAt, reply: null, repliedAt: null }, canRate: false, propertyId: ad, propertyTitle: TITLE, propertyWanted: false } }));
      assert.ok(!Number.isNaN(Date.parse(d.review.writtenAt)));
      assert.deepEqual([row.subject_id, row.rater_id], [o.id, t.id]);
      assert.deepEqual(await counter(o), { project_count: 0, property_count: 1, property_sum: 4.5 });
      for (const p of PHONES) assert.ok(!res.body.includes(p.slice(4)), 'a number is in the body');
      // The tap opens the owner's ratings page (0410; it opened the profile, `account`, before) on THIS review, whose id it
      // carries (0458). 0562 (the owner, 30 Nov 2026: «Name + stars»): who rated and the stars, then the ad.
      assert.deepEqual(await notices(o), [{ type: 'propertyRated', title: 'وصلك تقييم جديد', body: `آخذ قام بتقييمك بـ 4.5 من 5 على «${TITLE}»`,
        target_type: null, target_id: row.id, opens: 'ratings', actor_id: t.id, by_system: false }]);
      // both strips: the owner reads the rating (mine: owner), the person named reads theirs and may not rate again
      const so = (await strip(app, o, thread)).json().deal, st = (await strip(app, t, thread)).json().deal;
      assert.deepEqual([so.mine, so.review.rate, so.review.body, so.canRate], ['owner', 4.5, 'ممتاز، شكراً', false]);
      assert.deepEqual([st.mine, st.review.id, st.canRate], ['taker', row.id, false]);
    } finally { await app.close(); }
  });

  test('absent, null and blank words all store nothing; a half star and a five are fine', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const a = await confirmed(app);
      const res = await review(app, t, a.id, { rate: 0.5 + 0.5 });
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual([res.json().deal.review.rate, res.json().deal.review.body], [1, '']);
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query('DELETE FROM property_reviews WHERE deal_id = $1', [a.id]); await owner!.query('COMMIT');
      const b = await review(app, t, a.id, { rate: 5, body: null });
      assert.equal(b.json().deal.review.body, '');
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query('DELETE FROM property_reviews WHERE deal_id = $1', [a.id]); await owner!.query('COMMIT');
      const c2 = await review(app, t, a.id, { rate: 3, body: '   ' });
      assert.equal(c2.json().deal.review.body, '');
    } finally { await app.close(); }
  });

  test('404, ONE answer (the same bytes), for the owner, a stranger and a deal that is not there — and nothing is written', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { id } = await confirmed(app);
      const refused = [await review(app, o, id, { rate: 5 }), await review(app, s, id, { rate: 5 }), await review(app, t, NOWHERE, { rate: 5 })];
      for (const r of refused) assert.deepEqual(refusal(r), { status: 404, code: 'not_found' });
      assert.equal(new Set(refused.map((r) => r.body)).size, 1);
      assert.equal((await reviewRows(id)).length, 0);
    } finally { await app.close(); }
  });

  test('409 conflict with its reason: not_confirmed for a proposal, a decline, a withdrawal and a void; nothing is written', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const open = await proposed(app);
      assert.deepEqual(refusal(await review(app, t, open.id, { rate: 5 })), { status: 409, code: 'conflict', reason: 'not_confirmed' });
      const dec = await proposed(app); await answer(app, t, dec.id, false);
      const wd = await proposed(app); await withdraw(app, o, wd.id);
      const vd = await proposed(app); await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [vd.ad]);
      for (const d of [dec, wd, vd]) assert.deepEqual(refusal(await review(app, t, d.id, { rate: 5 })), { status: 409, code: 'conflict', reason: 'not_confirmed' });
      for (const d of [open, dec, wd, vd]) assert.equal((await reviewRows(d.id)).length, 0);
      assert.deepEqual(await counter(o) ?? { project_count: 0, property_count: 0, property_sum: 0 }, { project_count: 0, property_count: 0, property_sum: 0 });
    } finally { await app.close(); }
  });

  test('409 already_rated, two ways — the deal twice and a rating taken down — and neither writes or tells; ANOTHER ad of the same two people is its own thing and is rated (owner, 12 Nov 2026)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const one = await confirmed(app);
      const w = await review(app, t, one.id, { rate: 4 });
      assert.equal(w.statusCode, 200, w.body);
      await clearInbox();
      const again = await review(app, t, one.id, { rate: 1 });
      assert.deepEqual(refusal(again), { status: 409, code: 'conflict', reason: 'already_rated' });
      // taken down: still the property's one rating; the strip reads it as none and does not offer another
      await inEtl("UPDATE property_reviews SET deleted_at = now(), deleted_by = $2, delete_reason = 'x' WHERE deal_id = $1", [one.id, s.id]);
      assert.deepEqual(refusal(await review(app, t, one.id, { rate: 5 })), { status: 409, code: 'conflict', reason: 'already_rated' });
      const st = (await strip(app, t, one.thread)).json().deal;
      assert.deepEqual([st.review, st.canRate], [null, false]);
      assert.deepEqual((await notices(o)).filter((n) => n.type === 'propertyRated'), [], 'a refused rating told nobody');
      // ANOTHER ad of the same two people is another thing: the strip offers it, it is rated, and the owner is told once
      const two = await confirmed(app);
      assert.equal((await strip(app, t, two.thread)).json().deal.canRate, true, 'the strip offers it');
      assert.equal((await review(app, t, two.id, { rate: 5 })).statusCode, 200);
      assert.equal((await notices(o)).filter((n) => n.type === 'propertyRated').length, 1);
      assert.equal((await reviewRows(two.id)).length, 1);
    } finally { await app.close(); }
  });

  test('a block does not stop it (0261): the owner blocks the person named after the deal, and the rating is 200', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { id } = await confirmed(app);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      assert.equal((await review(app, t, id, { rate: 2 })).statusCode, 200);
    } finally { await app.close(); }
  });

  test('the body and the path are held before the door is asked: stars outside one to five or not in halves, no stars, an extra field, words over 400, a bad id are 400; no token is 401', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { id } = await confirmed(app);
      for (const bad of [{ rate: 0 }, { rate: 0.5 }, { rate: 5.5 }, { rate: 4.3 }, { rate: null }, {}, { rate: 4, extra: 1 }, { rate: 4, body: 'x'.repeat(401) }]) {
        const res = await review(app, t, id, bad);
        assert.equal(res.statusCode, 400, JSON.stringify(bad));
        // (the SCHEMA answered, not the door behind it: the door's own refusal says «rate is one to five, in halves», and a route whose schema had
        // lost its halves would still answer 400 with that sentence, so the status alone cannot tell the two layers apart)
        assert.notDeepEqual(res.json().error.issues, ['rate is one to five, in halves'], `${JSON.stringify(bad)}: refused by the door, not the schema`);
      }
      assert.equal((await review(app, t, 'not-a-uuid', { rate: 4 })).statusCode, 400);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${id}/review`, headers: APP, payload: { rate: 4 } })).statusCode, 401);
      assert.equal((await reviewRows(id)).length, 0, 'a refused body wrote nothing');
      assert.equal((await review(app, t, id, { rate: 4, body: 'x'.repeat(400) })).statusCode, 200, 'exactly 400 is fine');
    } finally { await app.close(); }
  });
});

describe('POST /api/v1/property-reviews/:id/reply — the owner answers, once', () => {
  async function rated(app: Server): Promise<{ rev: string; id: string; thread: string }> {
    const { id, thread } = await confirmed(app);
    const r = await review(app, t, id, { rate: 3, body: 'جيد' });
    assert.equal(r.statusCode, 200, r.body);
    await clearInbox();
    return { rev: r.json().deal.review.id as string, id, thread };
  }

  test('200 {repliedAt}: the reply is stored trimmed, the person who rated is told in the project half\'s words, and both strips read it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { rev, id, thread } = await rated(app);
      const res = await replyTo(app, o, rev, { reply: '  شكراً لك  ' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.body, JSON.stringify({ repliedAt: res.json().repliedAt }));
      assert.ok(!Number.isNaN(Date.parse(res.json().repliedAt)));
      assert.equal((await reviewRows(id))[0].reply, 'شكراً لك');
      // 0460: the tap opens THIS rating, its reply under it, on the owner's ratings page (`ratingGiven` with the rating's id); 0450
      // opened the chat of the deal rated, whose strip (read below) carries the reply but draws only the rating.
      assert.deepEqual(await notices(t), [{ type: 'newComment', title: 'رد على تقييمك', body: 'ناشر: شكراً لك', target_type: null, target_id: rev,
        opens: 'ratingGiven', actor_id: o.id, by_system: false }]);
      assert.deepEqual(await notices(o), []);
      // The deal's own thread: the pair's thread about its property (0436: a pair has one per advert).
      assert.equal((await owner!.query(`SELECT c.id FROM conversations c JOIN property_deals d ON d.id = $1
        WHERE c.party_low = least(d.owner_id, d.taker_id) AND c.party_high = greatest(d.owner_id, d.taker_id)
          AND c.advert_kind = 'property' AND c.advert_id = d.property_id`, [id])).rows[0].id, thread);
      const st = (await strip(app, t, thread)).json().deal;
      assert.deepEqual([st.review.reply, typeof st.review.repliedAt], ['شكراً لك', 'string']);
    } finally { await app.close(); }
  });

  test('refusals: 404 for a rating that is not there or taken down, 403 not_the_subject for the person who rated and for a stranger, 409 already_replied, 400 for blank or over 400 or no reply — each writes nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { rev, id } = await rated(app);
      assert.deepEqual(refusal(await replyTo(app, o, NOWHERE, { reply: 'x' })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await replyTo(app, t, rev, { reply: 'x' })), { status: 403, code: 'forbidden', reason: 'not_the_subject' });
      assert.deepEqual(refusal(await replyTo(app, s, rev, { reply: 'x' })), { status: 403, code: 'forbidden', reason: 'not_the_subject' });
      assert.equal((await replyTo(app, o, rev, { reply: '   ' })).statusCode, 400);
      for (const bad of [{}, { reply: '' }, { reply: 'x'.repeat(401) }, { reply: 'x', extra: 1 }]) assert.equal((await replyTo(app, o, rev, bad)).statusCode, 400, JSON.stringify(bad));
      assert.equal((await replyTo(app, o, 'not-a-uuid', { reply: 'x' })).statusCode, 400);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/property-reviews/${rev}/reply`, headers: APP, payload: { reply: 'x' } })).statusCode, 401);
      assert.equal((await reviewRows(id))[0].reply, null);
      assert.deepEqual(await notices(t), []);
      assert.equal((await replyTo(app, o, rev, { reply: 'x'.repeat(400) })).statusCode, 200);
      assert.deepEqual(refusal(await replyTo(app, o, rev, { reply: 'again' })), { status: 409, code: 'conflict', reason: 'already_replied' });
      assert.equal((await notices(t)).length, 1, 'the refused reply told nobody');
      // taken down: no such rating (and "no such" is judged before "once")
      await inEtl("UPDATE property_reviews SET deleted_at = now(), deleted_by = $2, delete_reason = 'x' WHERE id = $1", [rev, s.id]);
      assert.deepEqual(refusal(await replyTo(app, o, rev, { reply: 'x' })), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });
});
