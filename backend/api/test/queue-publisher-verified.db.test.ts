// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ITEM 50, REVIEW A-50-2: the moderators' queues carry the publisher's PLATFORM badge, so the page a moderator opens from a
// row for an advert (G13) or a good (H10) still waiting can draw the seal every other viewer sees (the owner, 21 Nov 2026: every
// viewer sees every badge, the review queue too). The profile door that gives the badge to every other viewer answers LIVE adverts
// only, so a pending row had no other way to say it.
//
// What this holds, over HTTP as the elevated moderator, each by a fixture whose answer differs if the line under test is gone:
//  - `publisherVerified` is true for a publisher whose status is `verified` and false for one who is unverified, PENDING or
//    REJECTED (the wrong picks: «has asked», «has been decided»), strictly a boolean, on both queues and on every tab of both;
//  - it follows the ACCOUNT, not a copy made when the advert was posted: verified later it says so at once, revoked it stops;
//  - the keys of a row are a LITERAL set written out here, never read from the select or the schema under test;
//  - WHO GETS IT: only an elevated moderator. A guest is 401, a signed-in publisher who is no moderator is 403 with no such key in
//    the refusal, and the publisher's own lists and details, and the public detail of a live advert and good, carry no such key.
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
// Declared in backend/etl/fixtures/known-numbers.txt.
const MOD = '+966552400001', VERIFIED = '+966552400002', PLAIN = '+966552400003', PENDING = '+966552400004', REJECTED = '+966552400005';
const PHONES = [MOD, VERIFIED, PLAIN, PENDING, REJECTED];
const TAG = 'pwa4-queue-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let mod: Who, pub: Who;
/** account id by phone */
const ids = new Map<string, string>();
/** Each publisher's rows, by the title's tag: `<tag>-p-<who>` for the property, `<tag>-l-<who>` for the good. */
const WHO: Array<[string, string]> = [[VERIFIED, 'verified'], [PLAIN, 'plain'], [PENDING, 'pending'], [REJECTED, 'rejected']];
/** What each publisher's row must say. Written by hand: never derived from the status the fixture sets. */
const WANTED: Record<string, boolean> = { verified: true, plain: false, pending: false, rejected: false };
let approvedProperty = '', approvedListing = '';

async function etl(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await etl(async () => {
    await owner!.query('DELETE FROM moderator_elevations WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM properties WHERE slug LIKE $1', [`${TAG}%`]);
    await owner!.query('DELETE FROM listings WHERE slug LIKE $1', [`${TAG}%`]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  });
}
async function signIn(phone: string): Promise<Who> {
  const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
  try {
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
    const signed = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
    return { id: ids.get(phone)!, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
  } finally { await app.close(); }
}
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
/** The queue's rows as the moderator reads them. */
async function rows(url: string): Promise<Array<Record<string, unknown>>> {
  const app = serve();
  try {
    const res = await app.inject({ method: 'GET', url, headers: mod.headers });
    assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
    return res.json().items as Array<Record<string, unknown>>;
  } finally { await app.close(); }
}
const byTitle = (all: Array<Record<string, unknown>>, title: string): Record<string, unknown> => {
  const row = all.find((r) => r.title === title);
  assert.ok(row, `the row «${title}» is not in the answer`);
  return row;
};
const set = (phone: string, status: string) => owner!.query(
  "UPDATE accounts SET verification_status = $2::verification_status, verified_at = CASE WHEN $2 = 'verified' THEN now() END WHERE phone = $1", [phone, status]);

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    for (const [phone, name] of [[MOD, 'مشرف'], [VERIFIED, 'ناشر موثّق'], [PLAIN, 'ناشر عادي'], [PENDING, 'ناشر طلبه قيد المراجعة'], [REJECTED, 'ناشر رُفض طلبه']]) {
      ids.set(phone, (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string);
    }
    await set(VERIFIED, 'verified'); await set(PENDING, 'pending'); await set(REJECTED, 'rejected');
    // One WANTED advert of each kind per publisher (the one kind the photo floor lets have none), waiting for review.
    await etl(async () => {
      for (const [phone, who] of WHO) {
        await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status)
          VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'pending')`, [ids.get(phone), `${TAG}p-${who}`, `${TAG}p-${who}`]);
        await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status)
          VALUES ($1, $2, $3, 'cement', 'wantedBuy', 'wanted', 'pending')`, [ids.get(phone), `${TAG}l-${who}`, `${TAG}l-${who}`]);
      }
      // And one of each, APPROVED and live, for the verified publisher: the «المنشورة» tab, and the public detail.
      approvedProperty = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, reviewed_at, expires_at)
        VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'approved', now(), now() + interval '60 days') RETURNING id`,
        [ids.get(VERIFIED), `${TAG}p-live`, `${TAG}p-live`])).rows[0].id as string;
      approvedListing = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, expires_at)
        VALUES ($1, $2, $3, 'cement', 'wantedBuy', 'wanted', 'approved', now(), now() + interval '60 days') RETURNING id`,
        [ids.get(VERIFIED), `${TAG}l-live`, `${TAG}l-live`])).rows[0].id as string;
    });
    mod = await signIn(MOD);
    pub = await signIn(VERIFIED);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod.id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [mod.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod.id, session]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

describe('the moderators\' queues carry the publisher\'s platform badge (item 50, A-50-2)', () => {
  test('THE PROPERTY QUEUE (G13): true for a verified publisher, false for unverified, pending and rejected, strictly a boolean', async (t) => {
    if (needDb(t)) return;
    const all = await rows('/api/v1/admin/properties');
    for (const [, who] of WHO) {
      const row = byTitle(all, `${TAG}p-${who}`);
      assert.strictEqual(row.publisherVerified, WANTED[who], `${who}: ${String(row.publisherVerified)}`);
    }
    // THE ORDER IS NOT THE ANSWER: the flag is per row (a join on a wrong key would hand every row one publisher's answer).
    assert.deepEqual(all.filter((r) => String(r.title).startsWith(TAG)).map((r) => r.publisherVerified).sort(), [false, false, false, true]);
  });

  test('THE GOODS QUEUE (H10): the same, and the seller\'s «نفاذ» flag is still its own', async (t) => {
    if (needDb(t)) return;
    const all = await rows('/api/v1/admin/listings');
    for (const [, who] of WHO) {
      const row = byTitle(all, `${TAG}l-${who}`);
      assert.strictEqual(row.publisherVerified, WANTED[who], `${who}: ${String(row.publisherVerified)}`);
      assert.strictEqual(row.sellerNafathVerified, false, `${who}: the platform badge is not «نفاذ»`);
    }
    assert.deepEqual(all.filter((r) => String(r.title).startsWith(TAG)).map((r) => r.publisherVerified).sort(), [false, false, false, true]);
  });

  test('EVERY TAB reads the same: «الكل» and «المنشورة» of both queues carry the flag', async (t) => {
    if (needDb(t)) return;
    for (const [url, title] of [
      ['/api/v1/admin/properties?status=all&limit=50', `${TAG}p-live`], ['/api/v1/admin/properties?status=published&limit=50', `${TAG}p-live`],
      ['/api/v1/admin/listings?status=all&limit=50', `${TAG}l-live`], ['/api/v1/admin/listings?status=published&limit=50', `${TAG}l-live`],
    ]) {
      assert.strictEqual(byTitle(await rows(url), title).publisherVerified, true, `${url}: the approved row of the verified publisher`);
    }
    // And a waiting row of an UNVERIFIED publisher, on «الكل», says false (the tab does not default to the last answer).
    assert.strictEqual(byTitle(await rows('/api/v1/admin/properties?status=all&limit=50'), `${TAG}p-plain`).publisherVerified, false);
    assert.strictEqual(byTitle(await rows('/api/v1/admin/listings?status=all&limit=50'), `${TAG}l-plain`).publisherVerified, false);
  });

  test('THE FLAG FOLLOWS THE ACCOUNT, not a copy made when the advert was posted: verified later it says so at once, revoked it stops', async (t) => {
    if (needDb(t)) return;
    try {
      await set(PLAIN, 'verified'); await set(VERIFIED, 'rejected');
      const [p, l] = [await rows('/api/v1/admin/properties'), await rows('/api/v1/admin/listings')];
      assert.strictEqual(byTitle(p, `${TAG}p-plain`).publisherVerified, true, 'verified after posting: the property row is stale');
      assert.strictEqual(byTitle(l, `${TAG}l-plain`).publisherVerified, true, 'verified after posting: the goods row is stale');
      assert.strictEqual(byTitle(p, `${TAG}p-verified`).publisherVerified, false, 'badge taken away: the property row still says true');
      assert.strictEqual(byTitle(l, `${TAG}l-verified`).publisherVerified, false, 'badge taken away: the goods row still says true');
    } finally { await set(PLAIN, 'unverified'); await set(VERIFIED, 'verified'); }
    assert.strictEqual(byTitle(await rows('/api/v1/admin/properties'), `${TAG}p-verified`).publisherVerified, true, 'CONTROL: restored');
  });

  test('THE KEYS OF A ROW are a literal set: the flag is one new key on each, and no document or status word comes with it', async (t) => {
    if (needDb(t)) return;
    // Written out by hand and sorted. Never read from the select, the core types or the route's schema.
    // pwR5-PQ: the seven keys the page publishes and the row did not carry (districtRaw, extraLicenseNumber, locationUrl, nationalAddress,
    // priceNegotiable, regionId, specs) joined the 36. Their own literal set, both sides, is `property-queue-specs.db.test.ts`.
    const PROPERTY_KEYS = [
      'adLicenseExpiry', 'adLicenseNumber', 'advertiserRole', 'area', 'bathrooms', 'bedrooms', 'checks', 'cityId', 'contactPhone', 'dealStatus',
      'description', 'districtId', 'falLicenseNumber', 'floors', 'hasDisputes', 'id', 'lat', 'licenceLapsed', 'lng', 'offerGroup', 'offerType',
      'ownerId', 'ownerImageUrl', 'ownerName', 'photos', 'postedAt', 'price', 'propertyType', 'publisherVerified', 'reviewNote', 'rightsNotes',
      'rooms', 'slug', 'status', 'title', 'updatedAt',
      'districtRaw', 'extraLicenseNumber', 'locationUrl', 'nationalAddress', 'priceNegotiable', 'regionId', 'specs',
    ].sort();
    const LISTING_KEYS = [
      'brand', 'categoryKey', 'cityId', 'condition', 'dealStatus', 'deliveryAvailable', 'deliveryScope', 'description', 'districtId', 'districtRaw',
      'id', 'locationUrl', 'minOrder', 'model', 'offerGroup', 'offerType', 'photos', 'postedAt', 'price', 'priceNegotiable', 'priceText', 'priceUnit',
      'publisherVerified', 'quantity', 'regionId', 'reviewNote', 'sellerId', 'sellerImageUrl', 'sellerName', 'sellerNafathVerified', 'slug', 'specs',
      'status', 'title', 'unitKey', 'unitRaw', 'updatedAt', 'vatIncluded',
    ].sort();
    assert.deepEqual(Object.keys(byTitle(await rows('/api/v1/admin/properties'), `${TAG}p-verified`)).sort(), PROPERTY_KEYS);
    assert.deepEqual(Object.keys(byTitle(await rows('/api/v1/admin/listings'), `${TAG}l-verified`)).sort(), LISTING_KEYS);
    // The checks object is unchanged: the flag is NOT inside it (the owner's own list and edit form read that object too).
    assert.deepEqual(Object.keys(byTitle(await rows('/api/v1/admin/properties'), `${TAG}p-verified`).checks as object).sort(),
      ['adLicenceChecked', 'falHidden', 'falVerified', 'nafathVerified']);
  });

  test('WHO GETS IT: a guest is 401, a publisher who is no moderator is 403 with no flag in the refusal', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      for (const url of ['/api/v1/admin/properties', '/api/v1/admin/listings', '/api/v1/admin/properties?status=all', '/api/v1/admin/listings?status=all']) {
        const guest = await app.inject({ method: 'GET', url, headers: APP });
        assert.equal(guest.statusCode, 401, `${url}: a guest`);
        assert.ok(!/publisherVerified/.test(guest.body), `${url}: a refusal carried the flag: ${guest.body}`);
        const plain = await app.inject({ method: 'GET', url, headers: pub.headers });
        assert.equal(plain.statusCode, 403, `${url}: a signed-in publisher, no moderator`);
        assert.ok(!/publisherVerified/.test(plain.body), `${url}: a refusal carried the flag: ${plain.body}`);
      }
    } finally { await app.close(); }
  });

  test('WHO DOES NOT: the publisher\'s own lists and details, and the public detail of a live advert and good, carry no such key', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const doors: Array<[string, Record<string, string>]> = [
        ['/api/v1/me/properties', pub.headers], [`/api/v1/me/properties/${approvedProperty}`, pub.headers],
        ['/api/v1/me/listings', pub.headers], [`/api/v1/me/listings/${approvedListing}`, pub.headers],
        [`/api/v1/properties/${approvedProperty}`, APP], [`/api/v1/listings/${approvedListing}`, APP],
        [`/api/v1/properties/${approvedProperty}`, pub.headers], [`/api/v1/listings/${approvedListing}`, pub.headers],
      ];
      for (const [url, headers] of doors) {
        const res = await app.inject({ method: 'GET', url, headers });
        assert.equal(res.statusCode, 200, `CONTROL ${url} answered: ${res.body.slice(0, 200)}`);
        assert.ok(res.body.length > 40, `CONTROL ${url} answered something`);
        assert.ok(!/publisherVerified/.test(res.body), `${url} carried the moderators' flag`);
      }
    } finally { await app.close(); }
  });
});
