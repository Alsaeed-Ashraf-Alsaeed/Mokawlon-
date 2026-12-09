// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B3c: THE BOARD'S CARD CARRIES THE OPERATOR ANSWER. A card carries no specs, so a hire's «التأجير مع مشغّل» and a wish to rent's
// «نطاق الطلب» never reached the board, the strip, a profile or «عروضي», and the app's card line could not say «مع مشغّل» / «بدون مشغّل»
// (goods/PLAN.md §6). CARD_COLUMNS now carries `rent_operator`, the answer as stored: `withOperator` for the rent group, `requestScope` for a
// wish to rent, NULL for everything else. Written the way production writes a listing (POST through the route, as a signed-in seller, with a
// photograph where the offer needs one), approved by the owner connection as B3a's test does, then read through every door that serves the card.
// The CONTROL is the good's own detail, whose specs hold the same answer. The group decides: a sale given a `withOperator` answer behind the
// door's back, and a wish to BUY answering «تأجير مع مشغل», carry none. Every value is written out here, never read from the code under test.
// Fixtures: the seller's number is declared in backend/etl/fixtures/known-numbers.txt.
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

type Good = { name: string; payload: Record<string, unknown>; photo: boolean; expect: string | null; detailKey: string | null };
const RENT = { categoryKey: 'excavator', offerType: 'rent', priceUnit: 'perDay', price: 900 };
const WISH = { categoryKey: 'excavator', offerType: 'wantedRent', priceUnit: 'perDay' };
const GOODS: Good[] = [
  { name: 'a hire WITH its operator', payload: { ...RENT, specs: { withOperator: 'مع مشغل' } }, photo: true, expect: 'مع مشغل', detailKey: 'withOperator' },
  { name: 'a hire WITHOUT one', payload: { ...RENT, specs: { withOperator: 'بدون مشغل' } }, photo: true, expect: 'بدون مشغل', detailKey: 'withOperator' },
  { name: 'a hire with EITHER', payload: { ...RENT, specs: { withOperator: 'الخياران متاحان' } }, photo: true, expect: 'الخياران متاحان', detailKey: 'withOperator' },
  { name: 'a hire that did not say', payload: { ...RENT, specs: {} }, photo: true, expect: null, detailKey: null },
  { name: 'a wish to rent WITHOUT an operator', payload: { ...WISH, specs: { requestScope: 'تأجير بدون مشغل' } }, photo: false, expect: 'تأجير بدون مشغل', detailKey: 'requestScope' },
  { name: 'a wish to rent WITH one', payload: { ...WISH, specs: { requestScope: 'تأجير مع مشغل' } }, photo: false, expect: 'تأجير مع مشغل', detailKey: 'requestScope' },
  { name: 'a wish to BUY answering «تأجير مع مشغل»', payload: { categoryKey: 'excavator', offerType: 'wantedBuy', unitKey: 'وحدة', quantity: 1, specs: { requestScope: 'تأجير مع مشغل' } }, photo: false, expect: null, detailKey: 'requestScope' },
  { name: 'a SALE', payload: { categoryKey: 'excavator', offerType: 'sale', unitKey: 'وحدة', quantity: 1, price: 250000, priceUnit: 'perUnit' }, photo: true, expect: null, detailKey: null },
];

const get = async (app: Server, url: string, headers: Record<string, string> = APP) => {
  const r = await app.inject({ method: 'GET', url, headers });
  assert.equal(r.statusCode, 200, `${url} was not served: ${r.statusCode} ${r.body.slice(0, 200)}`);
  return r.json();
};

describe('B3c: the card carries the operator answer, on every door that serves the card', () => {
  test('a hire\'s «التأجير مع مشغّل» and a wish to rent\'s «نطاق الطلب», as stored; nothing for a sale or a wish to buy', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const ids: string[] = [];
      for (const g of GOODS) {
        const made = await post(app, { ...g.payload, title: `حفارة ${g.name}`, cityId: city, uploadIds: g.photo ? [await uploaded(app)] : [] });
        assert.equal(made.statusCode, 200, `${g.name}: the create was refused: ${made.body}`);
        ids.push(made.json().id as string);
      }
      // Behind the door's back: a sale's row given a hire's answer. The door drops it (a sale is not asked), so only the owner can plant it.
      const sale = ids[GOODS.findIndex((g) => g.name === 'a SALE')];
      await owner!.query(`UPDATE listings SET specs = specs || '{"withOperator": "مع مشغل"}'::jsonb WHERE id = $1`, [sale]);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = ANY($1::uuid[])", [ids]);

      // THE PRECONDITION and the CONTROL: each good's own detail holds the answer the card should carry (the planted sale's too).
      for (const [i, g] of GOODS.entries()) {
        const detail = await get(app, `/api/v1/listings/${ids[i]}`);
        const specs = detail.specs as Record<string, unknown>;
        if (g.detailKey) assert.equal(specs[g.detailKey], g.name.startsWith('a wish to BUY') ? 'تأجير مع مشغل' : g.expect, `${g.name}: the detail's answer`);
      }
      assert.equal(((await owner!.query('SELECT specs FROM listings WHERE id = $1', [sale])).rows[0].specs as Record<string, unknown>).withOperator,
        'مع مشغل', 'CONTROL: the sale\'s row holds the planted answer, so its null below is the group deciding');

      const doors: Record<string, Record<string, unknown>[]> = {
        'the board (H1)': (await get(app, '/api/v1/listings?limit=50')).items,
        'the strip (H2)': await get(app, '/api/v1/listings/strip?limit=12'),
        'a profile\'s goods': (await get(app, `/api/v1/profiles/by-listing/${ids[0]}/listings`)).items,
        '«عروضي» (H9)': await mine(app),
      };
      for (const [door, rows] of Object.entries(doors)) {
        for (const [i, g] of GOODS.entries()) {
          const row = rows.find((r) => r.id === ids[i]);
          assert.ok(row, `${door}: «${g.name}» is served`);
          assert.ok('rentOperator' in row!, `${door}: «${g.name}» names the key (a schema that does not list it drops it)`);
          assert.equal(row!.rentOperator, g.expect, `${door}: «${g.name}»`);
        }
      }
    } finally { await app.close(); }
  });
});
