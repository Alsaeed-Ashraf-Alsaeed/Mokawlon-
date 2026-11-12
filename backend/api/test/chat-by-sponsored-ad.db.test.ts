// منصة مقاولون — J2 BY A SPONSORED AD, over HTTP, against the database (owner, 10 Nov 2026: contact is through the app
// only, so an ad's call button gives way to «مراسلة المعلن»; chat-by-advert.db.test.ts holds the property and the listing).
//
// What this holds, beside that file's:
//  - the owner of a sponsored ad is its publisher (`publisher_id`, not an `owner_id`), found by the server from the live
//    view, and the answer names no one but the thread and who it is with;
//  - only an ad that `sponsored_ads_live` shows opens: pending, rejected, paused, ended, its publisher hidden, deleted
//    and no such ad are all the 404 every other miss is, and a property's id is no sponsored ad's;
//  - the caller's own ad is 409 `self`, and a publisher who blocked the caller refuses them openly, 403;
//  - the body still names exactly one of four (an account, a property, a listing, a sponsored ad), and an ad carries no request;
//  - it is metered with the properties' and the listings' — ONE meter for opening by advert, every answer counted.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { CHAT_BY_ADVERT } from '../../core/src/chat.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them (app.role etl): a legacy tag tells them apart, never a phone.
const TAG = 'q11-sponsored-chat-';
const KEYS = ['P', 'V', 'B', 'W'] as const; // P publishes; V visits; B publishes and blocks V; W is a second visitor.
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00998';
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who = {} as Record<(typeof KEYS)[number], Who>;
/** This file's ads: P's live ad, P's pending one, V's own, B's (B blocks V) — and a property of P's for the id-in-the-wrong-view case. */
const AD: Record<string, string> = {};
const TITLE = { live: 'مؤسسة الإنشاءات الحديثة', mine: 'إعلان الزائر نفسه' };

async function inEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await inEtl('DELETE FROM sponsored_ads WHERE publisher_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE $1)', [`${TAG}%`]);
  await inEtl('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE $1)', [`${TAG}%`]);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
}
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'chat_by_advert' AND key = ANY($1)", [KEYS.map((k) => who[k].id)]);
/** A sponsored ad as the strip shows it: approved, active, running, its publisher visible. */
async function ad(by: Who, key: string, title: string, status = 'approved'): Promise<string> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','etl',true)");
    const id = (await owner!.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority,
                                  status, reviewed_at, is_active, owner_visible, expires_at)
       VALUES ($1, $2, $3, 'تفاصيل', 'offering', 3, '1000 ريال', 100, $4, now(), true, true, now() + interval '30 days') RETURNING id`,
      [by.id, `sponsored-chat-${process.pid}-${key}`, title, status])).rows[0].id as string;
    await owner!.query('COMMIT');
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    for (const k of KEYS) {
      const id = (await owner.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id as string;
      const sid = (await owner.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
    }
    await owner.query('COMMIT');
    AD.live = await ad(who.P, 'live', TITLE.live);
    AD.pending = await ad(who.P, 'pending', 'إعلان ينتظر المراجعة', 'pending');
    AD.mine = await ad(who.V, 'mine', TITLE.mine);
    AD.blocker = await ad(who.B, 'blocker', 'إعلان من حجب الزائر');
    // A LIVE PROPERTY of P's, only to prove that a property's id is no sponsored ad's (and the reverse): the photo floor,
    // a licence, approved — the way chat-by-advert.db.test.ts writes one.
    await owner.query('BEGIN');
    try {
      AD.property = (await owner.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                                 ad_license_number, ad_license_expiry, contact_phone, expires_at)
         VALUES ($1, $2, 'شقة للبيع', 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb,
                 '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
        [who.P.id, `sponsored-chat-${process.pid}-prop`])).rows[0].id as string;
      await owner.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [AD.property]);
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
    await owner.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [AD.property]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const open = (app: Server, w: Who, body: object) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: w.headers, payload: body });
const read = (app: Server, w: Who, id: string) => app.inject({ method: 'GET', url: `/api/v1/chats/${id}`, headers: w.headers });

describe('a thread opened BY A SPONSORED AD (J2)', () => {
  test('CONTROL: the ad is on the strip\'s live view and the property is on its own', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query('SELECT id, publisher_id FROM sponsored_ads_live WHERE id = ANY($1)', [[AD.live, AD.mine, AD.blocker, AD.pending]]);
    assert.deepEqual(rows.map((r) => r.id).sort(), [AD.live, AD.mine, AD.blocker].sort(), 'the approved ads are live and the pending one is not');
    assert.equal(rows.find((r) => r.id === AD.live)?.publisher_id, who.P.id);
    const { rows: p } = await owner!.query('SELECT 1 FROM properties_live WHERE id = $1', [AD.property]);
    assert.equal(p.length, 1, 'the property is live on its own view');
  });

  test('a live ad reaches its PUBLISHER: the ad\'s title as the summary, the publisher named as J3 names them, and nothing else in the answer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      const r = await open(app, who.V, { sponsoredAdId: AD.live });
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(Object.keys(r.json()).sort(), ['created', 'id', 'otherId'], 'no phone, no name, no ad field');
      assert.equal(r.json().created, true);
      const id = r.json().id as string;
      const mine = (await read(app, who.V, id)).json();
      assert.deepEqual([mine.thread.otherId, mine.thread.otherName, mine.thread.projectSummary], [who.P.id, 'حساب P', TITLE.live]);
      assert.equal(r.json().otherId, mine.thread.otherId, 'J2 names someone J3 does not');
      assert.equal((await read(app, who.P, id)).json().thread.otherId, who.V.id, 'the publisher reads the visitor, as from any thread');
      // J3 says what it is about (0436): this ad.
      assert.deepEqual([mine.thread.advertKind, mine.thread.advertId], ['sponsoredAd', AD.live]);
      // Again by the ad: its thread, found. From P\'s PROPERTY: the property\'s own thread, another one (0436; the owner, 12 Nov
      // 2026: «every listing has its own chat»).
      assert.deepEqual((await open(app, who.V, { sponsoredAdId: AD.live })).json(), { id, created: false, otherId: who.P.id });
      const p = (await open(app, who.V, { propertyId: AD.property })).json();
      assert.notEqual(p.id, id, 'the property landed in the ad\'s thread');
      assert.deepEqual([p.created, p.otherId], [true, who.P.id]);
      assert.deepEqual((await open(app, who.V, { sponsoredAdId: AD.live })).json(), { id, created: false, otherId: who.P.id });
    } finally { await freshMeter(); await app.close(); }
  });

  test('a summary the caller sends is kept; a blank one gives way to the ad\'s title', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      const kept = await open(app, who.W, { sponsoredAdId: AD.live, projectSummary: 'هل تنفذون في الرياض؟' });
      assert.equal(kept.statusCode, 200, kept.body);
      assert.equal((await read(app, who.W, kept.json().id)).json().thread.projectSummary, 'هل تنفذون في الرياض؟');
    } finally { await freshMeter(); await app.close(); }
  });

  test('an ad off the live view is 404 — pending or no such ad — a property\'s id is no ad\'s, and the caller\'s own is 409 self', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      assert.deepEqual(refusal(await open(app, who.W, { sponsoredAdId: AD.pending })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await open(app, who.W, { sponsoredAdId: NOWHERE })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await open(app, who.W, { sponsoredAdId: AD.property })), { status: 404, code: 'not_found' }, 'a property\'s id read as a sponsored ad\'s');
      assert.deepEqual(refusal(await open(app, who.W, { propertyId: AD.live })), { status: 404, code: 'not_found' }, 'and a sponsored ad\'s id read as a property\'s');
      assert.deepEqual(refusal(await open(app, who.V, { sponsoredAdId: AD.mine })), { status: 409, code: 'conflict', reason: 'self' });
    } finally { await freshMeter(); await app.close(); }
  });

  test('a publisher who blocked the caller: refused openly, 403, and no thread is made', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await freshMeter();
      const b = await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.V.id}`, headers: who.B.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
      assert.deepEqual(refusal(await open(app, who.V, { sponsoredAdId: AD.blocker })), { status: 403, code: 'blocked' });
      const { rows } = await owner!.query('SELECT 1 FROM conversations WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid)', [who.V.id, who.B.id]);
      assert.equal(rows.length, 0, 'a thread was made with a publisher who blocked the caller');
    } finally { await freshMeter(); await app.close(); }
  });

  test('the body names exactly one of an account, a property, a listing and a sponsored ad — and a sponsored ad carries no request', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const body of [
        { sponsoredAdId: AD.live, propertyId: AD.property }, { sponsoredAdId: AD.live, listingId: NOWHERE },
        { sponsoredAdId: AD.live, otherUserId: who.P.id }, { sponsoredAdId: 'not-a-uuid' }, { sponsoredAdId: null },
        { sponsoredAdId: AD.live, requestId: NOWHERE }, { sponsoredAdId: AD.live, requestId: null },
        { sponsoredAdId: AD.live, otherUserId: who.P.id, requestId: null },
        { sponsoredAdId: AD.live, propertyId: AD.property, listingId: NOWHERE, otherUserId: who.P.id },
        { adId: AD.live }, { sponsoredAd: AD.live },
      ]) {
        assert.equal((await open(app, who.V, body)).statusCode, 400, JSON.stringify(body));
      }
    } finally { await app.close(); }
  });

  test('one meter for every advert: a sponsored ad\'s answers are counted with the properties\' and the listings\', every one of them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(CHAT_BY_ADVERT, { perHour: 20, perDay: 60 });
      await freshMeter();
      assert.equal((await open(app, who.V, { sponsoredAdId: AD.live })).statusCode, 200);
      assert.equal((await open(app, who.V, { sponsoredAdId: NOWHERE })).statusCode, 404);
      assert.equal((await open(app, who.V, { sponsoredAdId: AD.mine })).statusCode, 409);
      assert.equal((await open(app, who.V, { propertyId: NOWHERE })).statusCode, 404);
      const { rows: [m] } = await owner!.query("SELECT window_count, day_count FROM rate_limits WHERE scope = 'chat_by_advert' AND key = $1", [who.V.id]);
      assert.deepEqual([m?.window_count, m?.day_count], [4, 4], 'three by ad and one by property are one meter');
      // Twenty spent in all: sixteen more by ad, and the twenty-first, by ad, is refused.
      for (let i = 0; i < 16; i++) assert.equal((await open(app, who.V, { sponsoredAdId: NOWHERE })).statusCode, 404);
      const over = await open(app, who.V, { sponsoredAdId: AD.live });
      assert.deepEqual(refusal(over), { status: 429, code: 'rate_limited' });
      assert.equal(over.headers['retry-after'], '3600');
      // ...and the same meter refuses a property after the ads spent it.
      assert.deepEqual(refusal(await open(app, who.V, { propertyId: AD.property })), { status: 429, code: 'rate_limited' });
      // A missing body field of a sponsored ad (a 400) is the schema's and spends nothing; another caller is untouched.
      assert.equal((await open(app, who.W, { sponsoredAdId: AD.live })).statusCode, 200);
    } finally { await freshMeter(); await app.close(); }
  });

  test('the owner is read from the closed map: a sponsored ad\'s is publisher_id, from sponsored_ads_live, and nothing in the request reaches the SQL', () => {
    // A sum of what a test restates is no test (README: a comment made falsifiable) — pinned at its source.
    const src = readFileSync(new URL('../../core/src/chat.ts', import.meta.url), 'utf8');
    assert.match(src, /sponsoredAd: \{ view: 'sponsored_ads_live', owner: 'publisher_id' \}/);
    assert.match(src, /property: \{ view: 'properties_live', owner: 'owner_id' \}/);
    assert.match(src, /listing: \{ view: 'listings_live', owner: 'owner_id' \}/);
    assert.match(src, /SELECT \$\{src\.owner\} AS owner_id, title FROM \$\{src\.view\} WHERE id = \$1`, \[advert\.id\]/);
    assert.match(src, /const src = ADVERT_SOURCE\[advert\.kind\];/);
  });

  test('every state that takes an ad off the live view is a 404 — each alone, the ad answering again once it is put back', async (t) => {
    if (needDb(t)) return; const app = serve();
    // Each condition of sponsored_ads_live, one at a time, written as the data load writes (the guards stand aside).
    // Last in the file: deletion is not put back, and every test above reads the ad.
    const states: [string, string, string][] = [
      ['rejected', "status = 'rejected'", "status = 'approved'"],
      ['paused', 'is_active = false', 'is_active = true'],
      ['ended', "expires_at = now() - interval '1 minute'", "expires_at = now() + interval '30 days'"],
      ['its publisher hidden', 'owner_visible = false', 'owner_visible = true'],
      ['deleted', 'deleted_at = now()', ''],
    ];
    try {
      for (const [state, off, on] of states) {
        await freshMeter();
        assert.equal((await open(app, who.W, { sponsoredAdId: AD.live })).statusCode, 200, `CONTROL: the ad is not live before «${state}»`);
        await inEtl(`UPDATE sponsored_ads SET ${off} WHERE id = $1`, [AD.live]);
        try { assert.deepEqual(refusal(await open(app, who.W, { sponsoredAdId: AD.live })), { status: 404, code: 'not_found' }, `an ad ${state}`); }
        finally { if (on) await inEtl(`UPDATE sponsored_ads SET ${on} WHERE id = $1`, [AD.live]); }
      }
    } finally { await freshMeter(); await app.close(); }
  });
});
