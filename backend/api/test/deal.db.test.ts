// منصة مقاولون — the property deal over HTTP, against the database (S-A, migrations 0395/0396; owner, 10 Nov 2026).
//
// The owner of a live property proposes «تم الاتفاق مع فلان» to a person who contacted THAT ad through the app; only the person named
// closes the ad. The doors and the void trigger are proved in backend/db/test/0396_*.test.mjs; this file proves what the ROUTES make
// of them: the contact the chat route records, the four routes' answers by value (the raw body, so a field a schema forgot to strip
// shows), the one 404 for "not yours" and "not there", the 409 reasons, the 403, the 429 with its retry header, and the strip's read.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { DEAL_STATES } from '../../core/src/deals.ts';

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
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, [PHONES]);
  await inEtl(`DELETE FROM requests WHERE customer_id IN (${mine})`, [PHONES]);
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
  await inEtl('DELETE FROM requests WHERE customer_id = ANY($1)', [ids]);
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
/** t contacts `ad` through the app; that ad's own thread comes back (0436). */
async function contact(app: Server, ad: string): Promise<string> {
  const r = await open(app, t, { propertyId: ad });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().id as string;
}
/** A live ad of o's that t contacted, and its own thread. */
async function contacted(app: Server, title = TITLE): Promise<{ ad: string; thread: string }> {
  const ad = await advert(o, title); return { ad, thread: await contact(app, ad) };
}
/** An open proposal over HTTP: `{ ad, thread, id }`. */
async function proposed(app: Server): Promise<{ ad: string; thread: string; id: string }> {
  const c = await contacted(app);
  const r = await propose(app, o, c.ad, c.thread);
  assert.equal(r.statusCode, 200, r.body);
  return { ...c, id: r.json().deal.id as string };
}

/**
 * A pair's conversation from BEFORE 0436, when two people had one thread for everything: the pair's general thread (by account), and
 * o's ads (and goods) that t contacted, written as contacts with no thread of their own. Their deals are shown, and the ads offered,
 * in that one conversation (core's dealThreadSql, its second rule); an ad t messages about again since opens its own thread.
 */
async function legacy(app: Server, titles: string[], goods: string[] = []): Promise<{ thread: string; ads: string[]; goods: string[] }> {
  const r = await open(app, t, { otherUserId: o.id });
  assert.equal(r.statusCode, 200, r.body);
  const ads: string[] = [];
  for (const title of titles) {
    const ad = await advert(o, title);
    await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [ad, o.id, t.id]);
    ads.push(ad);
  }
  const gs: string[] = [];
  for (const title of goods) {
    const g = await listing(o, title);
    await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [g, o.id, t.id]);
    gs.push(g);
  }
  return { thread: r.json().id as string, ads, goods: gs };
}

describe('the vocabulary the routes answer in (S-A)', () => {
  test('the five states a route may send are the database\'s enum, in its order — a state the enum gains must reach the route\'s schema', async (c) => {
    if (needDb(c)) return;
    const { rows } = await owner!.query('SELECT unnest(enum_range(NULL::property_deal_state))::text AS v');
    assert.deepEqual([...DEAL_STATES], rows.map((r) => r.v));
  });
});

describe('the contact the chat route records (S-A)', () => {
  test('a person who opens a chat from a live property is recorded once, for its owner; opening again keeps the first time', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const ad = await advert(o);
      assert.deepEqual(await contactsOf(ad), []);
      const first = await open(app, t, { propertyId: ad });
      assert.equal(first.statusCode, 200, first.body);
      assert.deepEqual(await contactsOf(ad), [{ kind: 'property', owner_id: o.id, other_id: t.id }]);
      const at = (await owner!.query('SELECT first_at FROM advert_contacts WHERE advert_id = $1', [ad])).rows[0].first_at as Date;
      const again = await open(app, t, { propertyId: ad });
      assert.equal(again.json().id, first.json().id, 'the pair has one thread');
      assert.equal(again.json().created, false);
      assert.equal((await contactsOf(ad)).length, 1);
      assert.equal(((await owner!.query('SELECT first_at FROM advert_contacts WHERE advert_id = $1', [ad])).rows[0].first_at as Date).getTime(), at.getTime(), 'the first contact time moved');
    } finally { await app.close(); }
  });

  test('opening by ACCOUNT, an ad of one\'s own and a sponsored ad record no contact; a WANTED ad records its own (0570); a LISTING records its own (0413)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      // By account: s opens a chat with o by o's id. A thread, and no contact (no ad was named).
      assert.equal((await open(app, s, { otherUserId: o.id })).statusCode, 200);
      const count = async () => Number((await owner!.query('SELECT count(*) AS n FROM advert_contacts WHERE owner_id = ANY($1) OR other_id = ANY($1)', [[o.id, t.id, s.id]])).rows[0].n);
      assert.equal(await count(), 0);
      // The caller's own ad is refused (409 self) and records nothing.
      const mine = await advert(t);
      assert.equal((await open(app, t, { propertyId: mine })).statusCode, 409);
      assert.equal(await count(), 0);
      // A wanted ad opens a thread like any live ad, and since 0570 records its contact like one (the owner, 9 Dec 2026: «3-a wanted
      // propterties like wanted goods the customer rates the supplier»): its customer may ask the person who wrote «تم الاتفاق؟».
      const wanted = await advert(o, 'مطلوب شقة', 'wanted');
      const w = await open(app, t, { propertyId: wanted });
      assert.equal(w.statusCode, 200, w.body);
      assert.deepEqual((await owner!.query('SELECT kind, owner_id, other_id FROM advert_contacts WHERE advert_id = $1', [wanted])).rows,
        [{ kind: 'property', owner_id: o.id, other_id: t.id }]);
      await inEtl('DELETE FROM advert_contacts WHERE advert_id = $1', [wanted]);
      assert.equal(await count(), 0);
      // A listing records ITS contact (S-G1, 0413: a good is taken through a deal too), under its own kind; a sponsored ad none.
      await owner!.query('BEGIN');
      let listing: string;
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        listing = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
          VALUES ($1, $2, 'أسمنت مقاوم', 'cement', 'sale', 'sale', 1) RETURNING id`, [o.id, `deal-listing-${process.pid}`])).rows[0].id as string;
        await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [listing]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      await inEtl(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [listing]);
      assert.equal((await open(app, t, { listingId: listing })).statusCode, 200);
      assert.deepEqual((await owner!.query('SELECT kind, owner_id, other_id FROM advert_contacts WHERE advert_id = $1', [listing])).rows,
        [{ kind: 'listing', owner_id: o.id, other_id: t.id }]);
      await inEtl('DELETE FROM advert_contacts WHERE advert_id = $1', [listing]);
      const sponsored = (await inEtl(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at, is_active, owner_visible, expires_at)
         VALUES ($1, $2, 'إعلان ممول', 'تفاصيل', 'offering', 3, '1000 ريال', 100, 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
        [o.id, `deal-sponsored-${process.pid}`])).rows[0].id as string;
      assert.equal((await open(app, t, { sponsoredAdId: sponsored })).statusCode, 200);
      assert.equal(await count(), 0);
    } finally { await app.close(); }
  });
});

describe('POST /api/v1/properties/:id/deal — the owner proposes', () => {
  test('200 {deal}: the raw body by value, no extra field; the person named is asked once; both parties read it, each as their side', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);
      const res = await propose(app, o, ad, thread);
      assert.equal(res.statusCode, 200, res.body);
      const row = (await dealRows(ad))[0];
      assert.equal(res.body, JSON.stringify({ deal: {
        id: row.id, kind: 'property', state: 'proposed', mine: 'owner',
        proposedAt: (await owner!.query('SELECT proposed_at FROM property_deals WHERE id = $1', [row.id])).rows[0].proposed_at.toISOString(), answeredAt: null,
        review: null, canRate: false, propertyId: ad, propertyTitle: TITLE, propertyWanted: false } }));
      for (const p of PHONES) assert.ok(!res.body.includes(p.slice(4)), 'a number is in the body');
      assert.deepEqual([row.owner_id, row.taker_id, row.state], [o.id, t.id, 'proposed']);
      // The person named is asked, once, by a notice that opens this ad's chat (0450: the chat the deal is shown in) and names the sender.
      assert.deepEqual(await notices(t), [{
        type: 'dealProposed', title: 'هل أخذت هذا العقار؟',
        body: `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`,
        target_type: 'chat', target_id: thread, opens: null, actor_id: o.id, by_system: false }]);
      // K1 hands the app the chat and its id untouched: what a tap opens.
      const k1 = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: t.headers });
      assert.equal(k1.statusCode, 200, k1.body);
      assert.deepEqual(k1.json().items.map((x: { type: string; targetType: string | null; targetId: string | null }) => [x.type, x.targetType, x.targetId]),
        [['dealProposed', 'chat', thread]]);
      assert.deepEqual(await notices(o), [], 'the owner is told nothing of their own proposal');
      // Each party reads the same deal from the thread, as their own side.
      const mineSide = (await strip(app, o, thread)).json();
      const theirSide = (await strip(app, t, thread)).json();
      assert.deepEqual([mineSide.deal.id, mineSide.deal.mine, theirSide.deal.id, theirSide.deal.mine], [row.id, 'owner', row.id, 'taker']);
      assert.equal(await dealStatus(ad), 'available', 'a proposal closes nothing');
    } finally { await app.close(); }
  });

  test('404, one answer, for an ad that is not the caller\'s, an ad that is not there, a thread that is not theirs, and a person who never contacted THIS ad — and nothing is written', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);
      const other = await advert(o, 'شقة لم يتصل بها أحد');
      // s has a thread with o (by account) but never contacted either ad; t has one with s that o is not in.
      const sThread = (await open(app, s, { otherUserId: o.id })).json().id as string;
      const foreign = (await open(app, t, { otherUserId: s.id })).json().id as string;
      const cases: Array<[string, Who, string, string]> = [
        ['an ad that is not the caller\'s', t, ad, thread],
        ['an ad that is not there', o, NOWHERE, thread],
        ['a thread that is not there', o, ad, NOWHERE],
        ['a thread the owner is not in', o, ad, foreign],
        ['a person who contacted another ad but not this', o, other, thread],
        // The case that isolates the owner guard: the person named DID contact this ad, but the caller is not its owner.
        ['a stranger holding a thread with a person who contacted the ad', s, ad, foreign],
        ['a person who contacted none', o, ad, sThread],
      ];
      const bodies = new Set<string>();
      for (const [what, who, a, th] of cases) {
        const r = await propose(app, who, a, th);
        assert.deepEqual(refusal(r), { status: 404, code: 'not_found' }, what);
        bodies.add(r.body);
      }
      assert.equal(bodies.size, 1, 'the refusals are not one answer');
      assert.deepEqual([(await dealRows(ad)).length, (await dealRows(other)).length, await meters(), (await notices(t)).length], [0, 0, 0, 0]);
    } finally { await app.close(); }
  });

  // A wanted ad is proposed like any since 0570 (the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods»): the describe
  // '0570: a wanted property, through the routes' at the end of this file walks it.
  test('409 conflict with its reason: an ad off the live view, a second open proposal, a person who left; each writes nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);
      await inEtl('UPDATE properties SET owner_visible = false WHERE id = $1', [ad]);
      assert.deepEqual(refusal(await propose(app, o, ad, thread)), { status: 409, code: 'conflict', reason: 'not_live' });
      await inEtl('UPDATE properties SET owner_visible = true WHERE id = $1', [ad]);

      assert.equal((await propose(app, o, ad, thread)).statusCode, 200);
      assert.deepEqual(refusal(await propose(app, o, ad, thread)), { status: 409, code: 'conflict', reason: 'already_proposed' });
      assert.equal((await dealRows(ad)).length, 1);

      // A person who left the platform cannot be named.
      const gone = await advert(o); const gThread = (await open(app, g, { propertyId: gone })).json().id as string;
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [g.id]);
      try { assert.deepEqual(refusal(await propose(app, o, gone, gThread)), { status: 409, code: 'conflict', reason: 'taker_gone' }); }
      finally { await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [g.id]); }
      assert.equal((await dealRows(gone)).length, 0);
    } finally { await app.close(); }
  });

  test('403 blocked, in either direction, when the pair blocked each other after the contact; nothing is written and no take is spent', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);
      for (const [blocker, blocked] of [[o, t], [t, o]] as const) {
        await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker.id, blocked.id]);
        try {
          assert.deepEqual(refusal(await propose(app, o, ad, thread)), { status: 403, code: 'blocked' });
          assert.deepEqual([(await dealRows(ad)).length, await meters(), (await notices(t)).length], [0, 0, 0]);
        } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [blocker.id, blocked.id]); }
      }
      assert.equal((await propose(app, o, ad, thread)).statusCode, 200, 'the block lifted, the proposal goes');
    } finally { await app.close(); }
  });

  test('429 rate_limited with a retry-after: three proposals a day to one person, the fourth is refused and writes nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const made: Array<{ ad: string; thread: string }> = [];
      for (let i = 0; i < 4; i++) made.push(await contacted(app, `شقة رقم ${i + 1}`));
      for (const m of made.slice(0, 3)) assert.equal((await propose(app, o, m.ad, m.thread)).statusCode, 200);
      const fourth = await propose(app, o, made[3].ad, made[3].thread);
      assert.deepEqual(refusal(fourth), { status: 429, code: 'rate_limited' });
      assert.equal(fourth.headers['retry-after'], '3600');
      assert.equal((await dealRows(made[3].ad)).length, 0);
      assert.equal((await notices(t)).length, 3, 'the refused proposal asked nobody');
    } finally { await app.close(); }
  });

  test('the body and the path are held: a bad id, a missing thread, an extra field are 400; no token is 401', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);
      const post = (url: string, payload: unknown, headers = o.headers) => app.inject({ method: 'POST', url, headers, payload: payload as object });
      assert.equal((await post('/api/v1/properties/not-a-uuid/deal', { threadId: thread })).statusCode, 400);
      assert.equal((await post(`/api/v1/properties/${ad}/deal`, {})).statusCode, 400);
      assert.equal((await post(`/api/v1/properties/${ad}/deal`, { threadId: 'x' })).statusCode, 400);
      assert.equal((await post(`/api/v1/properties/${ad}/deal`, { threadId: thread, takerId: t.id })).statusCode, 400);
      assert.equal((await post(`/api/v1/properties/${ad}/deal`, { threadId: thread }, APP)).statusCode, 401);
      assert.equal((await dealRows(ad)).length, 0);
    } finally { await app.close(); }
  });
});

describe('POST /api/v1/deals/:id/answer — the person named answers', () => {
  test('yes: 200 confirmed, the ad is closed, the publisher is told once; the answer cannot be given twice, and nobody but the person named can give it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      // Not the owner, not a stranger, not a deal that is not there: ONE answer, and the deal stays open.
      const refused = [await answer(app, o, id, true), await answer(app, s, id, true), await answer(app, t, NOWHERE, true)];
      for (const r of refused) assert.deepEqual(refusal(r), { status: 404, code: 'not_found' });
      assert.equal(new Set(refused.map((r) => r.body)).size, 1);
      assert.deepEqual([(await dealRows(ad))[0].state, await dealStatus(ad)], ['proposed', 'available']);

      await clearInbox();
      const res = await answer(app, t, id, true);
      assert.equal(res.statusCode, 200, res.body);
      const d = res.json().deal;
      assert.equal(res.body, JSON.stringify({ deal: {
        id, kind: 'property', state: 'confirmed', mine: 'taker', proposedAt: d.proposedAt, answeredAt: d.answeredAt,
        review: null, canRate: true, propertyId: ad, propertyTitle: TITLE, propertyWanted: false } }));   // the person named may rate it now (S-B, 0402)
      assert.ok(typeof d.answeredAt === 'string' && !Number.isNaN(Date.parse(d.answeredAt)));
      assert.equal(await dealStatus(ad), 'closed');
      assert.deepEqual(await notices(o), [{
        type: 'dealConfirmed', title: 'تأكيد أخذ عقارك',
        body: `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.`,
        target_type: 'chat', target_id: thread, opens: null, actor_id: t.id, by_system: false }]);
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'deal_settled' });
      assert.deepEqual(refusal(await answer(app, t, id, false)), { status: 409, code: 'conflict', reason: 'deal_settled' });
      assert.equal((await notices(o)).length, 1, 'a refused answer told nobody');
      // A confirmed deal stands in the thread for both sides.
      assert.deepEqual([(await strip(app, o, thread)).json().deal.state, (await strip(app, t, thread)).json().deal.state], ['confirmed', 'confirmed']);
    } finally { await app.close(); }
  });

  test('a REOPENED ad (0401): the owner reopens a closed ad through G9, proposes to someone else, and that person\'s yes is 200 confirmed — it was a 500', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, id } = await proposed(app);
      // The second person contacts the ad while it is live (a closed ad takes no contact), then the first is confirmed.
      const sTalk = (await open(app, s, { propertyId: ad })).json().id as string;
      assert.equal((await answer(app, t, id, true)).statusCode, 200);
      assert.equal(await dealStatus(ad), 'closed');
      // Closed, the ad takes no proposal; reopened by its owner through the real route, it takes one.
      const reopen = await app.inject({ method: 'PATCH', url: `/api/v1/properties/${ad}/flags`, headers: o.headers, payload: { dealStatus: 'available' } });
      assert.equal(reopen.statusCode, 200, reopen.body);
      const again = await propose(app, o, ad, sTalk);
      assert.equal(again.statusCode, 200, again.body);
      const yes = await answer(app, s, again.json().deal.id as string, true);
      assert.equal(yes.statusCode, 200, yes.body);
      assert.equal(yes.json().deal.state, 'confirmed');
      assert.equal(await dealStatus(ad), 'closed');
      assert.deepEqual((await dealRows(ad)).map((r) => r.state), ['confirmed', 'confirmed']);
    } finally { await app.close(); }
  });

  test('no: 200 declined, the ad stands, the publisher is told; the same person may be named for that ad again AT ONCE (0445: a «لا» may be a mistake)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      await clearInbox();
      const res = await answer(app, t, id, false);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().deal.state, 'declined'); assert.equal(res.json().deal.mine, 'taker');
      assert.equal(await dealStatus(ad), 'available', 'a no closes nothing');
      assert.deepEqual((await notices(o)).map((x) => [x.type, x.title, x.target_type, x.target_id]), [['dealDeclined', 'لم يتم تأكيد أخذ العقار', 'chat', thread]]);
      const again = await propose(app, o, ad, thread);
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual((await dealRows(ad)).map((r) => r.state), ['declined', 'proposed']);
    } finally { await app.close(); }
  });

  test('an ad that ran out by TIME since the proposal: the strip already says voided; the answer is 409 voided, voids the row, and closes nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      await inEtl("UPDATE properties SET expires_at = now() - interval '1 hour' WHERE id = $1", [ad]);
      assert.equal((await dealRows(ad))[0].state, 'proposed', 'a leave-by-time changes no row, so no trigger saw it');
      assert.equal((await strip(app, t, thread)).json().deal.state, 'voided', 'the strip reads the live view');
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'voided' });
      assert.deepEqual([(await dealRows(ad))[0].state, await dealStatus(ad)], ['voided', 'available']);
      // Settled now: the next answer is the plain "not open".
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'deal_settled' });
    } finally { await app.close(); }
  });

  // 0434: a void tells the person named, once, by the system; the owner hears nothing. The write is the owner role's, NOT in ETL
  // mode (in ETL mode a void tells nobody), as the publisher's account being hidden is in production.
  test('an ad taken off the live view by a write voids the proposal at once, tells the person named (0434), and the answer finds it voided', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      await clearInbox();
      await owner!.query('UPDATE properties SET owner_visible = false WHERE id = $1', [ad]);
      assert.equal((await dealRows(ad))[0].state, 'voided');
      assert.deepEqual(await notices(o), [], 'the owner was told of a void');
      assert.deepEqual((await notices(t)).map((x) => [x.type, x.title, x.target_type, x.target_id, x.opens, x.actor_id, x.by_system]),
        [['system', 'أُلغي طلب التأكيد', 'chat', thread, null, null, true]]);
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'deal_settled' });
    } finally { await app.close(); }
  });

  test('403 blocked when the owner blocked the person named: the deal stays open and nothing is closed', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, id } = await proposed(app);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      try {
        assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 403, code: 'blocked' });
        assert.deepEqual([(await dealRows(ad))[0].state, await dealStatus(ad)], ['proposed', 'available']);
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [o.id, t.id]); }
    } finally { await app.close(); }
  });

  test('the body is held: accept must be present, a boolean, alone; the id must be a uuid; no token is 401', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, id } = await proposed(app);
      const post = (url: string, payload: unknown, headers = t.headers) => app.inject({ method: 'POST', url, headers, payload: payload as object });
      assert.equal((await post(`/api/v1/deals/${id}/answer`, {})).statusCode, 400);
      assert.equal((await post(`/api/v1/deals/${id}/answer`, { accept: 'maybe' })).statusCode, 400);
      assert.equal((await post(`/api/v1/deals/${id}/answer`, { accept: true, note: 'x' })).statusCode, 400);
      assert.equal((await post('/api/v1/deals/nope/answer', { accept: true })).statusCode, 400);
      assert.equal((await post(`/api/v1/deals/${id}/answer`, { accept: true }, APP)).statusCode, 401);
      assert.deepEqual([(await dealRows(ad))[0].state, await dealStatus(ad)], ['proposed', 'available']);
    } finally { await app.close(); }
  });
});

describe('POST /api/v1/deals/:id/withdraw — the owner takes it back', () => {
  test('200 withdrawn: the person named is told by a system notice; only the owner can; it cannot be done twice; the ad can be proposed again at once', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      for (const who of [t, s]) assert.deepEqual(refusal(await withdraw(app, who, id)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await withdraw(app, o, NOWHERE)), { status: 404, code: 'not_found' });
      assert.equal((await dealRows(ad))[0].state, 'proposed');

      await clearInbox();
      const res = await withdraw(app, o, id);
      assert.equal(res.statusCode, 200, res.body);
      const d = res.json().deal;
      assert.equal(res.body, JSON.stringify({ deal: {
        id, kind: 'property', state: 'withdrawn', mine: 'owner', proposedAt: d.proposedAt, answeredAt: d.answeredAt, review: null, canRate: false, propertyId: ad, propertyTitle: TITLE, propertyWanted: false } }));
      assert.deepEqual(await notices(t), [{
        type: 'system', title: 'سحب صاحب الإعلان طلب التأكيد', body: `لم يعد مطلوبًا منك تأكيد أخذ «${TITLE}».`,
        target_type: 'chat', target_id: thread, opens: null, actor_id: o.id, by_system: false }]);
      assert.deepEqual(refusal(await withdraw(app, o, id)), { status: 409, code: 'conflict', reason: 'deal_settled' });
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'deal_settled' });
      assert.equal(await dealStatus(ad), 'available');
      // A withdrawal is no refusal: no cooldown, the ad goes again.
      assert.equal((await propose(app, o, ad, thread)).statusCode, 200);
    } finally { await app.close(); }
  });

  test('the path is held: a bad id is 400, no token is 401', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { id } = await proposed(app);
      assert.equal((await withdraw(app, o, 'nope')).statusCode, 400);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${id}/withdraw`, headers: APP })).statusCode, 401);
    } finally { await app.close(); }
  });
});

describe('GET /api/v1/chats/:id/deal — what the strip draws', () => {
  test('no deal yet: null, and an ad\'s own thread offers that ad alone (0436) — a wanted ad too, flagged (0570), a paused ad nothing; the person named is offered none; a thread about none of the ads offers none', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const a = await contacted(app, 'الأولى'); const b = await contacted(app, 'الثانية');
      assert.notEqual(a.thread, b.thread, 'CONTROL: each ad has a thread of its own (0436)');
      // A wanted ad's contact is recorded by the route since 0570, and its own thread offers it, flagged `wanted` (its dialog asks
      // whether this person met the need); an ad contacted and then paused is offered nothing.
      const wanted = await advert(o, 'مطلوب', 'wanted'); const wThread = await contact(app, wanted);
      const paused = await advert(o, 'موقوفة'); const pThread = await contact(app, paused);
      await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [paused]);
      const res = await strip(app, o, a.thread);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.body, JSON.stringify({ deal: null, candidates: [{ kind: 'property', title: 'الأولى', propertyId: a.ad, wanted: false }] }));
      assert.equal((await strip(app, o, b.thread)).body, JSON.stringify({ deal: null, candidates: [{ kind: 'property', title: 'الثانية', propertyId: b.ad, wanted: false }] }));
      assert.deepEqual((await strip(app, o, wThread)).json(), { deal: null, candidates: [{ kind: 'property', title: 'مطلوب', propertyId: wanted, wanted: true }] });
      assert.equal((await strip(app, o, pThread)).body, JSON.stringify({ deal: null, candidates: [] }));
      assert.equal((await strip(app, t, a.thread)).body, JSON.stringify({ deal: null, candidates: [] }));
      // The pair's general thread: every ad t contacted has its own thread, so it offers none of them.
      const general = (await open(app, t, { otherUserId: o.id })).json().id as string;
      assert.equal((await strip(app, o, general)).body, JSON.stringify({ deal: null, candidates: [] }));
      // The stranger has a thread with o but contacted none of o's ads: nothing to propose to them.
      const sThread = (await open(app, s, { otherUserId: o.id })).json().id as string;
      assert.equal((await strip(app, o, sThread)).body, JSON.stringify({ deal: null, candidates: [] }));
    } finally { await app.close(); }
  });

  test('0436: an ad\'s own thread shows that ad\'s deal alone, another ad\'s thread and the general one show none of it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const a = await proposed(app);
      const b = await contacted(app, 'الثانية');
      const sb = (await strip(app, o, b.thread)).json();
      assert.deepEqual([sb.deal, sb.candidates.map((x: { propertyId: string }) => x.propertyId)], [null, [b.ad]], 'a\'s proposal leaked into b\'s thread');
      for (const who of [o, t]) {
        const sa = (await strip(app, who, a.thread)).json();
        assert.deepEqual([sa.deal.propertyId, sa.deal.state], [a.ad, 'proposed']);
      }
      const general = (await open(app, t, { otherUserId: o.id })).json().id as string;
      assert.equal((await strip(app, t, general)).body, JSON.stringify({ deal: null, candidates: [] }));
    } finally { await app.close(); }
  });
  test('a conversation from before 0436 offers every ad contacted in it, at most five, newest contact first; an ad with an open proposal is not offered again; an ad contacted again since opens its own thread and leaves it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread, ads } = await legacy(app, ['شقة 1', 'شقة 2', 'شقة 3', 'شقة 4', 'شقة 5', 'شقة 6']);
      const r = (await strip(app, o, thread)).json();
      assert.deepEqual(r.candidates.map((x: { propertyId: string }) => x.propertyId), ads.slice(1).reverse());
      assert.equal((await propose(app, o, ads[5], thread)).statusCode, 200);
      const after = (await strip(app, o, thread)).json();
      assert.deepEqual(after.candidates.map((x: { propertyId: string }) => x.propertyId), ads.slice(0, 5).reverse(), 'the proposed ad left the offer and the sixth came in');
      assert.equal(after.deal.propertyId, ads[5]); assert.equal(after.deal.state, 'proposed');
      // t messages about the fifth ad again, since 0436: that opens its own thread, which offers it; the old conversation no longer
      // does, and keeps the sixth's open proposal.
      const own = await contact(app, ads[4]);
      assert.notEqual(own, thread);
      assert.deepEqual((await strip(app, o, own)).json().candidates.map((x: { propertyId: string }) => x.propertyId), [ads[4]]);
      const old = (await strip(app, o, thread)).json();
      assert.deepEqual(old.candidates.map((x: { propertyId: string }) => x.propertyId), ads.slice(0, 4).reverse());
      assert.equal(old.deal.propertyId, ads[5]);
    } finally { await app.close(); }
  });
  // 0445 (owner, 13 Nov 2026, first-hand: «if they refused allow the first one to send another request the rejection maybe a
  // mistake»). Until 0445 an ad THIS person declined was hidden from the strip for a day, because the door refused it for a day.
  test('0445: an ad THIS person declined is offered again AT ONCE in its own thread, and the door proposes it again; another ad\'s thread keeps its offer', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread, id } = await proposed(app);
      const second = await contacted(app, 'الثانية');
      assert.deepEqual((await answer(app, t, id, false)).json().deal.state, 'declined');
      assert.deepEqual((await strip(app, o, thread)).json().candidates, [{ kind: 'property', propertyId: ad, title: TITLE, wanted: false }],
        'the declined ad is not offered again in its own thread');
      assert.deepEqual((await strip(app, o, second.thread)).json().candidates, [{ kind: 'property', propertyId: second.ad, title: 'الثانية', wanted: false }]);
      const again = await propose(app, o, ad, thread);
      assert.equal(again.statusCode, 200, again.body);
      // the question asked again is the thread's deal now, and the ad is not offered while it is open
      const after = (await strip(app, o, thread)).json();
      assert.equal(after.deal.id, again.json().deal.id);
      assert.deepEqual(after.candidates, []);
    } finally { await app.close(); }
  });
  test('0445: a «لا» hides the ad from nobody: what s declined is offered again on s\'s strip and still on t\'s, and the door proposes it to s again', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);                                          // t contacted it
      const sThread = (await open(app, s, { propertyId: ad })).json().id as string;          // and so did s
      const p = await propose(app, o, ad, sThread); assert.equal(p.statusCode, 200, p.body);
      assert.equal((await answer(app, s, p.json().deal.id, false)).json().deal.state, 'declined');
      assert.deepEqual((await strip(app, o, sThread)).json().candidates, [{ kind: 'property', propertyId: ad, title: TITLE, wanted: false }], 'what s declined is offered again for s');
      assert.deepEqual((await strip(app, o, thread)).json().candidates, [{ kind: 'property', propertyId: ad, title: TITLE, wanted: false }], 'and still for t');
      const again = await propose(app, o, ad, sThread);
      assert.equal(again.statusCode, 200, again.body);
    } finally { await app.close(); }
  });
  test('0442: nothing is offered while the other party has left or is suspended — the door refuses them by name (taker_gone) — and the offer comes back once they are live; another person\'s thread keeps its offer', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { ad, thread } = await contacted(app);                                          // t contacted it
      const sThread = (await open(app, s, { propertyId: ad })).json().id as string;          // and so did s, who stays live
      const offered = [{ kind: 'property', propertyId: ad, title: TITLE, wanted: false }];
      assert.deepEqual((await strip(app, o, thread)).json(), { deal: null, candidates: offered }, 'the control: t is live and is offered the ad');
      for (const [why, set, unset] of [
        ['left', 'UPDATE accounts SET deleted_at = now() WHERE id = $1', 'UPDATE accounts SET deleted_at = NULL WHERE id = $1'],
        ['suspended', "UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1",
          'UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1'],
      ] as const) {
        await inEtl(set, [t.id]);
        try {
          assert.deepEqual((await strip(app, o, thread)).json(), { deal: null, candidates: [] }, `t ${why}: nothing is offered`);
          assert.deepEqual(refusal(await propose(app, o, ad, thread)), { status: 409, code: 'conflict', reason: 'taker_gone' }, `t ${why}: and the door agrees`);
          assert.deepEqual((await strip(app, o, sThread)).json().candidates, offered, `t ${why}: s, live, is still offered the ad`);
        } finally { await inEtl(unset, [t.id]); }
        assert.deepEqual((await strip(app, o, thread)).json().candidates, offered, `t live again after being ${why}: offered again`);
      }
      assert.equal((await dealRows(ad)).length, 0, 'no refusal wrote a deal');
    } finally { await app.close(); }
  });
  test('0442: a settled deal is still shown in its thread after the person who took it has left; nothing is offered beside it', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread, id } = await proposed(app);
      assert.equal((await answer(app, t, id, true)).json().deal.state, 'confirmed');
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [t.id]);
      try {
        const r = (await strip(app, o, thread)).json();
        assert.deepEqual([r.deal?.id, r.deal?.state, r.candidates], [id, 'confirmed', []]);
      } finally { await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [t.id]); }
    } finally { await app.close(); }
  });

  test('the thread\'s open proposal comes first even when a settled deal is NEWER; with nothing open, the newest deal; a new proposal comes first again', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      // Several ads' deals in one thread: a conversation from before 0436 holds them all (an ad's own thread holds its own alone).
      const { thread, ads: [a, b, d] } = await legacy(app, ['شقة أولى', 'شقة ثانية', 'شقة ثالثة']);
      const pa = await propose(app, o, a, thread); assert.equal(pa.statusCode, 200, pa.body);                  // open, and the OLDEST
      const pb = await propose(app, o, b, thread); assert.equal(pb.statusCode, 200, pb.body);
      assert.equal((await withdraw(app, o, pb.json().deal.id)).statusCode, 200);                                  // settled, and NEWER than a
      for (const who of [o, t]) {
        const r = (await strip(app, who, thread)).json();
        assert.deepEqual([r.deal.propertyId, r.deal.state], [a, 'proposed'], 'a newer settled deal hid the open one');
      }
      // Nothing open any more: the newest deal is b's, withdrawn.
      assert.equal((await answer(app, t, pa.json().deal.id, false)).statusCode, 200);
      const settled = (await strip(app, o, thread)).json();
      assert.deepEqual([settled.deal.propertyId, settled.deal.state], [b, 'withdrawn']);
      // A new proposal is open again, and comes first for both sides.
      assert.equal((await propose(app, o, d, thread)).statusCode, 200);
      const now = (await strip(app, t, thread)).json();
      assert.deepEqual([now.deal.propertyId, now.deal.state, now.deal.mine], [d, 'proposed', 'taker']);
    } finally { await app.close(); }
  });
  test('a deal whose ad has no thread of its own, between two people with no general or project thread, is shown in their OLDEST thread, not a newer one — never in none', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      // o and g share no thread before this (deleted here: tests leave threads behind, and the rule reads the oldest).
      await owner!.query('DELETE FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [o.id, g.id]);
      const ad1 = await advert(o, 'الأولى');
      const first = (await open(app, g, { propertyId: ad1 })).json().id as string;
      const ad2 = await advert(o, 'الثانية');
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [ad2, o.id, g.id]);
      // A NEWER thread of the pair's, about a third ad (a mutation round: the rule read newest-first and no test told).
      const ad3 = await advert(o, 'الثالثة');
      const third = (await open(app, g, { propertyId: ad3 })).json().id as string;
      assert.notEqual(third, first, 'CONTROL: the third ad has a thread of its own (0436)');
      // ad2 has no thread of its own and the pair no general one: it is offered in their OLDEST thread, beside ad1, and the
      // newer thread offers its own ad alone.
      assert.deepEqual((await strip(app, o, first)).json().candidates.map((x: { propertyId: string }) => x.propertyId), [ad2, ad1]);
      assert.deepEqual((await strip(app, o, third)).json().candidates.map((x: { propertyId: string }) => x.propertyId), [ad3], 'ad2 went to the NEWER thread');
      const p = await propose(app, o, ad2, first); assert.equal(p.statusCode, 200, p.body);
      const st = (await strip(app, g, first)).json();
      assert.deepEqual([st.deal.propertyId, st.deal.state], [ad2, 'proposed']);
      assert.equal((await strip(app, g, third)).json().deal, null, 'the deal is shown in the newer thread too');
      // The banner names the same thread, so the question is never lost.
      const tasks = (await app.inject({ method: 'GET', url: '/api/v1/me/deal-tasks', headers: g.headers })).json();
      assert.deepEqual(tasks.toAnswer.map((x: { dealId: string; threadId: string }) => [x.dealId, x.threadId]), [[p.json().deal.id, first]]);
    } finally { await app.close(); }
  });

  // (a mutation round: the second rule read the pair's GENERAL thread alone, and no test told — the project's thread was never
  // where the deal went, because no test had a project thread with an older thread beside it)
  test('a deal whose ad has no thread of its own is shown in the pair\'s PROJECT thread, before an OLDER thread about another ad: a conversation from before 0436 that was opened about a project is filed under it (0436)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [o.id, g.id]);
      const ad1 = await advert(o, 'الأولى');
      const adThread = (await open(app, g, { propertyId: ad1 })).json().id as string;                  // the OLDER thread
      const project = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
        VALUES ($1, $2, 'مشروع بين الاثنين', 'open', now(), now()) RETURNING id`, [o.id, `deal-${process.pid}-${++n}`])).rows[0].id as string;
      const pr = await open(app, g, { otherUserId: o.id, requestId: project });
      assert.equal(pr.statusCode, 200, pr.body);
      const projectThread = pr.json().id as string;
      assert.notEqual(projectThread, adThread, 'CONTROL: the project has a thread of its own');
      assert.deepEqual((await owner!.query('SELECT advert_kind, advert_id, request_id FROM conversations WHERE id = $1', [projectThread])).rows,
        [{ advert_kind: 'request', advert_id: project, request_id: project }], 'CONTROL: filed under the project');
      // A contact with no thread of its own: the pair's one conversation from before 0436, opened about the project.
      const ad2 = await advert(o, 'الثانية');
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [ad2, o.id, g.id]);
      assert.deepEqual((await strip(app, o, projectThread)).json().candidates.map((x: { propertyId: string }) => x.propertyId), [ad2]);
      assert.deepEqual((await strip(app, o, adThread)).json().candidates.map((x: { propertyId: string }) => x.propertyId), [ad1], 'ad2 went to the older ad\'s thread');
      const p = await propose(app, o, ad2, projectThread); assert.equal(p.statusCode, 200, p.body);
      for (const who of [o, g]) {
        const st = (await strip(app, who, projectThread)).json();
        assert.deepEqual([st.deal.propertyId, st.deal.state], [ad2, 'proposed']);
        assert.equal((await strip(app, who, adThread)).json().deal, null, 'the deal is shown in the other ad\'s thread');
      }
      const tasks = (await app.inject({ method: 'GET', url: '/api/v1/me/deal-tasks', headers: g.headers })).json();
      assert.deepEqual(tasks.toAnswer.map((x: { dealId: string; threadId: string }) => [x.dealId, x.threadId]), [[p.json().deal.id, projectThread]]);
    } finally { await app.close(); }
  });

  test('404 for a thread that is not there, a thread the caller is not in, and a pair that blocked each other; 400 for a bad id; 401 for no token', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread } = await contacted(app);
      const foreign = (await open(app, t, { otherUserId: s.id })).json().id as string;
      assert.deepEqual(refusal(await strip(app, o, NOWHERE)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await strip(app, o, foreign)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await strip(app, g, thread)), { status: 404, code: 'not_found' });
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.id, o.id]);
      try { assert.deepEqual(refusal(await strip(app, o, thread)), { status: 404, code: 'not_found' }); }
      finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [t.id, o.id]); }
      assert.equal((await strip(app, o, 'nope')).statusCode, 400);
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/chats/${thread}/deal`, headers: APP })).statusCode, 401);
    } finally { await app.close(); }
  });

  test('a BLOCKED pair (owner, 12 Nov 2026): the person who TOOK the property still reads the confirmed deal with canRate and rates through the block; the publisher and a stranger read nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread, id } = await proposed(app);
      assert.equal((await answer(app, t, id, true)).statusCode, 200);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      try {
        const mine = await strip(app, t, thread);
        assert.equal(mine.statusCode, 200, 'the taker reads the confirmed deal although the publisher blocked them');
        const body = mine.json();
        assert.deepEqual([body.deal.state, body.deal.canRate, body.deal.review, body.candidates], ['confirmed', true, null, []]);
        assert.ok(!JSON.stringify(body).includes(o.id), 'and no account id of the publisher comes with it');
        assert.deepEqual(refusal(await strip(app, o, thread)), { status: 404, code: 'not_found' });      // the publisher's side of a block stays shut
        assert.deepEqual(refusal(await strip(app, s, thread)), { status: 404, code: 'not_found' });      // a stranger never reads it
        const r = await app.inject({ method: 'POST', url: `/api/v1/deals/${id}/review`, headers: t.headers, payload: { rate: 4 } });
        assert.equal(r.statusCode, 200, 'and the rating goes through the block');
        const after = (await strip(app, t, thread)).json().deal;
        assert.deepEqual([after.canRate, after.review.rate], [false, 4]);
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [o.id, t.id]); }
    } finally { await app.close(); }
  });

  test('a BLOCKED pair with only a PROPOSED deal: nothing is read — the block still buys silence for everything but the rating', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread } = await proposed(app);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      try { assert.deepEqual(refusal(await strip(app, t, thread)), { status: 404, code: 'not_found' }); }
      finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [o.id, t.id]); }
    } finally { await app.close(); }
  });

  test('N3 of the S-B audit: a taken-down rating is shown on a deal to nobody, not even to a LISTED moderator who owns it once the code gate is open (0403)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread, id } = await proposed(app);
      assert.equal((await answer(app, t, id, true)).statusCode, 200);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/deals/${id}/review`, headers: t.headers, payload: { rate: 3 } })).statusCode, 200);
      assert.equal((await strip(app, o, thread)).json().deal.review.rate, 3, 'before the takedown the owner reads it');
      await inEtl("UPDATE property_reviews SET deleted_at = now(), deleted_by = $2, delete_reason = 'x' WHERE deal_id = $1", [id, s.id]);
      await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [o.id]);
      await inEtl("INSERT INTO app_config (key, value, note, is_public) VALUES ('moderator_second_factor', '{\"required\": false}'::jsonb, 'test', false)");
      try {
        assert.equal((await strip(app, o, thread)).json().deal.review, null, 'taken down: nobody reads it on the deal, the gate open or not');
      } finally {
        await inEtl("DELETE FROM app_config WHERE key = 'moderator_second_factor'");
        await inEtl('DELETE FROM moderators WHERE account_id = $1', [o.id]);
      }
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// S-G2: a GOOD's deal and rating through the same routes (owner, 12 Nov 2026: «goods too … like property … both accept, then the one who
// buys can rate the one who published»). The deal carries `kind` and the good's pair instead of the property's; /deals/:id/* serve both.
// ---------------------------------------------------------------------------------------------------------------------------------
const GOOD = 'أسمنت مقاوم للكبريتات';
/** One goods listing of `by`, live as the board reads it (its photo, approved); `wanted` makes it a wanted listing. */
async function listing(by: Who, title = GOOD, wanted = false): Promise<string> {
  let id: string;
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', $4, $5, $6, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [by.id, `deal-good-${process.pid}-${++n}`, title, wanted ? 'wantedBuy' : 'sale', wanted ? 'wanted' : 'sale', wanted ? null : 22])).rows[0].id as string;
    if (!wanted) await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/g.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  return id;
}
const proposeGood = (app: Server, who: Who, good: string, threadId: string) =>
  app.inject({ method: 'POST', url: `/api/v1/goods/${good}/deal`, headers: who.headers, payload: { threadId } });
const rateDealHttp = (app: Server, who: Who, deal: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/deals/${deal}/review`, headers: who.headers, payload });
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });
/** A live listing of o's that t contacted through the app (the chat route records the contact, 0413), and the pair's thread. */
async function goodContacted(app: Server, title = GOOD): Promise<{ good: string; thread: string }> {
  const good = await listing(o, title);
  const r = await open(app, t, { listingId: good });
  assert.equal(r.statusCode, 200, r.body);
  return { good, thread: r.json().id as string };
}

describe('S-G2: a good\'s deal and rating, through the routes a property\'s use', () => {
  test('end to end: offered, proposed, answered, rated, replied to, on the banner and the ratings page; every body by value', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      // A good with no stated quantity or unit is taken whole (goods PT1c-c: wholeOnly, nothing free to count, no price to clear).
      assert.equal((await strip(app, o, thread)).body, JSON.stringify({ deal: null, candidates: [{ kind: 'good', title: GOOD, goodId: good,
        wholeOnly: true, free: null, quantity: null, unitKey: null, unitRaw: null, decimals: null, priceClears: false, priceIsText: false, rent: false, wanted: false }] }));
      const p = await proposeGood(app, o, good, thread);
      assert.equal(p.statusCode, 200, p.body);
      const id = p.json().deal.id as string;
      const proposedAt = (await owner!.query('SELECT proposed_at FROM listing_deals WHERE id = $1', [id])).rows[0].proposed_at.toISOString();
      // and its deal takes the whole good: no amount, no unit, nothing left counted, and its «نعم» closes it (goods PT1c-c).
      assert.equal(p.body, JSON.stringify({ deal: { id, kind: 'good', state: 'proposed', mine: 'owner', proposedAt, answeredAt: null,
        review: null, canRate: false, goodId: good, goodTitle: GOOD, goodQuantity: null, goodUnitKey: null, goodUnitRaw: null, goodLeft: null,
        goodCloses: true, goodRent: false, goodWanted: false } }));
      assert.deepEqual((await notices(t)).map((x: { type: string }) => x.type), ['dealProposed']);
      // the person named: the strip asks, and so does the banner
      assert.deepEqual((await strip(app, t, thread)).json().deal, { ...p.json().deal, mine: 'taker' });
      const tasks = (await get(app, t, '/api/v1/me/deal-tasks')).json();
      assert.deepEqual(tasks.toAnswer.map((x: { dealId: string; kind: string; title: string; threadId: string }) => [x.dealId, x.kind, x.title, x.threadId]),
        [[id, 'good', GOOD, thread]]);
      // yes sells the listing
      const a = await answer(app, t, id, true);
      assert.equal(a.statusCode, 200, a.body);
      assert.equal(a.json().deal.state, 'confirmed'); assert.equal(a.json().deal.canRate, true);
      // it took the rest: nothing left, and it closed the good (goods PT1c-c); a deal confirmed before 0555 recorded nothing left,
      // and closed the good all the same.
      assert.deepEqual([a.json().deal.goodLeft, a.json().deal.goodCloses], [0, true]);
      await inEtl('UPDATE listing_deals SET left_after = NULL WHERE id = $1', [id]);
      assert.deepEqual([(await strip(app, t, thread)).json().deal.goodLeft, (await strip(app, t, thread)).json().deal.goodCloses], [null, true]);
      assert.equal((await owner!.query('SELECT deal_status::text AS d FROM listings WHERE id = $1', [good])).rows[0].d, 'sold');
      assert.deepEqual((await get(app, t, '/api/v1/me/deal-tasks')).json().toRate.map((x: { dealId: string; kind: string }) => [x.dealId, x.kind]), [[id, 'good']]);
      // the rating, through the property's route; once per good
      const before = (await get(app, o, '/api/v1/me/ratings')).json().summary;
      const w = await rateDealHttp(app, t, id, { rate: 4, body: 'سلعة ممتازة' });
      assert.equal(w.statusCode, 200, w.body);
      const review = w.json().deal.review;
      assert.deepEqual([review.rate, review.body, w.json().deal.canRate, w.json().deal.kind], [4, 'سلعة ممتازة', false, 'good']);
      assert.deepEqual(refusal(await rateDealHttp(app, t, id, { rate: 5 })), { status: 409, code: 'conflict', reason: 'already_rated' });
      // the ratings page: the good's rating, its title, and the summary's third kind in the overall
      const page = (await get(app, o, '/api/v1/me/ratings')).json();
      assert.deepEqual(page.items.filter((x: { kind: string }) => x.kind === 'good').map((x: { id: string; thingId: string; title: string; rate: number }) => [x.id, x.thingId, x.title, x.rate]),
        [[review.id, good, GOOD, 4]]);
      assert.deepEqual(page.summary.good, { count: before.good.count + 1, avg: before.good.count === 0 ? 4 : page.summary.good.avg });
      assert.equal(page.summary.overall.count, before.overall.count + 1);
      assert.deepEqual((await get(app, o, '/api/v1/me/ratings?kind=good')).json().items.map((x: { kind: string }) => x.kind), ['good']);
      // the reply: the goods route only, the publisher only, once
      const r1 = await app.inject({ method: 'POST', url: `/api/v1/property-reviews/${review.id}/reply`, headers: o.headers, payload: { reply: 'شكرًا' } });
      assert.equal(r1.statusCode, 404, 'a goods rating is not a property rating');
      const r2 = await app.inject({ method: 'POST', url: `/api/v1/good-reviews/${review.id}/reply`, headers: t.headers, payload: { reply: 'شكرًا' } });
      assert.deepEqual(refusal(r2), { status: 403, code: 'forbidden', reason: 'not_the_subject' });
      const r3 = await app.inject({ method: 'POST', url: `/api/v1/good-reviews/${review.id}/reply`, headers: o.headers, payload: { reply: 'شكرًا لتعاملك' } });
      assert.equal(r3.statusCode, 200, r3.body);
      assert.deepEqual(refusal(await app.inject({ method: 'POST', url: `/api/v1/good-reviews/${review.id}/reply`, headers: o.headers, payload: { reply: 'مرة' } })),
        { status: 409, code: 'conflict', reason: 'already_replied' });
    } finally { await app.close(); }
  });

  test('goods RT2 (0561): a rental is offered, proposed, asked and rated as a rental, from the deal\'s own copy of its mode', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app, 'حفارة للإيجار');
      await inEtl("UPDATE listings SET offer_type = 'rent', offer_group = 'rent', price_unit = 'perDay' WHERE id = $1", [good]);
      // the seller's offer says it is a rental, so the dialog asks «تأكيد استئجار السلعة»
      assert.deepEqual((await strip(app, o, thread)).json().candidates.map((x: { goodId: string; rent: boolean }) => [x.goodId, x.rent]),
        [[good, true]]);
      const p = await proposeGood(app, o, good, thread);
      assert.equal(p.statusCode, 200, p.body);
      const id = p.json().deal.id as string;
      assert.equal(p.json().deal.goodRent, true, 'the proposal is a rental');
      // the good turned back into a sale while the question is open: the deal keeps the mode it was proposed in, on every surface
      await inEtl("UPDATE listings SET offer_type = 'sale', offer_group = 'sale', price_unit = NULL WHERE id = $1", [good]);
      assert.deepEqual([(await strip(app, t, thread)).json().deal.goodRent, (await strip(app, o, thread)).json().deal.goodRent], [true, true],
        'both strips read the deal\'s copy, not the good\'s');
      assert.deepEqual((await get(app, t, '/api/v1/me/deal-tasks')).json().toAnswer.map((x: { dealId: string; goodRent: boolean }) => [x.dealId, x.goodRent]),
        [[id, true]], 'the banner asks «هل استأجرت السلعة؟»');
      const a = await answer(app, t, id, true);
      assert.equal(a.statusCode, 200, a.body);
      assert.equal(a.json().deal.goodRent, true);
      assert.deepEqual((await get(app, t, '/api/v1/me/deal-tasks')).json().toRate.map((x: { dealId: string; goodRent: boolean }) => [x.dealId, x.goodRent]),
        [[id, true]]);
      // CONTROL: the column the routes read is the deal's, and it says rent
      assert.equal((await owner!.query('SELECT offer_group FROM listing_deals WHERE id = $1', [id])).rows[0].offer_group, 'rent');
    } finally { await app.close(); }
  });

  test('goods B10, the wanted half (0568): a wanted post is offered to the supplier who contacted it, asked, met for good, and its customer rates the supplier, through a block too', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const wish = await listing(o, 'مطلوب أسمنت مقاوم', true);
      const r = await open(app, t, { listingId: wish });
      assert.equal(r.statusCode, 200, r.body);
      const thread = r.json().id as string;
      // W3: the chat's door recorded the supplier (0568), so the customer's strip offers the post: whole, as a wish, not a rental
      type Cand = { goodId: string; wanted: boolean; rent: boolean; wholeOnly: boolean };
      assert.deepEqual((await strip(app, o, thread)).json().candidates.map((x: Cand) => [x.goodId, x.wanted, x.rent, x.wholeOnly]),
        [[wish, true, false, true]]);
      assert.deepEqual((await strip(app, t, thread)).json().candidates, [], 'the supplier owns no post here');
      // an OPEN wish (the owner's «1-a»): «تم البيع» by hand is refused, it closes only through the chat; «قيد الاتفاق» and a pause are free
      const avail = (payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${wish}/availability`, headers: o.headers, payload });
      const row = async () => (await owner!.query('SELECT deal_status::text AS d, is_active AS a FROM listings WHERE id = $1', [wish])).rows[0];
      assert.deepEqual(refusal(await avail({ dealStatus: 'sold' })), { status: 409, code: 'conflict', reason: 'chat_only' });
      assert.deepEqual(await row(), { d: 'available', a: true }, 'nothing written');
      assert.equal((await avail({ isActive: false })).statusCode, 200, 'a pause sends no deal status, and is not refused');
      assert.equal((await avail({ isActive: true })).statusCode, 200);
      assert.equal((await avail({ dealStatus: 'reserved' })).statusCode, 200);
      assert.equal((await avail({ dealStatus: 'available' })).statusCode, 200);
      // asked: the deal and the supplier's banner say it is a wish
      const p = await proposeGood(app, o, wish, thread);
      assert.equal(p.statusCode, 200, p.body);
      const id = p.json().deal.id as string;
      assert.deepEqual([p.json().deal.goodWanted, p.json().deal.goodRent, p.json().deal.mine], [true, false, 'owner']);
      const tasks = async (who: Who, list: 'toAnswer' | 'toRate') =>
        (await get(app, who, '/api/v1/me/deal-tasks')).json()[list].map((x: { dealId: string; goodWanted: boolean }) => [x.dealId, x.goodWanted]);
      assert.deepEqual(await tasks(t, 'toAnswer'), [[id, true]], 'the supplier is asked «هل لبّيت هذا الطلب؟»');
      assert.deepEqual(await tasks(o, 'toAnswer'), []);
      // the yes: met for good. The CUSTOMER is asked to rate, the supplier is not
      const a = await answer(app, t, id, true);
      assert.equal(a.statusCode, 200, a.body);
      assert.deepEqual([a.json().deal.goodWanted, a.json().deal.state, a.json().deal.mine, a.json().deal.canRate], [true, 'confirmed', 'taker', false]);
      assert.deepEqual([await tasks(o, 'toRate'), await tasks(t, 'toRate')], [[[id, true]], []]);
      const read = async (who: Who) => { const b = (await strip(app, who, thread)).json(); return [b.deal.id, b.deal.goodWanted, b.deal.canRate, b.candidates]; };
      assert.deepEqual([await read(o), await read(t)], [[id, true, true, []], [id, true, false, []]], 'nothing more to offer: the post is met');
      // W25, W26: it never reopens, by «متاح» or «قيد الاتفاق», and it is not edited; a pause stays free
      assert.deepEqual(refusal(await avail({ dealStatus: 'available' })), { status: 409, code: 'conflict', reason: 'wish_met' });
      assert.deepEqual(refusal(await avail({ dealStatus: 'reserved' })), { status: 409, code: 'conflict', reason: 'wish_met' });
      assert.equal((await avail({ dealStatus: 'sold' })).statusCode, 200, 'the state it is in, from an app before 0568: a no-op, not chat_only');
      const edit = await app.inject({ method: 'PUT', url: `/api/v1/listings/${wish}`, headers: o.headers,
        payload: { title: 'مطلوب أسمنت مقاوم للأملاح', categoryKey: 'cement', offerType: 'wantedBuy', unitKey: 'كيس', quantity: 10, photos: [] } });
      assert.deepEqual(refusal(edit), { status: 409, code: 'conflict', reason: 'wish_met' });
      assert.equal((await owner!.query('SELECT title FROM listings WHERE id = $1', [wish])).rows[0].title, 'مطلوب أسمنت مقاوم', 'nothing written');
      assert.equal((await avail({ isActive: false })).statusCode, 200, 'a met post may still be paused');
      assert.deepEqual(await row(), { d: 'sold', a: false });
      // a stranger is told nothing of it
      assert.deepEqual(refusal(await app.inject({ method: 'PATCH', url: `/api/v1/listings/${wish}/availability`, headers: s.headers,
        payload: { dealStatus: 'available' } })), { status: 404, code: 'not_found' });
      // the rating, through a block by the supplier: the customer reads the deal and rates; the supplier reads nothing and may not rate
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.id, o.id]);
      try {
        const mine = await strip(app, o, thread);
        assert.equal(mine.statusCode, 200, 'the customer reads the confirmed deal although the supplier blocked them');
        const body = mine.json();
        assert.deepEqual([body.deal.id, body.deal.goodWanted, body.deal.state, body.deal.canRate, body.candidates], [id, true, 'confirmed', true, []]);
        assert.deepEqual(refusal(await strip(app, t, thread)), { status: 404, code: 'not_found' }, 'the rated reads nothing through the block');
        assert.deepEqual(refusal(await rateDealHttp(app, t, id, { rate: 2 })), { status: 404, code: 'not_found' }, 'the supplier never rates');
        assert.equal((await rateDealHttp(app, o, id, { rate: 4 })).statusCode, 200, 'the customer rates through the block');
        assert.equal(((await strip(app, o, thread)).json().deal as { review: { rate: number } }).review.rate, 4);
        assert.deepEqual(await tasks(o, 'toRate'), [], 'rated: asked no more');
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [t.id, o.id]); }
      // CONTROL: the rating names the supplier as its subject and the customer as its rater
      assert.deepEqual((await owner!.query('SELECT subject_id, rater_id FROM listing_reviews WHERE deal_id = $1', [id])).rows, [{ subject_id: t.id, rater_id: o.id }]);
    } finally { await app.close(); }
  });

  test('a BLOCKED pair: the person who TOOK the good still reads the confirmed deal and rates it through the block; the publisher reads nothing', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      const id = (await proposeGood(app, o, good, thread)).json().deal.id as string;
      assert.equal((await answer(app, t, id, true)).statusCode, 200);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [o.id, t.id]);
      try {
        const mine = await strip(app, t, thread);
        assert.equal(mine.statusCode, 200, 'the buyer reads the confirmed deal although the publisher blocked them');
        const body = mine.json();
        assert.deepEqual([body.deal.id, body.deal.kind, body.deal.goodId, body.deal.state, body.deal.canRate, body.candidates], [id, 'good', good, 'confirmed', true, []]);
        assert.deepEqual(refusal(await strip(app, o, thread)), { status: 404, code: 'not_found' });
        assert.equal((await rateDealHttp(app, t, id, { rate: 3 })).statusCode, 200, 'and the rating goes through the block');
        assert.deepEqual(((await strip(app, t, thread)).json().deal as { canRate: boolean; review: { rate: number } }).review.rate, 3);
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [o.id, t.id]); }
    } finally { await app.close(); }
  });

  test('a good\'s refusals answer as a property\'s: 404 not contacted, 409 already_proposed, 403 blocked, 429 the shared meter; a contacted wanted post is proposed (0568)', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      const other = await listing(o, 'حديد تسليح');
      assert.deepEqual(refusal(await proposeGood(app, o, other, thread)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await proposeGood(app, t, good, thread)), { status: 404, code: 'not_found' }, 'not the publisher');
      const wanted = await listing(o, 'مطلوب أسمنت', true);
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [wanted, o.id, t.id]);
      // 0568 (goods B10, the wanted half): no longer refused «wanted»: its customer asks the supplier who contacted it (the whole walk
      // is WT2's «goods B10, the wanted half» test). A property's wanted ad is still refused (properties_live's offer_group <> 'wanted').
      const asked = await proposeGood(app, o, wanted, thread);
      assert.equal(asked.statusCode, 200, asked.body);
      assert.deepEqual([asked.json().deal.state, asked.json().deal.kind], ['proposed', 'good']);
      assert.equal((await proposeGood(app, o, good, thread)).statusCode, 200);
      assert.deepEqual(refusal(await proposeGood(app, o, good, thread)), { status: 409, code: 'conflict', reason: 'already_proposed' });
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.id, o.id]);
      const third = await listing(o, 'بلك أسمنتي');
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [third, o.id, t.id]);
      assert.deepEqual(refusal(await proposeGood(app, o, third, thread)), { status: 403, code: 'blocked' });
      await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [t.id]);
      // the pair's meter is the property's: three a day, whatever the advert (two taken above, the wanted post's and the good's)
      await inEtl(`UPDATE rate_limits SET day_count = 3 WHERE scope = 'deal_propose_pair' AND key = $1`, [`${o.id}:${t.id}`]);
      const limited = await proposeGood(app, o, third, thread);
      assert.deepEqual(refusal(limited), { status: 429, code: 'rate_limited' });
      assert.equal(limited.headers['retry-after'], '3600');
    } finally { await app.close(); }
  });

  test('/deals/:id/withdraw and /answer find a good\'s deal; an id in neither table is one 404', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      const id = (await proposeGood(app, o, good, thread)).json().deal.id as string;
      assert.deepEqual(refusal(await withdraw(app, t, id)), { status: 404, code: 'not_found' }, 'only the publisher withdraws');
      const w = await withdraw(app, o, id);
      assert.equal(w.statusCode, 200, w.body); assert.equal(w.json().deal.state, 'withdrawn'); assert.equal(w.json().deal.kind, 'good');
      assert.deepEqual(refusal(await answer(app, t, id, true)), { status: 409, code: 'conflict', reason: 'deal_settled' });
      for (const res of [await answer(app, t, NOWHERE, true), await withdraw(app, o, NOWHERE), await rateDealHttp(app, t, NOWHERE, { rate: 5 })]) {
        assert.deepEqual(refusal(res), { status: 404, code: 'not_found' });
      }
    } finally { await app.close(); }
  });

  test('0555: /answer to part of a good is 200 confirmed with the rest on sale; to more than is left, 409 stock_gone: voided, the seller told', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس' WHERE id = $1", [good]);
      // The amount goes onto each proposal as goods PT1c-b's door writes it (written before that door; its own test below sends one).
      const amount = (deal: string, q: number) => owner!.query("UPDATE listing_deals SET quantity = $2, unit_key = 'كيس' WHERE id = $1", [deal, q]);
      const part = (await proposeGood(app, o, good, thread)).json().deal.id as string;
      await amount(part, 120);
      const yes = await answer(app, t, part, true);
      assert.equal(yes.statusCode, 200, yes.body);
      assert.equal(yes.json().deal.state, 'confirmed');
      assert.deepEqual((await owner!.query('SELECT quantity::float8 AS q, deal_status::text AS d FROM listings WHERE id = $1', [good])).rows[0], { q: 380, d: 'available' });
      const late = (await proposeGood(app, o, good, thread)).json().deal.id as string;
      await amount(late, 400);
      assert.deepEqual(refusal(await answer(app, t, late, true)), { status: 409, code: 'conflict', reason: 'stock_gone' });
      assert.equal((await owner!.query('SELECT state::text AS s FROM listing_deals WHERE id = $1', [late])).rows[0].s, 'voided');
      assert.equal((await owner!.query('SELECT quantity::float8 AS q FROM listings WHERE id = $1', [good])).rows[0].q, 380, 'nothing taken');
      const told = (await notices(o)).at(-1);
      assert.deepEqual([told?.type, told?.title, told?.target_type, told?.target_id], ['system', 'أُلغي طلب التأكيد', 'chat', thread]);
    } finally { await app.close(); }
  });

  test('0556: /goods/:id/deal with an amount: 0.7 and 1.4 tonnes taken as sent; stock_short, bad_quantity, whole_only are 409s that spend no meter; 0, below 0 and past the column are 400s', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      await inEtl("UPDATE listings SET quantity = 5, unit_key = 'طن' WHERE id = $1", [good]);
      const send = (payload: object) => app.inject({ method: 'POST', url: `/api/v1/goods/${good}/deal`, headers: o.headers, payload: { threadId: thread, ...payload } });
      const stored = async (deal: string) => (await owner!.query('SELECT trim_scale(quantity)::text AS q, unit_key FROM listing_deals WHERE id = $1', [deal])).rows[0];
      const spent = async () => Number((await owner!.query(
        "SELECT coalesce(sum(window_count + day_count), 0) AS n FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')")).rows[0].n);
      for (const q of [0.7, 1.4]) {
        const r = await send({ quantity: q });
        assert.equal(r.statusCode, 200, r.body);
        assert.deepEqual(await stored(r.json().deal.id), { q: String(q), unit_key: 'طن' });
        assert.equal((await withdraw(app, o, r.json().deal.id)).statusCode, 200);
      }
      const before = await spent();
      assert.ok(before > 0, 'CONTROL: the two proposals spent the meters');
      assert.deepEqual(refusal(await send({ quantity: 6 })), { status: 409, code: 'conflict', reason: 'stock_short' });
      assert.deepEqual(refusal(await send({ quantity: 1.2345 })), { status: 409, code: 'conflict', reason: 'bad_quantity' });
      await inEtl("UPDATE listings SET offer_type = 'monthlyRent', offer_group = 'rent' WHERE id = $1", [good]);
      assert.deepEqual(refusal(await send({ quantity: 1 })), { status: 409, code: 'conflict', reason: 'whole_only' });
      assert.equal(await spent(), before, 'a refusal spent a meter');
      for (const q of [0, -1, 1e12]) assert.equal((await send({ quantity: q })).statusCode, 400, String(q));
      assert.equal(await spent(), before);
      assert.equal((await owner!.query("SELECT count(*)::int AS n FROM listing_deals WHERE listing_id = $1 AND state = 'proposed'", [good])).rows[0].n, 0);
    } finally { await app.close(); }
  });

  test('goods PT1c-c: a good taken in parts is offered to another buyer while some of it is free, with what is free and its unit; the deal says its amount, what it left, and whether its yes closes the good', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس', price_unit = 'perUnit' WHERE id = $1", [good]);
      const sThread = (await open(app, s, { listingId: good })).json().id as string;
      const gThread = (await open(app, g, { listingId: good })).json().id as string;
      const offered = async (th: string) => (await strip(app, o, th)).json().candidates
        .map((x: Record<string, unknown>) => ({ ...x, goodId: x.goodId === good ? 'GOOD' : x.goodId }));
      const SACKS = { kind: 'good', title: GOOD, goodId: 'GOOD', wholeOnly: false, unitKey: 'كيس', unitRaw: null, decimals: 0, priceClears: false,
        priceIsText: false, rent: false, wanted: false };
      // `quantity` is what the good has now (goods PT2a: the seller's dialog says whether an amount is all of it, and what is left).
      assert.deepEqual(await offered(thread), [{ ...SACKS, free: 500, quantity: 500 }], 'nothing asked: all 500 are free');
      const send = async (th: string, quantity?: number) => {
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${good}/deal`, headers: o.headers,
          payload: quantity === undefined ? { threadId: th } : { threadId: th, quantity } });
        assert.equal(r.statusCode, 200, r.body);
        return r.json().deal as Record<string, unknown>;
      };
      const amount = (d: Record<string, unknown>) =>
        [d.state, d.goodQuantity, d.goodUnitKey, d.goodUnitRaw, d.goodLeft, d.goodCloses];
      // 120 to t: the deal says so; its yes leaves 380, so it does not close the good.
      const a = await send(thread, 120);
      assert.deepEqual(amount(a), ['proposed', 120, 'كيس', null, null, false]);
      assert.deepEqual(amount((await strip(app, t, thread)).json().deal), ['proposed', 120, 'كيس', null, null, false], 'the buyer reads the same');
      // t's own thread offers it no more (the pair's proposal is open); s's and g's offer what is free.
      assert.deepEqual(await offered(thread), []);
      assert.deepEqual(await offered(sThread), [{ ...SACKS, free: 380, quantity: 500 }], 'a proposal holds 120 of the 500 the good still has');
      // all 380 to s: free is 0, so g's thread offers nothing. s's deal takes 380 of the 500 the good has, so its yes alone closes nothing.
      const b = await send(sThread, 380);
      assert.deepEqual(amount(b), ['proposed', 380, 'كيس', null, null, false]);
      assert.deepEqual(await offered(gThread), [], 'nothing is free');
      // t says yes: 380 left, and now s's 380 is all the good has, so s's yes closes it.
      const yes = (await answer(app, t, a.id as string, true)).json().deal;
      assert.deepEqual(amount(yes), ['confirmed', 120, 'كيس', null, 380, false]);
      assert.deepEqual(amount((await strip(app, s, sThread)).json().deal), ['proposed', 380, 'كيس', null, null, true]);
      // s's withdrawn by the seller: it took nothing, it closes nothing; 380 free again, offered to g, and to s again.
      const back = (await withdraw(app, o, b.id as string)).json().deal;
      assert.deepEqual(amount(back), ['withdrawn', 380, 'كيس', null, null, false]);
      assert.deepEqual(await offered(gThread), [{ ...SACKS, free: 380, quantity: 380 }], 't\'s confirmed 120 left the good 380, all of it free');
      // a whole proposal (an app before goods PT2 sends no amount) while nothing is asked: it closes the good; nothing is free beside it.
      const whole = await send(gThread);
      assert.deepEqual(amount(whole), ['proposed', null, null, null, null, true]);
      assert.deepEqual(await offered(sThread), []);
      assert.deepEqual(amount((await withdraw(app, o, whole.id as string)).json().deal), ['withdrawn', null, null, null, null, true],
        'a whole take closes whatever its state');
      // An open proposal of more than the good has now (its stock cut since) does not close it: its yes is refused (stock_gone).
      const over = await send(sThread, 380);
      assert.deepEqual(amount(over), ['proposed', 380, 'كيس', null, null, true], 'CONTROL: 380 is all the good has');
      await inEtl('UPDATE listings SET quantity = 300 WHERE id = $1', [good]);
      assert.deepEqual(amount((await strip(app, s, sThread)).json().deal), ['proposed', 380, 'كيس', null, null, false]);
      await inEtl('UPDATE listings SET quantity = 380 WHERE id = $1', [good]);
      // nor does one whose good left the live set by time: it reads voided, and took no amount of anything.
      await inEtl("UPDATE listings SET expires_at = now() - interval '1 second' WHERE id = $1", [good]);
      assert.deepEqual(amount((await strip(app, s, sThread)).json().deal), ['voided', 380, 'كيس', null, null, false]);
      await inEtl("UPDATE listings SET expires_at = now() + interval '30 days' WHERE id = $1", [good]);
      await withdraw(app, o, over.id as string);
      // The price a part take clears (0555): a total price, and a price in words, which also says so.
      await inEtl("UPDATE listings SET price_unit = 'total' WHERE id = $1", [good]);
      assert.deepEqual(await offered(sThread), [{ ...SACKS, free: 380, quantity: 380, priceClears: true }]);
      await inEtl("UPDATE listings SET price = NULL, price_unit = NULL, price_text = 'حسب الكمية' WHERE id = $1", [good]);
      assert.deepEqual(await offered(sThread), [{ ...SACKS, free: 380, quantity: 380, priceClears: true, priceIsText: true }]);
      // A measured unit has three places; the seller's own word for a unit, none known.
      await inEtl("UPDATE listings SET unit_key = 'طن' WHERE id = $1", [good]);
      assert.deepEqual((await offered(sThread)).map((x: Record<string, unknown>) => [x.unitKey, x.unitRaw, x.decimals]), [['طن', null, 3]]);
      await inEtl("UPDATE listings SET unit_key = NULL, unit_raw = 'شوال' WHERE id = $1", [good]);
      assert.deepEqual((await offered(sThread)).map((x: Record<string, unknown>) => [x.unitKey, x.unitRaw, x.decimals]), [[null, 'شوال', null]]);
      // an empty word is no unit: the good is taken whole, and no word is sent.
      await inEtl("UPDATE listings SET unit_raw = '' WHERE id = $1", [good]);
      assert.deepEqual((await offered(sThread)).map((x: Record<string, unknown>) => [x.wholeOnly, x.free, x.quantity, x.unitKey, x.unitRaw]),
        [[true, null, null, null, null]], 'a good taken whole sends no stock');
    } finally { await app.close(); }
  });

  // goods PT1c-d (partial plan §2.6, §2.7; P17, P23). The seller's side of a good taken in parts: «عروضي» says what deals took, that it is taken in
  // parts, and that the last deal emptied it; «متاح» and «محجوز» wait for «تعديل» and its approval (`restate_quantity`); an edit made against
  // a stock a deal has moved since is refused (`taken_since`), and nothing is written.
  test('goods PT1c-d: a good deals sold out waits for a new quantity before «متاح» or «محجوز»; a hand sale and a switch do not; «عروضي» says so', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس', price_unit = 'perUnit' WHERE id = $1", [good]);
      const sThread = (await open(app, s, { listingId: good })).json().id as string;
      const take = async (th: string, who: Who, quantity: number) => {
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${good}/deal`, headers: o.headers, payload: { threadId: th, quantity } });
        assert.equal(r.statusCode, 200, r.body);
        assert.equal((await answer(app, who, r.json().deal.id as string, true)).statusCode, 200);
      };
      const mine = async () => {
        const items = (await get(app, o, '/api/v1/me/listings')).json().items as Record<string, unknown>[];
        const r = items.find((x) => x.id === good)!;
        return [r.dealStatus, r.soldQuantity, r.takesInPart, r.mustRestate];
      };
      // goods PT2c: the detail says mustRestate as the list does, so the edit form opened from it knows the good was sold out.
      const detailOf = async (id: string) => { const d = (await get(app, o, `/api/v1/me/listings/${id}`)).json(); return [d.soldQuantity, d.mustRestate]; };
      const detail = () => detailOf(good);
      const avail = (payload: object, who: Who = o) =>
        app.inject({ method: 'PATCH', url: `/api/v1/listings/${good}/availability`, headers: who.headers, payload });
      const RESTATE = { status: 409, code: 'conflict', reason: 'restate_quantity' };
      const row = async () => (await owner!.query('SELECT deal_status::text AS d, is_active, sold_quantity::float8 AS sold, quantity::float8 AS q FROM listings WHERE id = $1', [good])).rows[0];

      assert.deepEqual(await mine(), ['available', 0, true, false], 'nothing taken yet');
      assert.deepEqual(await detail(), [0, false]);
      await take(thread, t, 120);
      assert.deepEqual(await mine(), ['available', 120, true, false], 'a part taken: 120 sold, 380 left, still on sale');
      assert.deepEqual(await detail(), [120, false]);
      await take(sThread, s, 380);
      assert.deepEqual(await mine(), ['sold', 500, true, true], 'the rest taken: sold out by deals');
      assert.deepEqual(await detail(), [500, true], 'the detail says it too');
      // «متاح» and «محجوز» are refused, and nothing is written; so are both with a switch beside them.
      assert.deepEqual(refusal(await avail({ dealStatus: 'available' })), RESTATE);
      assert.deepEqual(refusal(await avail({ dealStatus: 'reserved' })), RESTATE);
      assert.deepEqual(refusal(await avail({ dealStatus: 'available', isActive: true })), RESTATE);
      assert.deepEqual(await row(), { d: 'sold', is_active: true, sold: 500, q: 380 });
      // a stranger is told nothing of it: 404, as for any good not theirs.
      assert.deepEqual(refusal(await avail({ dealStatus: 'available' }, s)), { status: 404, code: 'not_found' });
      // the switch alone, and «تم البيع» again, are free.
      assert.equal((await avail({ isActive: false })).statusCode, 200);
      assert.equal((await avail({ isActive: true })).statusCode, 200);
      assert.equal((await avail({ dealStatus: 'sold' })).statusCode, 200);
      // «تعديل» with what it has now: still waiting while the edit is reviewed.
      const edit = await app.inject({ method: 'PUT', url: `/api/v1/listings/${good}`, headers: o.headers, payload: {
        title: GOOD, categoryKey: 'cement', offerType: 'sale', quantity: 200, unitKey: 'كيس', price: 22, priceUnit: 'perUnit',
        photos: [{ keep: 'https://x/g.webp' }], soldQuantity: 500 } });
      assert.equal(edit.statusCode, 200, edit.body);
      assert.equal(edit.json().status, 'pending');
      assert.deepEqual(await mine(), ['sold', 500, true, true], 'pending: still waiting');
      assert.deepEqual(await detail(), [500, true]);
      assert.deepEqual(refusal(await avail({ dealStatus: 'available' })), RESTATE);
      // approved: back on sale, a new round (0553 resets what was sold).
      await inEtl("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [good]);
      assert.deepEqual(await mine(), ['sold', 500, true, false]);
      assert.deepEqual(await detail(), [500, false], 'approved: nothing waits');
      const back = await avail({ dealStatus: 'available' });
      assert.equal(back.statusCode, 200, back.body);
      assert.deepEqual(await row(), { d: 'available', is_active: true, sold: 0, q: 200 });
      assert.deepEqual(await mine(), ['available', 0, true, false]);
      assert.deepEqual(await detail(), [0, false]);

      // CONTROL, a hand sale: no deal sold it, its quantity is still the seller's word. Marked sold and back on sale freely.
      const hand = await listing(o, 'أسمنت بورتلاندي');
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس', price_unit = 'perUnit' WHERE id = $1", [hand]);
      const handAvail = (payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${hand}/availability`, headers: o.headers, payload });
      assert.equal((await handAvail({ dealStatus: 'sold' })).statusCode, 200);
      const handRow = ((await get(app, o, '/api/v1/me/listings')).json().items as Record<string, unknown>[]).find((x) => x.id === hand)!;
      assert.deepEqual([handRow.dealStatus, handRow.soldQuantity, handRow.takesInPart, handRow.mustRestate], ['sold', 0, true, false]);
      assert.deepEqual(await detailOf(hand), [0, false], 'a hand sale waits for nothing, in the detail too');
      assert.equal((await handAvail({ dealStatus: 'reserved' })).statusCode, 200);

      // CONTROL, a hand sale after a part take: the deal left stock (380), so no deal sold it out and the quantity is the seller's word.
      const part = await goodContacted(app, 'أسمنت مقاوم للرطوبة');
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس', price_unit = 'perUnit' WHERE id = $1", [part.good]);
      const sendPart = async (quantity: number) => {
        await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
        const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${part.good}/deal`, headers: o.headers, payload: { threadId: part.thread, quantity } });
        assert.equal(r.statusCode, 200, r.body);
        assert.equal((await answer(app, t, r.json().deal.id as string, true)).statusCode, 200);
      };
      const partAvail = (payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${part.good}/availability`, headers: o.headers, payload });
      const partRow = async () => ((await get(app, o, '/api/v1/me/listings')).json().items as Record<string, unknown>[]).find((x) => x.id === part.good)!;
      await sendPart(120);
      assert.equal((await partAvail({ dealStatus: 'sold' })).statusCode, 200);
      assert.deepEqual([(await partRow()).dealStatus, (await partRow()).mustRestate], ['sold', false]);
      assert.equal((await partAvail({ dealStatus: 'available' })).statusCode, 200);
      // CONTROL, a good put back on sale by another way than the seller's (here the loader): the deal that sold it out is no longer
      // what keeps it sold (0447 marks it reopened), so a hand sale after it waits for nothing.
      await sendPart(380);
      assert.deepEqual([(await partRow()).dealStatus, (await partRow()).mustRestate], ['sold', true], 'CONTROL: sold out by deals');
      // 380: the seller's «متاح» after the hand sale began a new round (0553 counts this round only), and this deal took the 380 left.
      assert.deepEqual(await detailOf(part.good), [380, true]);
      await inEtl("UPDATE listings SET deal_status = 'available' WHERE id = $1", [part.good]);
      assert.equal((await partAvail({ dealStatus: 'sold' })).statusCode, 200);
      assert.deepEqual([(await partRow()).dealStatus, (await partRow()).mustRestate], ['sold', false]);
      assert.equal((await partAvail({ dealStatus: 'available' })).statusCode, 200);

      // CONTROL, a good taken whole (no quantity, no unit): its deal closes it and nothing waits for a new quantity.
      const whole = await goodContacted(app, 'أسمنت أبيض');
      const p = (await proposeGood(app, o, whole.good, whole.thread)).json().deal.id as string;
      assert.equal((await answer(app, t, p, true)).statusCode, 200);
      const wholeRow = ((await get(app, o, '/api/v1/me/listings')).json().items as Record<string, unknown>[]).find((x) => x.id === whole.good)!;
      assert.deepEqual([wholeRow.dealStatus, wholeRow.takesInPart, wholeRow.mustRestate], ['sold', false, false]);
      assert.deepEqual((await detailOf(whole.good))[1], false, 'a good taken whole waits for nothing, in the detail too');
      assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/listings/${whole.good}/availability`, headers: o.headers,
        payload: { dealStatus: 'available' } })).statusCode, 200);
    } finally { await app.close(); }
  });

  test('goods PT1c-d: an edit made against a stock a deal has moved since is refused (taken_since) and writes nothing; without the amount it is not checked', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { good, thread } = await goodContacted(app);
      await inEtl("UPDATE listings SET quantity = 500, unit_key = 'كيس', price_unit = 'perUnit' WHERE id = $1", [good]);
      const read = (await get(app, o, `/api/v1/me/listings/${good}`)).json().soldQuantity as number;
      assert.equal(read, 0, 'the form opens on nothing sold');
      // a deal takes 120 while the form is open.
      const r = await app.inject({ method: 'POST', url: `/api/v1/goods/${good}/deal`, headers: o.headers, payload: { threadId: thread, quantity: 120 } });
      assert.equal(r.statusCode, 200, r.body);
      assert.equal((await answer(app, t, r.json().deal.id as string, true)).statusCode, 200);
      const body = (extra: object) => ({ title: 'أسمنت مقاوم محدّث', categoryKey: 'cement', offerType: 'sale', quantity: 600, unitKey: 'كيس', price: 22,
        priceUnit: 'perUnit', photos: [{ keep: 'https://x/g.webp' }], ...extra });
      const put = (payload: object, who: Who = o) => app.inject({ method: 'PUT', url: `/api/v1/listings/${good}`, headers: who.headers, payload });
      const state = async () => (await owner!.query('SELECT title, quantity::float8 AS q, sold_quantity::float8 AS sold, status::text AS status FROM listings WHERE id = $1', [good])).rows[0];
      const before = await state();
      assert.deepEqual(before, { title: GOOD, q: 380, sold: 120, status: 'approved' });
      assert.deepEqual(refusal(await put(body({ soldQuantity: read }))), { status: 409, code: 'conflict', reason: 'taken_since', field: 'quantity' });
      assert.deepEqual(await state(), before, 'nothing written');
      // a stranger is told nothing of it: 404, whatever amount it sends.
      assert.deepEqual(refusal(await put(body({ soldQuantity: 0 }), s)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await put(body({ soldQuantity: 120 }), s)), { status: 404, code: 'not_found' });
      // read again: the edit goes.
      const again = (await get(app, o, `/api/v1/me/listings/${good}`)).json().soldQuantity as number;
      assert.equal(again, 120);
      assert.equal((await put(body({ soldQuantity: again }))).statusCode, 200);
      assert.deepEqual(await state(), { title: 'أسمنت مقاوم محدّث', q: 600, sold: 120, status: 'pending' });
      // an app from before PT1c-d sends no amount, and is not checked.
      assert.equal((await put(body({ title: 'أسمنت مقاوم مرة ثالثة' }))).statusCode, 200);
      assert.equal((await state()).title, 'أسمنت مقاوم مرة ثالثة');
      // a negative amount is no amount; a create takes none.
      assert.equal((await put(body({ soldQuantity: -1 }))).statusCode, 400);
      const create = await app.inject({ method: 'POST', url: '/api/v1/listings', headers: o.headers, payload: { ...body({}), soldQuantity: 0 } });
      assert.equal(create.statusCode, 400, create.body);
    } finally { await app.close(); }
  });

  test('the strip: the open proposal comes first whatever its kind, and the offer mixes both kinds, newest contact first, in a conversation from before 0436; since then a property and a good each offer themselves alone, in their own threads', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const { thread, ads: [prop], goods: [good] } = await legacy(app, ['شقة أولى'], ['سلعة ثانية']);       // the property contacted first
      assert.deepEqual((await strip(app, o, thread)).json().candidates.map((x: { kind: string; title: string }) => [x.kind, x.title]),
        [['good', 'سلعة ثانية'], ['property', 'شقة أولى']]);
      const gp = (await proposeGood(app, o, good, thread)).json().deal.id as string;
      // a property deal proposed AFTER the good's, then withdrawn: the open good's proposal still comes first
      const pp = (await propose(app, o, prop, thread)).json().deal.id as string;
      await withdraw(app, o, pp);
      const s1 = (await strip(app, t, thread)).json();
      assert.deepEqual([s1.deal.id, s1.deal.kind, s1.deal.state], [gp, 'good', 'proposed']);
      assert.deepEqual((await strip(app, o, thread)).json().candidates.map((x: { kind: string }) => x.kind), ['property'], 'the good with an open proposal is not offered');
      const p2 = await contacted(app, 'شقة جديدة'); const g2 = await goodContacted(app, 'سلعة جديدة');
      assert.notEqual(p2.thread, g2.thread, 'CONTROL: a property and a good of one owner have two threads (0436)');
      const offered = async (th: string) => (await strip(app, o, th)).json().candidates.map((x: { kind: string; title: string }) => [x.kind, x.title]);
      assert.deepEqual(await offered(g2.thread), [['good', 'سلعة جديدة']]);
      assert.deepEqual(await offered(p2.thread), [['property', 'شقة جديدة']]);
    } finally { await app.close(); }
  });
});

describe('0570: a wanted property, through the routes (the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods»)', () => {
  test('offered to the person who contacted it, asked, met for good, never reopened or closed by hand, and its customer rates that person, through a block too', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const wish = await advert(o, 'مطلوب شقة قريبة', 'wanted');
      const r = await open(app, t, { propertyId: wish });
      assert.equal(r.statusCode, 200, r.body);
      const thread = r.json().id as string;
      // PW1: the chat's door records the person who answered the post (0570)
      assert.deepEqual((await contactsOf(wish)).map((x) => [x.kind, x.owner_id, x.other_id]), [['property', o.id, t.id]]);
      // PW3: the customer's strip offers the post, as a wish; the person who answered owns no post here
      type Cand = { kind: string; propertyId: string; wanted: boolean };
      assert.deepEqual((await strip(app, o, thread)).json().candidates.map((x: Cand) => [x.kind, x.propertyId, x.wanted]), [['property', wish, true]]);
      assert.deepEqual((await strip(app, t, thread)).json().candidates, []);
      // PW28: an OPEN wish closes only through the chat: «مغلق» by hand is refused; «محجوز», «متاح» and a pause are free
      const flags = (payload: object, who: Who = o) => app.inject({ method: 'PATCH', url: `/api/v1/properties/${wish}/flags`, headers: who.headers, payload });
      const row = async () => (await owner!.query('SELECT deal_status::text AS d, is_active AS a FROM properties WHERE id = $1', [wish])).rows[0];
      assert.deepEqual(refusal(await flags({ dealStatus: 'closed' })), { status: 409, code: 'conflict', reason: 'chat_only' });
      assert.deepEqual(await row(), { d: 'available', a: true }, 'nothing written');
      assert.equal((await flags({ isActive: false })).statusCode, 200, 'a pause sends no deal status, and is not refused');
      assert.equal((await flags({ isActive: true })).statusCode, 200);
      assert.equal((await flags({ dealStatus: 'reserved' })).statusCode, 200);
      assert.equal((await flags({ dealStatus: 'available' })).statusCode, 200);
      // PW4: asked; the deal and the person's banner say it is a wish
      const p = await propose(app, o, wish, thread);
      assert.equal(p.statusCode, 200, p.body);
      const id = p.json().deal.id as string;
      assert.deepEqual([p.json().deal.propertyWanted, p.json().deal.mine], [true, 'owner']);
      const tasks = async (who: Who, list: 'toAnswer' | 'toRate') =>
        (await get(app, who, '/api/v1/me/deal-tasks')).json()[list].map((x: { dealId: string; propertyWanted: boolean }) => [x.dealId, x.propertyWanted]);
      assert.deepEqual(await tasks(t, 'toAnswer'), [[id, true]], 'the person is asked «هل لبّيت هذا الطلب؟»');
      assert.deepEqual(await tasks(o, 'toAnswer'), []);
      // PW5: the yes: met for good. The CUSTOMER is asked to rate, the person who met it is not
      const a = await answer(app, t, id, true);
      assert.equal(a.statusCode, 200, a.body);
      assert.deepEqual([a.json().deal.propertyWanted, a.json().deal.state, a.json().deal.mine, a.json().deal.canRate], [true, 'confirmed', 'taker', false]);
      assert.deepEqual([await tasks(o, 'toRate'), await tasks(t, 'toRate')], [[[id, true]], []]);
      const read = async (who: Who) => { const b = (await strip(app, who, thread)).json(); return [b.deal.id, b.deal.propertyWanted, b.deal.canRate, b.candidates]; };
      assert.deepEqual([await read(o), await read(t)], [[id, true, true, []], [id, true, false, []]], 'nothing more to offer: the post is met');
      // PW25, PW27: it never reopens, by «متاح» or «محجوز»; «مغلق» is a no-op; a pause stays free
      assert.deepEqual(refusal(await flags({ dealStatus: 'available' })), { status: 409, code: 'conflict', reason: 'wish_met' });
      assert.deepEqual(refusal(await flags({ dealStatus: 'reserved' })), { status: 409, code: 'conflict', reason: 'wish_met' });
      assert.equal((await flags({ dealStatus: 'closed' })).statusCode, 200, 'the state it is in: a no-op, not chat_only');
      assert.equal((await flags({ isActive: false })).statusCode, 200, 'a met post may still be paused');
      assert.deepEqual(await row(), { d: 'closed', a: false });
      assert.deepEqual(refusal(await flags({ dealStatus: 'available' }, s)), { status: 404, code: 'not_found' }, 'a stranger is told nothing of it');
      // PW15: the rating, through a block by the person who met it: the customer reads the deal and rates; that person reads nothing
      // and may not rate
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.id, o.id]);
      try {
        const mine = await strip(app, o, thread);
        assert.equal(mine.statusCode, 200, 'the customer reads the confirmed deal although the person who met it blocked them');
        const body = mine.json();
        assert.deepEqual([body.deal.id, body.deal.propertyWanted, body.deal.state, body.deal.canRate, body.candidates], [id, true, 'confirmed', true, []]);
        assert.deepEqual(refusal(await strip(app, t, thread)), { status: 404, code: 'not_found' }, 'the rated reads nothing through the block');
        assert.deepEqual(refusal(await rateDealHttp(app, t, id, { rate: 2 })), { status: 404, code: 'not_found' }, 'the person who met it never rates');
        assert.equal((await rateDealHttp(app, o, id, { rate: 4 })).statusCode, 200, 'the customer rates through the block');
        assert.equal(((await strip(app, o, thread)).json().deal as { review: { rate: number } }).review.rate, 4);
        assert.deepEqual(await tasks(o, 'toRate'), [], 'rated: asked no more');
      } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [t.id, o.id]); }
      // CONTROL: the rating names the person who met it as its subject and the customer as its rater
      assert.deepEqual((await owner!.query('SELECT subject_id, rater_id FROM property_reviews WHERE deal_id = $1', [id])).rows, [{ subject_id: t.id, rater_id: o.id }]);
      // «عقاراتي» (0424): the met post names the person who met it, and shows NO rating: its one rating is the customer's own, which
      // the app's «قيّمك …» line would put its own writer's name under (myProperties reads only a rating the owner is the subject of)
      const listed = (await get(app, o, '/api/v1/me/properties')).json().items as Array<{ id: string; taker: { threadId: string } | null; rating: unknown }>;
      const met = listed.find((x) => x.id === wish)!;
      assert.deepEqual([met.taker?.threadId, met.rating], [thread, null]);
    } finally { await app.close(); }
  });

  test('a sale\'s deal says it is not a wish: propertyWanted false on the deal, the candidate and the banner', async (c) => {
    if (needDb(c)) return; const app = serve();
    try {
      const ad = await advert(o, 'شقة للبيع');
      const thread = (await open(app, t, { propertyId: ad })).json().id as string;
      assert.deepEqual((await strip(app, o, thread)).json().candidates, [{ kind: 'property', propertyId: ad, title: 'شقة للبيع', wanted: false }]);
      const p = await propose(app, o, ad, thread);
      assert.equal(p.json().deal.propertyWanted, false);
      const asked = (await get(app, t, '/api/v1/me/deal-tasks')).json().toAnswer;
      assert.deepEqual(asked.map((x: { propertyWanted: boolean }) => x.propertyWanted), [false]);
      const close = await app.inject({ method: 'PATCH', url: `/api/v1/properties/${ad}/flags`, headers: o.headers, payload: { dealStatus: 'closed' } });
      assert.equal(close.statusCode, 200, `a sale is still closed by hand: ${close.body}`);
    } finally { await app.close(); }
  });
});
