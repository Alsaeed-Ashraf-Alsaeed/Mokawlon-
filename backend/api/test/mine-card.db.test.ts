// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B3a: «عروضي» CARRIES THE BOARD'S CARD. H9 (`GET /me/listings`) selected 22 columns and none of the card's quantity, lowest order,
// condition, make, model, delivery or city, and its schema (MY_LISTING) named none of them, so fast-json-stringify dropped them too: the seller's
// own card drew less than the board's card of the same good. Written the way production writes a listing (POST through the route, as a
// signed-in seller, with a photograph), read back through the seller's own door in each state a seller meets: PENDING, REJECTED (with the
// moderator's note) and APPROVED. For the approved one, every key the board's card carries is equal to the board's card (`GET /listings`),
// key by key: the owner's row must be the board's row, not a copy that drifts. The control is the owner's own fields (status, the note).
// Every value is written out here, never read from the code under test. Fixtures: the seller's number is declared in
// backend/etl/fixtures/known-numbers.txt.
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
const SELLER = '+966552170078';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0;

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
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'",
    [SELLER]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [SELLER]);
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: SELLER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: SELLER, code: sent.get(SELLER) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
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

/** A picture all the way through U1 and U2, which is the only thing a listing that is not `wanted` accepts. */
async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

const post = (app: Server, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const mine = async (app: Server) => {
  const r = await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers });
  assert.equal(r.statusCode, 200, `«عروضي» was not served: ${r.statusCode} ${r.body}`);
  return r.json().items as Record<string, unknown>[];
};

/** A whole sale of steel bars: every field a card draws, stated. */
const DRAFT = {
  categoryKey: 'rebar', offerType: 'sale', unitKey: 'طن', quantity: 200, minOrder: 10,
  price: 2990, priceUnit: 'perUnit', priceNegotiable: true, vatIncluded: true,
  condition: 'isNew', brand: 'سابك', model: 'حديد 12 مم', deliveryScope: 'city',
  description: 'حديد تسليح سابك قطر 12 مم، شهادة المصنع متوفرة',
  specs: { rebarDiameter: '12 مم' },
};
/** What the card says of it, written out (the city is the harness's). */
const CARD = {
  description: 'حديد تسليح سابك قطر 12 مم، شهادة المصنع متوفرة',
  quantity: 200, minOrder: 10, unitKey: 'طن', price: 2990, priceUnit: 'perUnit', priceNegotiable: true, vatIncluded: true,
  condition: 'isNew', brand: 'سابك', model: 'حديد 12 مم', deliveryScope: 'city', deliveryAvailable: true,
};

describe('B3a: «عروضي» carries the board\'s card, in every state', () => {
  test('a PENDING, a REJECTED and an APPROVED good each carry the card\'s quantity, lowest order, condition, make, model, delivery, city and description', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const ids: Record<string, string> = {};
      for (const state of ['pending', 'rejected', 'approved']) {
        const made = await post(app, { ...DRAFT, title: `حديد تسليح ${state}`, cityId: city, uploadIds: [await uploaded(app)] });
        assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
        ids[state] = made.json().id as string;
      }
      await owner!.query("UPDATE listings SET status = 'rejected', review_note = 'الصور غير واضحة', reviewed_at = now() WHERE id = $1", [ids.rejected]);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [ids.approved]);
      const rows = await mine(app);
      for (const state of ['pending', 'rejected', 'approved']) {
        const row = rows.find((r) => r.id === ids[state]);
        assert.ok(row, `${state}: the good is in «عروضي»`);
        for (const [k, v] of Object.entries(CARD)) assert.deepEqual(row![k], v, `${state}: «${k}»`);
        assert.equal(row!.cityId, city, `${state}: the city`);
        assert.equal(typeof row!.regionId, 'number', `${state}: the region beside the city`);
        // CONTROL: the owner's own fields, which the board's card does not carry.
        assert.equal(row!.status, state, `${state}: the status`);
        assert.equal(row!.reviewNote, state === 'rejected' ? 'الصور غير واضحة' : '', `${state}: the moderator's note`);
        assert.equal(row!.photos, 1, `${state}: the photographs counted`);
      }
    } finally { await app.close(); }
  });

  test('the APPROVED good\'s row holds every key of the board\'s card, each equal to the board\'s card', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, { ...DRAFT, title: 'حديد تسليح على السوق', cityId: city, uploadIds: [await uploaded(app)] });
      assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
      const id = made.json().id as string;
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
      const board = await app.inject({ method: 'GET', url: '/api/v1/listings?limit=50', headers: APP });
      assert.equal(board.statusCode, 200, `the board was not served: ${board.body}`);
      const theirs = (board.json().items as Record<string, unknown>[]).find((r) => r.id === id);
      assert.ok(theirs, 'CONTROL: the good is on the board');
      const ours = (await mine(app)).find((r) => r.id === id);
      assert.ok(ours, 'the good is in «عروضي»');
      const keys = Object.keys(theirs!);
      assert.ok(keys.length >= 28, `CONTROL: the board's card carries its keys (${keys.length})`);
      for (const k of keys) assert.deepEqual(ours![k], theirs![k], `«${k}»: the owner's row says what the board's card says`);
    } finally { await app.close(); }
  });
});
