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
function fakeStore(objects: Map<string, StoredObject>) {
  const signed: { key: string; contentType: string; bytes: number }[] = [];
  const headed: string[] = [];
  const store: ObjectStore = {
    name: 'fake',
    async signPut(key, contentType, bytes) {
      signed.push({ key, contentType, bytes });
      return { url: `https://store.test/${key}?sig=x`, headers: { 'content-type': contentType }, expiresInSeconds: 600 };
    },
    async head(key) { headed.push(key); return objects.get(key) ?? null; },
    publicUrl: (key) => `https://files.mokawlon.com/${key}`,
  };
  return { store, signed, headed };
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
after(async () => { if (owner && pool) await clean(); await pool?.end(); await owner?.end(); });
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
    const { store, signed, headed } = fakeStore(objects);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, store });
    const sign = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'IMAGE/WEBP', bytes: 4096 }, headers: me.headers });
    assert.equal(sign.statusCode, 200);
    const { id, upload } = sign.json();
    // The key was the database's, and the signature is for it and for what was asked.
    const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0].object_key;
    assert.deepEqual(signed, [{ key, contentType: 'image/webp', bytes: 4096 }]);
    assert.equal(upload.url, `https://store.test/${key}?sig=x`);
    assert.match(key, /^public\/images\//);

    // Nothing sent yet.
    const early = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([early.statusCode, early.json()], [409, { error: { code: 'conflict', reason: 'nothing_uploaded' } }]);
    // Something else sent: refused, and the row stays unfinished.
    objects.set(key, { bytes: 8_000_000, contentType: 'image/webp' });
    const wrong = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([wrong.statusCode, wrong.json()], [409, { error: { code: 'conflict', reason: 'not_what_was_signed' } }]);
    assert.equal((await owner!.query('SELECT completed_at FROM uploads WHERE id = $1', [id])).rows[0].completed_at, null);
    // What was signed: recorded, with the address the store serves it at.
    objects.set(key, { bytes: 4096, contentType: 'image/webp' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: `https://files.mokawlon.com/${key}` }]);
    assert.deepEqual(headed, [key, key, key]);
    await app.close();
  });

  test('a document keeps no public address, and a type or size nobody serves is refused by name', async (t) => {
    if (needDb(t)) return;
    const objects = new Map<string, StoredObject>();
    const { store } = fakeStore(objects);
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
    objects.set(key, { bytes: 2048, contentType: 'application/pdf' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: null }]);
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
});
