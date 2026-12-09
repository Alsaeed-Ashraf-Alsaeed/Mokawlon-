// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E6S — a fraction in a whole-number question of a good is refused by name, written the way production writes it (POST and PUT
// through the routes, as a signed-in seller with a photograph) and read the way each person reads it, with THEIR OWN door.
//
// What is held, each through the door it names:
//   * CREATE and EDIT answer `400 {error:{code:'spec_not_whole', field:<the question's key>}}` for a fraction in an `integer` question
//     (`operatingHours`, `manufactureYear`) as a JSON number or a numeric string, name the FIRST such key in the sender's order, and
//     leave NO row and NO notice behind;
//   * THE NOTICE PROOF IS NOT VACUOUS. A moderator is told of a good by a digest deduped per moderator by title, 15 minutes and UNREAD
//     (0509), and of an edit that sends an approved good back by a notice that is never deduped (0507, `v_back`). So each refused arm
//     CLEARS the moderator's inbox first and asserts it empty, refuses, and asserts it still empty; and after the refusals a valid
//     write of the same body shows the very notice the refusal would have caused (exactly one digest on a create; exactly one
//     «عرض أُعيد إرساله للمراجعة» on an edit of an approved good), so «told nobody» is not green because the trigger was asleep;
//   * a whole number is kept (`4500`, `'4500.0'`), a `decimal` question keeps its fraction, and an out-of-range fraction is the silent
//     drop it always was (range first);
//   * EVERY READER still shows a fraction already stored: the public page, the seller's own copy, and the moderator's queue (a refused
//     reader would answer a read of a stored row with `400 spec_not_whole`);
//   * the check runs late, after the catalogue's own refusals: a body that is also `unknown_city` answers that 409 (documented).
//
// Every value, key and title is written out here by hand, never read from the constant under test.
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

// An excavator, for sale in its mode (goods B12a: its unit, a quantity, its price per that unit). Its machine block carries two INTEGER questions (`manufactureYear` 1950..2100, `operatingHours` 0..200000),
// its own block a DECIMAL one (`enginePowerHp`, 0..10000) and a boolean (`cabinAc`): the control kept by every save below, so a dropped
// answer is the filter's judgment and not a write that did not run.
const EXCAVATOR = { title: 'حفار للبيع', categoryKey: 'excavator', offerType: 'sale', unitKey: 'وحدة', quantity: 1, priceUnit: 'perUnit' };
const CONTROL = { cabinAc: true };
const body = (uploadIds: string[], over: Record<string, unknown> = {}) => ({ ...EXCAVATOR, cityId: city, price: 100, uploadIds, ...over });

const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const put = (app: Server, id: string, payload: object) => app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
const approve = (id: string) => owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
const stored = async (id: string) => (await owner!.query('SELECT specs FROM listings WHERE id = $1', [id])).rows[0].specs;
const rows = async () => Number((await owner!.query('SELECT count(*) AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n);
/** The moderator's whole inbox, every type, by title. A clean count: the moderator's notices are deleted first and asserted empty. */
const told = async () => (await owner!.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [mod.id])).rows.map((r) => r.title as string);
const clearMod = async () => { await owner!.query('DELETE FROM notifications WHERE account_id = $1', [mod.id]); assert.deepEqual(await told(), [], 'the moderator\'s inbox was not emptied'); };
const wire = (field: string) => ({ error: { code: 'spec_not_whole', field } });

/** A good written the way the app writes it, and approved at once (a create counts toward the seller's ten waiting goods). */
async function made(app: Server, specs: Record<string, unknown>): Promise<{ id: string; uploadIds: string[] }> {
  const uploadIds = [await uploaded(app)];
  const r = await post(app, body(uploadIds, { specs }));
  assert.equal(r.statusCode, 200, `the create was refused: ${r.body}`);
  await approve(r.json().id);
  return { id: r.json().id as string, uploadIds };
}

describe('a fraction in a whole-number question of a good (goods E6S)', () => {
  test('CREATE: refused by name, no row and no notice; then the same body with a whole number writes, and the moderator is told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const uploadIds = [await uploaded(app)];
      await clearMod();
      const before = await rows();
      for (const [specs, field] of [
        [{ ...CONTROL, operatingHours: 4500.5 }, 'operatingHours'],
        [{ ...CONTROL, operatingHours: '4500.5' }, 'operatingHours'],
        [{ ...CONTROL, manufactureYear: 2018.7 }, 'manufactureYear'],
        [{ manufactureYear: 2018.7, operatingHours: 4500.5 }, 'manufactureYear'],
        [{ operatingHours: 4500.5, manufactureYear: 2018.7 }, 'operatingHours'],
      ] as [Record<string, unknown>, string][]) {
        const res = await post(app, body(uploadIds, { specs }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(specs)}: ${res.body}`);
        assert.deepEqual(res.json(), wire(field), `${JSON.stringify(specs)}: the wire body`);
      }
      assert.equal(await rows(), before, 'a refused create left a row');
      assert.deepEqual(await told(), [], 'a refused create told the moderator');
      // THE POSITIVE CONTROL, on the same trigger and the same body but whole: one digest, so the silence above was the refusal's.
      const ok = await post(app, body(uploadIds, { specs: { ...CONTROL, operatingHours: 4500, manufactureYear: 2018 } }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(await rows(), before + 1);
      assert.deepEqual(await told(), [DIGEST], 'CONTROL: a created good must tell the moderator exactly once, or «told nobody» above proves nothing');
      assert.deepEqual(await stored(ok.json().id), { ...CONTROL, operatingHours: 4500, manufactureYear: 2018 });
      await approve(ok.json().id);
    } finally { await app.close(); }
  });

  test('EDIT of an approved good: refused by name, the row byte for byte as it was, nobody told; then a whole-number edit writes and sends it back for review, told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const listing = await made(app, { ...CONTROL, operatingHours: 4500 });
      await clearMod();
      const snapshot = async () => (await owner!.query(
        `SELECT title, status::text AS status, specs, updated_at, reviewed_at FROM listings WHERE id = $1`, [listing.id])).rows[0];
      const was = await snapshot();
      assert.equal(was.status, 'approved');
      for (const [specs, field] of [
        [{ ...CONTROL, operatingHours: 4500.5 }, 'operatingHours'],
        [{ ...CONTROL, operatingHours: '4500.5' }, 'operatingHours'],
        [{ ...CONTROL, manufactureYear: 2018.7 }, 'manufactureYear'],
      ] as [Record<string, unknown>, string][]) {
        const res = await put(app, listing.id, body(listing.uploadIds, { title: 'حفار للبيع بعد التعديل', specs }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(specs)}: ${res.body}`);
        assert.deepEqual(res.json(), wire(field), `${JSON.stringify(specs)}: the wire body`);
      }
      assert.deepEqual(await snapshot(), was, 'a refused edit changed the row');
      assert.deepEqual(await told(), [], 'a refused edit told the moderator');
      // THE POSITIVE CONTROL: the same edit, whole. An approved good that changes goes back to the queue and says so, never deduped.
      const ok = await put(app, listing.id, body(listing.uploadIds, { title: 'حفار للبيع بعد التعديل', specs: { ...CONTROL, operatingHours: 4600 } }));
      assert.equal(ok.statusCode, 200, ok.body);
      const now = await snapshot();
      assert.deepEqual([now.title, now.status, now.specs], ['حفار للبيع بعد التعديل', 'pending', { ...CONTROL, operatingHours: 4600 }]);
      assert.deepEqual(await told(), [BACK], 'CONTROL: an edit that sends an approved good back must tell the moderator exactly once, or «told nobody» above proves nothing');
    } finally { await app.close(); }
  });

  test('a whole number is kept however it is written; a `decimal` question keeps its fraction; an out-of-range fraction is dropped, not refused', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The control for the decimal row is the catalogue's own word, read from the database and not assumed.
      const kinds = (await owner!.query(
        `SELECT key, kind FROM spec_fields WHERE catalogue = 'listing' AND owner_key IN ('excavator', 'MACHINE')
          AND key IN ('enginePowerHp', 'operatingHours', 'manufactureYear') ORDER BY key`)).rows;
      assert.deepEqual(kinds, [
        { key: 'enginePowerHp', kind: 'decimal' }, { key: 'manufactureYear', kind: 'integer' }, { key: 'operatingHours', kind: 'integer' }]);
      const whole = await made(app, { ...CONTROL, operatingHours: 4500, manufactureYear: '2018.0' });
      assert.deepEqual(await stored(whole.id), { ...CONTROL, operatingHours: 4500, manufactureYear: 2018 }, '4500 and \'2018.0\' are whole numbers');
      const text = await made(app, { ...CONTROL, operatingHours: '4500.0' });
      assert.deepEqual(await stored(text.id), { ...CONTROL, operatingHours: 4500 }, '\'4500.0\' is stored as the number 4500');
      const decimal = await made(app, { ...CONTROL, enginePowerHp: 450.5 });
      assert.deepEqual(await stored(decimal.id), { ...CONTROL, enginePowerHp: 450.5 }, 'a decimal question lost its fraction');
      // Range first: 2100.5 and 1949.5 are outside 1950..2100, so they are the silent drop they always were (200, the key gone).
      for (const out of [2100.5, 1949.5]) {
        const dropped = await made(app, { ...CONTROL, manufactureYear: out });
        assert.deepEqual(await stored(dropped.id), CONTROL, `${out} was kept, or refused, or took the neighbouring answer with it`);
      }
      // And the edge inside the range IS refused: 2099.5.
      const uploadIds = [await uploaded(app)];
      const edge = await post(app, body(uploadIds, { specs: { ...CONTROL, manufactureYear: 2099.5 } }));
      assert.deepEqual([edge.statusCode, edge.json()], [400, wire('manufactureYear')]);
    } finally { await app.close(); }
  });

  test('EVERY READER shows a fraction already stored: the public page, the seller\'s own copy and the moderator\'s queue (never a 400 spec_not_whole)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const fraction = { ...CONTROL, operatingHours: 4500.5, manufactureYear: 2018.7 };
      // What an older writer stored: put straight in by the owner role, as the loader writes `specs` verbatim.
      const live = await made(app, { ...CONTROL, operatingHours: 4500 });
      await owner!.query('UPDATE listings SET specs = $2::jsonb WHERE id = $1', [live.id, JSON.stringify(fraction)]);
      await approve(live.id); // a change to an approved good sends it back to the queue, even by the owner role
      assert.deepEqual(await stored(live.id), fraction, 'the fixture did not store the fraction, so the readers below judge nothing');
      const page = await app.inject({ method: 'GET', url: `/api/v1/listings/${live.id}`, headers: APP });
      assert.equal(page.statusCode, 200, page.body);
      assert.deepEqual(page.json().specs, fraction, 'the public page refused or rewrote a stored fraction');
      const mine = await app.inject({ method: 'GET', url: `/api/v1/me/listings/${live.id}`, headers: me.headers });
      assert.equal(mine.statusCode, 200, mine.body);
      assert.deepEqual(mine.json().specs, fraction, 'the seller\'s own copy refused or rewrote a stored fraction');
      // The queue, for a good still waiting: made by the route (so it is pending), then the fraction put in.
      const uploadIds = [await uploaded(app)];
      const waiting = await post(app, body(uploadIds, { specs: { ...CONTROL, operatingHours: 4500 } }));
      assert.equal(waiting.statusCode, 200, waiting.body);
      const id = waiting.json().id as string;
      await owner!.query('UPDATE listings SET specs = $2::jsonb WHERE id = $1', [id, JSON.stringify(fraction)]);
      for (const tab of ['', '?status=all']) {
        const q = await app.inject({ method: 'GET', url: `/api/v1/admin/listings${tab}`, headers: mod.headers });
        assert.equal(q.statusCode, 200, `the queue${tab}: ${q.body}`);
        const row = (q.json().items as { id: string; specs: unknown }[]).find((x) => x.id === id);
        assert.ok(row, `the queue${tab} does not list the waiting good`);
        assert.deepEqual(row.specs, fraction, `the queue${tab} refused or rewrote a stored fraction`);
      }
      await approve(id);
    } finally { await app.close(); }
  });

  test('THE POSITION, documented: the check runs after the catalogue\'s own refusals, so a body that is also an unknown city answers that 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const uploadIds = [await uploaded(app)];
      const res = await post(app, body(uploadIds, { cityId: 32000, specs: { operatingHours: 4500.5 } }));
      assert.deepEqual([res.statusCode, res.json().error], [409, { code: 'conflict', reason: 'unknown_city', field: 'cityId' }]);
    } finally { await app.close(); }
  });
});
