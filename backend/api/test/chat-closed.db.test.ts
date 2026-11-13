// منصة مقاولون — 0448 over HTTP: a read-only chat takes no message (the owner, 13 Nov 2026, first-hand: «1-no more messgaes when
// a lsiting is closed», «the two people whoe agreed can still contonue the chat even when closed»). What the doors DO is proved in
// backend/db/test/0448_a_closed_chat_takes_no_message.test.mjs; this file proves J5 on the wire, with every step the way the app
// takes it: the chats opened by advert (J2), the owner's question and the taker's «نعم» through the deal routes (which close the
// advert, and 0447 marks its chats at that COMMIT), then J5.
//
//   C1  J5 in a read-only chat is 409 `conflict` with reason `advert_closed`, for words, a picture and a picture with words,
//       from the contact and from the advert's owner; nothing is stored. The pair who agreed send (200), both ways, words and a
//       picture.
//   C2  a people chat between the same two, their general chat and a sponsored ad's, is never refused (200).
//   C3  reading a closed chat still answers: J1 lists it, J3 and J4 are 200, J6 is 204.
//   C4  the order on the wire: a stranger is 404, a blocked pair is 403 `blocked`, both in a read-only chat.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them (app.role etl): a legacy tag tells them apart, never a phone.
const TAG = 'q448-chat-closed-';
// X publishes; Y contacts the property and is left read-only; Z contacts it and agrees; S is a stranger; B contacts it and blocks X.
const KEYS = ['X', 'Y', 'Z', 'S', 'B'] as const;
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who = {} as Record<(typeof KEYS)[number], Who>;
/** The threads: Y's, Z's and B's about X's property; Y's general thread with X; Y's thread about X's sponsored ad. */
const T: Record<string, string> = {};
let property = '', ad = '';

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','etl',true)");
    const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const ours = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function clean(): Promise<void> {
  await owner!.query(`DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%') OR key = '127.0.0.1'`);
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM outbox WHERE aggregate = 'message' AND payload->>'sender' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${ours})`,
    `DELETE FROM property_deals WHERE owner_id IN (${ours}) OR taker_id IN (${ours})`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${ours}) OR other_id IN (${ours})`,
    `DELETE FROM blocks WHERE blocker_id IN (${ours}) OR blocked_id IN (${ours})`,
    `DELETE FROM conversations WHERE party_low IN (${ours}) OR party_high IN (${ours})`,
    `DELETE FROM uploads WHERE account_id IN (${ours})`,
    `DELETE FROM properties WHERE owner_id IN (${ours})`,
    `DELETE FROM sponsored_ads WHERE publisher_id IN (${ours})`,
    `DELETE FROM sessions WHERE account_id IN (${ours})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Res = { statusCode: number; body: string; json(): any };
const refusal = (res: Res) => ({ status: res.statusCode, ...res.json().error });
const send = (app: Server, w: Who, id: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/chats/${id}/messages`, headers: w.headers, payload });
const opened = async (app: Server, w: Who, body: object): Promise<string> => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: w.headers, payload: body });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().id as string;
};
/** A finished chat picture of `w`'s, as U1/U2 leave one (0364's fixture). */
const upload = async (w: Who): Promise<string> => (await owner!.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1::uuid, 'chat_image', 'chat/' || $1::text || '/' || gen_random_uuid() || '.webp', 'image/webp', 64, now()) RETURNING id`,
  [w.id])).rows[0].id as string;
const stored = async (thread: string): Promise<number> => (await owner!.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [thread])).rows[0].n;
const closedAs = async (thread: string): Promise<string | null> => (await owner!.query('SELECT closed_as FROM conversations WHERE id = $1', [thread])).rows[0].closed_as;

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
      const sid = (await owner.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
    }
    // X's live property, the way chat-by-advert.db.test.ts writes one: the photo floor, a licence, approved.
    await owner.query('BEGIN');
    try {
      property = (await owner.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                                 ad_license_number, ad_license_expiry, contact_phone, expires_at)
         VALUES ($1, $2, 'شقة الإغلاق', 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb,
                 '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400), NULL, now() + interval '60 days') RETURNING id`,
        [who.X.id, `chat-closed-${process.pid}`])).rows[0].id as string;
      await owner.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [property]);
      await owner.query('COMMIT');
    } catch (e) { await owner.query('ROLLBACK'); throw e; }
    await owner.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [property]);
    // X's sponsored ad, as the strip shows one (chat-by-sponsored-ad.db.test.ts's fixture).
    ad = (await inEtl(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority,
                                  status, reviewed_at, is_active, owner_visible, expires_at)
       VALUES ($1, $2, 'مؤسسة الناشر', 'تفاصيل', 'offering', 3, '1000 ريال', 100, 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
      [who.X.id, `chat-closed-ad-${process.pid}`])).rows[0].id as string;

    // The way the app takes every step: J2 by advert, the owner's question, the taker's «نعم».
    const app = serve();
    try {
      T.y = await opened(app, who.Y, { propertyId: property });
      T.z = await opened(app, who.Z, { propertyId: property });
      T.b = await opened(app, who.B, { propertyId: property });
      T.general = await opened(app, who.Y, { otherUserId: who.X.id });
      T.sponsored = await opened(app, who.Y, { sponsoredAdId: ad });
      // The control, while it is open: J5 lands for the contact who will be read-only.
      assert.equal((await send(app, who.Y, T.y, { text: 'هل ما زال متاحاً؟' })).statusCode, 200);
      const p = await app.inject({ method: 'POST', url: `/api/v1/properties/${property}/deal`, headers: who.X.headers, payload: { threadId: T.z } });
      assert.equal(p.statusCode, 200, p.body);
      const a = await app.inject({ method: 'POST', url: `/api/v1/deals/${p.json().deal.id}/answer`, headers: who.Z.headers, payload: { accept: true } });
      assert.deepEqual([a.statusCode, a.json().deal?.state], [200, 'confirmed'], a.body);
      // B blocks X, through M2 as B (blocks refuses a block written by anyone else).
      const b = await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.X.id}`, headers: who.B.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
    } finally { await app.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

describe('J5 in a closed chat (0448)', () => {
  test('CONTROL: the taker\'s «نعم» closed the property, and 0447 marked its chats: Z\'s agreed, Y\'s and B\'s read-only, the people chats none', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual([await closedAs(T.y), await closedAs(T.z), await closedAs(T.b), await closedAs(T.general), await closedAs(T.sponsored)],
      ['readOnly', 'agreed', 'readOnly', null, null]);
  });

  test('C1 a read-only chat is 409 conflict advert_closed for words, a picture and a picture with words, from the contact and the owner; nothing is stored; the pair who agreed send, both ways', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [w, name] of [[who.Y, 'the contact'], [who.X, 'the advert\'s owner']] as const) {
        const was = await stored(T.y);
        const up = await upload(w);
        assert.deepEqual(refusal(await send(app, w, T.y, { text: 'هل ما زال متاحاً؟' })), { status: 409, code: 'conflict', reason: 'advert_closed' }, `words, ${name}`);
        assert.deepEqual(refusal(await send(app, w, T.y, { uploadId: up })), { status: 409, code: 'conflict', reason: 'advert_closed' }, `a picture, ${name}`);
        assert.deepEqual(refusal(await send(app, w, T.y, { text: 'وهذه', uploadId: up })), { status: 409, code: 'conflict', reason: 'advert_closed' }, `a picture with words, ${name}`);
        assert.equal(await stored(T.y), was, `nothing stored, ${name}`);
      }
      for (const [w, name] of [[who.Z, 'the taker'], [who.X, 'the owner']] as const) {
        const words = await send(app, w, T.z, { text: 'بعد الإغلاق' });
        assert.equal(words.statusCode, 200, `the pair who agreed, ${name}: ${words.body}`);
        const pic = await send(app, w, T.z, { text: 'صورة', uploadId: await upload(w) });
        assert.equal(pic.statusCode, 200, `the pair who agreed, a picture, ${name}: ${pic.body}`);
      }
    } finally { await app.close(); }
  });

  test('C2 a people chat between the same two, their general chat and a sponsored ad\'s, is never refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [thread, name] of [[T.general, 'general'], [T.sponsored, 'sponsoredAd']] as const) {
        for (const w of [who.Y, who.X]) {
          const r = await send(app, w, thread, { text: 'مرحبا' });
          assert.equal(r.statusCode, 200, `${name}: ${r.body}`);
          assert.equal((await send(app, w, thread, { uploadId: await upload(w) })).statusCode, 200, `${name}: a picture`);
        }
      }
    } finally { await app.close(); }
  });

  test('C3 reading a closed chat still answers: J1 lists it, J3 and J4 are 200, J6 is 204', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const w of [who.Y, who.X]) {
        const list = await app.inject({ method: 'GET', url: '/api/v1/chats?limit=50', headers: w.headers });
        assert.equal(list.statusCode, 200, list.body);
        assert.ok((list.json().items as Array<{ id: string }>).some((x) => x.id === T.y), 'J1 lists it');
        const j3 = await app.inject({ method: 'GET', url: `/api/v1/chats/${T.y}`, headers: w.headers });
        assert.equal(j3.statusCode, 200, j3.body);
        assert.ok((j3.json().messages as Array<{ text: string }>).some((m) => m.text === 'هل ما زال متاحاً؟'), 'J3 carries what was said before the close');
        assert.equal((await app.inject({ method: 'GET', url: `/api/v1/chats/${T.y}/messages`, headers: w.headers })).statusCode, 200, 'J4');
        assert.equal((await app.inject({ method: 'POST', url: `/api/v1/chats/${T.y}/read`, headers: w.headers, payload: {} })).statusCode, 204, 'J6');
      }
    } finally { await app.close(); }
  });

  test('C4 the order on the wire: a stranger is 404 and a blocked pair is 403 blocked, both in a read-only chat', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.equal(await closedAs(T.b), 'readOnly', 'CONTROL: B\'s chat is read-only, so it is the order that answers');
      assert.deepEqual(refusal(await send(app, who.S, T.y, { text: 'مرحبا' })), { status: 404, code: 'not_found' }, 'a stranger');
      for (const w of [who.B, who.X]) {
        assert.deepEqual(refusal(await send(app, w, T.b, { text: 'مرحبا' })), { status: 403, code: 'blocked' }, 'words, blocked');
        assert.deepEqual(refusal(await send(app, w, T.b, { uploadId: await upload(w) })), { status: 403, code: 'blocked' }, 'a picture, blocked');
      }
    } finally { await app.close(); }
  });
});
