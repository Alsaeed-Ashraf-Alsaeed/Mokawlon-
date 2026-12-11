// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E2b, THE ADVERTS' QUEUE (the G7 lesson, docs/LESSONS.md 2026-11-27: «diff the page's published keys against the card's»).
// A MODERATOR READS AN ADVERT'S DISTRICT AND MAPS LINK BEFORE HE APPROVES IT. The advert's page publishes them the moment it is
// approved (ads.ts adById: `districtId`, `districtRaw`, `locationUrl`), and until this change the queue row carried none of them, so a
// link the advertiser typed went public with nobody having read it. Written the way production writes it (POST through the route, as
// a signed-in advertiser; the typed district as the loader writes a migrated advert's) and read the way each person reads it, with
// their own door. Every value is written out here by hand.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const ADVERTISER = '+966552170076';
const MODERATOR = '+966552170074';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let mod: { id: string; headers: Record<string, string> };
let city = 0, district = 0, trade = 0;

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  for (const phone of [ADVERTISER, MODERATOR]) {
    await owner!.query(
      "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [phone]);
    await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [phone]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [phone]);
  }
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    const place = (await owner.query('SELECT id, city_id FROM districts ORDER BY id LIMIT 1')).rows[0];
    district = Number(place.id); city = Number(place.city_id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // Nafath-verified: publishing an advert asks it first (0498), whatever the switch says.
    const signIn = async (phone: string, name: string) => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary, nafath_verified_at) VALUES ($1, $2, true, now()) RETURNING id`, [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(ADVERTISER, 'معلن');
    mod = await signIn(MODERATOR, 'مشرف');
    // A moderator, and a step-up on THIS session: the queue is behind the `elevated` guard.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod.id]);
    const session = (await owner.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [mod.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod.id, session]);
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Server = ReturnType<typeof buildServer>;

const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/ads', payload, headers: me.headers });
const decide = (app: Server, id: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/v1/admin/ads/${id}/decision`, payload, headers: mod.headers });

/** The row as the moderator's QUEUE serves it (the pending list, or a history tab), by id. */
async function queueRow(app: Server, id: string, status?: string): Promise<Record<string, any> | undefined> {
  const r = await app.inject({ method: 'GET', url: `/api/v1/admin/ads${status ? `?status=${status}` : ''}`, headers: mod.headers });
  assert.equal(r.statusCode, 200, `the moderator's queue was refused: ${r.statusCode} ${r.body}`);
  return (r.json().items as Record<string, any>[]).find((x) => x.id === id);
}

const LINK = 'https://maps.example/مؤسسة-البناء?q=24.7,46.6';
const TYPED = 'حي الملقا، خلف السوق';
const pick = (row: Record<string, any> | undefined) =>
  row && { districtId: row.districtId, districtRaw: row.districtRaw, locationUrl: row.locationUrl };
const AD = (over: Record<string, unknown> = {}) => ({
  title: 'مؤسسة البناء الحديث', details: 'مقاولات عامة وترميم', kind: 'offering', cityId: city, locationUrl: LINK,
  priceText: 'حسب المشروع', tradeIds: [trade], uploadIds: [], ...over,
});

/**
 * The advert from POST to published, as the moderator and then everybody reads it: [place] is what the queue rows («قيد المراجعة»,
 * «الكل», «المنشورة») and the approved page must all carry, as the stored row holds it ([stored], read by the owner as a control).
 * Answers the approved page's body and the «المنشورة» row, for the key pin.
 */
async function reviewedAndPublished(app: Server, id: string, place: Record<string, unknown>, stored: Record<string, unknown>):
    Promise<{ page: Record<string, any>; published: Record<string, any> }> {
  assert.deepEqual((await owner!.query(
    'SELECT district_id, district_raw, location_url, status::text AS status FROM sponsored_ads WHERE id = $1', [id])).rows[0],
    { ...stored, status: 'pending' }, 'CONTROL: the stored advert holds its place, and waits');
  // THE PRECONDITION the review rests on: the page the moderator would open from outside the queue does not serve it.
  assert.equal((await app.inject({ method: 'GET', url: `/api/v1/ads/${id}`, headers: mod.headers })).statusCode, 404,
    'the public page serves a pending advert, so the queue row would not be the moderator\'s only copy');

  const pending = await queueRow(app, id);
  assert.ok(pending, 'the pending queue does not list the advert');
  assert.deepEqual(pick(pending), place, 'THE QUEUE ROW DOES NOT CARRY THE PLACE: it would go public unread');
  const all = await queueRow(app, id, 'all');
  assert.ok(all, 'the «الكل» tab does not list the pending advert');
  assert.deepEqual(pick(all), place, 'the history route\'s row does not carry the place');

  // Approved: the page publishes what the moderator read, no more.
  assert.equal((await decide(app, id, { status: 'approved', seenStatus: 'pending' })).statusCode, 200);
  const page = await app.inject({ method: 'GET', url: `/api/v1/ads/${id}`, headers: APP });
  assert.equal(page.statusCode, 200, `the approved advert's page was not served: ${page.body}`);
  assert.deepEqual(pick(page.json()), place, 'the page publishes a place the queue row did not show');
  const published = await queueRow(app, id, 'published');
  assert.deepEqual(pick(published), place, '«المنشورة»');
  return { page: page.json(), published: published! };
}

describe('goods E2b: a moderator reads an advert\'s district and maps link in the queue, before he approves it', () => {
  test('A DISTRICT FROM THE LIST AND A MAPS LINK: the queue and «الكل» carry both, and the page, once approved, publishes exactly those', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, AD({ districtId: district }));
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const { page, published } = await reviewedAndPublished(app, made.json().id as string,
        { districtId: district, districtRaw: '', locationUrl: LINK }, { district_id: district, district_raw: null, location_url: LINK });

      // THE G7 PIN: every key the page publishes that the card does not carry, as a LITERAL set. Each is the card's under another
      // name or a part of one: `coverImage` and `images` are the card's `photos`, the region its city's. None is the advertiser's
      // words. A key the page gains lands here.
      const cardKeys = new Set(Object.keys(published));
      assert.deepEqual(Object.keys(page).filter((k) => !cardKeys.has(k)).sort(), ['coverImage', 'images', 'regionId']);
    } finally { await app.close(); }
  });

  test('A TYPED DISTRICT (a migrated advert\'s: `district_raw`, which the database holds only where no district id is): the queue carries the words the page will publish', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, AD());
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const id = made.json().id as string;
      // As the loader writes a migrated advert's (verbatim): the door takes no typed district, and the page publishes it.
      await owner!.query('UPDATE sponsored_ads SET district_raw = $2 WHERE id = $1', [id, TYPED]);
      await reviewedAndPublished(app, id,
        { districtId: null, districtRaw: TYPED, locationUrl: LINK }, { district_id: null, district_raw: TYPED, location_url: LINK });
    } finally { await app.close(); }
  });

  test('AN ADVERT WITH NO PLACE: the row says so in the shape the page does — null, and two empty strings — not by leaving the keys out', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, { title: 'توريد مواد بناء', kind: 'offering', tradeIds: [trade], uploadIds: [] });
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const row = await queueRow(app, made.json().id as string);
      assert.ok(row, 'the pending queue does not list the advert');
      assert.deepEqual(pick(row), { districtId: null, districtRaw: '', locationUrl: '' });
      assert.ok(['districtId', 'districtRaw', 'locationUrl'].every((k) => k in row!), 'a key was left out of the row');
    } finally { await app.close(); }
  });
});
