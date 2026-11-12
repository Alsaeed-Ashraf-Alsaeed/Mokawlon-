// منصة مقاولون — «عقاراتي» names who took a closed property, opens the chat it was agreed in, and shows the rating the property earned
// (0424; owner, 12 Nov 2026: «add the name of the one who took it … then to check the messages press here, then redirect the user to
// that messages page», then «show the rating of that property … the client rated you with … based on this property»).
//
// The column and its trigger are proved in backend/db/test/0424_*.test.mjs; this file proves what GET /api/v1/me/properties makes of
// them, by value and over the real routes: the deal is made the way the app makes it (chat by advert, propose, answer, review).
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { NO_NAME } from '../../core/src/ratings.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966590014001', T = '+966590014002', S = '+966590014003';
const PHONES = [O, T, S];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** o: publishes. t: contacts the ad, takes it, rates it. s: a second buyer, after a reopening. */
let o: Who, t: Who, s: Who;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Server = ReturnType<typeof buildServer>;

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  const mine = 'SELECT id FROM accounts WHERE phone = ANY($1)';
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}
const fresh = async () => {
  const ids = [o.id, t.id, s.id];
  await inEtl('DELETE FROM property_reviews WHERE subject_id = ANY($1) OR rater_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM account_ratings WHERE account_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM property_deals WHERE owner_id = ANY($1) OR taker_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [ids]);
  await inEtl('DELETE FROM properties WHERE owner_id = ANY($1)', [ids]);
  await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = ANY($1)', [ids]);
  await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'chat_by_advert')");
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
};

let n = 0;
/** One property of `by`, live as the board reads it (the photo floor, a licence, approved). */
async function advert(by: Who, title = 'فيلا للبيع في حي النرجس'): Promise<string> {
  let id: string;
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [by.id, `taker-${process.pid}-${++n}`, title])).rows[0].id as string;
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
    try { o = await signIn(O, 'ناشر العقار'); t = await signIn(T, 'السيد'); s = await signIn(S, 'مشترٍ ثانٍ'); }
    finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
beforeEach(async () => { if (pool) await fresh(); });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

/** The chat by advert, as the app opens it from the ad: records the contact, answers the thread. */
async function contact(app: Server, who: Who, ad: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { propertyId: ad } });
  assert.ok(r.statusCode === 200 || r.statusCode === 201, `the chat did not open: ${r.statusCode} ${r.body}`);
  return String(r.json().id);
}
/** The whole deal: contact, propose, accept. Answers {deal, thread}. */
async function sell(app: Server, buyer: Who, ad: string): Promise<{ deal: string; thread: string }> {
  const thread = await contact(app, buyer, ad);
  const p = await app.inject({ method: 'POST', url: `/api/v1/properties/${ad}/deal`, headers: o.headers, payload: { threadId: thread } });
  assert.equal(p.statusCode, 200, `propose: ${p.body}`);
  const deal = String(p.json().deal.id);
  const a = await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/answer`, headers: buyer.headers, payload: { accept: true } });
  assert.equal(a.statusCode, 200, `answer: ${a.body}`);
  return { deal, thread };
}
const flags = (app: Server, ad: string, dealStatus: string) =>
  app.inject({ method: 'PATCH', url: `/api/v1/properties/${ad}/flags`, headers: o.headers, payload: { dealStatus } });
/** The owner's row of `ad` in «عقاراتي», raw: a field the schema forgot to strip shows. */
async function mine(app: Server, ad: string, who: Who = o): Promise<Record<string, unknown> | undefined> {
  const r = await app.inject({ method: 'GET', url: '/api/v1/me/properties', headers: who.headers });
  assert.equal(r.statusCode, 200);
  return (r.json().items as Record<string, unknown>[]).find((i) => i.id === ad);
}

describe('«عقاراتي»: who took it, the chat, and the rating', () => {
  test('an ad on the board names nobody and has no rating; both fields are present, null', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const row = await mine(app, ad);
      assert.ok(row);
      assert.equal(row.taker, null);
      assert.equal(row.rating, null);
    } finally { await app.close(); }
  });

  test('sold through the chat: the taker by name and that ad\'s own thread (0436), nothing else about them', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      // The pair has other threads too, OLDER than the ad's: the general one and another ad's. The link names the ad's own.
      const general = (await app.inject({ method: 'POST', url: '/api/v1/chats', headers: t.headers, payload: { otherUserId: o.id } })).json().id as string;
      const other = await contact(app, t, await advert(o, 'شقة أخرى'));
      const ad = await advert(o);
      const { thread } = await sell(app, t, ad);
      assert.ok(thread !== general && thread !== other, 'CONTROL: the sale was agreed in the ad\'s own thread');
      const row = await mine(app, ad);
      assert.equal(row?.dealStatus, 'closed');
      assert.deepEqual(row?.taker, { name: 'السيد', threadId: thread });
      // The thread is the one the owner's own chat list shows for this person.
      const list = (await app.inject({ method: 'GET', url: '/api/v1/chats', headers: o.headers })).json();
      const items = (list.items ?? list) as { id: string }[];
      assert.ok(items.some((x) => x.id === thread), 'the owner can open that thread from their own inbox');
      assert.ok(!JSON.stringify(row).includes(t.id), 'no account id of the taker');
      assert.ok(!JSON.stringify(row).includes(T.slice(4)), 'no number of the taker');
      assert.equal(row?.rating, null, 'not rated yet');
    } finally { await app.close(); }
  });

  test('rated: the rate, the words and the writer, on the ad they were written for', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const other = await advert(o, 'شقة للإيجار في حي الملقا');
      const { deal } = await sell(app, t, ad);
      const w = await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: t.headers, payload: { rate: 4.5, body: 'تعامل راقٍ وصادق' } });
      assert.equal(w.statusCode, 200, `review: ${w.body}`);
      const row = await mine(app, ad);
      const rating = row?.rating as Record<string, unknown>;
      assert.deepEqual({ ...rating, writtenAt: typeof rating.writtenAt }, { rate: 4.5, body: 'تعامل راقٍ وصادق', raterName: 'السيد', writtenAt: 'string' });
      assert.ok(!Number.isNaN(Date.parse(String(rating.writtenAt))));
      assert.equal((await mine(app, other))?.rating, null, 'another ad of the same owner shows no rating it did not earn');
    } finally { await app.close(); }
  });

  test('reopened, then closed BY HAND: nobody is named, and the rating the ad earned stays', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { deal } = await sell(app, t, ad);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: t.headers, payload: { rate: 5 } })).statusCode, 200);
      assert.equal((await flags(app, ad, 'available')).statusCode, 200);
      let row = await mine(app, ad);
      assert.equal(row?.taker, null, 'back on the board: nobody took it');
      assert.equal((row?.rating as { rate: number }).rate, 5);
      assert.equal((await flags(app, ad, 'closed')).statusCode, 200);
      row = await mine(app, ad);
      assert.equal(row?.dealStatus, 'closed');
      assert.equal(row?.taker, null, 'closed by hand: the earlier buyer is not named');
      assert.equal((row?.rating as { body: string }).body, '', 'a rating with no words has an empty body');
    } finally { await app.close(); }
  });

  test('reopened and sold to someone else: the second buyer is named, with their own thread', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad);
      assert.equal((await flags(app, ad, 'reserved')).statusCode, 200);
      const { thread } = await sell(app, s, ad);
      assert.deepEqual((await mine(app, ad))?.taker, { name: 'مشترٍ ثانٍ', threadId: thread });
    } finally { await app.close(); }
  });

  test('a taker who deleted their account: the generic name, the thread still opens; a rating they wrote keeps the generic name too', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { deal, thread } = await sell(app, t, ad);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: t.headers, payload: { rate: 3, body: 'جيد' } })).statusCode, 200);
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [t.id]);
      const row = await mine(app, ad);
      assert.deepEqual(row?.taker, { name: NO_NAME, threadId: thread });
      assert.equal((row?.rating as { raterName: string }).raterName, NO_NAME);
    } finally { await app.close(); }
  });

  test('a taken-down rating is not shown', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { deal } = await sell(app, t, ad);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: t.headers, payload: { rate: 1, body: 'سيئ' } })).statusCode, 200);
      await inEtl('UPDATE property_reviews SET deleted_at = now() WHERE deal_id = $1', [deal]);
      const row = await mine(app, ad);
      assert.equal(row?.rating, null);
      assert.equal((row?.taker as { name: string }).name, 'السيد', 'the deal is still the one that closed it');
      // NOT ONLY ROW SECURITY: an owner who is also an elevated moderator reads taken-down ratings through the policy
      // (property_reviews_read's app_is_moderator() arm), so «عقاراتي» must leave them out by its own clause.
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [o.id])).rows[0].id;
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [o.id]);
      try {
        await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [o.id, session]);
        const asMod = await pool!.connect();
        try {
          await asMod.query('BEGIN');
          await asMod.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [o.id, session]);
          assert.equal((await asMod.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'CONTROL: the owner reads as an elevated moderator');
          assert.equal((await asMod.query('SELECT count(*)::int AS n FROM property_reviews WHERE deal_id = $1', [deal])).rows[0].n, 1,
            'CONTROL: the policy lets a moderator read the taken-down rating');
          await asMod.query('ROLLBACK');
        } finally { asMod.release(); }
        assert.equal((await mine(app, ad))?.rating, null, 'a moderator\'s own «عقاراتي» shows no taken-down rating either');
      } finally {
        await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [o.id]);
        await owner!.query('DELETE FROM moderators WHERE account_id = $1', [o.id]);
      }
    } finally { await app.close(); }
  });

  test('the read asks only a closed ad: a deal row a reopening did not mark (a state the trigger forbids, planted) names nobody', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      const { deal } = await sell(app, t, ad);
      assert.equal((await flags(app, ad, 'available')).statusCode, 200);
      await inEtl('UPDATE property_deals SET reopened_at = NULL WHERE id = $1', [deal]);
      assert.equal((await mine(app, ad))?.taker, null, 'an ad back on the board is taken by nobody, whatever its deals say');
    } finally { await app.close(); }
  });

  test('the taker\'s own «عقاراتي» does not list the owner\'s ad at all', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const ad = await advert(o);
      await sell(app, t, ad);
      assert.equal(await mine(app, ad, t), undefined);
    } finally { await app.close(); }
  });
});

describe('«عقاراتي»\'s chips: «المغلقة» and «المفتوحة» (owner, 12 Nov 2026: «add filters my properties page with closed and opened»)', () => {
  const ids = async (app: Server, query: string): Promise<{ status: number; ids: string[]; next: string | null }> => {
    const r = await app.inject({ method: 'GET', url: `/api/v1/me/properties${query}`, headers: o.headers });
    if (r.statusCode !== 200) return { status: r.statusCode, ids: [], next: null };
    const j = r.json();
    return { status: 200, ids: (j.items as { id: string }[]).map((i) => i.id), next: j.nextCursor as string | null };
  };

  test('closed = a deal done; open = every other (available AND reserved); none = all; anything else is refused', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const sold = await advert(o, 'شقة مباعة');
      await sell(app, t, sold);
      const byHand = await advert(o, 'شقة أغلقت يدويًا');
      assert.equal((await flags(app, byHand, 'closed')).statusCode, 200);
      const open = await advert(o, 'شقة متاحة');
      const reserved = await advert(o, 'شقة محجوزة');
      assert.equal((await flags(app, reserved, 'reserved')).statusCode, 200);

      assert.deepEqual(new Set((await ids(app, '?deal=closed')).ids), new Set([sold, byHand]));
      assert.deepEqual(new Set((await ids(app, '?deal=open')).ids), new Set([open, reserved]));
      assert.deepEqual(new Set((await ids(app, '')).ids), new Set([sold, byHand, open, reserved]));
      assert.equal((await ids(app, '?deal=sold')).status, 400, 'a word the chips never send');
      assert.equal((await ids(app, '?deal=')).status, 400);
    } finally { await app.close(); }
  });

  test('a filtered list pages by the same cursor: the second page holds the rest of THAT chip, nothing twice', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const closed: string[] = [];
      for (let i = 0; i < 3; i++) {
        const ad = await advert(o, `مغلقة ${i}`);
        assert.equal((await flags(app, ad, 'closed')).statusCode, 200);
        closed.push(ad);
        await advert(o, `مفتوحة ${i}`);
      }
      const first = await ids(app, '?deal=closed&limit=2');
      assert.equal(first.ids.length, 2);
      assert.ok(first.next, 'a third closed one remains');
      const second = await ids(app, `?deal=closed&limit=2&cursor=${encodeURIComponent(first.next!)}`);
      assert.deepEqual(new Set([...first.ids, ...second.ids]), new Set(closed));
      assert.equal(second.next, null);
    } finally { await app.close(); }
  });

  test('the chip is the owner\'s own list still: another person\'s closed ad is never in it', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const theirs = await advert(t, 'إعلان شخص آخر');
      await inEtl("UPDATE properties SET deal_status = 'closed' WHERE id = $1", [theirs]);
      assert.ok(!(await ids(app, '?deal=closed')).ids.includes(theirs));
    } finally { await app.close(); }
  });
});
