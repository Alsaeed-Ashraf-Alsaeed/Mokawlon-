// منصة مقاولون — U1 and U2 over HTTP, against the database, with a store that is not there (19a).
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
const UPLOADER = '+966552170065';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;

/** A store that answers what the test tells it, and remembers what it was asked. */
function fakeStore(objects: Map<string, StoredObject>, refuse?: 'sign' | 'head' | 'move' | 'delete' | 'settle') {
  const signed: { key: string; contentType: string; bytes: number }[] = [];
  const headed: string[] = [];
  const deleted: string[] = [];
  const moved: { from: string; to: string; contentType: string }[] = [];
  const settled: { key: string; contentType: string; rowOpen: boolean }[] = [];
  const store: ObjectStore = {
    name: 'fake',
    async delete(key) { if (refuse === 'delete') throw new Error('AccessDenied'); deleted.push(key); objects.delete(key); },
    async move(from, to, contentType) {
      if (refuse === 'move') throw new Error('the store would not copy');
      // The type goes with it: the store sets that and its own policy, nothing the uploader sent (59c-1).
      moved.push({ from, to, contentType });
      // Inside the store: the bytes arrive at `to` and are gone from `from`, as the contract says.
      const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); }
    },
    async settle(key, contentType) {
      if (refuse === 'settle') throw new Error('the store would not copy');
      if (!objects.has(key)) throw new Error('NoSuchKey');
      // Whether the row still said "not done" when the store was asked: settle comes FIRST, so no
      // reader's signed GET — which needs a completed row — can reach an unsettled object (59d).
      const row = (await owner!.query('SELECT completed_at FROM uploads WHERE object_key = $1', [key])).rows[0];
      settled.push({ key, contentType, rowOpen: row !== undefined && row.completed_at === null });
    },
    async signPut(key, contentType, bytes) {
      if (refuse === 'sign') throw new Error('the store would not sign');
      signed.push({ key, contentType, bytes });
      return { url: `https://store.test/${key}?sig=x`, headers: { 'content-type': contentType }, expiresInSeconds: 600 };
    },
    async head(key) { if (refuse === 'head') throw new Error('the store is away'); headed.push(key); return objects.get(key) ?? null; },
    publicUrl: (key) => `https://files.mokawlon.com/${key}`,
  };
  return { store, signed, headed, deleted, moved, settled };
}

async function clean(): Promise<void> {
  // '127.0.0.1' too: the sign-in's per-address meter is shared by every test file, and a
  // run that leaves it full makes the NEXT file's sign-in fail as token_invalid.
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'",
    [UPLOADER]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [UPLOADER]);
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [UPLOADER]);
}
/** Signed in ONCE for the file: a sign-in per test spends the number's ten codes a day, and
 *  the later tests then had no code to verify (measured — they read as token_invalid). */
let me: { id: string; headers: Record<string, string> };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 5), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool! });
    me = await signIn(first);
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

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
async function signIn(app: ReturnType<typeof buildServer>) {
  const id = (await owner!.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'رافع', true)
     ON CONFLICT (phone) DO UPDATE SET name = 'رافع' RETURNING id`, [UPLOADER])).rows[0].id as string;
  await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [UPLOADER]);
  await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: UPLOADER }, headers: APP });
  const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: UPLOADER, code: sent.get(UPLOADER) }, headers: APP })).json();
  return { id, headers: { ...APP, authorization: `Bearer ${me.accessToken}` } };
}

describe('uploading a file (19a)', () => {
  test('with no store, both routes are 503 and nothing is signed', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool! });
    const sign = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 100 }, headers: me.headers });
    assert.deepEqual([sign.statusCode, sign.json()], [503, { error: { code: 'not_configured' } }]);
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/01890a5d-ac96-774b-bcce-b30209a00001/complete`, headers: me.headers });
    assert.equal(done.statusCode, 503);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE account_id = $1', [me.id])).rows[0].count), 0);
    await app.close();
  });

  test('sign then complete: the store is asked for the key the DATABASE minted, and the answer is the store\'s', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, signed, headed, moved, settled } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const sign = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'IMAGE/WEBP', bytes: 4096 }, headers: me.headers });
    assert.equal(sign.statusCode, 200);
    const { id, upload } = sign.json();
    // The key was the database's, and the signature is for it and for what was asked.
    const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
    const key = row.object_key;
    assert.deepEqual(signed, [{ key, contentType: 'image/webp', bytes: 4096 }]);
    assert.equal(upload.url, `https://store.test/${key}?sig=x`);
    // THE CLIENT PUTS SOMEWHERE PRIVATE (0233): the public address is where it lands, later.
    assert.match(key, new RegExp(`^incoming/${me.id}/`));
    assert.match(row.public_key, /^public\/images\//);

    // Nothing sent yet.
    const early = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([early.statusCode, early.json()], [409, { error: { code: 'conflict', reason: 'nothing_uploaded' } }]);
    // Something else sent: refused, and the row stays unfinished.
    objects.set(key, { bytes: 8_000_000, contentType: 'image/webp' });
    const wrong = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([wrong.statusCode, wrong.json()], [409, { error: { code: 'conflict', reason: 'not_what_was_signed' } }]);
    assert.equal((await owner!.query('SELECT completed_at FROM uploads WHERE id = $1', [id])).rows[0].completed_at, null);
    // A REFUSAL MOVES NOTHING — the whole point of 0233. The bytes are still where only a
    // signed GET could reach them, and the public address has never existed.
    assert.deepEqual(moved, []);
    assert.equal(objects.has(row.public_key), false);
    // What was signed: moved, and then recorded at the address the store serves it at.
    objects.set(key, { bytes: 4096, contentType: 'image/webp' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: `https://files.mokawlon.com/${row.public_key}` }]);
    // The type the DATABASE signed — lowercased at U1 — not the client's spelling of it.
    assert.deepEqual(moved, [{ from: key, to: row.public_key, contentType: 'image/webp' }]);
    assert.equal(objects.has(key), false, 'nothing is left in the private prefix');
    // Three heads on the private key (nothing there, wrong thing there, right thing there),
    // and one on the public key for the attempt that found nothing: the retry path looking
    // for an object a previous call might already have moved.
    assert.deepEqual(headed, [key, row.public_key, key, key]);
    assert.deepEqual(settled, [], 'a public image is given its metadata at the move, not settled where it was signed');
    await app.close();
  });

  test('a document keeps no public address, and a type or size nobody serves is refused by name', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, settled, moved } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const sign = (payload: object) => app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload, headers: me.headers });
    assert.equal((await sign({ kind: 'public_image', contentType: 'image/gif', bytes: 10 })).statusCode, 415);
    assert.equal((await sign({ kind: 'public_image', contentType: 'application/pdf', bytes: 10 })).statusCode, 415);
    assert.equal((await sign({ kind: 'public_image', contentType: 'image/webp', bytes: 8_388_609 })).statusCode, 400, 'the schema bounds the size');
    assert.equal((await sign({ kind: 'nowhere', contentType: 'image/webp', bytes: 10 })).statusCode, 400);
    const doc = await sign({ kind: 'verification_doc', contentType: 'application/pdf', bytes: 2048 });
    assert.equal(doc.statusCode, 200);
    const { id } = doc.json();
    const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0].object_key;
    assert.match(key, new RegExp(`^verification/${me.id}/`));
    // Not what was signed: refused, and NOTHING SETTLED (59d) — the check comes first for a private kind too.
    objects.set(key, { bytes: 2047, contentType: 'application/pdf' });
    const wrong = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([wrong.statusCode, wrong.json()], [409, { error: { code: 'conflict', reason: 'not_what_was_signed' } }]);
    assert.deepEqual(settled, []);
    // What was signed — the store echoing a parameter — is settled IN PLACE with the signed type,
    // before the row says it is done, and never moved.
    objects.set(key, { bytes: 2048, contentType: 'application/pdf; charset=binary' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: null }]);
    assert.deepEqual(settled, [{ key, contentType: 'application/pdf', rowOpen: true }], 'settled with the signed type, while the row was still open');
    assert.deepEqual(moved, []);
    await app.close();
  });

  test('somebody else\'s upload id is a 404, and the store is never asked about it', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, headed } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    // A row belonging to somebody else entirely.
    const stranger = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170062', 'غريب', true)
       ON CONFLICT (phone) DO UPDATE SET name = 'غريب' RETURNING id`)).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes)
       VALUES ($1, 'public_image', 'public/images/theirs.webp', 'image/webp', 10) RETURNING id`, [stranger])).rows[0].id;
    try {
      const out = await app.inject({ method: 'POST', url: `/api/v1/uploads/${theirs}/complete`, headers: me.headers });
      assert.deepEqual([out.statusCode, out.json()], [404, { error: { code: 'not_found' } }]);
      assert.deepEqual(headed, [], 'the store was asked about another account\'s key');
    } finally {
      await owner!.query('DELETE FROM accounts WHERE id = $1', [stranger]);
    }
    await app.close();
  });

  test('a store that will not answer is store_unavailable, not not_configured (19a, mokawlon-a0)', async (t) => {
    if (needDb(t)) return;
    const { store } = fakeStore(new Map(), 'sign');
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const out = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 100 }, headers: me.headers });
    assert.deepEqual([out.statusCode, out.json()], [503, { error: { code: 'store_unavailable' } }]);
    await app.close();
  });

  test('a type with parameters still completes: the media type is what was signed', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, moved } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
    // MinIO echoes what the client PUT, parameters and all.
    objects.set(row.object_key, { bytes: 64, contentType: 'image/webp; charset=utf-8' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json().done], [200, true]);
    // And the public copy is given the SIGNED type, not the echo (59c-1).
    assert.deepEqual(moved, [{ from: row.object_key, to: row.public_key, contentType: 'image/webp' }]);
    await app.close();
  });

  test('a store that will not move is 503, and the bytes stay private (0233)', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, moved } = fakeStore(objects, 'move');
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
    objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
    const out = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([out.statusCode, out.json()], [503, { error: { code: 'store_unavailable' } }]);
    assert.deepEqual(moved, []);
    // The row is unfinished and still names the private address, so the sweep will clear it.
    const after = (await owner!.query('SELECT object_key, completed_at FROM uploads WHERE id = $1', [id])).rows[0];
    assert.deepEqual([after.object_key, after.completed_at], [row.object_key, null]);
    assert.equal(objects.has(row.public_key), false);
    await app.close();
  });

  test('a store that will not settle is 503, and the document stays unfinished (59d)', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store } = fakeStore(objects, 'settle');
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'stage_evidence', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0].object_key;
    objects.set(key, { bytes: 64, contentType: 'image/webp' });
    const r = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([r.statusCode, r.json()], [503, { error: { code: 'store_unavailable' } }]);
    assert.equal((await owner!.query('SELECT completed_at FROM uploads WHERE id = $1', [id])).rows[0].completed_at, null,
      'completed with the uploader\'s headers still on the object');
    await app.close();
  });

  test('U2 is retryable across a crash between the move and the completion (0233)', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, moved, headed } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 128 }, headers: me.headers })).json();
    const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
    // THE STATE A CRASH LEAVES: the move happened, the row was never promoted. The bytes are
    // at the public address and gone from the private one — which is not "nothing uploaded",
    // it is the same upload one step further on, and the caller may simply ask again.
    objects.set(row.public_key, { bytes: 128, contentType: 'image/webp' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: `https://files.mokawlon.com/${row.public_key}` }]);
    assert.deepEqual(moved, [], 'nothing is moved twice');
    assert.deepEqual(headed, [row.object_key, row.public_key]);
    // And what the store reports at the public address is still judged: a second signature
    // whose moved object is the wrong size is refused there too.
    const second = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 128 }, headers: me.headers })).json();
    const row2 = (await owner!.query('SELECT public_key FROM uploads WHERE id = $1', [second.id])).rows[0];
    objects.set(row2.public_key, { bytes: 129, contentType: 'image/webp' });
    const bad = await app.inject({ method: 'POST', url: `/api/v1/uploads/${second.id}/complete`, headers: me.headers });
    assert.deepEqual([bad.statusCode, bad.json()], [409, { error: { code: 'conflict', reason: 'not_what_was_signed' } }]);
    await app.close();
  });

  test('asking whether it has arrived is charged, and a flood of misses is refused (0234)', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, headed } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    // THE MISS PATH IS THE EXPENSIVE ONE (mokawlon-a0, 19b, measured): nothing was ever PUT,
    // so each call asks the store twice — where it was signed, then where it would have
    // landed — and before 0234 nothing counted those.
    // A DELTA, not a total: this file signs in once and shares one account, so earlier tests
    // have already spent this meter — the same shape that made one of a0's own probe arms
    // measure nothing (19a, low 1).
    const spent = async () => Number((await owner!.query(
      "SELECT coalesce(day_count, 0) AS n FROM rate_limits WHERE scope = 'uploads_complete' AND key = $1",
      [me.id])).rows[0]?.n ?? 0);
    const before = await spent();
    const miss = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([miss.statusCode, miss.json()], [409, { error: { code: 'conflict', reason: 'nothing_uploaded' } }]);
    assert.equal(headed.length, 2, 'the miss path costs two store calls, which is why it is metered');
    assert.equal(await spent(), before + 1, 'the call was not charged');
    // At the ceiling: refused before the store is asked anything at all.
    await owner!.query(
      "UPDATE rate_limits SET day_count = 300, day_stamp = (now() AT TIME ZONE 'Asia/Riyadh')::date"
      + " WHERE scope = 'uploads_complete' AND key = $1", [me.id]);
    const shut = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([shut.statusCode, shut.json()], [429, { error: { code: 'daily_limit' } }]);
    assert.equal(headed.length, 2, 'a refused call must not reach the store');
    await owner!.query("DELETE FROM rate_limits WHERE scope = 'uploads_complete' AND key = $1", [me.id]);
    await app.close();
  });

  test('the sweep removes BOTH addresses of an unfinished public image (0233)', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const objects = new Map<string, StoredObject>();
    const { store, deleted } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
    // The crash state again, and now nobody retries: an object sits at the PUBLIC address
    // with a row that names the private one. It is the public copy that must not survive.
    objects.set(row.public_key, { bytes: 64, contentType: 'image/webp' });
    await owner!.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [id]);
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      const out = await sweepUploads(worker, store);
      assert.deepEqual([out.swept, out.failed], [1, 0]);
      assert.deepEqual(deleted, [row.object_key, row.public_key]);
      assert.equal(objects.has(row.public_key), false, 'the public copy is gone');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = $1', [id])).rows[0].count), 0);
    } finally {
      await worker.end();
    }
    await app.close();
  });

  // 19c — the picture (0235). It lives here rather than beside the other /me routes because
  // a profile photo IS an upload: the only thing the route accepts is the id of one.
  test('a finished upload becomes the picture, and the one it replaces is let go and swept', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const objects = new Map<string, StoredObject>();
    const { store, deleted } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    /** U1, the client's PUT, and U2 — the whole way a picture legitimately arrives. */
    const uploaded = async () => {
      const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
      const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
      objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
      const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
      assert.equal(done.statusCode, 200, 'the fixture never completed, so this would measure nothing');
      return { id, url: done.json().url as string, key: row.public_key as string };
    };

    const first = await uploaded();
    const set = await app.inject({ method: 'PUT', url: '/api/v1/me/photo', payload: { uploadId: first.id }, headers: me.headers });
    assert.equal(set.statusCode, 200);
    // The row as it now is, in the same transaction — not the client's guess.
    assert.equal(set.json().imageUrl, first.url);
    assert.equal((await owner!.query('SELECT image_url FROM accounts WHERE id = $1', [me.id])).rows[0].image_url, first.url);

    const second = await uploaded();
    const swap = await app.inject({ method: 'PUT', url: '/api/v1/me/photo', payload: { uploadId: second.id }, headers: me.headers });
    assert.equal(swap.json().imageUrl, second.url);
    const detached = (await owner!.query('SELECT detached_at FROM uploads WHERE id = $1', [first.id])).rows[0].detached_at;
    assert.ok(detached, 'the replaced picture would be served for ever');

    // AN HOUR OF GRACE, then the object goes. A page somebody has open is still showing it.
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      await sweepUploads(worker, store);
      assert.ok(objects.has(first.key), 'the old picture was yanked out of a screen being looked at');
      await owner!.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [first.id]);
      const out = await sweepUploads(worker, store);
      assert.equal(out.failed, 0);
      assert.ok(deleted.includes(first.key), 'the replaced object is still in the store');
      assert.equal(objects.has(second.key), true, 'the sweep took the picture in use');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = $1', [first.id])).rows[0].count), 0);
      // The account kept its picture while its predecessor was removed.
      assert.equal((await owner!.query('SELECT image_url FROM accounts WHERE id = $1', [me.id])).rows[0].image_url, second.url);
    } finally {
      await worker.end();
    }

    // And off entirely.
    const off = await app.inject({ method: 'DELETE', url: '/api/v1/me/photo', headers: me.headers });
    assert.deepEqual([off.statusCode, off.json().imageUrl], [200, '']);
    await app.close();
  });

  test('the picture must be a finished upload of the caller\'s own', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    // Signed but never sent: theirs, and not ready — a 409 they can act on, not a 404.
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const early = await app.inject({ method: 'PUT', url: '/api/v1/me/photo', payload: { uploadId: id }, headers: me.headers });
    assert.deepEqual([early.statusCode, early.json()], [409, { error: { code: 'conflict', reason: 'upload_not_complete' } }]);
    // An id that is nobody's, and a body that is a URL rather than an id.
    const nobody = await app.inject({ method: 'PUT', url: '/api/v1/me/photo', payload: { uploadId: '01890a5d-ac96-774b-bcce-b30209a00999' }, headers: me.headers });
    assert.deepEqual([nobody.statusCode, nobody.json()], [404, { error: { code: 'not_found' } }]);
    for (const payload of [{ imageUrl: 'https://elsewhere.example/tracker.gif' }, { uploadId: 'https://elsewhere.example/x.webp' }, {}]) {
      assert.equal((await app.inject({ method: 'PUT', url: '/api/v1/me/photo', payload, headers: me.headers })).statusCode, 400,
        `the route accepted ${JSON.stringify(payload)}`);
    }
    // PATCH /me still refuses the field outright, so there is one door and not two.
    assert.equal((await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { imageUrl: 'https://elsewhere.example/x.webp' }, headers: me.headers })).statusCode, 400);
    await app.close();
  });

  // 19d — the portfolio (0237). Here for the same reason the photo is: what a client sends is
  // an upload id, so the whole path runs through U1/U2.
  test('past work is published from uploads, listed back, and removing it lets the picture go', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const objects = new Map<string, StoredObject>();
    const { store, deleted } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const uploaded = async () => {
      const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
      const row = (await owner!.query('SELECT object_key, public_key FROM uploads WHERE id = $1', [id])).rows[0];
      objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
      const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
      assert.equal(done.statusCode, 200, 'the fixture never completed, so this would measure nothing');
      return { id, url: done.json().url as string, key: row.public_key as string };
    };
    // This account signed up as a customer, so the portfolio door refuses it until it has a
    // contractor profile — which is itself one of the rules under test.
    const noProfile = await uploaded();
    const refused = await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload: { uploadIds: [noProfile.id] }, headers: me.headers });
    assert.deepEqual([refused.statusCode, refused.json()], [409, { error: { code: 'conflict', reason: 'not_a_contractor' } }]);
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);

    const a = await uploaded(); const b = await uploaded();
    const made = await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload: { uploadIds: [b.id, a.id], title: 'مجلس', note: 'تشطيب', completedOn: '2026-03-01' }, headers: me.headers });
    // ONE project of two pictures (PORTFOLIO-GALLERY, 0365), where each picture made a project of its own.
    // Sent newest first (REVIEW-GAL F3): an order taken from the uploads' age would come back [a, b].
    assert.deepEqual([made.statusCode, made.json()], [200, { added: 1 }]);
    const c = await uploaded();
    const second = await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload: { uploadIds: [c.id], title: 'مطبخ', note: 'تركيب' }, headers: me.headers });
    assert.deepEqual([second.statusCode, second.json()], [200, { added: 1 }]);
    // A picture already in a project, as its cover or as one of its photos, is refused by name.
    for (const used of [a.id, b.id]) {
      const again = await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload: { uploadIds: [used] }, headers: me.headers });
      assert.deepEqual([again.statusCode, again.json()], [409, { error: { code: 'conflict', reason: 'already_used' } }], `reused ${used === b.id ? 'cover' : 'photo'}`);
    }

    // SOMEBODY ELSE'S WORK, so the list has something to leak. The read policy on this table
    // shows the app role every row that is not hidden (0201's `NOT is_hidden`), so RLS does NOT
    // scope the owner's list to the owner — the WHERE clause in the query is the only layer —
    // and a test with one account's rows in it cannot tell the difference. Measured (when the
    // policy was still USING (true)): dropping that WHERE left this file green until this row existed.
    // Made fresh, not upserted: a run that died before its cleanup would otherwise leave the
    // row behind and the insert below would collide on (account_id, image_url).
    await owner!.query("DELETE FROM accounts WHERE phone = '+966552170075'");
    const stranger = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170075', 'غريب', true) RETURNING id`)).rows[0].id;
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [stranger]);
    await owner!.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       VALUES ($1, 1, 'ليس لي', 'https://files.mokawlon.com/public/images/stranger.webp')`, [stranger]);

    const list = await app.inject({ method: 'GET', url: '/api/v1/me/portfolio', headers: me.headers });
    assert.equal(list.statusCode, 200);
    const items = list.json().items as { id: string; imageUrl: string; photos: string[]; title: string; completedOn: string }[];
    assert.ok(!items.some((i) => i.title === 'ليس لي'), 'the list published another account\'s portfolio');
    assert.deepEqual(items.map((i) => i.imageUrl), [b.url, c.url]);
    assert.deepEqual(items.map((i) => i.title), ['مجلس', 'مطبخ']);
    // Every picture, the cover first, in the order sent; a one-picture project is [cover].
    assert.deepEqual(items.map((i) => i.photos), [[b.url, a.url], [c.url]]);
    assert.equal(items[0].completedOn, '2026-03-01', 'a date came back as something other than a day');

    // B6 (GALLERY-EDIT, 0368): the owner's list says which upload is behind each picture, and an edit sends it back as
    // one ordered list. A new picture, a new cover, the old order changed; then back, and the one dropped is let go.
    type Gallery = { uploadId: string | null; url: string }[];
    assert.deepEqual((items[0] as unknown as { gallery: Gallery }).gallery, [{ uploadId: b.id, url: b.url }, { uploadId: a.id, url: a.url }]);
    const d = await uploaded();
    const edit = (id: string, photos: unknown) => app.inject({ method: 'PUT', url: `/api/v1/me/portfolio/${id}/photos`, payload: { photos }, headers: me.headers });
    const edited = await edit(items[0].id, [{ uploadId: a.id }, { uploadId: d.id }, { uploadId: b.id }]);
    assert.deepEqual([edited.statusCode, edited.json()], [200, { photos: 3 }]);
    const relisted = (await app.inject({ method: 'GET', url: '/api/v1/me/portfolio', headers: me.headers })).json().items as typeof items;
    assert.deepEqual([relisted[0].imageUrl, relisted[0].photos], [a.url, [a.url, d.url, b.url]]);
    const back = await edit(items[0].id, [{ uploadId: b.id }, { uploadId: a.id }]);
    assert.deepEqual([back.statusCode, back.json()], [200, { photos: 2 }]);
    assert.equal((await owner!.query('SELECT detached_at IS NOT NULL AS gone FROM uploads WHERE id = $1', [d.id])).rows[0].gone, true,
      'the picture the edit dropped was not let go');
    // Somebody else's project is 404, as B5; an echoed read entry ({uploadId, url}) is refused, not guessed (photo-schema.ts).
    const theirs = (await owner!.query('SELECT id FROM contractor_portfolio WHERE account_id = $1', [stranger])).rows[0].id;
    assert.equal((await edit(theirs, [{ uploadId: a.id }])).statusCode, 404);
    assert.equal((await edit(items[0].id, [{ uploadId: a.id, url: a.url }])).statusCode, 400);
    assert.equal((await edit(items[0].id, [])).statusCode, 400, 'a project with no cover');
    const used = await edit(items[0].id, [{ uploadId: b.id }, { uploadId: c.id }]);
    assert.deepEqual([used.statusCode, used.json()], [409, { error: { code: 'conflict', reason: 'already_used', field: 'photos' } }]);
    // One upload in two spellings passes `uniqueItems` (it compares strings) and is the door's to refuse, by name.
    const caps = await edit(items[0].id, [{ uploadId: b.id }, { uploadId: b.id.toUpperCase() }]);
    assert.deepEqual([caps.statusCode, caps.json()], [422, { error: { code: 'duplicate_photo', field: 'photos' } }]);

    // Removing a project lets EVERY picture of it go; the worker removes the objects an hour later.
    const gone = await app.inject({ method: 'DELETE', url: `/api/v1/me/portfolio/${items[0].id}`, headers: me.headers });
    assert.equal(gone.statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/portfolio/${items[0].id}`, headers: me.headers })).statusCode, 404);
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      // Both were let go by B5 itself, not by a day of nothing holding them (0365 reads them before the cascade).
      const letGo = (await owner!.query('SELECT id FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL ORDER BY id', [[a.id, b.id, c.id]])).rows.map((r) => r.id);
      assert.deepEqual(letGo, [a.id, b.id].sort(), 'B5 did not let go of every picture of the project');
      await owner!.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = ANY($1)", [[a.id, b.id]]);
      await sweepUploads(worker, store);
      assert.ok(deleted.includes(a.key), 'the removed project\'s cover is still served');
      assert.ok(deleted.includes(b.key), 'the removed project\'s second picture is still served');
      assert.equal(objects.has(c.key), true, 'the sweep took a picture that is still published');
    } finally {
      await worker.end();
    }
    // The row that is still there kept its picture.
    assert.deepEqual(((await app.inject({ method: 'GET', url: '/api/v1/me/portfolio', headers: me.headers })).json().items as { imageUrl: string }[]).map((i) => i.imageUrl), [c.url]);
    await owner!.query('DELETE FROM contractor_portfolio WHERE account_id = $1', [me.id]);
    await owner!.query("DELETE FROM accounts WHERE phone = '+966552170075'");
    await app.close();
  });

  test('the portfolio refuses a picture that is not the caller\'s, and a body that is not ids', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    // Signed but never sent, and an id that is nobody's: one answer for both.
    const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    for (const uploadIds of [[id], ['01890a5d-ac96-774b-bcce-b30209a00999']]) {
      const out = await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload: { uploadIds }, headers: me.headers });
      assert.deepEqual([out.statusCode, out.json()], [409, { error: { code: 'conflict', reason: 'unknown_photo' } }]);
    }
    // The schema refuses a URL, an empty list, eleven, duplicates and an unknown field.
    const eleven = Array.from({ length: 11 }, (_, i) => `01890a5d-ac96-774b-bcce-b30209a0${String(i).padStart(4, '0')}`);
    for (const payload of [{ uploadIds: ['https://elsewhere.example/x.webp'] }, { uploadIds: [] },
                           { uploadIds: eleven }, { uploadIds: [id, id] },
                           { uploadIds: [id], imageUrl: 'https://elsewhere.example/x.webp' },
                           { uploadIds: [id], completedOn: 'yesterday' }]) {
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/me/portfolio', payload, headers: me.headers })).statusCode, 400,
        `the route accepted ${JSON.stringify(payload)}`);
    }
    assert.equal(Number((await owner!.query('SELECT count(*) FROM contractor_portfolio WHERE account_id = $1', [me.id])).rows[0].count), 0);
    await app.close();
  });

  test('the worker sweeps a signature nobody finished: the OBJECT first, then the row', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const objects = new Map<string, StoredObject>();
    const { store, deleted } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const abandoned = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json().id;
    const kept = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
    const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [abandoned])).rows[0].object_key;
    objects.set(key, { bytes: 900_000, contentType: 'text/html' });
    // The finished one, and a fresh unfinished one: neither is the sweep's.
    const keptKey = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [kept.id])).rows[0].object_key;
    objects.set(keptKey, { bytes: 64, contentType: 'image/webp' });
    await app.inject({ method: 'POST', url: `/api/v1/uploads/${kept.id}/complete`, headers: me.headers });
    const fresh = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'chat_image', contentType: 'image/png', bytes: 10 }, headers: me.headers })).json().id;
    await owner!.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [abandoned]);

    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      const out = await sweepUploads(worker, store);
      assert.deepEqual(out, { swept: 1, failed: 0 });
      // BOTH addresses of a public image (0233): the private one it was signed into, and the
      // public one a crashed move could have left it at. `delete` is idempotent, so removing
      // an address nothing reached is one call and not an error.
      assert.deepEqual(deleted.slice(0, 1), [key], 'the object was not removed, or the wrong one was');
      assert.equal(deleted.length, 2, 'the public address of an unfinished image is swept too');
      const left = (await owner!.query('SELECT id FROM uploads WHERE id = ANY($1) ORDER BY id', [[abandoned, kept.id, fresh]])).rows.map((r) => r.id);
      assert.deepEqual(left.sort(), [kept.id, fresh].sort(), 'the sweep took a completed or a fresh row');
      // With NO store, nothing is swept: a row forgotten before its object strands the object.
      await owner!.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [fresh]);
      assert.deepEqual(await sweepUploads(worker, null), { swept: 0, failed: 0 });
      assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = $1', [fresh])).rows[0].count), 1);
      // A store that cannot delete: the row stays for the next round.
      const angry = { ...store, async delete() { throw new Error('no'); } };
      assert.deepEqual(await sweepUploads(worker, angry), { swept: 0, failed: 1 });
      assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = $1', [fresh])).rows[0].count), 1);
    } finally {
      await worker.end();
    }
    await app.close();
  });
});

describe('a photo signed with its sizes (0295)', () => {
  type Server = ReturnType<typeof buildServer>;
  const sign = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload, headers: me.headers });
  const complete = (app: Server, id: string) => app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  const photo = { kind: 'public_image', contentType: 'image/webp', bytes: 40_000, rungs: { medium: 12_000, small: 4_000 } };
  const sized = (key: string, suffix: string) => key.replace(/\.webp$/, `${suffix}.webp`);
  const charges = async () => Number((await owner!.query(
    "SELECT coalesce(max(day_count), 0) AS n FROM rate_limits WHERE scope = 'uploads' AND key = $1", [me.id])).rows[0].n);
  const rowOf = async (id: string) => (await owner!.query(
    'SELECT object_key, public_key, medium_bytes, small_bytes FROM uploads WHERE id = $1', [id])).rows[0];

  test('U1 signs three PUTs — the full size, and each smaller size beside it in its type — for ONE charge', async (t) => {
    if (needDb(t)) return;
    const { store, signed } = fakeStore(new Map());
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    try {
      const before = await charges();
      const res = await sign(app, photo);
      assert.equal(res.statusCode, 200);
      const body = res.json();
      const row = await rowOf(body.id);
      assert.match(row.object_key, new RegExp(`^incoming/${me.id}/${body.id}\\.webp$`));
      assert.equal(row.public_key, `public/images/t2_${body.id}.webp`, 'the address itself says there are siblings');
      assert.deepEqual([Number(row.medium_bytes), Number(row.small_bytes)], [12_000, 4_000]);
      assert.deepEqual(signed, [
        { key: row.object_key, contentType: 'image/webp', bytes: 40_000 },
        { key: sized(row.object_key, '_m'), contentType: 'image/webp', bytes: 12_000 },
        { key: sized(row.object_key, '_s'), contentType: 'image/webp', bytes: 4_000 },
      ]);
      assert.equal(body.rungs.medium.url, `https://store.test/${sized(row.object_key, '_m')}?sig=x`);
      assert.equal(body.rungs.small.url, `https://store.test/${sized(row.object_key, '_s')}?sig=x`);
      assert.equal(await charges(), before + 1, 'one photo, one charge');
      // Alone, as before: no marker on the address, no sizes in the answer.
      const alone = (await sign(app, { kind: 'public_image', contentType: 'image/webp', bytes: 10 })).json();
      assert.equal(alone.rungs, undefined);
      assert.equal((await rowOf(alone.id)).public_key, `public/images/${alone.id}.webp`);
    } finally { await app.close(); }
  });

  test('sizes for a document, one size without the other, or a size past the cap are refused, and nothing is signed', async (t) => {
    if (needDb(t)) return;
    const { store, signed } = fakeStore(new Map());
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    try {
      const doc = await sign(app, { kind: 'verification_doc', contentType: 'application/pdf', bytes: 100, rungs: { medium: 10, small: 5 } });
      assert.deepEqual([doc.statusCode, doc.json()], [400, { error: { code: 'invalid', field: 'rungs' } }]);
      assert.equal((await sign(app, { ...photo, rungs: { medium: 10 } })).statusCode, 400, 'the schema asks for both');
      assert.equal((await sign(app, { ...photo, rungs: { medium: 10, small: 8_388_609 } })).statusCode, 400, 'the schema bounds each');
      assert.deepEqual(signed, [], 'a refusal signs nothing');
    } finally { await app.close(); }
  });

  test('U2 checks EVERY size before anything moves, then moves the smaller ones first and the full one last', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, moved } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    try {
      const { id } = (await sign(app, photo)).json();
      const row = await rowOf(id);
      objects.set(row.object_key, { bytes: 40_000, contentType: 'image/webp; charset=binary' });
      objects.set(sized(row.object_key, '_m'), { bytes: 12_000, contentType: 'image/webp' });
      // The small size not sent: the photo is not uploaded yet.
      assert.deepEqual((await complete(app, id)).json(), { error: { code: 'conflict', reason: 'nothing_uploaded' } });
      // Sent, but not what was signed: refused, and NOTHING moves — not even the sizes that were right.
      objects.set(sized(row.object_key, '_s'), { bytes: 4_001, contentType: 'image/webp' });
      assert.deepEqual((await complete(app, id)).json(), { error: { code: 'conflict', reason: 'not_what_was_signed' } });
      assert.deepEqual(moved, []);
      objects.set(sized(row.object_key, '_s'), { bytes: 4_000, contentType: 'image/webp; charset=binary' });
      const done = await complete(app, id);
      assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: `https://files.mokawlon.com/${row.public_key}` }]);
      // Each with the signed type — the small size's store echoed `; charset=binary`, and that is
      // not what the public copy is given.
      assert.deepEqual(moved, [
        { from: sized(row.object_key, '_m'), to: sized(row.public_key, '_m'), contentType: 'image/webp' },
        { from: sized(row.object_key, '_s'), to: sized(row.public_key, '_s'), contentType: 'image/webp' },
        { from: row.object_key, to: row.public_key, contentType: 'image/webp' },
      ], 'the full size last: at its public address, it means every size got there first');
    } finally { await app.close(); }
  });

  test('a retry after a crash between two moves completes, moving only what had not moved', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store, moved } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    try {
      const { id } = (await sign(app, photo)).json();
      const row = await rowOf(id);
      // The medium size had moved when the process died; the small one and the full one had not.
      objects.set(sized(row.public_key, '_m'), { bytes: 12_000, contentType: 'image/webp' });
      objects.set(sized(row.object_key, '_s'), { bytes: 4_000, contentType: 'image/webp' });
      objects.set(row.object_key, { bytes: 40_000, contentType: 'image/webp' });
      const done = await complete(app, id);
      assert.equal(done.statusCode, 200);
      assert.deepEqual(moved, [
        { from: sized(row.object_key, '_s'), to: sized(row.public_key, '_s'), contentType: 'image/webp' },
        { from: row.object_key, to: row.public_key, contentType: 'image/webp' },
      ]);
    } finally { await app.close(); }
  });

  test('the sweep deletes every size an unfinished photo owns, at both addresses', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const objects = new Map<string, StoredObject>();
    const { store, deleted } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      const { id } = (await sign(app, photo)).json();
      const row = await rowOf(id);
      await owner!.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [id]);
      const out = await sweepUploads(worker, store);
      assert.equal(out.failed, 0);
      // THIS row's keys, not the sweep's total: the sweep takes every stale row in the database,
      // and a count would measure what other files left behind (it did, once).
      assert.deepEqual(deleted.filter((k) => k.includes(id)), [
        row.object_key, row.public_key,
        sized(row.object_key, '_m'), sized(row.object_key, '_s'),
        sized(row.public_key, '_m'), sized(row.public_key, '_s'),
      ]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM uploads WHERE id = $1', [id])).rows[0].count), 0);
    } finally { await worker.end(); await app.close(); }
  });
});
