// منصة مقاولون — the S3 store's own rules, without a store (59c): where each key lives, the PUT
// that is never signed into the public bucket, the address only a public key has, and the
// environment that configures it — none (a 503 seam), half (refused, by variable name), or an
// address that is not https (refused unless a developer says so out loud).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { S3Client } from '@aws-sdk/client-s3';
import { PUBLIC_BUCKET, PUBLIC_CACHE_CONTROL, locate, s3Store, storeFromEnv } from '../src/s3-store.ts';

const cfg = { endpoint: 'http://127.0.0.1:9', region: 'us-east-1', accessKeyId: 'a', secretAccessKey: 's', privateBucket: 'private', publicBase: 'https://files.mokawlon.com' };

test('a public key lives in the public bucket without its first segment; every other key, whole, in the private one', () => {
  assert.equal(PUBLIC_BUCKET, 'public', 'the address\'s first path segment IS the bucket');
  assert.deepEqual(locate('public/images/t2_01a0.webp', 'private'), { bucket: 'public', objectKey: 'images/t2_01a0.webp' });
  for (const key of ['incoming/u/01a0.webp', 'verification/u/01a0.pdf', 'stages/u/01a0.webp', 'chat/u/01a0.webp', 'evidence/c/1.pdf']) {
    assert.deepEqual(locate(key, 'private'), { bucket: 'private', objectKey: key }, key);
  }
  // `public` as a word inside a private key is not the public bucket.
  assert.equal(locate('incoming/public/x.webp', 'private').bucket, 'private');
  assert.equal(locate('publicity/x.webp', 'private').bucket, 'private');
  for (const bad of ['', '/public/x', 'incoming/../public/x', '..']) assert.throws(() => locate(bad, 'private'), bad);
});

test('a PUT is never signed into the public bucket, and only a public key has a public address', async () => {
  const store = s3Store(cfg);
  await assert.rejects(store.signPut('public/images/t2_x.webp', 'image/webp', 10), /never signed into the public bucket/);
  assert.equal(store.publicUrl('public/images/t2_x.webp'), 'https://files.mokawlon.com/public/images/t2_x.webp');
  assert.throws(() => store.publicUrl('incoming/u/x.webp'), /only a public key/);
  const signed = await store.signPut('incoming/u/x.webp', 'image/webp', 1234);
  assert.deepEqual(signed.headers, { 'content-type': 'image/webp', 'content-length': '1234', 'if-none-match': '*' });
  const q = new URL(signed.url).searchParams;
  assert.deepEqual(q.get('X-Amz-SignedHeaders')?.split(';').sort(), ['content-length', 'content-type', 'host', 'if-none-match'],
    'the length, the type and write-once are SIGNED, not merely sent');
  assert.equal(q.get('x-amz-checksum-crc32'), null, 'no checksum a client never sends (the SDK default since 2025)');
  assert.equal(q.get('x-amz-sdk-checksum-algorithm'), null);
  // SIGNED FOR THE ADDRESS A PHONE CAN REACH, not the endpoint this process uses over wg0 —
  // SigV4 signs the host, so a URL made for the endpoint could never be sent anywhere else.
  assert.equal(new URL(signed.url).origin, 'https://files.mokawlon.com');
  assert.equal(new URL(signed.url).pathname, '/private/incoming/u/x.webp');
  const get = await store.signGet!('stages/u/x.webp', 60);
  assert.equal(new URL(get.url).origin, 'https://files.mokawlon.com');
  assert.equal(new URL(get.url).pathname, '/private/stages/u/x.webp');
});

test('the environment: none is a 503 seam, half is refused by NAME, an http address only when a developer says so', () => {
  assert.equal(storeFromEnv({}).store, null);
  assert.match(String(storeFromEnv({}).reason), /not_configured/);
  const full = { STORE_ENDPOINT: 'http://127.0.0.1:9', STORE_ACCESS_KEY_ID: 'a', STORE_SECRET_ACCESS_KEY: 'hunter2-secret', STORE_PUBLIC_BASE: 'https://files.mokawlon.com/' };
  assert.equal(storeFromEnv(full).store?.name, 's3');
  assert.equal(storeFromEnv(full).store?.publicUrl('public/images/x.webp'), 'https://files.mokawlon.com/public/images/x.webp', 'the trailing slash is dropped');
  const half = { ...full, STORE_PUBLIC_BASE: '' };
  assert.throws(() => storeFromEnv(half), (e: Error) => /STORE_PUBLIC_BASE not set/.test(e.message) && !e.message.includes('hunter2'));
  assert.throws(() => storeFromEnv({ ...full, STORE_PUBLIC_BASE: 'http://files.mokawlon.com' }), /must be https/);
  assert.equal(storeFromEnv({ ...full, STORE_PUBLIC_BASE: 'http://127.0.0.1:9', STORE_ALLOW_HTTP: '1' }).store?.name, 's3');
});

test('malformed is not absent: an endpoint that is not a URL, or a base that is more than an origin, is refused at start — by name', () => {
  const full = { STORE_ENDPOINT: 'https://10.8.0.3:9000', STORE_ACCESS_KEY_ID: 'a', STORE_SECRET_ACCESS_KEY: 's', STORE_PUBLIC_BASE: 'https://files.mokawlon.com' };
  assert.equal(storeFromEnv(full).store?.name, 's3', 'the control');
  const refusedBy = (name: string, value: string) => (e: Error) => e.message.startsWith(name) && !e.message.includes(value);
  for (const endpoint of ['not a url', '10.8.0.3:9000', 'ftp://10.8.0.3', 'https://10.8.0.3:9000/s3', 'https://u:pw-secret@10.8.0.3:9000']) {
    assert.throws(() => storeFromEnv({ ...full, STORE_ENDPOINT: endpoint }), refusedBy('STORE_ENDPOINT', endpoint), endpoint);
  }
  for (const base of ['https://files.mokawlon.com/files', 'https://files.mokawlon.com?x=1', 'https://files.mokawlon.com#top', 'https://u:pw-secret@files.mokawlon.com']) {
    assert.throws(() => storeFromEnv({ ...full, STORE_PUBLIC_BASE: base }), refusedBy('STORE_PUBLIC_BASE', base), base);
  }
});

/** A client that answers each command by its name, and remembers what it was sent. */
function scripted(answers: Record<string, (input: Record<string, unknown>) => unknown>) {
  const sent: { name: string; input: Record<string, unknown> }[] = [];
  const client = { async send(cmd: { constructor: { name: string }; input: Record<string, unknown> }) {
    const name = cmd.constructor.name;
    sent.push({ name, input: cmd.input });
    const answer = answers[name];
    if (!answer) throw new Error(`unscripted ${name}`);
    return answer(cmd.input);
  } } as unknown as S3Client;
  return { client, sent };
}
const missing = () => { throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }); };
const there = () => ({ ContentLength: 5, ContentType: 'image/webp' });

test('a HALF move — copied, not deleted — is not reported as done', async () => {
  const { client, sent } = scripted({
    CopyObjectCommand: () => ({}),
    DeleteObjectCommand: () => { throw Object.assign(new Error('AccessDenied'), { $metadata: { httpStatusCode: 403 } }); },
  });
  await assert.rejects(s3Store(cfg, client).move('incoming/u/a b.webp', 'public/images/t2_a.webp', 'image/webp'), /AccessDenied/);
  assert.deepEqual(sent.map((c) => c.name), ['CopyObjectCommand', 'DeleteObjectCommand']);
  assert.deepEqual(sent[1].input, { Bucket: 'private', Key: 'incoming/u/a b.webp' });
});

test('the copy REPLACES the metadata: the checked type and the server\'s cache policy, nothing the uploader sent (59c-1)', async () => {
  const { client, sent } = scripted({ CopyObjectCommand: () => ({}), DeleteObjectCommand: () => ({}) });
  await s3Store(cfg, client).move('incoming/u/a b.webp', 'public/images/t2_a.webp', 'image/webp');
  assert.deepEqual(sent[0].input, {
    Bucket: 'public', Key: 'images/t2_a.webp', CopySource: 'private/incoming/u/a%20b.webp',
    MetadataDirective: 'REPLACE', ContentType: 'image/webp', CacheControl: PUBLIC_CACHE_CONTROL,
  });
  assert.equal(PUBLIC_CACHE_CONTROL, 'public, max-age=3600', 'a year, or immutable, puts an image beyond a takedown');
  // Into the private bucket, no public policy.
  const inside = scripted({ CopyObjectCommand: () => ({}), DeleteObjectCommand: () => ({}) });
  await s3Store(cfg, inside.client).move('incoming/u/a.pdf', 'verification/u/a.pdf', 'application/pdf');
  assert.deepEqual(inside.sent[0].input, {
    Bucket: 'private', Key: 'verification/u/a.pdf', CopySource: 'private/incoming/u/a.pdf',
    MetadataDirective: 'REPLACE', ContentType: 'application/pdf',
  });
});

test('settle replaces the metadata IN PLACE — a copy onto itself, nothing deleted — and nothing there is thrown (59d)', async () => {
  const { client, sent } = scripted({ CopyObjectCommand: () => ({}) });
  await s3Store(cfg, client).settle('verification/u/a b.pdf', 'application/pdf');
  assert.deepEqual(sent, [{ name: 'CopyObjectCommand', input: {
    Bucket: 'private', Key: 'verification/u/a b.pdf', CopySource: 'private/verification/u/a%20b.pdf',
    MetadataDirective: 'REPLACE', ContentType: 'application/pdf',
  } }], 'one call, and no delete: the object stays where it was signed');
  await assert.rejects(s3Store(cfg, scripted({ CopyObjectCommand: missing }).client).settle('stages/u/none.webp', 'image/webp'), /NotFound/);
});

test('a copy that finds no source is done only when the destination is there and the source is not', async () => {
  const moved = (dst: () => unknown, src: () => unknown) => scripted({
    CopyObjectCommand: missing,
    HeadObjectCommand: (input) => (input.Bucket === 'public' ? dst : src)(),
  });
  // The retry after a move that finished: resolves, and deletes nothing.
  const done = moved(there, missing);
  await s3Store(cfg, done.client).move('incoming/u/a.webp', 'public/images/t2_a.webp', 'image/webp');
  assert.equal(done.sent.some((c) => c.name === 'DeleteObjectCommand'), false);
  // Nothing anywhere: not a move.
  await assert.rejects(s3Store(cfg, moved(missing, missing).client).move('incoming/u/a.webp', 'public/images/t2_a.webp', 'image/webp'));
  // A failure that is not "no such source" is not looked into at all.
  const broken = scripted({ CopyObjectCommand: () => { throw Object.assign(new Error('SlowDown'), { $metadata: { httpStatusCode: 503 } }); } });
  await assert.rejects(s3Store(cfg, broken.client).move('incoming/u/a.webp', 'public/images/t2_a.webp', 'image/webp'), /SlowDown/);
  assert.deepEqual(broken.sent.map((c) => c.name), ['CopyObjectCommand']);
});

test('head: nothing there is null; something there is its size and type; a failure that is not "nothing there" throws', async () => {
  assert.equal(await s3Store(cfg, scripted({ HeadObjectCommand: missing }).client).head('incoming/u/a.webp'), null);
  assert.deepEqual(await s3Store(cfg, scripted({ HeadObjectCommand: there }).client).head('incoming/u/a.webp'), { bytes: 5, contentType: 'image/webp' });
  const down = scripted({ HeadObjectCommand: () => { throw Object.assign(new Error('InternalError'), { $metadata: { httpStatusCode: 500 } }); } });
  await assert.rejects(s3Store(cfg, down.client).head('incoming/u/a.webp'), /InternalError/);
});
