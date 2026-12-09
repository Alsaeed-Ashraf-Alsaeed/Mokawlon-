// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E1 and S7 — the seller's old words and the number they disagree about, and a price below a halala, are refused by NAME, written the
// way production writes them (POST and PUT through the routes, as a signed-in seller with a photograph).
//
// What is held, each through the door it names:
//   * E1. `listings_check5` refuses a row whose `price_text` parses (the database's own `parse_loose_price`) to a number that `price` does not
//     equal to two places, and used to answer a 500. CREATE and EDIT now answer `409 {code:'conflict', reason:'price_text_disagrees',
//     field:'price'}`, the WHOLE body asserted (the draft switch's `default` answers `unknown_photo`, so a bare status or a half body would
//     pass for a seller told their photograph failed), and leave NO row, NO change and NO notice;
//   * THE NOTICE PROOF IS NOT VACUOUS. A moderator is told of a good by a digest deduped per moderator by title, 15 minutes and UNREAD (0509),
//     and of an edit that sends an approved good back by a notice never deduped (0507). So each refused arm CLEARS the moderator's inbox
//     first, asserts it empty, refuses, and asserts it still empty; and after the refusals a valid write shows the very notice the refusal
//     would have caused (one digest on a create, one «عرض أُعيد إرساله للمراجعة» on the edit of an approved good);
//   * agreeing words are accepted, words that parse to nothing (`عند الطلب`, `0`, `1.2.3`) disagree with nothing, and empty words ask nothing;
//   * THE MIRROR IS HELD TO THE CHECK. A grid of seller's words by prices is written at the table (owner role, a savepoint each, the table's
//     own refusal named) and compared with the question core asks, as the app's role; the cells that round (4500.454, 4500.455, 4500.456
//     against «4500.46» and «4500.456») are the ones a dropped `round()` on either side would flip;
//   * S7. A price below a halala is `400 validation_failed` naming `/price`, not the 500 `listings_price_check` answered at 0.004; prices that
//     are real (0.07, 19.99, 4500.456 which the column rounds) pass, which a `multipleOf` floor would refuse.
//
// Every value, key and title is written out here by hand, never read from the code under test.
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
import { priceTextDisagrees } from '../../core/src/listing-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170076';
const MODERATOR = '+966552170074';
const DIGEST = 'عروض جديدة بانتظار المراجعة';
const BACK = 'عرض أُعيد إرساله للمراجعة';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let mod: { id: string; headers: Record<string, string> };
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
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [[SELLER, MODERATOR]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[SELLER, MODERATOR]]);
  // A moderator's row is the loader's to delete (the guard on `moderators`); the accounts go with it.
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [[SELLER, MODERATOR]]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, MODERATOR]]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    const signIn = async (phone: string, name: string) => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(SELLER, 'بائع');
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
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

const SELLER_WORDS = { error: { code: 'conflict', reason: 'price_text_disagrees', field: 'price' } };
// A sale in its mode, as the app sends one (goods B12a): its unit and a quantity, and the price, when there is one, per that unit (the form's
// own rule, listing_form_page.dart: `perUnit` with a price, no «per» without one), unless the body says otherwise.
const EXCAVATOR = { title: 'حفار للبيع', categoryKey: 'excavator', offerType: 'sale', unitKey: 'وحدة', quantity: 1 };
const body = (uploadIds: string[], over: Record<string, unknown> = {}) =>
  ({ ...EXCAVATOR, cityId: city, uploadIds, priceUnit: over.price == null ? null : 'perUnit', ...over });

const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const put = (app: Server, id: string, payload: object) => app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
const approve = (id: string) => owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
const rows = async () => Number((await owner!.query('SELECT count(*) AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n);
const snapshot = async (id: string) => (await owner!.query(
  `SELECT title, status::text AS status, price::text AS price, price_text, specs, updated_at, reviewed_at FROM listings WHERE id = $1`, [id])).rows[0];
/** The moderator's whole inbox, every type, by title. A clean count: the moderator's notices are deleted first and asserted empty. */
const told = async () => (await owner!.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [mod.id])).rows.map((r) => r.title as string);
const clearMod = async () => { await owner!.query('DELETE FROM notifications WHERE account_id = $1', [mod.id]); assert.deepEqual(await told(), [], 'the moderator\'s inbox was not emptied'); };

/** A good written the way the app writes it, and approved at once (a create counts toward the seller's ten waiting goods). */
async function made(app: Server, over: Record<string, unknown>): Promise<{ id: string; uploadIds: string[] }> {
  const uploadIds = [await uploaded(app)];
  const r = await post(app, body(uploadIds, over));
  assert.equal(r.statusCode, 200, `the create was refused: ${r.body}`);
  await approve(r.json().id);
  return { id: r.json().id as string, uploadIds };
}

describe('the seller\'s old words and the number (goods E1)', () => {
  test('CREATE: a price text that parses to another number is 409 `price_text_disagrees` on `price`, no row and no notice; then agreeing words write, and the moderator is told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const uploadIds = [await uploaded(app)];
      const before = await rows();
      // [the words, the price sent (undefined: not sent at all)]: the words parse to 5000, 5000, 500 and the price is another number or none.
      for (const [priceText, price] of [
        ['5000', null], ['5000', undefined], ['5000', 4000], ['٥٠٠٠', 4000], ['من 500 إلى 1000', 1000],
      ] as [string, number | null | undefined][]) {
        await clearMod();
        const res = await post(app, body(uploadIds, { priceText, price }));
        assert.equal(res.statusCode, 409, `${priceText} / ${price}: ${res.body}`);
        assert.deepEqual(res.json(), SELLER_WORDS, `${priceText} / ${price}: the whole body, or a seller is told their photograph failed`);
        assert.deepEqual(await told(), [], `${priceText} / ${price}: a refused create told the moderator`);
      }
      assert.equal(await rows(), before, 'a refused create left a row');
      // THE POSITIVE CONTROL, on the same trigger: the words agree with the price, so the same create writes, and the moderator is told once.
      await clearMod();
      const ok = await post(app, body(uploadIds, { priceText: '5000', price: 5000 }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(await rows(), before + 1);
      assert.deepEqual(await told(), [DIGEST], 'CONTROL: a created good must tell the moderator exactly once, or «told nobody» above proves nothing');
      assert.deepEqual([(await snapshot(ok.json().id)).price, (await snapshot(ok.json().id)).price_text], ['5000.00', '5000']);
      await approve(ok.json().id);
    } finally { await app.close(); }
  });

  test('EDIT, the app\'s own case: a listing created with words «5000» and price 5000, edited with the price emptied, is 409 and the row stays exactly as it was; the moderator is told nothing, and told once by a valid edit', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const listing = await made(app, { price: 5000, priceText: '5000' });
      const was = await snapshot(listing.id);
      assert.deepEqual([was.status, was.price, was.price_text], ['approved', '5000.00', '5000']);
      for (const [priceText, price] of [['5000', null], ['5000', 4000], ['٥٠٠٠', 4000], ['من 500 إلى 1000', 1000]] as [string, number | null][]) {
        await clearMod();
        const res = await put(app, listing.id, body(listing.uploadIds, { title: 'حفار للبيع بعد التعديل', priceText, price }));
        assert.equal(res.statusCode, 409, `${priceText} / ${price}: ${res.body}`);
        assert.deepEqual(res.json(), SELLER_WORDS, `${priceText} / ${price}: the whole body`);
        assert.deepEqual(await told(), [], `${priceText} / ${price}: a refused edit told the moderator`);
        assert.deepEqual(await snapshot(listing.id), was, `${priceText} / ${price}: a refused edit changed the row`);
      }
      // THE POSITIVE CONTROL: the same edit with the old words dropped, as the form now sends it when the price is emptied: an approved good
      // that changes goes back to the queue and says so, never deduped.
      await clearMod();
      const ok = await put(app, listing.id, body(listing.uploadIds, { title: 'حفار للبيع بعد التعديل', priceText: '', price: null }));
      assert.equal(ok.statusCode, 200, ok.body);
      const now = await snapshot(listing.id);
      assert.deepEqual([now.title, now.status, now.price, now.price_text], ['حفار للبيع بعد التعديل', 'pending', null, '']);
      assert.deepEqual(await told(), [BACK], 'CONTROL: an edit that sends an approved good back must tell the moderator exactly once, or «told nobody» above proves nothing');
    } finally { await app.close(); }
  });

  test('words that agree are accepted however they are written; words that parse to nothing disagree with nothing; empty words never disagree', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [priceText, price, stored] of [
        ['5000', 5000, '5000.00'], ['٥٠٠٠', 5000, '5000.00'], ['5,000', 5000, '5000.00'], ['4500.46', 4500.456, '4500.46'],
        ['عند الطلب', 123, '123.00'], ['عند الطلب', null, null],
        ['0', null, null], ['0 ريال', null, null], ['1.2.3', null, null],
        ['', 777, '777.00'], ['', null, null],
      ] as [string, number | null, string | null][]) {
        const listing = await made(app, { priceText, price });
        const row = await snapshot(listing.id);
        assert.deepEqual([row.price, row.price_text], [stored, priceText], `${priceText} / ${price}`);
      }
    } finally { await app.close(); }
  });

  test('THE MIRROR IS HELD TO THE CHECK: for every pair of words and price, the table refuses exactly the pairs `priceTextDisagrees` says disagree', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The pins on the table itself: the CHECK is the one named, it reads `parse_loose_price(price_text)` and rounds to two places, and the app's
      // role may call the function (the question runs as that role, in the request's transaction).
      const def = (await owner!.query("SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'listings'::regclass AND conname = 'listings_check5'")).rows[0]?.def as string | undefined;
      assert.ok(def, 'listings_check5 is gone or renamed: the refusal below would have been named after something else');
      assert.match(def, /price_text = ''::text/);
      assert.match(def, /parse_loose_price\(price_text\) IS NULL/);
      assert.match(def, /price IS DISTINCT FROM round\(parse_loose_price\(price_text\), 2\)/);
      assert.equal((await owner!.query("SELECT has_function_privilege('mokawlon_app', 'parse_loose_price(text)', 'EXECUTE') AS ok")).rows[0].ok, true);

      const listing = await made(app, { price: 100 });
      const texts = ['5000', '٥٠٠٠', '۵۰۰۰', '5,000', '5٬000', '4500.46', '4500.456', '5.000.000', '1,5', 'من 500 إلى 1000', 'عند الطلب', '0', '0 ريال', '1.2.3', '   ', '٤٥٠٠٫٤٦'];
      const prices: (number | null)[] = [null, 0.01, 1.5, 500, 1000, 4000, 4500.454, 4500.455, 4500.456, 4500.46, 5000, 100000000000];
      const disagree = new Map<string, boolean>();
      await owner!.query('BEGIN');
      try {
        for (const priceText of texts) {
          for (const price of prices) {
            await owner!.query('SAVEPOINT cell');
            let refusedBy = '';
            try {
              await owner!.query('UPDATE listings SET price_text = $1, price = $2 WHERE id = $3', [priceText, price, listing.id]);
            } catch (e) { refusedBy = `${(e as { code?: string }).code}:${(e as { constraint?: string }).constraint}`; }
            await owner!.query('ROLLBACK TO SAVEPOINT cell');
            const asked = await priceTextDisagrees(pool!, { priceText, price });
            const key = `${JSON.stringify(priceText)} / ${price}`;
            // Every price in the grid passes `listings_price_check`, so the table has one way to refuse a cell.
            assert.ok(refusedBy === '' || refusedBy === '23514:listings_check5', `${key}: refused by ${refusedBy}, not by the CHECK this question mirrors`);
            assert.equal(asked, refusedBy !== '', `${key}: the table ${refusedBy === '' ? 'accepts' : 'refuses'} this pair and priceTextDisagrees answers ${asked}`);
            disagree.set(key, asked);
          }
        }
      } finally { await owner!.query('ROLLBACK'); }
      assert.equal(disagree.size, texts.length * prices.length, 'a cell of the grid did not run');
      // The grid is not all one answer, and the cells that matter are pinned by hand, each worked out on paper: the words are «5000», 5000.00,
      // 4500.46 or 4500.456, and the column keeps two places, rounding half away from zero.
      for (const [key, want] of [
        ['"5000" / null', true], ['"5000" / 4000', true], ['"5000" / 5000', false], ['"٥٠٠٠" / 5000', false], ['"۵۰۰۰" / 5000', false], ['"5,000" / 5000', false],
        ['"4500.46" / 4500.454', true], ['"4500.46" / 4500.455', false], ['"4500.46" / 4500.456', false], ['"4500.46" / 4500.46', false],
        ['"4500.456" / 4500.454', true], ['"4500.456" / 4500.455', false], ['"4500.456" / 4500.46', false],
        ['"من 500 إلى 1000" / 1000', true], ['"من 500 إلى 1000" / 500', false],
        ['"عند الطلب" / null', false], ['"عند الطلب" / 1000', false], ['"0" / 1000', false], ['"0 ريال" / null', false], ['"1.2.3" / 1000', false],
        ['"   " / 1000', false], ['"5.000.000" / 4000', true],
      ] as [string, boolean][]) {
        assert.equal(disagree.get(key), want, `${key}: written out by hand`);
      }
      assert.ok([...disagree.values()].some((v) => v) && [...disagree.values()].some((v) => !v), 'the grid has only one kind of cell');
    } finally { await app.close(); }
  });

  test('S7: a price below a halala is `400 validation_failed` naming `/price`, on a create and on an edit; the prices a halala-keeping column can hold pass', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const uploadIds = [await uploaded(app)];
      const before = await rows();
      for (const price of [0.004, 0.0099, 0.005, 0, -1]) {
        const res = await post(app, body(uploadIds, { price }));
        assert.equal(res.statusCode, 400, `${price}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_failed');
        assert.ok((res.json().error.issues as string[]).some((i) => i.startsWith('/price ')), `${price}: the 400 does not name /price: ${res.body}`);
      }
      assert.equal(await rows(), before, 'a refused create left a row');
      // The floor's own words, and nothing more than the floor: a smaller number is refused, 0.01 is not.
      assert.deepEqual((await post(app, body(uploadIds, { price: 0.004 }))).json(), { error: { code: 'validation_failed', issues: ['/price must be >= 0.01'] } });
      const listing = await made(app, { price: 100 });
      const was = await snapshot(listing.id);
      const edit = await put(app, listing.id, body(listing.uploadIds, { title: 'حفار للبيع بعد التعديل', price: 0.004 }));
      assert.equal(edit.statusCode, 400, edit.body);
      assert.deepEqual(edit.json(), { error: { code: 'validation_failed', issues: ['/price must be >= 0.01'] } });
      assert.deepEqual(await snapshot(listing.id), was, 'a refused edit changed the row');
      // What passes, stored as the column keeps it: a halala, the prices a `multipleOf: 0.01` refuses over doubles (0.07, 19.99), a third
      // decimal the column rounds (4500.456 is 4500.46: never a 500), and the ceiling.
      for (const [price, stored] of [[0.01, '0.01'], [0.07, '0.07'], [19.99, '19.99'], [4500.46, '4500.46'], [4500.456, '4500.46'], [100000000000, '100000000000.00']] as [number, string][]) {
        const ok = await made(app, { price });
        assert.equal((await snapshot(ok.id)).price, stored, `${price}`);
      }
    } finally { await app.close(); }
  });
});
