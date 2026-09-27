// منصة مقاولون — what `object-store.ts` says a store MUST do, run against a real one (59c).
//
//   eval "$(CONTAINER=<yours> PORT=<free> ./scripts/store-dev-up.sh | tail -2 | sed 's/^ *//; s/ \\$//; s/^/export /')"
//   npm run test:store
//
// The SDK is not the evidence: a presigned URL that looks right in a unit test says what the
// SIGNER did, and only the store can say what it REFUSES. Every refusal below is paired with the
// same PUT made correctly and accepted, so a URL that no store would take cannot pass as a store
// that checks — and every refusal is followed by a HEAD, because the property is that nothing
// landed, not that a status code came back.
//
// `npm test` sets MK_STORE_OPTIONAL=1 and this file skips, saying so. Without it, no store is a
// FAILURE: a green run that reached no store checked nothing.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { GetBucketLifecycleConfigurationCommand, GetObjectCommand, GetObjectLockConfigurationCommand, ListBucketsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { PUBLIC_BUCKET, PUBLIC_CACHE_CONTROL, storeFromEnv } from '../src/s3-store.ts';
import type { ObjectStore, SignedPut } from '../src/object-store.ts';

const REQUIRED = process.env.MK_STORE_OPTIONAL !== '1';
const env = process.env;
let store: ObjectStore | null = null, why = '';
const run = `${process.pid}-${Date.now()}`;
const made = new Set<string>();
const key = (prefix: string, name: string): string => { const k = `${prefix}/t-${run}/${name}`; made.add(k); return k; };
const bytes = (n: number, fill = 7): Uint8Array => new Uint8Array(n).fill(fill);

before(async () => {
  const got = storeFromEnv(env);
  if (!got.store) {
    why = got.reason ?? 'no store';
    if (REQUIRED) throw new Error(`no store was reached (${why}) — every check below would have skipped`);
    return;
  }
  store = got.store;
  // THE STORE ANSWERS, before anything is concluded from what it refuses: a HEAD of nothing is
  // null — not a throw, which is what a wrong endpoint or a wrong key would give.
  assert.equal(await store.head(key('incoming', 'nothing-yet.webp')), null);
});
after(async () => { if (store) for (const k of made) await store.delete(k); });
const needStore = (t: { skip: (m: string) => void }): boolean => { if (store) return false; t.skip(`no store: ${why}`); return true; };

/**
 * EVERY REQUEST HERE CLOSES ITS CONNECTION. The suite tests the store's ANSWERS, not connection
 * reuse, and reuse failed the hook once: "other side closed" on a pooled socket that had already
 * carried ~9 KB of earlier answers (H4i-1's first push). Measured by rev: the store closes an idle
 * socket at 30 s and undici drops its own at 4 s, so the idle-timeout race is ruled out, and 540
 * replayed requests gave no error — the cause is unknown, so the CLASS is removed rather than
 * retried: a request that asks to close leaves nothing in the pool for a later one to meet dead.
 * The header must be on EVERY request — measured: a request carrying it still reuses an idle pooled
 * socket if one is there. The retry this replaces only masked the failure it met.
 */
const fetchClosing = (url: string, init: RequestInit = {}): Promise<Response> =>
  fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), connection: 'close' } });

/** A PUT as a client makes it. fetch computes Content-Length from the body and refuses one set by
 *  hand, so the length sent is the body's — what an honest client with the wrong bytes sends. */
async function put(url: string, body: Uint8Array, headers: Record<string, string>): Promise<number> {
  const { 'content-length': _ignored, ...rest } = headers;
  const r = await fetchClosing(url, { method: 'PUT', body, headers: rest });
  await r.arrayBuffer();
  return r.status;
}
/** A PUT with NO length at all — chunked, the shape of an upload that streams until it stops. Its
 *  own connection, closed after (`agent: false`): Node's global agent keeps sockets alive, and this
 *  suite reuses none (rev, H4i-1d). */
function putChunked(url: string, body: Uint8Array, headers: Record<string, string>): Promise<number> {
  const { 'content-length': _ignored, ...rest } = headers;
  const u = new URL(url);
  const send = u.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = send({ method: 'PUT', hostname: u.hostname, port: u.port, path: u.pathname + u.search, agent: false,
      headers: { ...rest, 'transfer-encoding': 'chunked' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode ?? 0)); });
    req.on('error', reject);
    req.write(body.subarray(0, 3)); req.write(body.subarray(3)); req.end();
  });
}
const refused = (status: number): boolean => status >= 400 && status < 500;
/** An ANONYMOUS probe's status and body — no retry: a transport failure is neither a refusal nor a
 *  success, and with no connection reused (`fetchClosing`) there is no dead socket for one to meet. */
async function probe(url: string, init?: RequestInit): Promise<{ status: number; body: string; headers: Headers }> {
  const r = await fetchClosing(url, init);
  return { status: r.status, body: await r.text(), headers: r.headers };
}

describe('the store checks what was signed (59c)', () => {
  test('the size, the type and the key are the STORE\'s to refuse: every other PUT is refused and nothing lands', async (t) => {
    if (needStore(t)) return;
    const k = key('incoming', 'sized.webp');
    const s: SignedPut = await store!.signPut(k, 'image/webp', 10);
    // Made for the address a phone reaches, which is where every PUT below is sent.
    assert.equal(new URL(s.url).origin, new URL(String(env.STORE_PUBLIC_BASE)).origin);
    const cases: [string, () => Promise<number>][] = [
      ['one byte more', () => put(s.url, bytes(11), s.headers)],
      ['one byte less', () => put(s.url, bytes(9), s.headers)],
      ['no length: chunked, as long as it likes', () => putChunked(s.url, bytes(10), s.headers)],
      ['another type', () => put(s.url, bytes(10), { ...s.headers, 'content-type': 'image/png' })],
      ['a page', () => put(s.url, bytes(10), { ...s.headers, 'content-type': 'text/html' })],
      ['no type', () => { const { 'content-type': _t, ...h } = s.headers; return put(s.url, bytes(10), h); }],
      ['the write-once header dropped', () => { const { 'if-none-match': _w, ...h } = s.headers; return put(s.url, bytes(10), h); }],
    ];
    for (const [what, attempt] of cases) {
      const status = await attempt();
      assert.ok(refused(status), `${what}: the store took it (${status})`);
      assert.equal(await store!.head(k), null, `${what}: something landed`);
    }
    // Another key under the same signature.
    const other = key('incoming', 'elsewhere.webp');
    assert.ok(refused(await put(s.url.replace('/sized.webp', '/elsewhere.webp'), bytes(10), s.headers)));
    assert.equal(await store!.head(other), null);
    // THE CONTROL: the same URL, the signed bytes, the signed headers — taken, and HEAD says so.
    assert.equal(await put(s.url, bytes(10), s.headers), 200);
    assert.deepEqual(await store!.head(k), { bytes: 10, contentType: 'image/webp' });
  });

  test('write-once: a second PUT to a used URL is refused, and the object U2 would check stays', async (t) => {
    if (needStore(t)) return;
    const k = key('stages', 'once.webp');
    const s = await store!.signPut(k, 'image/webp', 10);
    assert.equal(await put(s.url, bytes(10, 1), s.headers), 200);
    assert.equal(await put(s.url, bytes(10, 2), s.headers), 412, 'the same size and type, other bytes: replaced');
    const got = await fetchClosing((await store!.signGet!(k, 60)).url);
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes(10, 1));
  });
});

describe('what anonymous reaches (59c)', () => {
  test('a private object is not served; a public one is, with its stored type and nosniff; neither bucket lists or takes a write', async (t) => {
    if (needStore(t)) return;
    const priv = key('incoming', 'unchecked.webp');
    const s = await store!.signPut(priv, 'image/webp', 12);
    assert.equal(await put(s.url, bytes(12, 3), s.headers), 200);
    const endpoint = String(env.STORE_ENDPOINT).replace(/\/+$/, '');
    const base = String(env.STORE_PUBLIC_BASE).replace(/\/+$/, '');
    const privateBucket = env.STORE_PRIVATE_BUCKET || 'private';
    // REFUSED, by whichever layer is in front: the store says 403, the store box's proxy stops an
    // unsigned request with 404 before it gets there (59e). What matters is that nothing is served.
    for (const origin of [base, endpoint]) {
      const r = await probe(`${origin}/${privateBucket}/${priv}`);
      assert.ok(refused(r.status) && !r.body.includes('\u0003'), `${origin}: an unchecked upload is served to anybody (${r.status})`);
    }

    const pub = key('public/images', 'checked.webp');
    await store!.move(priv, pub, 'image/webp');
    const got = await fetchClosing(store!.publicUrl(pub));
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'image/webp');
    assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes(12, 3));

    for (const listing of [`${base}/${PUBLIC_BUCKET}/`, `${base}/${PUBLIC_BUCKET}/?list-type=2`, `${endpoint}/${privateBucket}/`, `${endpoint}/`]) {
      const r = await probe(listing);
      assert.ok(refused(r.status), `${listing} listed (${r.status})`);
      assert.ok(!r.body.includes(`t-${run}`), `${listing} named an object`);
    }
    const stranger = key('public/images', 'anonymous.webp');
    assert.ok(refused((await probe(store!.publicUrl(stranger), { method: 'PUT', body: bytes(3), headers: { 'content-type': 'image/webp' } })).status));
    assert.equal(await store!.head(stranger), null);
    assert.ok(refused((await probe(store!.publicUrl(pub), { method: 'DELETE' })).status));
    assert.notEqual(await store!.head(pub), null, 'anonymous deleted a public image');
  });
});

describe('move, delete and the signed GET (59c)', () => {
  test('move copies inside the store and keeps the type; twice is harmless; moving nothing is not a success', async (t) => {
    if (needStore(t)) return;
    const from = key('incoming', 'moving.webp');
    const to = key('public/images', 'moved.webp');
    const s = await store!.signPut(from, 'image/webp', 20);
    assert.equal(await put(s.url, bytes(20), s.headers), 200);
    await store!.move(from, to, 'image/webp');
    assert.equal(await store!.head(from), null, 'the source survived the move');
    assert.deepEqual(await store!.head(to), { bytes: 20, contentType: 'image/webp' });
    await store!.move(from, to, 'image/webp');
    assert.deepEqual(await store!.head(to), { bytes: 20, contentType: 'image/webp' }, 'a retried move lost the object');
    await assert.rejects(store!.move(key('incoming', 'never-sent.webp'), key('public/images', 'never.webp'), 'image/webp'), 'a move of nothing resolved');
  });

  test('the uploader\'s headers stop at the move: the public copy carries the server\'s type and cache policy, nothing else (59c-1)', async (t) => {
    if (needStore(t)) return;
    const from = key('incoming', 'chosen.webp');
    const to = key('public/images', 'chosen.webp');
    const s = await store!.signPut(from, 'image/webp', 16);
    // Headers the signature never named, as mokawlon-c8 sent them.
    const chosen: Record<string, string> = {
      'cache-control': 'public, max-age=31536000, immutable', 'content-disposition': 'inline; filename="x.html"',
      'content-language': 'xx', 'content-encoding': 'gzip', expires: 'Tue, 01 Jan 2030 00:00:00 GMT',
    };
    assert.equal(await put(s.url, bytes(16), { ...s.headers, ...chosen }), 200);
    // THE PREMISE, shown rather than assumed: the store kept them, and serves them where they landed.
    const before = await fetchClosing((await store!.signGet!(from, 60)).url);
    await before.body?.cancel();
    assert.equal(before.headers.get('cache-control'), chosen['cache-control'], 'the store dropped an unsigned header — the premise of this test is gone');
    await store!.move(from, to, 'image/webp');
    const got = await fetchClosing(store!.publicUrl(to));
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('cache-control'), PUBLIC_CACHE_CONTROL);
    assert.equal(got.headers.get('content-type'), 'image/webp');
    for (const h of ['content-disposition', 'content-language', 'content-encoding', 'expires']) {
      assert.equal(got.headers.get(h), null, `${h} survived the move to the public address`);
    }
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes(16), 'the bytes, as sent — not decoded as something else');
  });

  test('settle: an upload that is never moved keeps its bytes and loses every header the uploader chose (59d)', async (t) => {
    if (needStore(t)) return;
    const k = key('verification', 'chosen.pdf');
    const s = await store!.signPut(k, 'application/pdf', 14);
    const chosen: Record<string, string> = {
      'content-disposition': 'attachment; filename="x.html"', 'content-encoding': 'gzip',
      'content-language': 'xx', expires: 'Tue, 01 Jan 2030 00:00:00 GMT',
    };
    assert.equal(await put(s.url, bytes(14, 4), { ...s.headers, ...chosen }), 200);
    // THE PREMISE: what a moderator's signed GET would have been served.
    const before = await fetchClosing((await store!.signGet!(k, 60)).url);
    await before.body?.cancel();
    assert.equal(before.headers.get('content-disposition'), chosen['content-disposition'], 'the store dropped an unsigned header — the premise of this test is gone');
    await store!.settle(k, 'application/pdf');
    await store!.settle(k, 'application/pdf');
    const got = await fetchClosing((await store!.signGet!(k, 60)).url);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'application/pdf');
    for (const h of Object.keys(chosen)) assert.equal(got.headers.get(h), null, `${h} survived the settle`);
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes(14, 4), 'the bytes, as sent');
    assert.deepEqual(await store!.head(k), { bytes: 14, contentType: 'application/pdf' });
    await assert.rejects(store!.settle(key('verification', 'never-sent.pdf'), 'application/pdf'), 'a settle of nothing resolved');
  });

  test('delete is idempotent', async (t) => {
    if (needStore(t)) return;
    const k = key('verification', 'doc.pdf');
    const s = await store!.signPut(k, 'application/pdf', 8);
    assert.equal(await put(s.url, bytes(8), s.headers), 200);
    await store!.delete(k);
    assert.equal(await store!.head(k), null);
    await store!.delete(k);
  });

  test('a signed GET reaches a private object; the same URL tampered with does not', async (t) => {
    if (needStore(t)) return;
    const k = key('stages', 'evidence.webp');
    const s = await store!.signPut(k, 'image/webp', 6);
    assert.equal(await put(s.url, bytes(6, 9), s.headers), 200);
    const { url } = await store!.signGet!(k, 60);
    const ok = await fetchClosing(url);
    assert.equal(ok.status, 200);
    assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), bytes(6, 9));
    const bad = new URL(url);
    bad.searchParams.set('X-Amz-Signature', '0'.repeat(64));
    assert.equal((await probe(bad.toString())).status, 403);
  });

  test('the store expires incoming/ on its own — the sweep cannot find a PUT made after its row completed', async (t) => {
    if (needStore(t)) return;
    const client = new S3Client({
      endpoint: String(env.STORE_ENDPOINT), region: env.STORE_REGION || 'us-east-1', forcePathStyle: true,
      credentials: { accessKeyId: String(env.STORE_ACCESS_KEY_ID), secretAccessKey: String(env.STORE_SECRET_ACCESS_KEY) },
    });
    const rules = (await client.send(new GetBucketLifecycleConfigurationCommand({ Bucket: env.STORE_PRIVATE_BUCKET || 'private' }))).Rules ?? [];
    const incoming = rules.filter((r) => r.Status === 'Enabled' && (r.Filter?.Prefix ?? r.Prefix) === 'incoming/' && (r.Expiration?.Days ?? 0) >= 1);
    assert.equal(incoming.length, 1, JSON.stringify(rules));
    assert.ok(incoming[0].Expiration!.Days! <= 1, 'kept longer than a day');
    // AND NOTHING CAN BE LOCKED AGAINST DELETION. On a bucket made with object lock, an unsigned
    // `x-amz-object-lock-*` on the PUT keeps the object past every sweep and every refusal —
    // U2's own answer to a bad upload is to delete it. The buckets are made without it.
    for (const bucket of [PUBLIC_BUCKET, env.STORE_PRIVATE_BUCKET || 'private']) {
      await assert.rejects(client.send(new GetObjectLockConfigurationCommand({ Bucket: bucket })),
        (e: Error) => e.name === 'ObjectLockConfigurationNotFoundError', `${bucket} can hold an object against deletion`);
    }
    client.destroy();
  });

  test('the credentials the API holds reach its two buckets and nothing else — not the backups, not the list of buckets (59e)', async (t) => {
    if (needStore(t)) return;
    const client = new S3Client({
      endpoint: String(env.STORE_ENDPOINT), region: env.STORE_REGION || 'us-east-1', forcePathStyle: true,
      credentials: { accessKeyId: String(env.STORE_ACCESS_KEY_ID), secretAccessKey: String(env.STORE_SECRET_ACCESS_KEY) },
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    });
    const denied = (e: unknown) => (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 403;
    // 403, not 404: the backup bucket exists (store-buckets.sh makes it), so a 404 would be a store
    // configured without one — and a refusal of nothing proves nothing.
    await assert.rejects(client.send(new PutObjectCommand({ Bucket: 'pgbackrest', Key: `t-${run}`, Body: 'x' })), denied,
      'the API\'s credentials can write the backups — are these the ROOT credentials?');
    // READ is the disclosure that matters: the backups are the whole database, all PII. And it is
    // the one Put/List do not cover — a policy that granted GetObject here would leave both green
    // (mokawlon-c8, 59e F2). 403 not 404: the grant is refused BEFORE the key is looked up, so a
    // missing key still answers 403 when read is denied and 404 (NoSuchKey) the moment it is not.
    await assert.rejects(client.send(new GetObjectCommand({ Bucket: 'pgbackrest', Key: `t-${run}-absent` })), denied,
      'the API\'s credentials can READ the backups — the disclosure the whole store box is arranged to prevent');
    await assert.rejects(client.send(new ListBucketsCommand({})), denied, 'the API\'s credentials can list the buckets');
    client.destroy();
  });
});
