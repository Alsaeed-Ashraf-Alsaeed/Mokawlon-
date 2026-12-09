// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أخرى: …» is a good answer on a GOOD, on the way in and on the way out (goods plan §7.4, the owner's GO of 25 Nov
// 2026; the owner's rule of 10 Nov 2026, "add other with every select", already held for a property and a project).
// Written the way production writes it — POST and PUT through the routes, as a signed-in seller, with a photograph —
// and read back the way a person reads it: the public page (H3), and the seller's own copy («عروضي», H9's one row).
//
// What is held, each through the door it names:
//   * a choice «أخرى: …» and a multi-choice holding ONE written entry among its options are KEPT on create and on edit,
//     and shown on the page and in «عروضي»;
//   * every refused shape is dropped by BOTH doors, and only the answer it was written into goes — the neighbouring
//     answers of the same save are kept, which is what shows the write ran and the filter judged it;
//   * a declared plain «أخرى» option is still a good answer, as it was before this change;
//   * the page filters ON THE WAY OUT too: a row an older writer stored (the loader writes `specs` verbatim) shows its
//     well-formed «أخرى: …» and not its malformed one.
//
// Every length is written out as a number here on purpose (100 and 101), never read from the constant under test.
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

// A tile, for sale. Its own questions include a choice (`surfaceFinish`, `tileBody`) and a multi-choice (`application`),
// and each declares a plain «أخرى» option too. `tileBody` is the CONTROL in every refusal below: a declared option, kept
// by the same save, so a dropped answer is the filter's judgment and not a write that did not run.
const TILE = { title: 'بلاط سيراميك للأرضيات', categoryKey: 'ceramicPorcelain', offerType: 'sale', unitKey: 'متر مربع', quantity: 100 };
const CONTROL = { tileBody: 'سيراميك' };

const post = (app: Server, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const put = (app: Server, id: string, payload: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
const approve = (id: string) => owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
const stored = async (id: string) => (await owner!.query('SELECT specs FROM listings WHERE id = $1', [id])).rows[0].specs;
const page = async (app: Server, id: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP });
  assert.equal(r.statusCode, 200, `the public page was not served: ${r.statusCode} ${r.body}`);
  return r.json().specs as Record<string, unknown>;
};
const mine = async (app: Server, id: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/me/listings/${id}`, headers: me.headers });
  assert.equal(r.statusCode, 200, `the seller's own copy was not served: ${r.statusCode} ${r.body}`);
  return r.json().specs as Record<string, unknown>;
};

/**
 * A listing written the way the app writes it, and put on the board so the page serves it. A create counts toward the
 * seller's ten waiting listings, so each is approved at once: no test below hits that cap.
 */
async function created(app: Server, specs: Record<string, unknown>): Promise<{ id: string; uploadIds: string[] }> {
  const uploadIds = [await uploaded(app)];
  const made = await post(app, { ...TILE, cityId: city, uploadIds, specs });
  assert.equal(made.statusCode, 200, `the create was refused: ${made.body}`);
  await approve(made.json().id);
  return { id: made.json().id as string, uploadIds };
}
async function edited(app: Server, listing: { id: string; uploadIds: string[] }, specs: Record<string, unknown>): Promise<void> {
  const r = await put(app, listing.id, { ...TILE, cityId: city, uploadIds: listing.uploadIds, specs });
  assert.equal(r.statusCode, 200, `the edit was refused: ${r.body}`);
  await approve(listing.id); // an edit sends an approved listing back for review; the page serves it again once approved
}

/** Each is a way a written answer is NOT one — written out by hand, one per line, with the reason. */
const REFUSED: [string, unknown][] = [
  ['bare text that is no option', 'ملمس خاص'],
  ['the prefix with nothing after it', 'أخرى: '],
  ['the prefix and only spaces', 'أخرى:      '],
  ['101 characters after the prefix', 'أخرى: ' + 'ا'.repeat(101)],
  ['a newline inside', 'أخرى: سطر\nثانٍ'],
  ['a right-to-left mark inside', 'أخرى: ملمس‏خاص'],
  ['a left-to-right mark inside', 'أخرى: ملمس‎خاص'],
  ['a right-to-left override inside (U+202E)', 'أخرى: ملمس‮خاص'],
  ['a number, not a string', 5],
  ['a list for a choice', ['أخرى: ملمس خاص']],
];

describe('a written «أخرى: …» is a good answer on a good', () => {
  test('KEPT on create, and shown on the public page and in «عروضي»: a choice, a multi-choice holding one written entry, a declared plain «أخرى»', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = {
        ...CONTROL,
        surfaceFinish: 'أخرى: عزل خاص',
        application: ['واجهات', 'أخرى: ممرات حدائق'],
        peiRating: 'أخرى', // a DECLARED option of this question, and still a good answer
      };
      const listing = await created(app, specs);
      assert.deepEqual(await stored(listing.id), specs, 'the create did not keep what the seller wrote');
      assert.deepEqual(await page(app, listing.id), specs, 'the public page does not show it');
      assert.deepEqual(await mine(app, listing.id), specs, '«عروضي» does not show it');
    } finally { await app.close(); }
  });

  test('a declared plain «أخرى» in a multi-choice, and a written entry of exactly 100 characters after the prefix, are kept', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const specs = { ...CONTROL, application: ['أرضيات داخلية', 'أخرى'], surfaceFinish: 'أخرى: ' + 'ا'.repeat(100) };
      const listing = await created(app, specs);
      assert.deepEqual(await stored(listing.id), specs);
      assert.deepEqual(await page(app, listing.id), specs);
    } finally { await app.close(); }
  });

  test('the answer is stored trimmed, in its one canonical form', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const listing = await created(app, { ...CONTROL, surfaceFinish: 'أخرى:   عزل خاص  ', application: ['أخرى:  ممرات  '] });
      assert.deepEqual(await stored(listing.id), { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص', application: ['أخرى: ممرات'] });
    } finally { await app.close(); }
  });

  test('KEPT on EDIT, and shown on the page and in «عروضي» after it: an edit that adds one, and an edit that changes one', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // Born with a declared answer only, so what the edit stores is the edit's own doing and not the create's.
      const listing = await created(app, { ...CONTROL, surfaceFinish: 'مطفي', application: ['واجهات'] });
      assert.deepEqual(await stored(listing.id), { ...CONTROL, surfaceFinish: 'مطفي', application: ['واجهات'] });

      const first = { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص', application: ['واجهات', 'أخرى: ممرات حدائق'] };
      await edited(app, listing, first);
      assert.deepEqual(await stored(listing.id), first, 'the edit did not keep what the seller wrote');
      assert.deepEqual(await page(app, listing.id), first, 'the public page does not show it after the edit');
      assert.deepEqual(await mine(app, listing.id), first, '«عروضي» does not show it after the edit');

      const second = { ...CONTROL, surfaceFinish: 'أخرى: ملمس خشن جدًا', application: ['أخرى: مواقف سيارات'] };
      await edited(app, listing, second);
      assert.deepEqual(await stored(listing.id), second, 'the second edit did not replace the first answer');
      assert.deepEqual(await page(app, listing.id), second);
    } finally { await app.close(); }
  });
});

describe('every refused shape is dropped by both doors, and only its own answer goes', () => {
  for (const [name, value] of REFUSED) {
    test(`on create and on edit: ${name}`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      try {
        // The CONTROL arm first: the same save with a well-formed answer keeps it, so the drop below is the filter's.
        const specs = { ...CONTROL, surfaceFinish: value };
        const listing = await created(app, specs);
        assert.deepEqual(await stored(listing.id), CONTROL, `create: ${name} was kept, or it took the neighbouring answer with it`);
        assert.deepEqual(await page(app, listing.id), CONTROL);

        await edited(app, listing, { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' });
        assert.deepEqual(await stored(listing.id), { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' }, 'the well-formed answer was not kept on edit, so the arm below judges nothing');
        await edited(app, listing, specs);
        assert.deepEqual(await stored(listing.id), CONTROL, `edit: ${name} was kept, or it took the neighbouring answer with it`);
        assert.deepEqual(await page(app, listing.id), CONTROL);
      } finally { await app.close(); }
    });
  }

  test('a multi-choice: two written entries, a written entry beside a bad element, and a malformed written entry drop the whole answer', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const refused: [string, unknown][] = [
        ['two written entries', ['واجهات', 'أخرى: ممرات', 'أخرى: مواقف']],
        ['a written entry beside an element that is no option', ['أخرى: ممرات', 'مسطحات خضراء']],
        ['a written entry that is empty', ['واجهات', 'أخرى: ']],
        ['a written entry of 101 characters', ['واجهات', 'أخرى: ' + 'ا'.repeat(101)]],
        ['a written entry with a newline', ['واجهات', 'أخرى: ممرات\nحدائق']],
        ['a written entry with a right-to-left override', ['واجهات', 'أخرى: ممرات‮حدائق']],
        ['an empty list', []],
        ['a string, not a list', 'أخرى: ممرات'],
      ];
      const listing = await created(app, { ...CONTROL, application: ['واجهات', 'أخرى: ممرات حدائق'] });
      assert.deepEqual((await stored(listing.id)).application, ['واجهات', 'أخرى: ممرات حدائق'], 'the control arm: one written entry is kept');
      for (const [name, value] of refused) {
        const specs = { ...CONTROL, application: value };
        await edited(app, listing, specs);
        assert.deepEqual(await stored(listing.id), CONTROL, `edit: ${name}`);
        const born = await created(app, specs);
        assert.deepEqual(await stored(born.id), CONTROL, `create: ${name}`);
        assert.deepEqual(await page(app, born.id), CONTROL, `page: ${name}`);
      }
    } finally { await app.close(); }
  });
});

describe('the public page filters on the way out as well', () => {
  test('a row stored by an older writer shows its well-formed «أخرى: …» and not its malformed one', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // The loader writes `specs` verbatim, so nothing above vouches for what is already stored.
      const specs = {
        ...CONTROL,
        surfaceFinish: 'أخرى: عزل خاص',
        peiRating: 'أخرى: ', // malformed: nothing after the prefix
        application: ['واجهات', 'أخرى: ممرات', 'أخرى: مواقف'], // two written entries
      };
      await owner!.query('BEGIN');
      const lid = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, specs)
         VALUES ($1, $2, 'بلاط سيراميك محفوظ', 'ceramicPorcelain', 'sale', 'sale', 30, $3) RETURNING id`,
        [me.id, `other-${process.pid}-${Math.random().toString(36).slice(2, 8)}`, JSON.stringify(specs)])).rows[0].id as string;
      await owner!.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [lid, 'https://files.mokawlon.com/public/images/old.webp']);
      await owner!.query('COMMIT');
      await approve(lid);
      assert.deepEqual(await page(app, lid), { ...CONTROL, surfaceFinish: 'أخرى: عزل خاص' },
        'the page must show the well-formed one and drop the malformed ones');
    } finally { await app.close(); }
  });
});
